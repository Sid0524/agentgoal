"""ChromaDB wrapper for template semantic search.

All chromadb-specific imports are isolated here so the rest of the codebase
never touches chromadb directly. If chromadb is not installed the import will
fail with a clear error at startup rather than at query time.

The collection uses cosine distance (hnsw:space=cosine):
  0.0 = identical
  ~0.3–0.5 = very similar
  ~1.0+ = unrelated

PersistentClient writes to disk so learned templates survive server restarts.
The default embedding function uses a small ONNX model bundled with chromadb
(all-MiniLM-L6-v2, ~30 MB). No API key is required.
"""
from __future__ import annotations

import os
from typing import Any

import chromadb
from chromadb.utils import embedding_functions

# Resolved once at import time: <backend_root>/chroma_db/
_CHROMA_PATH = os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "..", "chroma_db")
)


class TemplateVectorStore:
    COLLECTION_NAME = "goalmind_templates"

    def __init__(self) -> None:
        self._client = chromadb.PersistentClient(path=_CHROMA_PATH)
        self._ef = embedding_functions.DefaultEmbeddingFunction()
        self._col = self._client.get_or_create_collection(
            name=self.COLLECTION_NAME,
            embedding_function=self._ef,
            metadata={"hnsw:space": "cosine"},
        )

    def upsert(self, template_name: str, domain: str, text: str) -> None:
        """Insert or update a template embedding. Safe to call repeatedly (idempotent)."""
        self._col.upsert(
            ids=[template_name],
            documents=[text],
            metadatas=[{"domain": domain}],
        )

    def query(self, goal: str, n_results: int = 1) -> list[dict[str, Any]]:
        """
        Return the top-n closest templates to *goal*.

        Each result dict contains:
          name     — template name (matches SQLite primary key)
          domain   — template domain
          distance — cosine distance (lower = more similar)
        """
        if self.count() == 0:
            return []

        results = self._col.query(
            query_texts=[goal],
            n_results=min(n_results, self.count()),
        )
        output: list[dict[str, Any]] = []
        ids = results.get("ids", [[]])[0]
        distances = results.get("distances", [[]])[0]
        metadatas = results.get("metadatas", [[]])[0]

        for template_name, distance, meta in zip(ids, distances, metadatas):
            output.append(
                {
                    "name": template_name,
                    "domain": meta.get("domain", ""),
                    "distance": float(distance),
                }
            )
        return output

    def count(self) -> int:
        """Return number of templates currently stored."""
        return self._col.count()
