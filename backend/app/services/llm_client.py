"""标准 OpenAI 兼容多模态大模型客户端（视觉结构化抽取 + JSON 自动修复重试 + SSE 流式对话）。"""
from __future__ import annotations

import base64
import io
import json
import re
from typing import AsyncGenerator, Type, TypeVar

from fastapi import HTTPException, status
import json_repair
from openai import APIConnectionError, APIStatusError, APITimeoutError, AsyncOpenAI
from PIL import Image, ImageOps
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings


SchemaT = TypeVar("SchemaT", bound=BaseModel)


def prepare_image_assets(raw_bytes: bytes) -> tuple[str, str]:
    """统一处理单张上传图片：自动纠正方向、保留高清纹理（1600px）并生成轻量缩略图。

    返回: (upload_data_url, thumbnail_data_url)
    """
    try:
        img = Image.open(io.BytesIO(raw_bytes))
        img = ImageOps.exif_transpose(img)
        if img.mode != "RGB":
            img = img.convert("RGB")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"无法解析上传图片，请确认文件为 JPG/PNG/WebP 格式：{exc}",
        ) from exc

    # 用于发给多模态大模型的图片（最长边 <= 1600px，兼顾多菜桌餐细节与配料表小字清晰度）
    upload_img = img.copy()
    upload_img.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
    buf_main = io.BytesIO()
    upload_img.save(buf_main, format="JPEG", quality=88, optimize=True)
    main_b64 = base64.b64encode(buf_main.getvalue()).decode("ascii")
    main_data_url = f"data:image/jpeg;base64,{main_b64}"

    # 用于 SQLite 历史卡片预览的轻量缩略图（最长边 <= 320px）
    thumb_img = img.copy()
    thumb_img.thumbnail((320, 320), Image.Resampling.LANCZOS)
    buf_thumb = io.BytesIO()
    thumb_img.save(buf_thumb, format="JPEG", quality=72, optimize=True)
    thumb_b64 = base64.b64encode(buf_thumb.getvalue()).decode("ascii")
    thumb_data_url = f"data:image/jpeg;base64,{thumb_b64}"

    return main_data_url, thumb_data_url


def prepare_multi_image_assets(raw_images: list[bytes]) -> tuple[list[str], str]:
    """批量预处理多张图片，并在多图时自动拼合 2x2 轻量缩略图用于历史卡片预览。"""
    if not raw_images:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="请至少上传一张图片")

    data_urls: list[str] = []
    pil_thumbs: list[Image.Image] = []
    first_thumb_url = ""

    for idx, raw_bytes in enumerate(raw_images):
        main_url, thumb_url = prepare_image_assets(raw_bytes)
        data_urls.append(main_url)
        if idx == 0:
            first_thumb_url = thumb_url
        if len(raw_images) > 1 and idx < 4:
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw_bytes))).convert("RGB")
            pil_thumbs.append(ImageOps.fit(im, (160, 160), Image.Resampling.LANCZOS))

    if len(raw_images) == 1:
        return data_urls, first_thumb_url

    # 2 张左右拼接，3-4 张 2x2 拼图
    if len(pil_thumbs) == 2:
        canvas = Image.new("RGB", (320, 160), (246, 245, 240))
        canvas.paste(pil_thumbs[0], (0, 0))
        canvas.paste(pil_thumbs[1], (160, 0))
    else:
        canvas = Image.new("RGB", (320, 320), (246, 245, 240))
        positions = [(0, 0), (160, 0), (0, 160), (160, 160)]
        for im, pos in zip(pil_thumbs, positions):
            canvas.paste(im, pos)

    buf = io.BytesIO()
    canvas.save(buf, format="JPEG", quality=72, optimize=True)
    collage_url = f"data:image/jpeg;base64,{base64.b64encode(buf.getvalue()).decode('ascii')}"
    return data_urls, collage_url


def _extract_json_block(text: str) -> str:
    """从模型回复中稳健提取 JSON 对象字符串（兼容 ```json 代码块与前后多余文字）。"""
    cleaned = text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        return fence_match.group(1)

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


class LLMClient:
    def _build_client(self, for_vision: bool = False) -> tuple[AsyncOpenAI, str, int]:
        settings = get_settings()
        if for_vision:
            api_key = settings.effective_vision_api_key
            base_url = settings.effective_vision_base_url
            model = settings.effective_vision_model
        else:
            api_key = settings.llm_api_key.strip()
            base_url = settings.llm_base_url.strip()
            model = settings.llm_model.strip()

        if not api_key or api_key == "your_api_key_here":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="尚未配置有效的大模型 API Key，请在 backend/.env 中填写 LLM_API_KEY、LLM_BASE_URL 与 LLM_MODEL 后重试。",
            )
        client = AsyncOpenAI(
            api_key=api_key,
            base_url=base_url,
            timeout=float(settings.llm_timeout_seconds),
        )
        return client, model, settings.llm_max_tokens

    def _translate_api_error(self, exc: Exception) -> HTTPException:
        if isinstance(exc, APITimeoutError):
            return HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="大模型 API 响应超时，请稍后重试或适当压缩图片体积。",
            )
        if isinstance(exc, APIConnectionError):
            return HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="无法连接到 LLM_BASE_URL，请检查网络环境与后端 .env 配置。",
            )
        if isinstance(exc, APIStatusError):
            return HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"大模型接口返回异常（HTTP {exc.status_code}）：{exc.message}",
            )
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"调用大模型服务失败：{exc}",
        )

    async def vision_structured_extract(
        self,
        image_data_urls: list[str],
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[SchemaT],
    ) -> SchemaT:
        """发送单图或多图视觉请求，严格校验 Pydantic Schema，解析失败自动发起一次纠错重试。"""
        client, model, max_tokens = self._build_client(for_vision=True)

        user_content: list[dict] = [{"type": "text", "text": user_prompt}]
        for url in image_data_urls:
            user_content.append({"type": "image_url", "image_url": {"url": url}})

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ]

        last_raw = ""
        last_err = ""

        for attempt in range(2):
            try:
                kwargs: dict = {
                    "model": model,
                    "messages": messages,
                    "temperature": 0.15,
                    "max_tokens": max_tokens,
                    "response_format": {"type": "json_object"},
                }
                try:
                    resp = await client.chat.completions.create(**kwargs)
                except APIStatusError as status_err:
                    if status_err.status_code == 400 and "response_format" in kwargs:
                        kwargs.pop("response_format", None)
                        resp = await client.chat.completions.create(**kwargs)
                    else:
                        raise
            except Exception as exc:
                raise self._translate_api_error(exc) from exc

            content = resp.choices[0].message.content or ""
            last_raw = content
            json_str = _extract_json_block(content)

            parsed = None
            parse_error: Exception | None = None
            try:
                parsed = json.loads(json_str)
            except json.JSONDecodeError as std_err:
                # 本地轻量容错修复：自动修正大模型偶发的漏逗号、未转义中文双引号、尾逗号或截断括号
                try:
                    repaired = json_repair.loads(json_str)
                    if isinstance(repaired, dict) and repaired:
                        parsed = repaired
                    else:
                        parse_error = std_err
                except Exception:
                    parse_error = std_err

            if parsed is not None:
                try:
                    return schema_cls.model_validate(parsed)
                except ValidationError as val_err:
                    parse_error = val_err

            last_err = str(parse_error)
            # 将精确报错反馈给模型做一次结构化自我修复
            messages.append({"role": "assistant", "content": content})
            messages.append(
                {
                    "role": "user",
                    "content": (
                        "你上一次返回的 JSON 无法通过 Schema 校验，错误信息如下：\n"
                        f"{last_err[:600]}\n"
                        "请严格修正并仅输出一个完整合法的 JSON 对象：所有中文描述中禁止出现英文双引号 \"，请改用「」；字段之间务必保留逗号，描述保持精简。"
                    ),
                }
            )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"大模型返回内容两次均未通过结构化校验：{last_err[:240]}（原始片段：{last_raw[:160]}）",
        )

    async def stream_chat(self, messages: list[dict]) -> AsyncGenerator[str, None]:
        """以流式增量输出营养师对话内容。"""
        client, model, max_tokens = self._build_client()
        try:
            stream = await client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=0.5,
                max_tokens=max_tokens,
                stream=True,
            )
            async for chunk in stream:
                if not chunk.choices:
                    continue
                delta = chunk.choices[0].delta
                if delta and delta.content:
                    yield delta.content
        except Exception as exc:
            raise self._translate_api_error(exc) from exc


llm_client = LLMClient()
