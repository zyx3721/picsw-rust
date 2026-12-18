use serde::Deserialize;
use serde_json::json;
use serde_json::Value;
use tauri::State;

use crate::engine::{self, load_record, load_record_with_details, LocalBatchManifest, MarkdownRequest};
use crate::models::{now_string, ConversionRecord};
use crate::task_queue::{self, safe_local_task_name};
use crate::AppState;

const MAX_LOCAL_BATCH_BYTES: usize = 256 << 20;

#[derive(Debug, Deserialize)]
pub struct CreateConvertTaskRequest {
    #[serde(default)]
    pub files: Vec<MarkdownRequest>,
    #[serde(default)]
    pub target_config_id: i64,
}

#[derive(Debug, Deserialize)]
pub struct LocalImageUpload {
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub data: String,
    #[serde(default)]
    pub source_path: String,
}

#[derive(Debug, Deserialize)]
pub struct DeleteRecordsRequest {
    #[serde(default)]
    pub ids: Vec<i64>,
}

pub(crate) fn lock_db(state: &AppState) -> Result<std::sync::MutexGuard<'_, rusqlite::Connection>, String> {
    state.db.lock().map_err(|_| "数据库连接异常".to_string())
}

#[tauri::command]
pub fn analyze_markdown(req: MarkdownRequest) -> Value {
    let images = crate::markdown::extract_markdown_images(&req.content);
    let mut counts = std::collections::HashMap::new();
    for image in &images {
        *counts.entry(image.picbed.clone()).or_insert(0) += 1;
    }
    json!({ "images": images, "counts": counts, "total": images.len() })
}

#[tauri::command]
pub async fn create_convert_task(state: State<'_, AppState>, req: CreateConvertTaskRequest) -> Result<Value, String> {
    let mut files = req.files;
    let mut seen = std::collections::HashSet::new();
    files.retain(|file| {
        let key = if file.source_path.trim().is_empty() {
            format!("name:{}", document_name_key(&file.filename))
        } else {
            format!("path:{}", file.source_path.trim())
        };
        seen.insert(key)
    });
    if files.is_empty() {
        return Err("请至少上传一个 Markdown 文件".to_string());
    }
    for (index, file) in files.iter_mut().enumerate() {
        if file.target_config_id == 0 {
            file.target_config_id = req.target_config_id;
        }
        if file.target_config_id == 0 {
            return Err("请先选择目标图床配置".to_string());
        }
        file.document_index = index as i64;
    }
    let payload = serde_json::to_string(&files).map_err(|_| "转换任务载荷生成失败".to_string())?;
    let task_id = {
        let conn = lock_db(&state)?;
        conn.execute(
            "INSERT INTO conversion_tasks (task_type, status, total, success, failed, message, payload, created_at, updated_at) VALUES ('convert', 'queued', ?1, 0, 0, '转换任务已加入队列', ?2, ?3, ?4)",
            rusqlite::params![files.len() as i64, payload, now_string(), now_string()],
        )
        .map_err(|_| "创建转换任务失败".to_string())?;
        let task_id = conn.last_insert_rowid();
        let documents: Vec<(String, i64)> = files
            .iter()
            .map(|file| (file.filename.clone(), document_image_total(&file.content)))
            .collect();
        insert_task_documents(&conn, task_id, &documents).map_err(|_| "创建转换任务失败".to_string())?;
        task_id
    };
    if let Err(err) = task_queue::enqueue(&state, task_id).await {
        let _ = lock_db(&state).map(|conn| {
            conn.execute(
                "UPDATE conversion_tasks SET status = 'failed', message = '转换任务入队失败', error = ?2, ended_at = ?3, updated_at = ?4, payload = '' WHERE id = ?1",
                rusqlite::params![task_id, err, now_string(), now_string()],
            )
        });
        return Err("转换任务入队失败".to_string());
    }
    let task = {
        let conn = lock_db(&state)?;
        load_task_json(&conn, task_id).ok_or("创建转换任务失败")?
    };
    Ok(json!({ "task": task, "results": [] }))
}

#[tauri::command]
pub async fn create_local_convert_task(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    mut manifest: LocalBatchManifest,
    mut images: Vec<LocalImageUpload>,
) -> Result<Value, String> {
    let mut seen = std::collections::HashSet::new();
    manifest.documents.retain(|document| seen.insert(document_name_key(&document.filename)));
    if manifest.target_config_id == 0 {
        return Err("请先选择目标图床配置".to_string());
    }
    if manifest.documents.is_empty() {
        return Err("请至少上传一个 Markdown 文档".to_string());
    }
    let used_keys: std::collections::HashSet<String> = manifest
        .documents
        .iter()
        .flat_map(|document| document.images.iter().map(|image| image.file_key.trim().to_string()))
        .filter(|key| !key.is_empty())
        .collect();
    images.retain(|image| used_keys.contains(image.key.trim()));
    let total_bytes: usize = images
        .iter()
        .map(|image| {
            let source_path = image.source_path.trim();
            if source_path.is_empty() {
                image.data.len()
            } else {
                std::fs::metadata(source_path)
                    .map(|metadata| metadata.len() as usize)
                    .unwrap_or(0)
            }
        })
        .sum();
    if total_bytes > MAX_LOCAL_BATCH_BYTES {
        return Err("本地图片总大小不能超过 256MB".to_string());
    }
    {
        let conn = lock_db(&state)?;
        engine::find_config_by_id(&conn, manifest.target_config_id).ok_or("目标图床配置不存在")?;
    }

    let task_id = {
        let conn = lock_db(&state)?;
        conn.execute(
            "INSERT INTO conversion_tasks (task_type, status, total, success, failed, message, payload, created_at, updated_at) VALUES ('local_upload', 'queued', ?1, 0, 0, '本地上传任务已加入队列', '', ?2, ?3)",
            rusqlite::params![manifest.documents.len() as i64, now_string(), now_string()],
        )
        .map_err(|_| "创建本地上传任务失败".to_string())?;
        let task_id = conn.last_insert_rowid();
        let documents: Vec<(String, i64)> = manifest
            .documents
            .iter()
            .map(|document| (document.filename.clone(), document_image_total(&document.content)))
            .collect();
        insert_task_documents(&conn, task_id, &documents).map_err(|_| "创建本地上传任务失败".to_string())?;
        task_id
    };

    let task_dir = task_queue::local_task_dir(&app, task_id);
    if let Err(err) = store_local_task_files(&task_dir, &images) {
        let _ = std::fs::remove_dir_all(&task_dir);
        fail_task(&state, task_id, "保存本地上传文件失败", &err);
        return Err("保存本地上传文件失败".to_string());
    }

    let mut files_payload: std::collections::BTreeMap<String, Vec<Value>> = std::collections::BTreeMap::new();
    for image in &images {
        let key = image.key.trim().to_string();
        if key.is_empty() {
            continue;
        }
        let safe_name = safe_local_task_name(&image.name);
        let path = task_dir.join(format!("{}-{}", safe_local_task_name(&key), safe_name));
        files_payload
            .entry(key)
            .or_default()
            .push(json!({ "filename": image.name, "path": path.to_string_lossy() }));
    }
    let payload = serde_json::to_string(&json!({ "manifest": manifest, "files": files_payload }))
        .map_err(|_| "本地上传任务载荷生成失败".to_string())?;
    {
        let conn = lock_db(&state)?;
        conn.execute("UPDATE conversion_tasks SET payload = ?2, updated_at = ?3 WHERE id = ?1", rusqlite::params![task_id, payload, now_string()])
            .map_err(|_| "保存本地上传任务载荷失败".to_string())?;
    }

    if let Err(err) = task_queue::enqueue(&state, task_id).await {
        let _ = std::fs::remove_dir_all(&task_dir);
        fail_task(&state, task_id, "本地上传任务入队失败", &err);
        return Err("本地上传任务入队失败".to_string());
    }
    let task = {
        let conn = lock_db(&state)?;
        load_task_json(&conn, task_id).ok_or("创建本地上传任务失败")?
    };
    Ok(json!({ "task": task, "results": [] }))
}

#[tauri::command]
pub fn list_convert_tasks(state: State<AppState>) -> Result<Value, String> {
    let conn = lock_db(&state)?;
    let mut stmt = conn
        .prepare("SELECT id FROM conversion_tasks ORDER BY created_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |row| row.get::<_, i64>(0)).map_err(|e| e.to_string())?;
    let ids: Vec<i64> = rows.filter_map(|row| row.ok()).collect();
    let mut tasks: Vec<Value> = Vec::new();
    for id in ids {
        if let Some(task) = load_task_json(&conn, id) {
            tasks.push(task);
        }
    }
    Ok(json!({ "tasks": tasks }))
}

#[tauri::command]
pub fn get_convert_task(state: State<AppState>, id: i64) -> Result<Value, String> {
    let conn = lock_db(&state)?;
    if id <= 0 {
        return Err("任务 ID 不正确".to_string());
    }
    let task = load_task_json(&conn, id).ok_or("转换任务不存在")?;
    let resumable = task.get("status").and_then(|value| value.as_str()) == Some("interrupted")
        && task_queue::check_task_resumable(&conn, id).is_ok();
    let mut stmt = conn
        .prepare("SELECT id FROM conversion_records WHERE task_id = ?1 ORDER BY id ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([id], |row| row.get::<_, i64>(0)).map_err(|e| e.to_string())?;
    let ids: Vec<i64> = rows.filter_map(|row| row.ok()).collect();
    let records: Vec<ConversionRecord> = ids
        .iter()
        .filter_map(|record_id| load_record_with_details(&conn, *record_id))
        .collect();
    let documents = load_task_documents(&conn, id);
    let images = if task.get("task_type").and_then(|value| value.as_str()) == Some("download") {
        load_download_images(&conn, id)
    } else {
        Vec::new()
    };
    Ok(json!({ "task": task, "records": records, "documents": documents, "images": images, "resumable": resumable }))
}

fn load_download_images(conn: &rusqlite::Connection, task_id: i64) -> Vec<Value> {
    let mut stmt = match conn.prepare(
        "SELECT id, document_index, url, file_name, saved_path, status, error FROM download_task_images WHERE task_id = ?1 ORDER BY id ASC",
    ) {
        Ok(stmt) => stmt,
        Err(_) => return Vec::new(),
    };
    let rows = stmt.query_map([task_id], |row| {
        Ok(json!({
            "id": row.get::<_, i64>(0)?,
            "document_index": row.get::<_, i64>(1)?,
            "url": row.get::<_, String>(2)?,
            "file_name": row.get::<_, String>(3)?,
            "saved_path": row.get::<_, String>(4)?,
            "status": row.get::<_, String>(5)?,
            "error": row.get::<_, String>(6)?,
        }))
    });
    match rows {
        Ok(rows) => rows.filter_map(|row| row.ok()).collect(),
        Err(_) => Vec::new(),
    }
}

#[tauri::command]
pub async fn resume_convert_task(state: State<'_, AppState>, id: i64) -> Result<Value, String> {
    if id <= 0 {
        return Err("任务 ID 不正确".to_string());
    }
    {
        let conn = lock_db(&state)?;
        task_queue::check_task_resumable(&conn, id)?;
        task_queue::prepare_task_resume(&conn, id).map_err(|_| "恢复任务失败".to_string())?;
    }
    state.clear_cancel(id);
    if let Err(err) = task_queue::enqueue(&state, id).await {
        let _ = lock_db(&state).map(|conn| {
            conn.execute(
                "UPDATE conversion_tasks SET status = 'interrupted', message = '恢复任务失败', error = ?2, ended_at = ?3, updated_at = ?3 WHERE id = ?1",
                rusqlite::params![id, err, now_string()],
            )
        });
        return Err("恢复任务失败".to_string());
    }
    let task = {
        let conn = lock_db(&state)?;
        load_task_json(&conn, id).ok_or("转换任务不存在")?
    };
    Ok(json!({ "task": task }))
}

#[tauri::command]
pub fn cancel_convert_task(app: tauri::AppHandle, state: State<AppState>, id: i64) -> Result<Value, String> {
    if id <= 0 {
        return Err("任务 ID 不正确".to_string());
    }
    let handled = {
        let conn = lock_db(&state)?;
        task_queue::cancel_pending_task(&app, &conn, id)?
    };
    if handled {
        state.clear_cancel(id);
        return Ok(json!({ "message": "任务已取消" }));
    }
    let status = {
        let conn = lock_db(&state)?;
        task_queue::task_status(&conn, id)
    };
    match status.as_deref() {
        Some("running") => {
            state.request_cancel(id);
            let _ = lock_db(&state).map(|conn| {
                conn.execute(
                    "UPDATE conversion_tasks SET message = '正在取消任务', updated_at = ?2 WHERE id = ?1 AND status = 'running'",
                    rusqlite::params![id, now_string()],
                )
            });
            Ok(json!({ "message": "正在取消任务" }))
        }
        Some("cancelled") => Ok(json!({ "message": "任务已取消" })),
        Some(_) => Err("任务已结束，无法取消".to_string()),
        None => Err("转换任务不存在".to_string()),
    }
}

#[tauri::command]
pub fn list_records(state: State<AppState>) -> Result<Value, String> {
    let conn = lock_db(&state)?;
    let mut stmt = conn
        .prepare("SELECT id FROM conversion_records ORDER BY created_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |row| row.get::<_, i64>(0)).map_err(|e| e.to_string())?;
    let ids: Vec<i64> = rows.filter_map(|row| row.ok()).collect();
    let records: Vec<ConversionRecord> = ids.iter().filter_map(|id| load_record(&conn, *id)).collect();
    Ok(json!({ "records": records }))
}

#[tauri::command]
pub fn get_record(state: State<AppState>, id: i64) -> Result<Value, String> {
    if id <= 0 {
        return Err("记录 ID 不正确".to_string());
    }
    let conn = lock_db(&state)?;
    let record = load_record_with_details(&conn, id).ok_or("转换记录不存在")?;
    Ok(json!({ "record": record }))
}

#[tauri::command]
pub fn delete_records(state: State<AppState>, req: DeleteRecordsRequest) -> Result<Value, String> {
    let mut seen = std::collections::HashSet::new();
    let ids: Vec<i64> = req
        .ids
        .into_iter()
        .filter(|id| *id > 0 && seen.insert(*id))
        .collect();
    if ids.is_empty() {
        return Err("请选择要删除的历史记录".to_string());
    }
    let conn = lock_db(&state)?;
    let placeholders = ids.iter().map(|_| "?").collect::<Vec<_>>().join(", ");
    let params: Vec<&dyn rusqlite::ToSql> = ids.iter().map(|id| id as &dyn rusqlite::ToSql).collect();
    let deleted = conn
        .execute(
            &format!("DELETE FROM conversion_records WHERE id IN ({})", placeholders),
            params.as_slice(),
        )
        .map_err(|_| "删除转换记录失败".to_string())?;
    if deleted == 0 {
        return Err("请选择要删除的历史记录".to_string());
    }
    crate::db::reclaim_space(&conn).map_err(|_| "删除转换记录失败".to_string())?;
    Ok(json!({ "message": format!("已删除 {} 条转换记录", deleted) }))
}

#[derive(Debug, Deserialize)]
pub struct CleanupTasksRequest {
    #[serde(default)]
    pub ids: Vec<i64>,
}

/// 清理已结束的任务记录并回收数据库空间
#[tauri::command]
pub fn cleanup_convert_tasks(state: State<AppState>, req: Option<CleanupTasksRequest>) -> Result<Value, String> {
    let mut seen = std::collections::HashSet::new();
    let ids: Vec<i64> = req
        .map(|req| req.ids)
        .unwrap_or_default()
        .into_iter()
        .filter(|id| *id > 0 && seen.insert(*id))
        .collect();
    let conn = lock_db(&state)?;
    let deleted = cleanup_terminal_tasks(&conn, &ids).map_err(|_| "清理任务记录失败".to_string())?;
    crate::db::reclaim_space(&conn).map_err(|_| "清理任务记录失败".to_string())?;
    Ok(json!({ "deleted": deleted }))
}

fn cleanup_terminal_tasks(conn: &rusqlite::Connection, ids: &[i64]) -> rusqlite::Result<usize> {
    if ids.is_empty() {
        return conn.execute(
            "DELETE FROM conversion_tasks WHERE status IN ('success', 'failed', 'cancelled')",
            [],
        );
    }
    let placeholders = ids.iter().map(|_| "?").collect::<Vec<_>>().join(", ");
    let params: Vec<&dyn rusqlite::ToSql> = ids.iter().map(|id| id as &dyn rusqlite::ToSql).collect();
    conn.execute(
        &format!(
            "DELETE FROM conversion_tasks WHERE id IN ({placeholders}) AND status IN ('success', 'failed', 'cancelled')"
        ),
        params.as_slice(),
    )
}

fn fail_task(state: &State<'_, AppState>, task_id: i64, message: &str, error: &str) {
    let _ = lock_db(state).map(|conn| {
        conn.execute(
            "UPDATE conversion_tasks SET status = 'failed', message = ?2, error = ?3, ended_at = ?4, updated_at = ?5, payload = '' WHERE id = ?1",
            rusqlite::params![task_id, message, error, now_string(), now_string()],
        )
    });
}

pub(crate) fn load_task_json(conn: &rusqlite::Connection, task_id: i64) -> Option<Value> {
    conn.query_row(
        "SELECT id, task_type, status, total, success, partial, failed, skipped, message, error, started_at, ended_at, created_at, updated_at FROM conversion_tasks WHERE id = ?1",
        [task_id],
        |row| {
            Ok(json!({
                "id": row.get::<_, i64>(0)?,
                "task_type": row.get::<_, String>(1)?,
                "status": row.get::<_, String>(2)?,
                "total": row.get::<_, i64>(3)?,
                "success": row.get::<_, i64>(4)?,
                "partial": row.get::<_, i64>(5)?,
                "failed": row.get::<_, i64>(6)?,
                "skipped": row.get::<_, i64>(7)?,
                "message": row.get::<_, String>(8)?,
                "error": row.get::<_, Option<String>>(9)?,
                "started_at": row.get::<_, Option<String>>(10)?,
                "ended_at": row.get::<_, Option<String>>(11)?,
                "created_at": row.get::<_, String>(12)?,
                "updated_at": row.get::<_, String>(13)?,
            }))
        },
    )
    .ok()
}

fn document_name_key(name: &str) -> String {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        "untitled.md".to_string()
    } else {
        trimmed.to_lowercase()
    }
}

fn document_image_total(content: &str) -> i64 {
    let images = crate::markdown::extract_markdown_images(content);
    let mut seen = std::collections::HashSet::new();
    images
        .iter()
        .filter(|image| seen.insert(image.url.trim().to_string()))
        .count() as i64
}

pub(crate) fn insert_task_documents(conn: &rusqlite::Connection, task_id: i64, documents: &[(String, i64)]) -> rusqlite::Result<()> {
    let now = now_string();
    for (filename, total_images) in documents {
        conn.execute(
            "INSERT INTO conversion_task_documents (task_id, filename, total_images, processed_images, status, error, created_at, updated_at) VALUES (?1, ?2, ?3, 0, 'queued', '', ?4, ?5)",
            rusqlite::params![task_id, filename, total_images, now, now],
        )?;
    }
    Ok(())
}

fn load_task_documents(conn: &rusqlite::Connection, task_id: i64) -> Vec<Value> {
    let mut stmt = match conn.prepare(
        "SELECT id, filename, total_images, processed_images, status, error FROM conversion_task_documents WHERE task_id = ?1 ORDER BY id ASC",
    ) {
        Ok(stmt) => stmt,
        Err(_) => return Vec::new(),
    };
    let rows = stmt.query_map([task_id], |row| {
        Ok(json!({
            "id": row.get::<_, i64>(0)?,
            "filename": row.get::<_, String>(1)?,
            "total_images": row.get::<_, i64>(2)?,
            "processed_images": row.get::<_, i64>(3)?,
            "status": row.get::<_, String>(4)?,
            "error": row.get::<_, String>(5)?,
        }))
    });
    match rows {
        Ok(rows) => rows.filter_map(|row| row.ok()).collect(),
        Err(_) => Vec::new(),
    }
}

fn store_local_task_files(task_dir: &std::path::Path, images: &[LocalImageUpload]) -> Result<(), String> {
    std::fs::create_dir_all(task_dir).map_err(|e| e.to_string())?;
    use base64::engine::general_purpose::STANDARD as BASE64;
    use base64::Engine;
    for image in images {
        let key = image.key.trim();
        if key.is_empty() {
            continue;
        }
        let filename = format!("{}-{}", safe_local_task_name(key), safe_local_task_name(&image.name));
        let path = task_dir.join(filename);
        let source_path = image.source_path.trim();
        if !source_path.is_empty() {
            std::fs::copy(source_path, &path)
                .map_err(|error| format!("读取本地图片 {} 失败：{}", image.name, error))?;
            continue;
        }
        let data = BASE64
            .decode(image.data.as_bytes())
            .map_err(|_| format!("本地图片 {} 解码失败", image.name))?;
        std::fs::write(&path, data).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{cleanup_terminal_tasks, document_image_total, document_name_key};
    use rusqlite::Connection;

    fn test_connection() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE conversion_tasks (id INTEGER PRIMARY KEY, status TEXT NOT NULL);
             INSERT INTO conversion_tasks (id, status) VALUES (1, 'success'), (2, 'failed'), (3, 'cancelled'), (4, 'interrupted'), (5, 'running'), (6, 'queued');",
        )
        .unwrap();
        conn
    }

    fn remaining_ids(conn: &Connection) -> Vec<i64> {
        conn.prepare("SELECT id FROM conversion_tasks ORDER BY id")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .filter_map(|row| row.ok())
            .collect()
    }

    #[test]
    fn cleanup_removes_only_terminal_tasks() {
        let conn = test_connection();
        assert_eq!(cleanup_terminal_tasks(&conn, &[]).unwrap(), 3);
        assert_eq!(remaining_ids(&conn), vec![4, 5, 6]);
    }

    #[test]
    fn cleanup_by_ids_skips_active_tasks() {
        let conn = test_connection();
        assert_eq!(cleanup_terminal_tasks(&conn, &[2, 4, 5]).unwrap(), 1);
        assert_eq!(remaining_ids(&conn), vec![1, 3, 4, 5, 6]);
    }

    #[test]
    fn counts_unique_image_urls_only() {
        let content = "![a](https://a.com/1.png)\n![b](https://a.com/1.png)\n![c](images/local.png)\n![d](https://a.com/2.png)";
        assert_eq!(document_image_total(content), 3);
    }

    #[test]
    fn normalizes_duplicate_document_names() {
        assert_eq!(document_name_key("A.md"), document_name_key("a.md"));
        assert_eq!(document_name_key("  "), document_name_key("untitled.md"));
        assert_ne!(document_name_key("a.md"), document_name_key("b.md"));
    }
}
