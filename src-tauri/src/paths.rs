//! 运行目录解析。
//!
//! Windows 采用便携布局：数据库与凭据放在可执行文件旁的 `data`，WebView2 用户数据
//! 放在 `webview`；启动时自动把旧版 `%APPDATA%` / `%LOCALAPPDATA%` 数据迁移过来。
//! 其他平台沿用系统标准目录。

use std::path::PathBuf;

#[cfg(target_os = "windows")]
use std::path::Path;

use tauri::AppHandle;
use tauri::Manager;

/// Windows 可执行文件所在目录
#[cfg(target_os = "windows")]
fn exe_dir() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| format!("定位程序目录失败: {e}"))?;
    exe.parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| "定位程序目录失败: 可执行文件没有上级目录".to_string())
}

/// 数据目录：数据库与本地任务临时文件
pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "windows")]
    {
        let _ = app;
        exe_dir().map(|dir| dir.join("data"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        app.path()
            .app_data_dir()
            .map_err(|e| format!("获取数据目录失败: {e}"))
    }
}

/// 配置目录：凭据回退文件与 GitHub `.env`（Windows 与数据目录合一）
pub fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "windows")]
    {
        data_dir(app).map_err(|e| format!("获取配置目录失败: {e}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        app.path()
            .app_config_dir()
            .map_err(|e| format!("获取配置目录失败: {e}"))
    }
}

/// WebView2 用户数据目录
#[cfg(target_os = "windows")]
pub fn webview_dir() -> Result<PathBuf, String> {
    exe_dir().map(|dir| dir.join("webview"))
}

/// 启动时把旧版目录迁移到便携布局（仅发布构建，避免开发环境搬走本机数据），失败时保留旧目录供下次重试
#[cfg(target_os = "windows")]
pub fn migrate_legacy_layout(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    if let Ok(legacy) = app.path().app_data_dir() {
        if let Ok(target) = data_dir(app) {
            if let Err(error) = migrate_tree(&legacy, &target, "legacy-migrated") {
                eprintln!("迁移旧版数据目录失败（{}）: {error}", legacy.display());
            }
        }
    }
    migrate_legacy_webview(app);
}

/// 旧版 WebView2 数据目录为 `%LOCALAPPDATA%/<identifier>/EBWebView`
#[cfg(target_os = "windows")]
fn migrate_legacy_webview(app: &AppHandle) {
    let Some(local_appdata) = std::env::var_os("LOCALAPPDATA") else {
        return;
    };
    let legacy_root = PathBuf::from(local_appdata).join(&app.config().identifier);
    let legacy = legacy_root.join("EBWebView");
    if !legacy.is_dir() {
        return;
    }
    let Ok(target_root) = webview_dir() else {
        return;
    };
    if target_root.exists() && !is_empty_dir(&target_root) {
        return;
    }
    if let Err(error) = move_entry(&legacy, &target_root.join("EBWebView")) {
        eprintln!("迁移旧版 WebView 数据失败（{}）: {error}", legacy.display());
        return;
    }
    if let Err(error) = std::fs::remove_dir(&legacy_root) {
        if error.kind() != std::io::ErrorKind::NotFound {
            eprintln!(
                "删除旧版 WebView 目录失败（{}）: {error}",
                legacy_root.display()
            );
        }
    }
}

/// 把旧目录顶层条目移入新目录，同名条目改存到冲突子目录，全部成功后删除旧目录
#[cfg(target_os = "windows")]
fn migrate_tree(legacy: &Path, target: &Path, conflicts: &str) -> Result<(), String> {
    if !legacy.is_dir() {
        return Ok(());
    }
    let entries = std::fs::read_dir(legacy)
        .map_err(|e| format!("读取旧目录失败: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("读取旧目录失败: {e}"))?;
    if entries.is_empty() {
        return std::fs::remove_dir_all(legacy).map_err(|e| format!("删除旧目录失败: {e}"));
    }
    std::fs::create_dir_all(target).map_err(|e| format!("创建数据目录失败: {e}"))?;
    for entry in entries {
        let name = entry.file_name();
        let destination = if target.join(&name).exists() {
            target.join(conflicts).join(&name)
        } else {
            target.join(&name)
        };
        move_entry(&entry.path(), &destination)
            .map_err(|e| format!("迁移 {} 失败: {e}", name.to_string_lossy()))?;
    }
    std::fs::remove_dir_all(legacy).map_err(|e| format!("删除旧目录失败: {e}"))
}

/// 移动文件或目录，跨卷时退回复制后删除
#[cfg(target_os = "windows")]
fn move_entry(source: &Path, destination: &Path) -> Result<(), String> {
    if let Some(parent) = destination.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("创建目标目录失败: {e}"))?;
    }
    if std::fs::rename(source, destination).is_ok() {
        return Ok(());
    }
    if source.is_dir() {
        copy_dir(source, destination)?;
        std::fs::remove_dir_all(source).map_err(|e| format!("删除旧目录失败: {e}"))
    } else {
        std::fs::copy(source, destination).map_err(|e| format!("复制旧文件失败: {e}"))?;
        std::fs::remove_file(source).map_err(|e| format!("删除旧文件失败: {e}"))
    }
}

#[cfg(target_os = "windows")]
fn copy_dir(source: &Path, destination: &Path) -> Result<(), String> {
    std::fs::create_dir_all(destination).map_err(|e| format!("创建目标目录失败: {e}"))?;
    for entry in std::fs::read_dir(source).map_err(|e| format!("读取旧目录失败: {e}"))? {
        let entry = entry.map_err(|e| format!("读取旧目录失败: {e}"))?;
        let path = entry.path();
        let child = destination.join(entry.file_name());
        if path.is_dir() {
            copy_dir(&path, &child)?;
        } else {
            std::fs::copy(&path, &child).map_err(|e| format!("复制旧文件失败: {e}"))?;
        }
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn is_empty_dir(path: &Path) -> bool {
    std::fs::read_dir(path)
        .map(|mut entries| entries.next().is_none())
        .unwrap_or(false)
}
