use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};
use tauri_plugin_fs::FsExt;

pub const INVALID: &str = "DIRECTORY_INVALID";

#[derive(Serialize, Deserialize)]
struct Approval {
    path: PathBuf,
}

pub fn validate_directory(path: &str) -> Result<PathBuf, &'static str> {
    let path = PathBuf::from(path.trim());
    if !path.is_absolute() || path.parent().is_none() {
        return Err(INVALID);
    }
    if path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err(INVALID);
    }
    Ok(path)
}

pub fn approval_dir(config_dir: &Path) -> Option<PathBuf> {
    let name = config_dir.file_name()?.to_str()?;
    Some(config_dir.with_file_name(format!("{name}.trusted")))
}

pub fn read_approval(dir: &Path, file: &str) -> Option<PathBuf> {
    let text = std::fs::read_to_string(dir.join(file)).ok()?;
    serde_json::from_str::<Approval>(&text).ok().map(|a| a.path)
}

#[cfg_attr(mobile, allow(dead_code))]
pub fn write_approval(dir: &Path, file: &str, path: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let approval = Approval {
        path: path.to_path_buf(),
    };
    let text = serde_json::to_string(&approval).map_err(std::io::Error::other)?;
    std::fs::write(dir.join(file), text)
}

pub fn clear_approval(dir: &Path, file: &str) -> std::io::Result<()> {
    match std::fs::remove_file(dir.join(file)) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

pub fn scope_paths(path: &Path) -> Vec<PathBuf> {
    let real = std::fs::canonicalize(path).ok().or_else(|| {
        let parent = std::fs::canonicalize(path.parent()?).ok()?;
        Some(parent.join(path.file_name()?))
    });
    let mut paths = vec![path.to_path_buf()];
    if let Some(real) = real.filter(|real| real != path) {
        paths.push(real);
    }
    paths
}

pub fn forbid_directory<R: Runtime>(app: &AppHandle<R>, path: &Path) -> Result<(), String> {
    let scope = app.fs_scope();
    for path in scope_paths(path) {
        scope
            .forbid_directory(&path, true)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
