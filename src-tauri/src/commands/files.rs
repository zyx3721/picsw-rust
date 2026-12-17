use std::collections::HashMap;
use std::path::{Path, PathBuf};

const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif"];
const MAX_SCAN_FILES: usize = 5000;
const MAX_SCAN_DEPTH: usize = 12;
const MAX_MARKDOWN_FILES: usize = 100;
const MAX_MARKDOWN_DEPTH: usize = 12;
const MAX_MARKDOWN_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_MARKDOWN_TOTAL_BYTES: usize = 32 * 1024 * 1024;
const SKIPPED_MARKDOWN_DIRS: &[&str] = &["node_modules", "target", "dist", "build"];

#[derive(serde::Serialize)]
struct ScannedImage {
    name: String,
    path: String,
    relative_path: String,
}

/// 将转换后的文本内容写入用户通过保存对话框选择的路径
#[tauri::command]
pub fn write_text_file(path: String, content: String) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("保存路径不能为空".to_string());
    }
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    std::fs::write(&target, content.as_bytes()).map_err(|e| e.to_string())
}

/// 递归扫描用户选择的图片目录，供本地上传按路径加入图片
#[tauri::command]
pub fn scan_image_directory(path: String) -> Result<serde_json::Value, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("请选择图片目录".to_string());
    }
    let root = PathBuf::from(trimmed);
    if !root.is_dir() {
        return Err("图片目录不存在，请重新选择".to_string());
    }
    let mut images = Vec::new();
    let root_name = root
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_string();
    collect_images(&root, &root, &root_name, 0, &mut images)?;
    images.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    let truncated = images.len() >= MAX_SCAN_FILES;
    Ok(serde_json::json!({ "images": images, "truncated": truncated }))
}

fn collect_images(
    root: &Path,
    dir: &Path,
    root_name: &str,
    depth: usize,
    images: &mut Vec<ScannedImage>,
) -> Result<(), String> {
    if depth > MAX_SCAN_DEPTH || images.len() >= MAX_SCAN_FILES {
        return Ok(());
    }
    let entries = std::fs::read_dir(dir).map_err(|error| format!("读取图片目录失败：{error}"))?;
    for entry in entries.flatten() {
        if images.len() >= MAX_SCAN_FILES {
            break;
        }
        let path = entry.path();
        if path.is_dir() {
            collect_images(root, &path, root_name, depth + 1, images)?;
            continue;
        }
        if !is_image_file(&path) {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("image")
            .to_string();
        let relative = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        let relative_path = if root_name.is_empty() {
            relative
        } else {
            format!("{root_name}/{relative}")
        };
        images.push(ScannedImage {
            name,
            path: path.to_string_lossy().to_string(),
            relative_path,
        });
    }
    Ok(())
}

fn is_image_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|extension| IMAGE_EXTENSIONS.contains(&extension.to_lowercase().as_str()))
        .unwrap_or(false)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ScannedMarkdown {
    filename: String,
    path: String,
    relative_path: String,
    content: String,
    size: u64,
}

#[derive(serde::Deserialize)]
pub struct ReplaceMarkdownFile {
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub content: String,
}

/// 扫描用户选择的 Markdown 目录，供批量转换按路径导入
#[tauri::command]
pub fn scan_markdown_directory(path: String, recursive: bool) -> Result<serde_json::Value, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("请选择 Markdown 目录".to_string());
    }
    let root = PathBuf::from(trimmed);
    if !root.is_dir() {
        return Err("Markdown 目录不存在，请重新选择".to_string());
    }
    let root_name = root
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_string();
    let mut documents = Vec::new();
    let mut skipped = 0usize;
    let mut total_bytes = 0usize;
    let mut truncated = false;
    collect_markdown_files(
        &root,
        &root,
        0,
        recursive,
        &mut documents,
        &mut skipped,
        &mut total_bytes,
        &mut truncated,
    )?;
    documents.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    Ok(serde_json::json!({
        "rootName": root_name,
        "documents": documents,
        "truncated": truncated,
        "skipped": skipped,
    }))
}

fn collect_markdown_files(
    root: &Path,
    dir: &Path,
    depth: usize,
    recursive: bool,
    documents: &mut Vec<ScannedMarkdown>,
    skipped: &mut usize,
    total_bytes: &mut usize,
    truncated: &mut bool,
) -> Result<(), String> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) => {
            if depth == 0 {
                return Err(format!("读取 Markdown 目录失败：{error}"));
            }
            *skipped += 1;
            return Ok(());
        }
    };
    for entry in entries.flatten() {
        if documents.len() >= MAX_MARKDOWN_FILES || *total_bytes >= MAX_MARKDOWN_TOTAL_BYTES {
            *truncated = true;
            break;
        }
        let path = entry.path();
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(_) => {
                *skipped += 1;
                continue;
            }
        };
        if file_type.is_symlink() {
            *skipped += 1;
            continue;
        }
        if file_type.is_dir() {
            if !recursive {
                continue;
            }
            if depth >= MAX_MARKDOWN_DEPTH {
                *truncated = true;
                continue;
            }
            if should_skip_markdown_dir(&path) {
                continue;
            }
            collect_markdown_files(
                root,
                &path,
                depth + 1,
                recursive,
                documents,
                skipped,
                total_bytes,
                truncated,
            )?;
            continue;
        }
        if !file_type.is_file() || !is_markdown_file(&path) {
            continue;
        }
        let metadata = match entry.metadata() {
            Ok(metadata) => metadata,
            Err(_) => {
                *skipped += 1;
                continue;
            }
        };
        if metadata.len() > MAX_MARKDOWN_FILE_BYTES {
            *skipped += 1;
            continue;
        }
        let content = match std::fs::read_to_string(&path) {
            Ok(content) => content,
            Err(_) => {
                *skipped += 1;
                continue;
            }
        };
        if *total_bytes + content.len() > MAX_MARKDOWN_TOTAL_BYTES {
            *truncated = true;
            break;
        }
        *total_bytes += content.len();
        let filename = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("document.md")
            .to_string();
        let relative_path = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        documents.push(ScannedMarkdown {
            filename,
            path: path.to_string_lossy().to_string(),
            relative_path,
            content,
            size: metadata.len(),
        });
    }
    Ok(())
}

fn is_markdown_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|extension| extension.eq_ignore_ascii_case("md"))
        .unwrap_or(false)
}

fn should_skip_markdown_dir(path: &Path) -> bool {
    let name = path.file_name().and_then(|value| value.to_str()).unwrap_or("");
    name.starts_with('.')
        || SKIPPED_MARKDOWN_DIRS
            .iter()
            .any(|skipped| skipped.eq_ignore_ascii_case(name))
}

/// 将转换结果批量写回导入时的原文档，可选备份原文件
#[tauri::command]
pub fn replace_markdown_documents(
    files: Vec<ReplaceMarkdownFile>,
    backup: bool,
) -> Result<serde_json::Value, String> {
    if files.is_empty() {
        return Err("没有可写入的 Markdown 文档".to_string());
    }
    if files.len() > MAX_MARKDOWN_FILES {
        return Err(format!("单次最多替换 {MAX_MARKDOWN_FILES} 个 Markdown 文档"));
    }
    let mut unique: Vec<ReplaceMarkdownFile> = Vec::new();
    let mut indices: HashMap<String, usize> = HashMap::new();
    for file in files {
        let key = file.path.trim().to_string();
        if let Some(index) = indices.get(&key).copied() {
            unique[index] = file;
        } else {
            indices.insert(key, unique.len());
            unique.push(file);
        }
    }
    let total_bytes: usize = unique.iter().map(|file| file.content.len()).sum();
    if total_bytes > MAX_MARKDOWN_TOTAL_BYTES {
        return Err("转换内容总大小不能超过 32MB".to_string());
    }

    let mut replaced = 0usize;
    let mut failed = 0usize;
    let mut results = Vec::new();
    for file in unique {
        let path_text = file.path.trim().to_string();
        if path_text.is_empty() {
            failed += 1;
            results.push(replace_result(&path_text, "failed", None, "Markdown 文档路径不能为空"));
            continue;
        }
        if file.content.trim().is_empty() {
            failed += 1;
            results.push(replace_result(&path_text, "failed", None, "Markdown 文档内容不能为空"));
            continue;
        }
        let path = PathBuf::from(&path_text);
        if !path.is_absolute() {
            failed += 1;
            results.push(replace_result(&path_text, "failed", None, "Markdown 文档路径必须是绝对路径"));
            continue;
        }
        if !is_markdown_file(&path) {
            failed += 1;
            results.push(replace_result(&path_text, "failed", None, "只能替换 .md 文件"));
            continue;
        }
        match std::fs::symlink_metadata(&path) {
            Ok(metadata) if metadata.file_type().is_file() => {}
            _ => {
                failed += 1;
                results.push(replace_result(
                    &path_text,
                    "failed",
                    None,
                    "原文档不存在，可能已被移动或删除",
                ));
                continue;
            }
        }
        let backup_path = if backup {
            match create_markdown_backup(&path) {
                Ok(path) => Some(path),
                Err(error) => {
                    failed += 1;
                    results.push(replace_result(
                        &path_text,
                        "failed",
                        None,
                        &format!("备份原文档失败：{error}"),
                    ));
                    continue;
                }
            }
        } else {
            None
        };
        match std::fs::write(&path, file.content.as_bytes()) {
            Ok(()) => {
                replaced += 1;
                results.push(replace_result(&path_text, "replaced", backup_path.as_deref(), ""));
            }
            Err(error) => {
                failed += 1;
                results.push(replace_result(
                    &path_text,
                    "failed",
                    backup_path.as_deref(),
                    &format!("写入原文档失败：{error}"),
                ));
            }
        }
    }
    Ok(serde_json::json!({
        "replaced": replaced,
        "failed": failed,
        "results": results,
    }))
}

fn create_markdown_backup(path: &Path) -> Result<PathBuf, String> {
    let base = PathBuf::from(format!("{}.bak", path.to_string_lossy()));
    if !base.exists() {
        std::fs::copy(path, &base).map_err(|error| error.to_string())?;
        return Ok(base);
    }
    for index in 1..=99 {
        let candidate = PathBuf::from(format!("{}.bak.{index}", path.to_string_lossy()));
        if !candidate.exists() {
            std::fs::copy(path, &candidate).map_err(|error| error.to_string())?;
            return Ok(candidate);
        }
    }
    Err("备份文件数量已达上限".to_string())
}

fn replace_result(
    path: &str,
    status: &str,
    backup_path: Option<&Path>,
    error: &str,
) -> serde_json::Value {
    serde_json::json!({
        "path": path,
        "status": status,
        "backupPath": backup_path.map(|value| value.to_string_lossy().to_string()).unwrap_or_default(),
        "error": error,
    })
}

#[cfg(test)]
mod tests {
    use super::{
        is_image_file, is_markdown_file, replace_markdown_documents, scan_markdown_directory,
        ReplaceMarkdownFile,
    };
    use std::path::{Path, PathBuf};

    fn temp_test_dir(name: &str) -> PathBuf {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system time")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "picsw-{name}-{}-{stamp}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    #[test]
    fn recognizes_common_image_extensions_case_insensitive() {
        assert!(is_image_file(Path::new("a.png")));
        assert!(is_image_file(Path::new("a.JPEG")));
        assert!(is_image_file(Path::new("a.webp")));
        assert!(!is_image_file(Path::new("a.txt")));
        assert!(!is_image_file(Path::new("noext")));
    }

    #[test]
    fn recognizes_markdown_extensions_case_insensitive() {
        assert!(is_markdown_file(Path::new("a.md")));
        assert!(is_markdown_file(Path::new("a.MD")));
        assert!(!is_markdown_file(Path::new("a.markdown")));
        assert!(!is_markdown_file(Path::new("a.txt")));
    }

    #[test]
    fn scans_markdown_directory_with_optional_recursion() {
        let root = temp_test_dir("md-scan");
        let sub = root.join("sub");
        let hidden = root.join(".hidden");
        let build = root.join("node_modules");
        std::fs::create_dir_all(&sub).expect("create sub dir");
        std::fs::create_dir_all(&hidden).expect("create hidden dir");
        std::fs::create_dir_all(&build).expect("create build dir");
        std::fs::write(root.join("a.md"), "# a").expect("write a");
        std::fs::write(sub.join("b.MD"), "# b").expect("write b");
        std::fs::write(hidden.join("c.md"), "# c").expect("write c");
        std::fs::write(build.join("d.md"), "# d").expect("write d");
        std::fs::write(root.join("note.txt"), "not markdown").expect("write txt");

        let flat = scan_markdown_directory(root.to_string_lossy().to_string(), false)
            .expect("scan flat");
        let flat_docs = flat["documents"].as_array().expect("flat documents");
        assert_eq!(flat_docs.len(), 1);
        assert_eq!(flat_docs[0]["filename"], "a.md");

        let recursive = scan_markdown_directory(root.to_string_lossy().to_string(), true)
            .expect("scan recursive");
        let recursive_docs = recursive["documents"].as_array().expect("recursive documents");
        assert_eq!(recursive_docs.len(), 2);
        let relative_paths: Vec<&str> = recursive_docs
            .iter()
            .map(|document| document["relativePath"].as_str().expect("relative path"))
            .collect();
        assert_eq!(relative_paths, vec!["a.md", "sub/b.MD"]);

        std::fs::remove_dir_all(&root).expect("cleanup");
    }

    #[test]
    fn replaces_markdown_documents_with_optional_backup() {
        let root = temp_test_dir("md-replace");
        let target = root.join("a.md");
        std::fs::write(&target, "old").expect("write target");

        let with_backup = replace_markdown_documents(
            vec![ReplaceMarkdownFile {
                path: target.to_string_lossy().to_string(),
                content: "new".to_string(),
            }],
            true,
        )
        .expect("replace with backup");
        assert_eq!(with_backup["replaced"], 1);
        assert_eq!(std::fs::read_to_string(&target).expect("read target"), "new");
        let backup = PathBuf::from(format!("{}.bak", target.to_string_lossy()));
        assert_eq!(std::fs::read_to_string(&backup).expect("read backup"), "old");

        let without_backup = replace_markdown_documents(
            vec![ReplaceMarkdownFile {
                path: target.to_string_lossy().to_string(),
                content: "newer".to_string(),
            }],
            false,
        )
        .expect("replace without backup");
        assert_eq!(without_backup["replaced"], 1);
        assert_eq!(
            std::fs::read_to_string(&target).expect("read target"),
            "newer"
        );

        let invalid = replace_markdown_documents(
            vec![ReplaceMarkdownFile {
                path: "relative.md".to_string(),
                content: "x".to_string(),
            }],
            false,
        )
        .expect("replace invalid");
        assert_eq!(invalid["failed"], 1);
        assert_eq!(invalid["results"][0]["status"], "failed");

        std::fs::remove_dir_all(&root).expect("cleanup");
    }
}
