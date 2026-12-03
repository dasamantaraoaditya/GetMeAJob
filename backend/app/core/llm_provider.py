import hashlib
import math
import re
from collections import Counter
from typing import Any

import httpx

from app.core.config import settings

# Lightweight deterministic hashing embedding (512-d) for zero-cost local RAG similarity
# when no external embedding endpoint is configured. Captures both unigrams and character n-grams
# so semantically close phrasing (e.g. "notice period" vs "serving notice") aligns smoothly.
EMBEDDING_DIM = 512
_TOKEN_RE = re.compile(r"[a-z0-9\+\#\.]+")


def tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall((text or "").lower())


def compute_embedding(text: str) -> list[float]:
    """Compute a normalized 512-dim local semantic+lexical vector (zero cost, deterministic)."""
    vec = [0.0] * EMBEDDING_DIM
    tokens = tokenize(text)
    if not tokens:
        return vec

    features: list[tuple[str, float]] = []
    for tok in tokens:
        features.append((f"w:{tok}", 1.5))
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                features.append((f"g:{tok[i:i+3]}", 0.5))

    for i in range(len(tokens) - 1):
        features.append((f"b:{tokens[i]}_{tokens[i+1]}", 1.2))

    counts = Counter()
    for feat, weight in features:
        counts[feat] += weight

    for feat, weight in counts.items():
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % EMBEDDING_DIM
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [v / norm for v in vec]
    return vec


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    return max(0.0, min(1.0, dot))


class LLMClient:
    """Zero-cost-ready LLM adapter supporting heuristic fallback, local Ollama, or OpenAI-compatible APIs."""

    def __init__(
        self,
        provider: str | None = None,
        base_url: str | None = None,
        model: str | None = None,
        api_key: str | None = None,
    ):
        self.provider = (provider or settings.llm_provider).lower()
        self.base_url = (base_url or settings.llm_base_url).rstrip("/")
        self.model = model or settings.llm_model
        self.api_key = api_key if api_key is not None else settings.llm_api_key

    @property
    def is_llm_enabled(self) -> bool:
        return self.provider in {"ollama", "openai_compatible"}

    async def complete(self, system_prompt: str, user_prompt: str, temperature: float = 0.2) -> str | None:
        """Call configured LLM endpoint; return None if in heuristic mode or unavailable."""
        if not self.is_llm_enabled:
            return None
        headers: dict[str, str] = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        payload: dict[str, Any] = {
            "model": self.model,
            "temperature": temperature,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(f"{self.base_url}/chat/completions", json=payload, headers=headers)
                resp.raise_for_status()
                data = resp.json()
                return data["choices"][0]["message"]["content"]
        except Exception:
            return None
