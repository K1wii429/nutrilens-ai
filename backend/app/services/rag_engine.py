"""轻量混合 RAG 检索引擎：ChromaDB 向量检索 + BM25 中文词法检索 + RRF 融合。

架构亮点（零卡顿 + 可升级）：
1. 文档切分入库：加载国标 GB 2760 添加剂、食物成分表、膳食指南三类知识库。
2. 向量检索层（ChromaDB PersistentClient）：
   - 当 .env 配置了 EMBEDDING_MODEL 时，自动调用 OpenAI 兼容 /embeddings 接口；
   - 未配置时，使用本地确定性 256 维中文 n-gram + jieba 哈希致密向量，秒级建库且无需下载百兆模型。
3. 词法检索层（BM25Okapi + jieba）：精准召回添加剂专有名词、国标编号与菜品别名。
4. 倒数秩融合（Reciprocal Rank Fusion, RRF）合并两路召回结果，并返回带来源溯源的 CitationItem。
"""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
from typing import Optional

import chromadb
from chromadb.api.types import Documents, EmbeddingFunction, Embeddings
import jieba
from openai import OpenAI
from rank_bm25 import BM25Okapi

from app.core.config import BACKEND_ROOT, get_settings
from app.models.schemas import AdditiveFinding, CitationItem


KNOWLEDGE_DIR = Path(__file__).resolve().parents[1] / "knowledge"


def _tokenize_zh(text: str) -> list[str]:
    tokens: list[str] = []
    for tok in jieba.lcut(text.lower()):
        t = tok.strip()
        if t and len(t) >= 1 and not t.isspace():
            tokens.append(t)
    # 补充 2-gram 提升短词与添加剂子串召回
    compact = "".join(ch for ch in text.lower() if not ch.isspace())
    for i in range(max(0, len(compact) - 1)):
        tokens.append(compact[i : i + 2])
    return tokens


class LocalHashedEmbeddingFunction(EmbeddingFunction[Documents]):
    """本地确定性 256 维 L2 归一化特征哈希向量（无外部模型下载，适配 ChromaDB）。"""

    def __init__(self, dim: int = 256) -> None:
        self.dim = dim

    def __call__(self, input: Documents) -> Embeddings:
        vectors: Embeddings = []
        for text in input:
            vec = [0.0] * self.dim
            tokens = _tokenize_zh(text)
            for tok in tokens:
                digest = hashlib.blake2b(tok.encode("utf-8"), digest_size=8).digest()
                idx = int.from_bytes(digest[:4], "little") % self.dim
                sign = 1.0 if (digest[4] & 1) == 0 else -1.0
                vec[idx] += sign
            norm = math.sqrt(sum(v * v for v in vec)) or 1.0
            vectors.append([v / norm for v in vec])
        return vectors


class OpenAICompatEmbeddingFunction(EmbeddingFunction[Documents]):
    """云端 OpenAI 兼容 Embedding API，失败时回退到本地哈希向量。"""

    def __init__(self, base_url: str, api_key: str, model: str) -> None:
        self.client = OpenAI(base_url=base_url, api_key=api_key, timeout=20.0)
        self.model = model
        self.fallback = LocalHashedEmbeddingFunction()

    def __call__(self, input: Documents) -> Embeddings:
        try:
            resp = self.client.embeddings.create(model=self.model, input=list(input))
            return [item.embedding for item in resp.data]
        except Exception:
            return self.fallback(input)


class HybridRAGEngine:
    def __init__(self) -> None:
        self.docs: list[dict] = []
        self.doc_map: dict[str, dict] = {}
        self.additives: list[dict] = []
        self.foods: list[dict] = []
        self.bm25: Optional[BM25Okapi] = None
        self.collection = None
        self.embedding_mode: str = "local_hashed_256d"
        self._initialized = False

    def initialize(self) -> None:
        if self._initialized:
            return
        self._load_knowledge_files()
        self._build_bm25()
        self._build_chroma()
        self._initialized = True

    def _load_knowledge_files(self) -> None:
        additives_path = KNOWLEDGE_DIR / "additives_gb2760.json"
        foods_path = KNOWLEDGE_DIR / "foods_nutrition_cn.json"

        self.additives = json.loads(additives_path.read_text(encoding="utf-8"))
        foods_bundle = json.loads(foods_path.read_text(encoding="utf-8"))
        self.foods = foods_bundle.get("foods", [])
        guidelines = foods_bundle.get("guidelines", [])

        docs: list[dict] = []
        for a in self.additives:
            aliases_str = "、".join(a.get("aliases", []))
            text = (
                f"添加剂 {a['name']}（别名：{aliases_str}），分类：{a['category']}，"
                f"标准编号：{a['gb_code']}，风险等级：{a['risk_level']}。{a['explanation']}"
            )
            docs.append(
                {
                    "id": a["id"],
                    "title": f"{a['name']}（{a['category']} · {a['gb_code']}）",
                    "category": "gb_additive",
                    "source": a["source"],
                    "snippet": a["explanation"],
                    "text": text,
                }
            )

        for f in self.foods:
            aliases_str = "、".join(f.get("aliases", []))
            snippet = (
                f"每 100g 约 {f['kcal']} kcal，蛋白 {f['protein']}g、碳水 {f['carbs']}g、"
                f"脂肪 {f['fat']}g、纤维 {f['fiber']}g、钠 {f['sodium_mg']}mg。"
            )
            text = f"食物 {f['name']}（别名：{aliases_str}）营养成分：{snippet}"
            docs.append(
                {
                    "id": f["id"],
                    "title": f"{f['name']} 营养参考表",
                    "category": "food_nutrition",
                    "source": f["source"],
                    "snippet": snippet,
                    "text": text,
                }
            )

        for g in guidelines:
            docs.append(
                {
                    "id": g["id"],
                    "title": g["title"],
                    "category": "dietary_guideline",
                    "source": g["source"],
                    "snippet": g["content"],
                    "text": f"{g['title']}：{g['content']}",
                }
            )

        self.docs = docs
        self.doc_map = {d["id"]: d for d in docs}

    def _build_bm25(self) -> None:
        corpus_tokens = [_tokenize_zh(d["text"]) for d in self.docs]
        self.bm25 = BM25Okapi(corpus_tokens)

    def _build_chroma(self) -> None:
        settings = get_settings()
        raw_dir = settings.chroma_persist_dir
        persist_path = Path(raw_dir)
        if not persist_path.is_absolute():
            persist_path = (BACKEND_ROOT / raw_dir).resolve()
        persist_path.mkdir(parents=True, exist_ok=True)

        if settings.embedding_model and settings.effective_embedding_api_key:
            embed_fn: EmbeddingFunction[Documents] = OpenAICompatEmbeddingFunction(
                base_url=settings.effective_embedding_base_url,
                api_key=settings.effective_embedding_api_key,
                model=settings.embedding_model,
            )
            collection_name = f"nutrilens_kb_cloud_{hashlib.md5(settings.embedding_model.encode()).hexdigest()[:8]}"
            self.embedding_mode = f"cloud_openai:{settings.embedding_model}"
        else:
            embed_fn = LocalHashedEmbeddingFunction(dim=256)
            collection_name = "nutrilens_kb_local_v1"
            self.embedding_mode = "local_hashed_256d + bm25"

        client = chromadb.PersistentClient(path=str(persist_path))
        self.collection = client.get_or_create_collection(
            name=collection_name,
            embedding_function=embed_fn,
            metadata={"hnsw:space": "cosine"},
        )

        # 若文档数量变化则全量 upsert 同步
        if self.collection.count() != len(self.docs):
            self.collection.upsert(
                ids=[d["id"] for d in self.docs],
                documents=[d["text"] for d in self.docs],
                metadatas=[
                    {
                        "title": d["title"],
                        "category": d["category"],
                        "source": d["source"],
                    }
                    for d in self.docs
                ],
            )

    def hybrid_search(
        self,
        query: str,
        top_k: int = 5,
        categories: Optional[set[str]] = None,
    ) -> list[CitationItem]:
        """执行 ChromaDB 向量检索 + BM25 词法检索并用 RRF 融合排序。"""
        if not self._initialized:
            self.initialize()

        q_clean = query.strip()
        if not q_clean:
            return []

        rrf_scores: dict[str, float] = {}
        k_const = 60.0

        # 1. BM25 词法召回
        if self.bm25 is not None:
            q_tokens = _tokenize_zh(q_clean)
            bm25_scores = self.bm25.get_scores(q_tokens)
            ranked_bm25 = sorted(
                range(len(self.docs)),
                key=lambda i: bm25_scores[i],
                reverse=True,
            )
            rank = 1
            for idx in ranked_bm25:
                if bm25_scores[idx] <= 0:
                    break
                doc = self.docs[idx]
                if categories and doc["category"] not in categories:
                    continue
                rrf_scores[doc["id"]] = rrf_scores.get(doc["id"], 0.0) + 1.2 / (k_const + rank)
                rank += 1
                if rank > top_k * 3:
                    break

        # 2. ChromaDB 向量召回
        if self.collection is not None:
            try:
                where = {"category": {"$in": list(categories)}} if categories else None
                res = self.collection.query(
                    query_texts=[q_clean],
                    n_results=min(top_k * 3, len(self.docs)),
                    where=where,
                )
                vec_ids = res.get("ids", [[]])[0]
                for rank, doc_id in enumerate(vec_ids, start=1):
                    rrf_scores[doc_id] = rrf_scores.get(doc_id, 0.0) + 1.0 / (k_const + rank)
            except Exception:
                pass

        sorted_ids = sorted(rrf_scores.keys(), key=lambda i: rrf_scores[i], reverse=True)[:top_k]
        results: list[CitationItem] = []
        for doc_id in sorted_ids:
            doc = self.doc_map.get(doc_id)
            if not doc:
                continue
            results.append(
                CitationItem(
                    doc_id=doc["id"],
                    title=doc["title"],
                    category=doc["category"],
                    source=doc["source"],
                    snippet=doc["snippet"],
                    score=round(rrf_scores[doc_id] * 100.0, 2),
                )
            )
        return results

    def match_food_reference(self, dish_name: str) -> Optional[dict]:
        """精确/别名匹配本地中国食物营养表，用于校准大模型热量估算。"""
        if not self._initialized:
            self.initialize()
        target = dish_name.strip().lower()
        if not target:
            return None

        best: Optional[tuple[int, dict]] = None
        for food in self.foods:
            names = [food["name"]] + food.get("aliases", [])
            for nm in names:
                nm_l = nm.lower()
                if nm_l == target:
                    return food
                if nm_l in target or target in nm_l:
                    score = min(len(nm_l), len(target))
                    if best is None or score > best[0]:
                        best = (score, food)
        return best[1] if best and best[0] >= 2 else None

    def match_additives_in_ingredients(
        self, ingredients_raw: list[str]
    ) -> tuple[list[AdditiveFinding], list[CitationItem]]:
        """将配料表逐项精确匹配 GB 2760 知识库，并补充混合 RAG 召回引用。"""
        if not self._initialized:
            self.initialize()

        joined = " ".join(ingredients_raw).lower()
        findings: list[AdditiveFinding] = []
        citations: list[CitationItem] = []
        seen_ids: set[str] = set()

        for add in self.additives:
            terms = [add["name"]] + add.get("aliases", [])
            matched = any(t.lower() in joined for t in terms if t.strip())
            if matched:
                seen_ids.add(add["id"])
                findings.append(
                    AdditiveFinding(
                        name=add["name"],
                        category=add["category"],
                        risk_level=add["risk_level"],
                        gb_code=add["gb_code"],
                        explanation=add["explanation"],
                        source=add["source"],
                    )
                )
                doc = self.doc_map.get(add["id"])
                if doc:
                    citations.append(
                        CitationItem(
                            doc_id=doc["id"],
                            title=doc["title"],
                            category=doc["category"],
                            source=doc["source"],
                            snippet=doc["snippet"],
                            score=99.0,
                        )
                    )

        # 用混合检索补充膳食指南 / GB 28050 相关条款
        rag_extra = self.hybrid_search(
            query=" ".join(ingredients_raw[:15]) + " 营养标签 反式脂肪 高钠 添加糖",
            top_k=4,
            categories={"dietary_guideline", "gb_additive"},
        )
        for c in rag_extra:
            if c.doc_id not in seen_ids:
                seen_ids.add(c.doc_id)
                citations.append(c)

        # 按红->黄->绿排序，让重点风险排在前面
        order = {"red": 0, "yellow": 1, "green": 2}
        findings.sort(key=lambda x: order.get(x.risk_level, 2))
        return findings, citations[:6]

    def get_stats(self) -> dict:
        if not self._initialized:
            self.initialize()
        return {
            "total_documents": len(self.docs),
            "additives_count": len(self.additives),
            "foods_count": len(self.foods),
            "guidelines_count": len(self.docs) - len(self.additives) - len(self.foods),
            "vector_store": "ChromaDB",
            "lexical_index": "BM25Okapi + jieba",
            "fusion": "Reciprocal Rank Fusion (RRF)",
            "embedding_mode": self.embedding_mode,
        }


rag_engine = HybridRAGEngine()
