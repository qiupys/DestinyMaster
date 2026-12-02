"""SQLite schema 统一迁移：只在连接建立时执行，不放在历史/记忆读写热路径。"""
from __future__ import annotations

import sqlite3

SCHEMA_VERSION = 2


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}


def ensure(conn: sqlite3.Connection) -> None:
    """创建完整 schema 并作幂等 legacy 补列；connection 生命周期只调用一次。"""
    conn.execute("PRAGMA user_version")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            pass_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            token TEXT NOT NULL,
            birth TEXT NOT NULL,
            compressed_until INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            profile_id INTEGER NOT NULL,
            chart_id TEXT,
            ts TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            compressed INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_msg_profile ON messages(profile_id, compressed);
        CREATE TABLE IF NOT EXISTS summaries (
            profile_id INTEGER PRIMARY KEY,
            content TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS feature_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            profile_id INTEGER NOT NULL,
            feature TEXT NOT NULL,
            ts TEXT NOT NULL,
            question TEXT NOT NULL,
            answer TEXT NOT NULL,
            payload TEXT NOT NULL DEFAULT '{}',
            dedupe_key TEXT,
            parent_id INTEGER,
            completion_status TEXT NOT NULL DEFAULT 'completed'
        );
        CREATE INDEX IF NOT EXISTS idx_fh_profile_feature
            ON feature_history(profile_id, feature, id DESC);
        CREATE TABLE IF NOT EXISTS personal_memory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            profile_id INTEGER NOT NULL,
            content TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT '综合',
            source TEXT NOT NULL DEFAULT '手动添加',
            ts TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_pm_profile ON personal_memory(profile_id, id DESC);
        """
    )
    # 旧 feature_history 缺追问/完成状态字段时补列；默认保留已有有效记录。
    history_cols = _columns(conn, "feature_history")
    if "parent_id" not in history_cols:
        conn.execute("ALTER TABLE feature_history ADD COLUMN parent_id INTEGER")
    if "completion_status" not in history_cols:
        conn.execute(
            "ALTER TABLE feature_history ADD COLUMN completion_status TEXT NOT NULL DEFAULT 'completed'"
        )
        conn.execute(
            "UPDATE feature_history SET completion_status='failed' "
            "WHERE answer LIKE '%[推演超时，已中断]%' OR answer LIKE '%推演失败：%'"
        )
    conn.executescript(
        """
        CREATE INDEX IF NOT EXISTS idx_fh_parent ON feature_history(parent_id);
        CREATE INDEX IF NOT EXISTS idx_fh_dedupe ON feature_history(
            profile_id, feature, dedupe_key, completion_status, id DESC
        );
        """
    )
    message_cols = _columns(conn, "messages")
    if "dedupe_key" not in message_cols:
        conn.execute("ALTER TABLE messages ADD COLUMN dedupe_key TEXT")
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_msg_dedupe ON messages(profile_id, chart_id, dedupe_key)"
    )
    conn.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
    conn.commit()
