import hashlib
import json
import math
import re
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
from pypdf import PdfReader

from app.config import get_settings


def extract_text_from_file(file_path: Path) -> str:
    """Extract plain text from .pdf, .txt, or .md files."""
    suffix = file_path.suffix.lower()
    if suffix == ".pdf":
        reader = PdfReader(str(file_path))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n\n".join(pages).strip()
    if suffix in {".txt", ".md"}:
        try:
            return file_path.read_text(encoding="utf-8").strip()
        except UnicodeDecodeError:
            return file_path.read_text(encoding="latin-1").strip()
    raise ValueError(f"Unsupported file type '{suffix}'. Allowed: .pdf, .txt, .md")


def chunk_text(text: str, chunk_size: int = 650, overlap: int = 100) -> List[str]:
    """Split text into overlapping chunks, preferring paragraph/line boundaries."""
    cleaned = re.sub(r"\r\n", "\n", text).strip()
    if not cleaned:
        return []

    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", cleaned) if p.strip()]
    chunks: List[str] = []
    current = ""

    for para in paragraphs:
        if len(para) > chunk_size:
            # Flush current buffer first
            if current:
                chunks.append(current.strip())
                current = ""
            # Split oversized paragraph by words
            words = para.split()
            buf: List[str] = []
            buf_len = 0
            for w in words:
                if buf_len + len(w) + 1 > chunk_size and buf:
                    chunk_str = " ".join(buf)
                    chunks.append(chunk_str)
                    # Keep overlap words
                    overlap_words = chunk_str[-overlap:].split()
                    buf = overlap_words + [w]
                    buf_len = sum(len(x) + 1 for x in buf)
                else:
                    buf.append(w)
                    buf_len += len(w) + 1
            if buf:
                chunks.append(" ".join(buf))
            continue

        if len(current) + len(para) + 2 <= chunk_size:
            current = f"{current}\n\n{para}" if current else para
        else:
            if current:
                chunks.append(current.strip())
            overlap_prefix = current[-overlap:].strip() if current and overlap > 0 else ""
            current = f"{overlap_prefix}\n\n{para}".strip() if overlap_prefix else para

    if current:
        chunks.append(current.strip())

    return chunks


def _hashed_embedding(text: str, dim: int = 384) -> List[float]:
    """
    Deterministic, zero-dependency feature-hashed n-gram embedding (384-dim).
    Combines word unigrams, word bigrams, and character trigrams with L2 normalization.
    """
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    if not tokens:
        return [0.0] * dim

    features: Counter[str] = Counter()
    for tok in tokens:
        features[f"w:{tok}"] += 1.0
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                features[f"c:{tok[i:i+3]}"] += 0.35
    for i in range(len(tokens) - 1):
        features[f"b:{tokens[i]}_{tokens[i+1]}"] += 1.4

    vec = np.zeros(dim, dtype=np.float32)
    for feat, weight in features.items():
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * (1.0 + math.log1p(weight))

    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec /= norm
    return vec.tolist()


class LocalVectorStore:
    """Persistent local vector store backed by JSON + NumPy cosine similarity."""

    def __init__(self, persist_dir: Optional[str] = None) -> None:
        settings = get_settings()
        self.persist_dir = Path(persist_dir or settings.chroma_persist_dir)
        self.persist_dir.mkdir(parents=True, exist_ok=True)
        self.store_file = self.persist_dir / "vector_index.json"
        self._records: List[Dict[str, Any]] = []
        self._load()

    def _load(self) -> None:
        if self.store_file.exists():
            try:
                data = json.loads(self.store_file.read_text(encoding="utf-8"))
                if isinstance(data, list):
                    self._records = data
            except Exception:
                self._records = []

    def _save(self) -> None:
        self.store_file.write_text(
            json.dumps(self._records, ensure_ascii=False), encoding="utf-8"
        )

    def add_document_chunks(
        self,
        doc_id: int,
        filename: str,
        client_name: str,
        sensitivity: str,
        uploaded_at: str,
        chunks: List[str],
    ) -> int:
        """Embed and index chunks for a document."""
        # Remove any existing chunks for this doc_id first (idempotent re-index)
        self._records = [r for r in self._records if r.get("doc_id") != doc_id]

        for idx, text in enumerate(chunks):
            chunk_id = f"doc{doc_id}_chunk{idx + 1}"
            self._records.append(
                {
                    "chunk_id": chunk_id,
                    "doc_id": doc_id,
                    "filename": filename,
                    "client_name": client_name,
                    "sensitivity": sensitivity,
                    "uploaded_at": uploaded_at,
                    "chunk_index": idx,
                    "text": text,
                    "embedding": _hashed_embedding(text),
                }
            )
        self._save()
        return len(chunks)

    def delete_document(self, doc_id: int) -> None:
        before = len(self._records)
        self._records = [r for r in self._records if r.get("doc_id") != doc_id]
        if len(self._records) != before:
            self._save()

    def query(
        self,
        query_text: str,
        client_name: Optional[str] = None,
        top_k: int = 8,
        include_confidential: bool = True,
    ) -> List[Dict[str, Any]]:
        """Retrieve top-k relevant chunks filtered by client_name and sensitivity."""
        if not self._records:
            return []

        candidates = self._records
        if client_name:
            target = client_name.strip().lower()
            client_matches = [
                r
                for r in candidates
                if target in r.get("client_name", "").lower()
                or r.get("client_name", "").lower() in target
            ]
            if client_matches:
                candidates = client_matches

        if not include_confidential:
            candidates = [
                r for r in candidates if r.get("sensitivity") != "Confidential"
            ]

        if not candidates:
            return []

        q_vec = np.array(_hashed_embedding(query_text), dtype=np.float32)
        q_tokens = set(re.findall(r"[a-z0-9]+", query_text.lower()))

        scored: List[tuple[float, Dict[str, Any]]] = []
        for rec in candidates:
            emb = np.array(rec["embedding"], dtype=np.float32)
            cosine = float(np.dot(q_vec, emb))
            # Lexical overlap boost for exact entity/term matching
            doc_tokens = set(re.findall(r"[a-z0-9]+", rec["text"].lower()))
            overlap_ratio = (
                len(q_tokens & doc_tokens) / max(len(q_tokens), 1)
                if q_tokens
                else 0.0
            )
            score = round(0.75 * cosine + 0.25 * overlap_ratio, 4)
            scored.append((score, rec))

        scored.sort(key=lambda x: x[0], reverse=True)

        results: List[Dict[str, Any]] = []
        for score, rec in scored[:top_k]:
            results.append(
                {
                    "chunk_id": rec["chunk_id"],
                    "doc_id": rec["doc_id"],
                    "filename": rec["filename"],
                    "client_name": rec["client_name"],
                    "sensitivity": rec["sensitivity"],
                    "uploaded_at": rec["uploaded_at"],
                    "text": rec["text"],
                    "score": max(score, 0.01),
                }
            )
        return results

    def count(self) -> int:
        return len(self._records)


_vector_store: Optional[LocalVectorStore] = None


def get_vector_store() -> LocalVectorStore:
    global _vector_store
    if _vector_store is None:
        _vector_store = LocalVectorStore()
    return _vector_store
