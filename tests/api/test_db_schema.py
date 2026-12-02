"""数据库 schema 初始化、直写记忆与隐私清理的回归测试。"""
from __future__ import annotations

import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))

import history  # noqa: E402
import memory  # noqa: E402
import profile as profile_store  # noqa: E402

BIRTH = {"year": 1990, "month": 6, "day": 15, "hour": 10, "gender": "男",
         "know_time": True, "calendar": "solar"}


class TestSchemaAndMemory(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self._old_path, self._old_conn = profile_store.DB_PATH, profile_store._conn
        if profile_store._conn:
            profile_store._conn.close()
        profile_store.DB_PATH = Path(self._tmp.name) / "schema.db"
        profile_store._conn = None

    def tearDown(self):
        if profile_store._conn:
            profile_store._conn.close()
        profile_store.DB_PATH = self._old_path
        profile_store._conn = self._old_conn
        for module in (history, memory):
            ensured = getattr(module, "_ENSURED", None)
            if ensured is not None:
                ensured.clear()
        self._tmp.cleanup()

    def test_schema_is_not_recreated_on_every_history_operation(self):
        conn = profile_store.db()
        statements: list[str] = []
        conn.set_trace_callback(statements.append)
        for _ in range(3):
            history._ensure_table()
            memory._ensure_table()
        conn.set_trace_callback(None)
        mutations = [
            sql for sql in statements
            if any(token in sql.upper() for token in (
                "CREATE TABLE", "CREATE INDEX", "ALTER TABLE", "PRAGMA TABLE_INFO", "PRAGMA USER_VERSION"))
        ]
        self.assertEqual(mutations, [], "schema 已在连接初始化时完成，热路径不得重复迁移")

    def test_memory_add_update_delete_without_prior_list(self):
        uid, _ = self._new_user()
        item = memory.add(uid, "长期关注结构化推理", "性格特质")
        self.assertIsNotNone(item)
        self.assertTrue(memory.update(uid, item["id"], "长期关注结构化推理与验证"))
        self.assertEqual(memory.list_items(uid)[0]["content"], "长期关注结构化推理与验证")
        self.assertTrue(memory.delete(uid, item["id"]))
        self.assertEqual(memory.list_items(uid), [])

    def test_feature_history_dedupe_index_covers_cache_lookup(self):
        profile_store.db()
        rows = profile_store.db().execute("PRAGMA index_list(feature_history)").fetchall()
        columns = []
        for row in rows:
            info = profile_store.db().execute(
                f"PRAGMA index_info('{row['name']}')").fetchall()
            columns.append([r["name"] for r in info])
        self.assertTrue(
            any(cols[:3] == ["profile_id", "feature", "dedupe_key"] for cols in columns),
            f"缺少去重缓存组合索引：{columns}",
        )

    def test_admin_delete_removes_personal_memory(self):
        uid, _ = self._new_user()
        memory.add(uid, "不应在删号后残留", "综合")
        user = profile_store.get_profile(uid)
        self.assertTrue(user)
        result = profile_store.admin_delete(user["name"])
        self.assertTrue(result.get("ok"), result)
        count = profile_store.db().execute(
            "SELECT COUNT(*) FROM personal_memory WHERE profile_id=?", (uid,)).fetchone()[0]
        self.assertEqual(count, 0)

    def test_legacy_history_table_is_migrated_without_losing_rows(self):
        conn = sqlite3.connect(profile_store.DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.executescript(
            """
            CREATE TABLE feature_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL,
                feature TEXT NOT NULL,
                ts TEXT NOT NULL,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                payload TEXT NOT NULL DEFAULT '{}',
                dedupe_key TEXT
            );
            INSERT INTO feature_history(profile_id, feature, ts, question, answer, payload)
            VALUES(1, 'bazi', '2026-01-01 00:00:00', '旧问题', '旧回答', '{}');
            """
        )
        conn.commit()
        conn.close()
        profile_store._conn = None  # 强制新连接执行一次 schema 迁移
        history._ensure_table()
        row = profile_store.db().execute(
            "SELECT question, completion_status FROM feature_history WHERE id=1").fetchone()
        self.assertEqual(row["question"], "旧问题")
        self.assertEqual(row["completion_status"], "completed")

    def _new_user(self):
        profile_store._user_seq = getattr(profile_store, "_user_seq", 0) + 1
        name = f"schema_user_{profile_store._user_seq}"
        result = profile_store.register(name, "Test12345", dict(BIRTH))
        self.assertTrue(result.get("ok"), result)
        return result["profile_id"], result["token"]


if __name__ == "__main__":
    unittest.main()
