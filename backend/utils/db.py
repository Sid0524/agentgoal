from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parent.parent / "goalmind.db"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS runs (
            id TEXT PRIMARY KEY,
            goal TEXT NOT NULL,
            normalized_goal TEXT,
            final_output_json TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id TEXT NOT NULL,
            task_id INTEGER NOT NULL,
            task_text TEXT NOT NULL,
            agent TEXT,
            depends_on_json TEXT,
            raw_output TEXT,
            refined_output TEXT,
            FOREIGN KEY (run_id) REFERENCES runs(id)
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id TEXT NOT NULL,
            phase TEXT,
            task_id INTEGER,
            tool TEXT,
            message TEXT,
            payload_json TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (run_id) REFERENCES runs(id)
        )
        """
    )

    # Learned templates: persists LLM-generated and static templates as JSON blobs.
    # ChromaDB holds the vectors; this table holds the full template dicts.
    # `name` is the shared key between both stores.
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS learned_templates (
            name          TEXT PRIMARY KEY,
            domain        TEXT NOT NULL,
            source        TEXT NOT NULL DEFAULT 'llm',
            template_json TEXT NOT NULL,
            created_at    TEXT DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    conn.commit()
    conn.close()


def upsert_learned_template(
    name: str, domain: str, source: str, template: dict[str, Any]
) -> None:
    """Insert or replace a template in the learned_templates table."""
    conn = get_connection()
    conn.execute(
        """
        INSERT OR REPLACE INTO learned_templates (name, domain, source, template_json)
        VALUES (?, ?, ?, ?)
        """,
        (name, domain, source, json.dumps(template)),
    )
    conn.commit()
    conn.close()


def get_learned_template(name: str) -> dict[str, Any] | None:
    """Fetch a template by name. Returns the full template dict or None."""
    conn = get_connection()
    row = conn.execute(
        "SELECT template_json FROM learned_templates WHERE name = ?", (name,)
    ).fetchone()
    conn.close()
    if row is None:
        return None
    return json.loads(row["template_json"])


def insert_run(run_id: str, goal: str, normalized_goal: str) -> None:
    conn = get_connection()
    conn.execute(
        "INSERT INTO runs (id, goal, normalized_goal) VALUES (?, ?, ?)",
        (run_id, goal, normalized_goal),
    )
    conn.commit()
    conn.close()


def insert_task(
    run_id: str,
    task_id: int,
    task_text: str,
    agent: str,
    depends_on: list[int],
    raw_output: str,
    refined_output: str,
) -> None:
    conn = get_connection()
    conn.execute(
        """
        INSERT INTO tasks (run_id, task_id, task_text, agent, depends_on_json, raw_output, refined_output)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (run_id, task_id, task_text, agent, json.dumps(depends_on), raw_output, refined_output),
    )
    conn.commit()
    conn.close()


def insert_log(
    run_id: str,
    phase: str,
    task_id: int | None,
    tool: str | None,
    message: str,
    payload: Any = None,
) -> None:
    conn = get_connection()
    conn.execute(
        """
        INSERT INTO logs (run_id, phase, task_id, tool, message, payload_json)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (run_id, phase, task_id, tool, message, json.dumps(payload) if payload is not None else None),
    )
    conn.commit()
    conn.close()


def update_run_output(run_id: str, final_output: dict[str, Any]) -> None:
    conn = get_connection()
    conn.execute(
        "UPDATE runs SET final_output_json = ? WHERE id = ?",
        (json.dumps(final_output), run_id),
    )
    conn.commit()
    conn.close()
