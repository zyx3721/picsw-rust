use rusqlite::Connection;
use std::path::Path;

const JOURNAL_SIZE_LIMIT_BYTES: i64 = 16 * 1024 * 1024;

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS picbed_configs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    picbed_type TEXT NOT NULL,
    config_name TEXT NOT NULL UNIQUE,
    encrypted_config TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_picbed_configs_default ON picbed_configs(is_default) WHERE is_default = 1;

CREATE TABLE IF NOT EXISTS conversion_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_type TEXT NOT NULL,
    status TEXT NOT NULL,
    total INTEGER NOT NULL DEFAULT 0,
    success INTEGER NOT NULL DEFAULT 0,
    partial INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,
    message TEXT NOT NULL DEFAULT '',
    payload TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    started_at TEXT,
    ended_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversion_tasks_status ON conversion_tasks(status);

CREATE TABLE IF NOT EXISTS download_task_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES conversion_tasks(id) ON DELETE CASCADE,
    document_index INTEGER NOT NULL,
    url TEXT NOT NULL,
    file_name TEXT NOT NULL DEFAULT '',
    saved_path TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_download_task_images_task_id ON download_task_images(task_id);

CREATE TABLE IF NOT EXISTS conversion_task_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES conversion_tasks(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    total_images INTEGER NOT NULL DEFAULT 0,
    processed_images INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'queued',
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversion_task_documents_task_id ON conversion_task_documents(task_id);

CREATE TABLE IF NOT EXISTS conversion_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    original_filename TEXT NOT NULL,
    source_picbed TEXT NOT NULL,
    target_picbed TEXT NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT NOT NULL DEFAULT '',
    image_count INTEGER NOT NULL DEFAULT 0,
    task_id INTEGER REFERENCES conversion_tasks(id) ON DELETE SET NULL,
    converted_content TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversion_records_created_at ON conversion_records(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversion_records_task_id ON conversion_records(task_id);

CREATE TABLE IF NOT EXISTS conversion_record_details (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id INTEGER NOT NULL REFERENCES conversion_records(id) ON DELETE CASCADE,
    original_url TEXT NOT NULL,
    target_url TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversion_record_details_record_id ON conversion_record_details(record_id);

CREATE TABLE IF NOT EXISTS workspace_states (
    key TEXT PRIMARY KEY,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_state_chunks (
    key TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (key, chunk_index)
);
"#;

/// 初始化数据库连接、建表并迁移历史数据
pub fn init_db(data_dir: &Path) -> Result<Connection, String> {
    std::fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let conn = Connection::open(data_dir.join("picbed.db")).map_err(|e| e.to_string())?;
    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
        .map_err(|e| e.to_string())?;
    conn.execute_batch(&format!("PRAGMA journal_size_limit = {JOURNAL_SIZE_LIMIT_BYTES};"))
        .map_err(|e| e.to_string())?;
    conn.execute_batch(SCHEMA).map_err(|e| e.to_string())?;
    ensure_column(&conn, "conversion_tasks", "partial", "partial INTEGER NOT NULL DEFAULT 0")?;
    ensure_column(&conn, "conversion_tasks", "skipped", "skipped INTEGER NOT NULL DEFAULT 0")?;
    ensure_column(&conn, "conversion_records", "document_index", "document_index INTEGER NOT NULL DEFAULT -1")?;
    cleanup_finished_tasks(&conn)?;
    ensure_incremental_vacuum(&conn)?;
    checkpoint_truncate(&conn)?;
    Ok(conn)
}

fn cleanup_finished_tasks(conn: &Connection) -> Result<(), String> {
    conn.execute(
        "DELETE FROM conversion_tasks WHERE status IN ('success', 'failed', 'cancelled')",
        [],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn ensure_incremental_vacuum(conn: &Connection) -> Result<(), String> {
    let mode: i64 = conn
        .query_row("PRAGMA auto_vacuum", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    if mode == 2 {
        reclaim_space(conn)?;
        return Ok(());
    }
    conn.execute_batch("PRAGMA auto_vacuum = INCREMENTAL; VACUUM;")
        .map_err(|e| e.to_string())
}

/// 回收 SQLite 空闲页，缩小数据库文件
pub fn reclaim_space(conn: &Connection) -> Result<(), String> {
    conn.execute_batch("PRAGMA incremental_vacuum;").map_err(|e| e.to_string())
}

/// 截断 WAL 日志文件，避免大 WAL 文件长期残留
pub fn checkpoint_truncate(conn: &Connection) -> Result<(), String> {
    conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);").map_err(|e| e.to_string())
}

fn ensure_column(conn: &Connection, table: &str, column: &str, definition: &str) -> Result<(), String> {
    let existing = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|e| e.to_string())?
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|e| e.to_string())?
        .filter_map(|row| row.ok())
        .any(|name| name == column);
    if existing {
        return Ok(());
    }
    conn.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {definition}"))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("picsw-db-test-{}-{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn init_enables_incremental_vacuum_and_clears_finished_tasks() {
        let dir = temp_dir("init");
        let conn = init_db(&dir).expect("init");
        let mode: i64 = conn.query_row("PRAGMA auto_vacuum", [], |row| row.get(0)).unwrap();
        assert_eq!(mode, 2);
        let limit: i64 = conn.query_row("PRAGMA journal_size_limit", [], |row| row.get(0)).unwrap();
        assert_eq!(limit, JOURNAL_SIZE_LIMIT_BYTES);
        conn.execute(
            "INSERT INTO conversion_tasks (task_type, status, total, message, payload, created_at, updated_at) VALUES ('convert', 'failed', 1, '', 'big payload', 'now', 'now')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO conversion_tasks (task_type, status, total, message, payload, created_at, updated_at) VALUES ('convert', 'interrupted', 1, '', 'keep payload', 'now', 'now')",
            [],
        )
        .unwrap();
        drop(conn);

        let conn = init_db(&dir).expect("reinit");
        let failed: i64 = conn
            .query_row("SELECT COUNT(*) FROM conversion_tasks WHERE status = 'failed'", [], |row| row.get(0))
            .unwrap();
        assert_eq!(failed, 0);
        let payload: String = conn
            .query_row("SELECT payload FROM conversion_tasks WHERE status = 'interrupted'", [], |row| row.get(0))
            .unwrap();
        assert_eq!(payload, "keep payload");
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
