# 食光镜 NutriLens AI · 多模态智能膳食与配料健康顾问

基于多模态大模型（适配 DeepSeek V4.1 Flash 1214 等 OpenAI 兼容接口）的智能膳食分析与配料表体检应用。

## 核心架构亮点

1. **双模式多模态视觉解析**：支持餐食拍照识别（菜品拆分、克重估算、烹调观察）与预包装食品配料表/营养成分表扫描。
2. **结构化 JSON 输出与自动纠错重试**：通过 Pydantic Schema 强校验模型输出，若 JSON 解析或字段校验失败自动触发一次结构化自修复重试。
3. **混合 RAG 知识库与国标溯源**：使用 ChromaDB 向量检索与 BM25（jieba 中文分词）结合 RRF 融合排序，内置 GB 2760 常见食品添加剂、过敏原别名库、中国常见食物营养成分表与膳食指南要点；支持在 `.env` 配置云端 Embedding 模型，未配置时自动降级为本地 256 维确定性特征向量，零大型模型下载。
4. **确定性计算与过敏原红线引擎**：BMR/TDEE 计算、GB 28050 的 `kJ → kcal` 能量换算、克重联动重算、每日总热量加总及过敏原硬规则拦截全部由纯 Python 引擎完成，规避大模型算术与安全幻觉。
5. **完整账号与个性化闭环**：SQLite 持久化 + PBKDF2-HMAC-SHA256 密码哈希 + JWT 鉴权，自动注入个人健康档案、今日剩余热量缺口与最新扫描上下文到 SSE 流式营养师对话中。

## 快速启动

### 方式一：Windows 双击一键启动（推荐给组员）

请先确保电脑已安装 Python 3.10+ 和 Node.js 18+：

1. 首次使用双击 `1-install-setup.bat`，自动安装前后端依赖。
2. 如压缩包未包含 `backend/.env`（例如从 GitHub 下载），请编辑自动生成的 `backend/.env` 填入你的 `LLM_BASE_URL`、`LLM_API_KEY` 与 `LLM_MODEL`。
3. 双击 `2-start-nutrilens.bat`，自动启动前后端并打开浏览器访问 `http://127.0.0.1:5173/`。

### 方式二：命令行手动启动

#### 1. 配置并启动后端（FastAPI）

```powershell
cd backend
copy .env.example .env
# 编辑 backend/.env，填入你的 LLM_BASE_URL、LLM_API_KEY、LLM_MODEL

.\.venv\Scripts\python.exe run.py
```

后端默认运行在 `http://127.0.0.1:8000`，Swagger 接口文档在 `http://127.0.0.1:8000/docs`。

#### 2. 启动前端（React + Vite + Tailwind）

```powershell
cd frontend
npm run dev
```

前端默认运行在 `http://localhost:5173`（已配置 `/api` 代理转发至后端 8000 端口）。

## 预置演示账号

首次启动后端时会自动初始化两个带不同健康档案的演示账号（密码均为 `demo123456`）：

- `demo_fit`：减脂塑形目标，乳制品/乳糖与花生过敏，带近 6 天及今日早午餐样本记录
- `demo_sugar`：控糖低 GI 目标，海鲜过敏、控制咖啡因
