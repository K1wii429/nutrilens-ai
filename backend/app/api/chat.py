"""智能营养师多轮对话接口（SSE 流式输出 + 个人档案/今日缺口/最新扫描/RAG 上下文注入）。"""
from datetime import date
import json
from typing import AsyncGenerator

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.profile import ensure_user_profile
from app.core.database import SessionLocal, get_db
from app.core.security import get_current_user
from app.models.orm import ChatMessage, MealLog, ScanRecord, User
from app.models.schemas import ChatMessageOut, ChatStreamRequest
from app.services.llm_client import llm_client
from app.services.pipelines import GOAL_LABELS
from app.services.rag_engine import rag_engine


router = APIRouter(prefix="/api/chat", tags=["Chat"])


def _build_nutritionist_system_prompt(
    user: User,
    db: Session,
    user_query: str,
    latest_scan_id: int | None,
) -> tuple[str, list[dict]]:
    profile = ensure_user_profile(user, db)
    allergens = json.loads(profile.allergens_json or "[]")
    restrictions = json.loads(profile.dietary_restrictions_json or "[]")

    today_str = date.today().isoformat()
    today_logs = (
        db.query(MealLog)
        .filter(MealLog.user_id == user.id, MealLog.log_date == today_str)
        .order_by(MealLog.created_at.asc())
        .all()
    )
    consumed_cal = round(sum(x.total_calories for x in today_logs), 1)
    consumed_pro = round(sum(x.protein_g for x in today_logs), 1)
    consumed_carb = round(sum(x.carbs_g for x in today_logs), 1)
    consumed_fat = round(sum(x.fat_g for x in today_logs), 1)
    remaining_cal = round(profile.target_calories - consumed_cal, 1)

    logs_brief = (
        "；".join(
            f"{x.title}({round(x.total_calories)}kcal, 蛋白{round(x.protein_g)}g)"
            for x in today_logs
        )
        or "今日尚未记录餐食"
    )

    # 最近一次扫描上下文
    scan_record = None
    if latest_scan_id:
        scan_record = (
            db.query(ScanRecord)
            .filter(ScanRecord.id == latest_scan_id, ScanRecord.user_id == user.id)
            .first()
        )
    if not scan_record:
        scan_record = (
            db.query(ScanRecord)
            .filter(ScanRecord.user_id == user.id)
            .order_by(ScanRecord.created_at.desc())
            .first()
        )

    scan_summary = "暂无近期拍照扫描记录"
    if scan_record:
        try:
            data = json.loads(scan_record.result_json)
            if scan_record.scan_type == "meal":
                tot = data.get("totals", {})
                items_str = "、".join(
                    f"{i.get('name')}({i.get('grams')}g)" for i in data.get("items", [])
                )
                scan_summary = (
                    f"[餐食识别] {data.get('meal_title')}：{items_str}；"
                    f"总热量 {tot.get('calories_kcal')} kcal（蛋白 {tot.get('protein_g')}g / 碳水 {tot.get('carbs_g')}g / 脂肪 {tot.get('fat_g')}g）；"
                    f"风险评估：{data.get('risk_summary')}"
                )
            else:
                p_mac = data.get("portion_macros", {})
                adds = "、".join(a.get("name", "") for a in data.get("additive_findings", [])[:6])
                scan_summary = (
                    f"[配料表扫描] {data.get('product_name')}（健康分 {data.get('risk_score')}/100）："
                    f"当前份量 {data.get('portion_g')}g 约 {p_mac.get('calories_kcal')} kcal；"
                    f"检出关注添加剂：{adds or '无高风险添加剂'}；"
                    f"风险摘要：{data.get('risk_summary')}"
                )
        except Exception:
            scan_summary = f"最近扫描：{scan_record.title}"

    # 混合 RAG 召回相关膳食指南与国标参考
    citations = rag_engine.hybrid_search(
        query=f"{user_query} {GOAL_LABELS.get(profile.goal, '')}",
        top_k=4,
    )
    rag_block = "\n".join(
        f"- [{c.source}] {c.title}：{c.snippet}" for c in citations
    ) or "无额外知识库条款"

    system_prompt = f"""你是「食光镜 NutriLens AI」的专属注册营养师顾问。
请基于下方已由后端确定性引擎算好的真实用户数据回答问题，严禁编造或算错用户剩余热量。

【用户健康档案】
- 昵称：{user.nickname}，目标：{GOAL_LABELS.get(profile.goal, profile.goal)}
- 每日目标热量：{profile.target_calories} kcal（蛋白 {profile.target_protein_g}g / 碳水 {profile.target_carbs_g}g / 脂肪 {profile.target_fat_g}g）
- 过敏原红线：{('、'.join(allergens) if allergens else '无')}（推荐任何食谱或替代品时必须严格避开）
- 个人忌口：{('、'.join(restrictions) if restrictions else '无')}

【今日（{today_str}）真实摄入状态】
- 已摄入：{consumed_cal} kcal（蛋白 {consumed_pro}g / 碳水 {consumed_carb}g / 脂肪 {consumed_fat}g）
- 今日剩余热量预算：{remaining_cal} kcal
- 今日已记餐次：{logs_brief}

【最近一次拍照扫描上下文】
- {scan_summary}

【本地知识库 RAG 检索依据】
{rag_block}

回答要求：
1. 语气专业、温暖、简洁实用，直接给出可执行方案（具体菜品、克重/份量、点餐避坑或低卡替代品）。
2. 如涉及具体热量或剩余预算，严格引用上述已计算的数值。
3. 严禁推荐任何包含用户过敏原的食物；如用到知识库国标或指南依据，可自然提及来源名称。"""

    return system_prompt, [c.model_dump() for c in citations]


@router.get("/history", response_model=list[ChatMessageOut])
def get_chat_history(
    limit: int = 30,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == current_user.id)
        .order_by(ChatMessage.created_at.desc())
        .limit(min(max(limit, 1), 60))
        .all()
    )
    rows.reverse()
    return [
        ChatMessageOut(id=r.id, role=r.role, content=r.content, created_at=r.created_at)
        for r in rows
    ]


@router.delete("/history")
def clear_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(ChatMessage).filter(ChatMessage.user_id == current_user.id).delete()
    db.commit()
    return {"cleared": True}


@router.post("/stream")
async def stream_nutritionist_chat(
    payload: ChatStreamRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_text = payload.message.strip()
    system_prompt, citations = _build_nutritionist_system_prompt(
        user=current_user,
        db=db,
        user_query=user_text,
        latest_scan_id=payload.latest_scan_id,
    )

    # 读取最近 8 条历史形成多轮上下文
    recent_rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == current_user.id)
        .order_by(ChatMessage.created_at.desc())
        .limit(8)
        .all()
    )
    recent_rows.reverse()

    messages: list[dict] = [{"role": "system", "content": system_prompt}]
    for r in recent_rows:
        messages.append({"role": r.role, "content": r.content})
    messages.append({"role": "user", "content": user_text})

    # 先落库用户消息
    user_msg = ChatMessage(user_id=current_user.id, role="user", content=user_text)
    db.add(user_msg)
    db.commit()

    user_id = current_user.id

    async def event_generator() -> AsyncGenerator[str, None]:
        # 先把本次 RAG 检索依据发送给前端用于透明展示
        meta_event = json.dumps({"type": "citations", "citations": citations}, ensure_ascii=False)
        yield f"data: {meta_event}\n\n"

        accumulated: list[str] = []
        try:
            async for delta in llm_client.stream_chat(messages):
                accumulated.append(delta)
                chunk_event = json.dumps({"type": "delta", "content": delta}, ensure_ascii=False)
                yield f"data: {chunk_event}\n\n"

            full_reply = "".join(accumulated).strip()
            if full_reply:
                save_db = SessionLocal()
                try:
                    save_db.add(
                        ChatMessage(user_id=user_id, role="assistant", content=full_reply)
                    )
                    save_db.commit()
                finally:
                    save_db.close()

            done_event = json.dumps({"type": "done"}, ensure_ascii=False)
            yield f"data: {done_event}\n\n"
        except HTTPException as http_err:
            err_event = json.dumps(
                {"type": "error", "message": http_err.detail}, ensure_ascii=False
            )
            yield f"data: {err_event}\n\n"
        except Exception as exc:
            err_event = json.dumps(
                {"type": "error", "message": f"流式回复中断：{exc}"}, ensure_ascii=False
            )
            yield f"data: {err_event}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
