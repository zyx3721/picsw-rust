use rusqlite::{Connection, OptionalExtension};
use tauri::State;

use crate::commands::convert::lock_db;
use crate::models::now_string;
use crate::AppState;

const MAX_WORKSPACE_KEY_BYTES: usize = 128;
const WORKSPACE_CHUNK_BYTES: usize = 4 * 1024 * 1024;

fn validate_workspace_key(key: &str) -> Result<&str, String> {
    let trimmed = key.trim();
    if trimmed.is_empty()
        || trimmed.len() > MAX_WORKSPACE_KEY_BYTES
        || !trimmed
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
    {
        return Err("工作区存储键不合法".to_string());
    }
    Ok(trimmed)
}

fn split_chunks(value: &str) -> Vec<&str> {
    if value.is_empty() {
        return Vec::new();
    }
    let mut chunks = Vec::new();
    let mut start = 0;
    while start < value.len() {
        let mut end = (start + WORKSPACE_CHUNK_BYTES).min(value.len());
        while end > start && !value.is_char_boundary(end) {
            end -= 1;
        }
        if end == start {
            end = value[start..]
                .chars()
                .next()
                .map(|character| start + character.len_utf8())
                .unwrap_or(value.len());
        }
        chunks.push(&value[start..end]);
        start = end;
    }
    chunks
}

fn load_value(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    let key = validate_workspace_key(key)?;
    let chunk_count: Option<i64> = conn
        .query_row(
            "SELECT chunk_count FROM workspace_states WHERE key = ?1",
            [key],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| "读取队列数据失败".to_string())?;
    let Some(chunk_count) = chunk_count else {
        return Ok(None);
    };
    if chunk_count < 0 {
        return Err("读取队列数据失败".to_string());
    }
    if chunk_count == 0 {
        return Ok(Some(String::new()));
    }
    let mut stmt = conn
        .prepare("SELECT value FROM workspace_state_chunks WHERE key = ?1 ORDER BY chunk_index ASC")
        .map_err(|_| "读取队列数据失败".to_string())?;
    let rows = stmt
        .query_map([key], |row| row.get::<_, String>(0))
        .map_err(|_| "读取队列数据失败".to_string())?;
    let mut value = String::new();
    let mut loaded: i64 = 0;
    for row in rows {
        let chunk = row.map_err(|_| "读取队列数据失败".to_string())?;
        value.push_str(&chunk);
        loaded += 1;
    }
    if loaded != chunk_count {
        return Err("读取队列数据失败".to_string());
    }
    Ok(Some(value))
}

fn save_value(conn: &mut Connection, key: &str, value: &str) -> Result<(), String> {
    let key = validate_workspace_key(key)?;
    let chunks = split_chunks(value);
    let tx = conn.transaction().map_err(|_| "保存队列数据失败".to_string())?;
    let chunk_count: Option<i64> = tx
        .query_row(
            "SELECT chunk_count FROM workspace_states WHERE key = ?1",
            [key],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| "保存队列数据失败".to_string())?;
    let existing: Vec<String> = {
        let mut stmt = tx
            .prepare("SELECT value FROM workspace_state_chunks WHERE key = ?1 ORDER BY chunk_index ASC")
            .map_err(|_| "保存队列数据失败".to_string())?;
        let rows = stmt
            .query_map([key], |row| row.get::<_, String>(0))
            .map_err(|_| "保存队列数据失败".to_string())?;
        let mut values = Vec::new();
        for row in rows {
            values.push(row.map_err(|_| "保存队列数据失败".to_string())?);
        }
        values
    };
    let unchanged = chunk_count == Some(chunks.len() as i64)
        && existing.len() == chunks.len()
        && existing.iter().zip(chunks.iter()).all(|(old, new)| old == new);
    if unchanged {
        return Ok(());
    }
    for (index, chunk) in chunks.iter().enumerate() {
        if existing.get(index).map(|value| value.as_str()) == Some(*chunk) {
            continue;
        }
        if index < existing.len() {
            tx.execute(
                "UPDATE workspace_state_chunks SET value = ?3 WHERE key = ?1 AND chunk_index = ?2",
                rusqlite::params![key, index as i64, chunk],
            )
            .map_err(|_| "保存队列数据失败".to_string())?;
        } else {
            tx.execute(
                "INSERT INTO workspace_state_chunks (key, chunk_index, value) VALUES (?1, ?2, ?3)",
                rusqlite::params![key, index as i64, chunk],
            )
            .map_err(|_| "保存队列数据失败".to_string())?;
        }
    }
    if chunks.len() < existing.len() {
        tx.execute(
            "DELETE FROM workspace_state_chunks WHERE key = ?1 AND chunk_index >= ?2",
            rusqlite::params![key, chunks.len() as i64],
        )
        .map_err(|_| "保存队列数据失败".to_string())?;
    }
    tx.execute(
        "INSERT INTO workspace_states (key, chunk_count, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET chunk_count = excluded.chunk_count, updated_at = excluded.updated_at",
        rusqlite::params![key, chunks.len() as i64, now_string()],
    )
    .map_err(|_| "保存队列数据失败".to_string())?;
    tx.commit().map_err(|_| "保存队列数据失败".to_string())
}

fn delete_value(conn: &mut Connection, key: &str) -> Result<(), String> {
    let key = validate_workspace_key(key)?;
    let tx = conn.transaction().map_err(|_| "清除队列数据失败".to_string())?;
    tx.execute("DELETE FROM workspace_state_chunks WHERE key = ?1", [key])
        .map_err(|_| "清除队列数据失败".to_string())?;
    tx.execute("DELETE FROM workspace_states WHERE key = ?1", [key])
        .map_err(|_| "清除队列数据失败".to_string())?;
    tx.commit().map_err(|_| "清除队列数据失败".to_string())?;
    crate::db::reclaim_space(conn).map_err(|_| "清除队列数据失败".to_string())
}

/// 读取队列等工作区状态快照
#[tauri::command]
pub fn load_workspace_state(state: State<AppState>, key: String) -> Result<Option<String>, String> {
    let conn = lock_db(&state)?;
    load_value(&conn, &key)
}

/// 保存队列等工作区状态快照
#[tauri::command]
pub fn save_workspace_state(state: State<AppState>, key: String, value: String) -> Result<(), String> {
    let mut conn = lock_db(&state)?;
    save_value(&mut conn, &key, &value)
}

/// 删除队列等工作区状态快照
#[tauri::command]
pub fn delete_workspace_state(state: State<AppState>, key: String) -> Result<(), String> {
    let mut conn = lock_db(&state)?;
    delete_value(&mut conn, &key)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_connection() -> Connection {
        let conn = Connection::open_in_memory().expect("open memory database");
        conn.execute_batch(
            "CREATE TABLE workspace_states (
                key TEXT PRIMARY KEY,
                chunk_count INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE workspace_state_chunks (
                key TEXT NOT NULL,
                chunk_index INTEGER NOT NULL,
                value TEXT NOT NULL,
                PRIMARY KEY (key, chunk_index)
            );",
        )
        .expect("create workspace tables");
        conn
    }

    fn chunk_count(conn: &Connection, key: &str) -> i64 {
        conn.query_row(
            "SELECT COUNT(*) FROM workspace_state_chunks WHERE key = ?1",
            [key],
            |row| row.get(0),
        )
        .expect("count chunks")
    }

    #[test]
    fn validates_workspace_keys() {
        assert_eq!(validate_workspace_key(" picbed_convert_workspace ").unwrap(), "picbed_convert_workspace");
        assert!(validate_workspace_key("").is_err());
        assert!(validate_workspace_key("bad key").is_err());
        assert!(validate_workspace_key(&"a".repeat(MAX_WORKSPACE_KEY_BYTES + 1)).is_err());
    }

    #[test]
    fn saves_loads_overwrites_and_deletes_state() {
        let mut conn = test_connection();
        assert_eq!(load_value(&conn, "picbed_convert_workspace").unwrap(), None);

        save_value(&mut conn, "picbed_convert_workspace", "{\"v\":1}").unwrap();
        assert_eq!(
            load_value(&conn, "picbed_convert_workspace").unwrap().as_deref(),
            Some("{\"v\":1}")
        );

        save_value(&mut conn, "picbed_convert_workspace", "{\"v\":2}").unwrap();
        assert_eq!(
            load_value(&conn, "picbed_convert_workspace").unwrap().as_deref(),
            Some("{\"v\":2}")
        );
        assert_eq!(chunk_count(&conn, "picbed_convert_workspace"), 1);

        delete_value(&mut conn, "picbed_convert_workspace").unwrap();
        assert_eq!(load_value(&conn, "picbed_convert_workspace").unwrap(), None);
        assert_eq!(chunk_count(&conn, "picbed_convert_workspace"), 0);
    }

    #[test]
    fn saves_empty_state() {
        let mut conn = test_connection();
        save_value(&mut conn, "picbed_download_workspace", "").unwrap();
        assert_eq!(load_value(&conn, "picbed_download_workspace").unwrap().as_deref(), Some(""));
        assert_eq!(chunk_count(&conn, "picbed_download_workspace"), 0);
    }

    #[test]
    fn keeps_large_payloads_across_multiple_chunks() {
        let mut conn = test_connection();
        let value = "x".repeat(9 * 1024 * 1024);
        save_value(&mut conn, "picbed_convert_workspace", &value).unwrap();
        assert!(chunk_count(&conn, "picbed_convert_workspace") > 1);
        let loaded = load_value(&conn, "picbed_convert_workspace").unwrap().expect("payload");
        assert_eq!(loaded.len(), value.len());
        assert_eq!(loaded, value);
    }

    #[test]
    fn splits_unicode_payload_on_character_boundaries() {
        let mut conn = test_connection();
        let value = "中".repeat(1_500_000);
        save_value(&mut conn, "picbed_local_upload_workspace", &value).unwrap();
        assert!(chunk_count(&conn, "picbed_local_upload_workspace") > 1);
        let loaded = load_value(&conn, "picbed_local_upload_workspace").unwrap().expect("payload");
        assert_eq!(loaded, value);
    }

    #[test]
    fn skips_identical_saves_and_rewrites_only_changed_chunks() {
        let mut conn = test_connection();
        let prefix = "a".repeat(WORKSPACE_CHUNK_BYTES);
        let first = format!("{prefix}b");
        save_value(&mut conn, "picbed_convert_workspace", &first).unwrap();
        let before: i64 = conn
            .query_row("SELECT total_changes()", [], |row| row.get(0))
            .unwrap();
        save_value(&mut conn, "picbed_convert_workspace", &first).unwrap();
        let unchanged: i64 = conn
            .query_row("SELECT total_changes()", [], |row| row.get(0))
            .unwrap();
        assert_eq!(unchanged, before);
        let second = format!("{prefix}c");
        save_value(&mut conn, "picbed_convert_workspace", &second).unwrap();
        let after: i64 = conn
            .query_row("SELECT total_changes()", [], |row| row.get(0))
            .unwrap();
        assert_eq!(after - before, 2);
        assert_eq!(
            load_value(&conn, "picbed_convert_workspace").unwrap().as_deref(),
            Some(second.as_str())
        );
    }
}
