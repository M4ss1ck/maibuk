use std::io::Read;
use std::path::{Component, Path, PathBuf};

use tauri::{AppHandle, Manager, Runtime};

use crate::plugins::{archive, hash, PluginFile};
use crate::trusted;

pub const PLUGIN_APPROVAL_FILE: &str = "plugin-directory.json";
pub const INVALID: &str = "PLUGIN_DIRECTORY_INVALID";

#[derive(Debug, PartialEq, Eq)]
pub enum ReadError {
    InvalidName(String),
    Symlink(String),
    NotRegular(String),
    FileTooLarge(String),
    FolderTooLarge,
    Io(String),
}

impl std::fmt::Display for ReadError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ReadError::InvalidName(path) => write!(formatter, "PLUGIN_FOLDER_INVALID_NAME: {path}"),
            ReadError::Symlink(path) => write!(formatter, "PLUGIN_FOLDER_SYMLINK: {path}"),
            ReadError::NotRegular(path) => write!(formatter, "PLUGIN_FOLDER_NOT_REGULAR: {path}"),
            ReadError::FileTooLarge(path) => {
                write!(formatter, "PLUGIN_FOLDER_FILE_TOO_LARGE: {path}")
            }
            ReadError::FolderTooLarge => write!(formatter, "PLUGIN_FOLDER_TOO_LARGE"),
            ReadError::Io(error) => write!(formatter, "PLUGIN_FOLDER_IO: {error}"),
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub struct ReadFolder {
    pub name: String,
    pub hash: Option<String>,
    pub files: Vec<PluginFile>,
}

pub fn validate_directory(path: &str) -> Result<PathBuf, &'static str> {
    trusted::validate_directory(path).map_err(|_| INVALID)
}

fn overlaps(path: &Path, folder: &Path, fold_case: bool) -> bool {
    let components = |path: &Path| -> Vec<String> {
        path.components()
            .map(|component| {
                let text = component.as_os_str().to_string_lossy();
                if fold_case {
                    text.to_lowercase()
                } else {
                    text.into_owned()
                }
            })
            .collect()
    };
    let path = components(path);
    let folder = components(folder);
    path.starts_with(&folder) || folder.starts_with(&path)
}

fn app_folders<R: Runtime>(app: &AppHandle<R>) -> Vec<PathBuf> {
    [
        app.path().app_config_dir(),
        app.path().app_data_dir(),
        app.path().app_local_data_dir(),
        app.path().app_cache_dir(),
        app.path().app_log_dir(),
    ]
    .into_iter()
    .flatten()
    .collect()
}

pub fn validate_custom_directory<R: Runtime>(
    app: &AppHandle<R>,
    path: &Path,
) -> Result<(), &'static str> {
    let fold_case = cfg!(any(target_os = "windows", target_os = "macos"));
    if app_folders(app)
        .iter()
        .any(|folder| overlaps(path, folder, fold_case))
    {
        Err(INVALID)
    } else {
        Ok(())
    }
}

#[cfg(desktop)]
pub fn desktop_directory(documents: &Path, product_name: &str) -> PathBuf {
    documents.join(product_name).join("Plugins")
}

#[cfg(mobile)]
pub fn android_directory(data: &Path) -> PathBuf {
    data.join("plugins")
}

#[cfg(desktop)]
pub fn default_plugin_directory<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let documents = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir().map(|home| home.join("Documents")))
        .map_err(|e| e.to_string())?;
    let product_name = app.config().product_name.as_deref().unwrap_or("Maibuk");
    Ok(desktop_directory(&documents, product_name))
}

#[cfg(mobile)]
pub fn default_plugin_directory<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(android_directory(&data))
}

fn app_approval_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let config_dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    trusted::approval_dir(&config_dir).ok_or_else(|| "app config directory has no name".into())
}

pub fn approved_directory<R: Runtime>(app: &AppHandle<R>) -> Result<Option<PathBuf>, String> {
    Ok(trusted::read_approval(
        &app_approval_dir(app)?,
        PLUGIN_APPROVAL_FILE,
    ))
}

fn resolve_directory<R: Runtime>(
    app: &AppHandle<R>,
    approved: Option<PathBuf>,
) -> Result<PathBuf, String> {
    match approved.filter(|path| validate_custom_directory(app, path).is_ok()) {
        Some(approved) => Ok(approved),
        None => default_plugin_directory(app),
    }
}

pub fn plugin_directory<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    resolve_directory(app, approved_directory(app)?)
}

#[cfg_attr(mobile, allow(dead_code))]
pub fn approve<R: Runtime>(app: &AppHandle<R>, path: &Path) -> Result<(), String> {
    trusted::write_approval(&app_approval_dir(app)?, PLUGIN_APPROVAL_FILE, path)
        .map_err(|e| e.to_string())?;
    trusted::forbid_directory(app, path)
}

pub fn forget<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    trusted::clear_approval(&app_approval_dir(app)?, PLUGIN_APPROVAL_FILE)
        .map_err(|e| e.to_string())
}

pub fn ensure<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let directory = plugin_directory(app)?;
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    Ok(directory)
}

pub fn protect<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    trusted::forbid_directory(app, &default_plugin_directory(app)?)?;
    if let Some(approved) = approved_directory(app)? {
        if validate_custom_directory(app, &approved).is_ok() {
            trusted::forbid_directory(app, &approved)?;
        }
    }
    Ok(())
}

#[cfg_attr(mobile, allow(dead_code))]
pub fn confirmation_text(locale: &str, path: &Path) -> [String; 4] {
    let path = path.display();
    if locale.starts_with("es") {
        [
            "¿Usar esta carpeta para los Plugins?".into(),
            format!(
                "Maibuk cargará Plugins desde:\n\n{path}\n\n\
                 Solo Maibuk leerá esa carpeta; los Plugins que contenga podrán \
                 ejecutarse cuando los apruebes."
            ),
            "Usar carpeta".into(),
            "Cancelar".into(),
        ]
    } else {
        [
            "Use this folder for Plugins?".into(),
            format!(
                "Maibuk will load Plugins from:\n\n{path}\n\n\
                 Only Maibuk reads that folder; the Plugins it holds can run once \
                 you approve them."
            ),
            "Use folder".into(),
            "Cancel".into(),
        ]
    }
}

pub fn is_safe_folder_name(name: &str) -> bool {
    !name.starts_with('.')
        && !name.is_empty()
        && !name.contains(['/', '\\', ':', '\0'])
        && Path::new(name)
            .components()
            .all(|component| matches!(component, Component::Normal(_)))
        && !archive::is_os_litter(Path::new(name))
}

pub fn list_folders(root: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(root) else {
        return Vec::new();
    };
    let mut names: Vec<String> = Vec::new();
    for entry in entries.flatten() {
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if !file_type.is_dir() || file_type.is_symlink() {
            continue;
        }
        if entry.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        if archive::is_os_litter(Path::new(&entry.file_name())) {
            continue;
        }
        if let Some(name) = entry.file_name().to_str() {
            names.push(name.to_string());
        }
    }
    names.sort();
    names
}

fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

pub fn read_files(root: &Path) -> Result<Vec<PluginFile>, ReadError> {
    read_files_with(root, &archive::Limits::default())
}

fn read_files_with(root: &Path, limits: &archive::Limits) -> Result<Vec<PluginFile>, ReadError> {
    let mut files = Vec::new();
    let mut total = 0u64;
    walk(root, root, &mut files, &mut total, limits)?;
    files.sort_by(|a, b| a.path.as_bytes().cmp(b.path.as_bytes()));
    Ok(files)
}

fn walk(
    root: &Path,
    directory: &Path,
    files: &mut Vec<PluginFile>,
    total: &mut u64,
    limits: &archive::Limits,
) -> Result<(), ReadError> {
    let entries = std::fs::read_dir(directory).map_err(|e| ReadError::Io(e.to_string()))?;
    for entry in entries {
        let entry = entry.map_err(|e| ReadError::Io(e.to_string()))?;
        let path = entry.path();
        if archive::is_os_litter(Path::new(&entry.file_name())) {
            continue;
        }
        let file_type = entry
            .file_type()
            .map_err(|e| ReadError::Io(e.to_string()))?;
        if file_type.is_symlink() {
            return Err(ReadError::Symlink(relative(root, &path)));
        }
        if file_type.is_dir() {
            walk(root, &path, files, total, limits)?;
            continue;
        }
        if !file_type.is_file() {
            return Err(ReadError::NotRegular(relative(root, &path)));
        }
        let mut bytes = Vec::new();
        std::fs::File::open(&path)
            .map_err(|e| ReadError::Io(e.to_string()))?
            .take(limits.max_file_bytes + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| ReadError::Io(e.to_string()))?;
        if bytes.len() as u64 > limits.max_file_bytes {
            return Err(ReadError::FileTooLarge(relative(root, &path)));
        }
        *total += bytes.len() as u64;
        if *total > limits.max_total_bytes {
            return Err(ReadError::FolderTooLarge);
        }
        files.push(PluginFile {
            path: relative(root, &path),
            bytes,
        });
    }
    Ok(())
}

pub fn read_folder(root: &Path, name: &str) -> Result<Option<ReadFolder>, ReadError> {
    if !is_safe_folder_name(name) {
        return Err(ReadError::InvalidName(name.to_string()));
    }
    let folder = root.join(name);
    let metadata = match std::fs::symlink_metadata(&folder) {
        Ok(metadata) => metadata,
        Err(_) => return Ok(None),
    };
    if metadata.file_type().is_symlink() {
        return Err(ReadError::Symlink(folder.to_string_lossy().into_owned()));
    }
    if !metadata.is_dir() {
        return Ok(None);
    }
    if let (Ok(canonical_root), Ok(canonical)) =
        (std::fs::canonicalize(root), std::fs::canonicalize(&folder))
    {
        if !canonical.starts_with(&canonical_root) {
            return Err(ReadError::Symlink(folder.to_string_lossy().into_owned()));
        }
    }
    let files = read_files(&folder)?;
    let hash = hash::hash1(&files).ok();
    Ok(Some(ReadFolder {
        name: name.to_string(),
        hash,
        files,
    }))
}

pub fn remove_folder(root: &Path, name: &str) -> Result<bool, ReadError> {
    if !is_safe_folder_name(name) {
        return Err(ReadError::InvalidName(name.to_string()));
    }
    let folder = root.join(name);
    let metadata = match std::fs::symlink_metadata(&folder) {
        Ok(metadata) => metadata,
        Err(_) => return Ok(false),
    };
    if metadata.file_type().is_symlink() {
        return Err(ReadError::Symlink(folder.to_string_lossy().into_owned()));
    }
    if !metadata.is_dir() {
        return Ok(false);
    }
    if let (Ok(canonical_root), Ok(canonical)) =
        (std::fs::canonicalize(root), std::fs::canonicalize(&folder))
    {
        if !canonical.starts_with(&canonical_root) {
            return Err(ReadError::Symlink(folder.to_string_lossy().into_owned()));
        }
    }
    std::fs::remove_dir_all(&folder).map_err(|e| ReadError::Io(e.to_string()))?;
    Ok(true)
}

#[cfg_attr(mobile, allow(dead_code))]
pub fn copy_folder(source: &Path, destination: &Path) -> Result<(), ReadError> {
    let files = read_files(source)?;
    std::fs::create_dir_all(destination).map_err(|e| ReadError::Io(e.to_string()))?;
    for file in files {
        let target = destination.join(&file.path);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(|e| ReadError::Io(e.to_string()))?;
        }
        std::fs::write(&target, file.bytes).map_err(|e| ReadError::Io(e.to_string()))?;
    }
    Ok(())
}

pub fn replace_directory(staging: &Path, target: &Path) -> std::io::Result<()> {
    if !target.exists() {
        return std::fs::rename(staging, target);
    }
    let name = target
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| "plugin".into());
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let previous = target.with_file_name(format!(".{name}.replaced-{nanos}"));
    std::fs::rename(target, &previous)?;
    match std::fs::rename(staging, target) {
        Ok(()) => {
            let _ = std::fs::remove_dir_all(&previous);
            Ok(())
        }
        Err(error) => {
            let _ = std::fs::rename(&previous, target);
            Err(error)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "maibuk-plugin-directory-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn plugin_folder(root: &Path, name: &str, files: &[(&str, &str)]) -> PathBuf {
        let folder = root.join(name);
        std::fs::create_dir_all(&folder).unwrap();
        for (path, contents) in files {
            let target = folder.join(path);
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent).unwrap();
            }
            std::fs::write(target, contents).unwrap();
        }
        folder
    }

    #[test]
    fn lists_plugin_folders_sorted_and_ignores_files_litter_and_symlinks() {
        let dir = temp_dir("list");
        plugin_folder(&dir, "zeta", &[("manifest.json", "{}")]);
        plugin_folder(&dir, "alpha", &[("manifest.json", "{}")]);
        std::fs::write(dir.join("loose.txt"), "not a Plugin").unwrap();
        std::fs::write(dir.join(".DS_Store"), "litter").unwrap();
        std::fs::create_dir_all(dir.join(".DS_Store")).ok();
        #[cfg(unix)]
        std::os::unix::fs::symlink(dir.join("alpha"), dir.join("linked")).unwrap();

        assert_eq!(
            list_folders(&dir),
            vec!["alpha".to_string(), "zeta".to_string()]
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn lists_nothing_when_the_directory_does_not_exist() {
        let dir = temp_dir("missing");
        assert_eq!(list_folders(&dir.join("absent")), Vec::<String>::new());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn does_not_list_dot_prefixed_internal_folders() {
        let dir = temp_dir("reserved-list");
        plugin_folder(&dir, "tracer", &[("manifest.json", "{}")]);
        plugin_folder(&dir, ".x.replaced-1", &[("index.js", "old")]);

        assert_eq!(list_folders(&dir), vec!["tracer".to_string()]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_to_read_dot_prefixed_internal_folders() {
        let dir = temp_dir("reserved-read");
        plugin_folder(&dir, ".x.replaced-1", &[("index.js", "old")]);

        let error = read_folder(&dir, ".x.replaced-1").unwrap_err();

        assert!(matches!(error, ReadError::InvalidName(_)), "{error:?}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn reads_a_folder_with_posix_paths_skipping_litter_and_hashes_it() {
        let dir = temp_dir("read");
        plugin_folder(
            &dir,
            "tracer",
            &[
                ("manifest.json", r#"{"id":"tracer"}"#),
                ("lib/util.js", "export {}"),
                (".DS_Store", "junk"),
            ],
        );

        let folder = read_folder(&dir, "tracer").unwrap().unwrap();

        assert_eq!(folder.name, "tracer");
        assert_eq!(
            folder
                .files
                .iter()
                .map(|file| file.path.as_str())
                .collect::<Vec<_>>(),
            vec!["lib/util.js", "manifest.json"]
        );
        assert_eq!(
            folder.hash,
            hash::hash1(&folder.files).ok(),
            "the returned hash is over exactly the returned bytes"
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn returns_none_for_a_missing_folder_or_a_loose_file() {
        let dir = temp_dir("none");
        std::fs::write(dir.join("loose.txt"), "x").unwrap();

        assert_eq!(read_folder(&dir, "absent").unwrap(), None);
        assert_eq!(read_folder(&dir, "loose.txt").unwrap(), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_names_that_are_not_a_single_safe_folder_name() {
        let dir = temp_dir("names");
        for name in ["", "..", ".", "a/b", "a\\b", "a:b", "nested/../../etc"] {
            let error = read_folder(&dir, name).unwrap_err();
            assert!(
                matches!(error, ReadError::InvalidName(_)),
                "{name:?}: {error:?}"
            );
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_a_symlinked_folder_or_a_symlink_inside_one() {
        let dir = temp_dir("symlinks");
        plugin_folder(&dir, "real", &[("manifest.json", "{}")]);
        std::fs::create_dir_all(dir.join("outside")).unwrap();
        std::fs::write(dir.join("outside/secret.txt"), "secret").unwrap();
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(dir.join("real"), dir.join("linked")).unwrap();
            std::os::unix::fs::symlink(dir.join("outside/secret.txt"), dir.join("real/leak.txt"))
                .unwrap();
        }

        #[cfg(unix)]
        {
            assert!(matches!(
                read_folder(&dir, "linked").unwrap_err(),
                ReadError::Symlink(_)
            ));
            assert!(matches!(
                read_folder(&dir, "real").unwrap_err(),
                ReadError::Symlink(_)
            ));
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn leaves_the_hash_unset_for_a_folder_the_go_scheme_cannot_represent() {
        let dir = temp_dir("newline");
        plugin_folder(&dir, "tracer", &[("manifest.json", "{}")]);
        std::fs::create_dir_all(dir.join("tracer/data")).unwrap();
        std::fs::write(dir.join("tracer/data/a\nb.txt"), "contents").unwrap();

        let folder = read_folder(&dir, "tracer").unwrap().unwrap();

        assert_eq!(folder.hash, None);
        assert_eq!(folder.files.len(), 2);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_a_file_over_the_reader_size_limit() {
        let dir = temp_dir("read-size");
        plugin_folder(
            &dir,
            "tracer",
            &[("manifest.json", "{}"), ("asset.bin", "12345")],
        );
        let limits = archive::Limits {
            max_entries: 8,
            max_file_bytes: 4,
            max_total_bytes: 64,
        };

        let error = read_files_with(&dir.join("tracer"), &limits).unwrap_err();

        assert!(matches!(error, ReadError::FileTooLarge(_)), "{error:?}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn reads_a_file_exactly_at_the_reader_size_limit() {
        let dir = temp_dir("read-size-exact");
        plugin_folder(&dir, "tracer", &[("asset.bin", "1234")]);
        let limits = archive::Limits {
            max_entries: 8,
            max_file_bytes: 4,
            max_total_bytes: 64,
        };

        let files = read_files_with(&dir.join("tracer"), &limits).unwrap();

        assert_eq!(files.len(), 1);
        assert_eq!(files[0].path, "asset.bin");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_a_folder_over_the_reader_total_size_limit() {
        let dir = temp_dir("read-total");
        plugin_folder(&dir, "tracer", &[("a.bin", "1234"), ("b.bin", "5678")]);
        let limits = archive::Limits {
            max_entries: 8,
            max_file_bytes: 8,
            max_total_bytes: 4,
        };

        let error = read_files_with(&dir.join("tracer"), &limits).unwrap_err();

        assert_eq!(error, ReadError::FolderTooLarge);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_non_regular_file() {
        let dir = temp_dir("read-socket");
        plugin_folder(&dir, "tracer", &[("manifest.json", "{}")]);
        let _socket = std::os::unix::net::UnixListener::bind(dir.join("tracer/pipe")).unwrap();

        let error = read_folder(&dir, "tracer").unwrap_err();

        assert!(matches!(error, ReadError::NotRegular(_)), "{error:?}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn copies_a_folder_with_the_same_file_set() {
        let dir = temp_dir("copy");
        let source = plugin_folder(
            &dir,
            "tracer",
            &[
                ("manifest.json", r#"{"id":"tracer"}"#),
                ("lib/util.js", "export {}"),
                (".DS_Store", "junk"),
            ],
        );
        let destination = dir.join("staging");

        copy_folder(&source, &destination).unwrap();

        assert_eq!(
            read_files(&destination).unwrap(),
            read_files(&source).unwrap()
        );
        assert!(!destination.join(".DS_Store").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_to_copy_a_folder_with_a_symlink() {
        let dir = temp_dir("copy-symlink");
        let source = plugin_folder(&dir, "tracer", &[("manifest.json", "{}")]);
        #[cfg(unix)]
        {
            std::fs::write(dir.join("secret.txt"), "secret").unwrap();
            std::os::unix::fs::symlink(dir.join("secret.txt"), source.join("leak.txt")).unwrap();

            assert!(matches!(
                copy_folder(&source, &dir.join("staging")).unwrap_err(),
                ReadError::Symlink(_)
            ));
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn removes_a_plugin_folder_and_every_file_in_it() {
        let dir = temp_dir("remove");
        let folder = plugin_folder(
            &dir,
            "tracer",
            &[("manifest.json", "{}"), ("lib/util.js", "export {}")],
        );

        assert!(remove_folder(&dir, "tracer").unwrap());

        assert!(!folder.exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn removing_an_absent_folder_reports_false() {
        let dir = temp_dir("remove-absent");

        assert!(!remove_folder(&dir, "absent").unwrap());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_to_remove_names_that_are_not_a_single_safe_folder_name() {
        let dir = temp_dir("remove-names");
        plugin_folder(&dir, "tracer", &[("manifest.json", "{}")]);

        for name in ["../x", "a/b", "..", ""] {
            let error = remove_folder(&dir, name).unwrap_err();
            assert!(
                matches!(error, ReadError::InvalidName(_)),
                "{name:?}: {error:?}"
            );
        }
        assert!(dir.join("tracer").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn replaces_an_installed_folder_and_installs_a_missing_one() {
        let dir = temp_dir("replace");
        let target = plugin_folder(&dir, "tracer", &[("index.js", "old")]);
        let staging = plugin_folder(&dir, "staging", &[("index.js", "new")]);

        replace_directory(&staging, &target).unwrap();
        assert_eq!(
            std::fs::read_to_string(target.join("index.js")).unwrap(),
            "new"
        );
        assert!(!staging.exists());

        let fresh = plugin_folder(&dir, "fresh-staging", &[("index.js", "fresh")]);
        let fresh_target = dir.join("fresh");
        replace_directory(&fresh, &fresh_target).unwrap();
        assert_eq!(
            std::fs::read_to_string(fresh_target.join("index.js")).unwrap(),
            "fresh"
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn names_the_path_in_both_languages() {
        let path = Path::new("/home/a/Documents/Maibuk/Plugins");

        let [title, message, ok, _] = confirmation_text("en", path);
        assert_eq!(title, "Use this folder for Plugins?");
        assert!(message.contains("/home/a/Documents/Maibuk/Plugins"));
        assert_eq!(ok, "Use folder");

        let [title, message, ok, _] = confirmation_text("es-ES", path);
        assert_eq!(title, "¿Usar esta carpeta para los Plugins?");
        assert!(message.contains("/home/a/Documents/Maibuk/Plugins"));
        assert_eq!(ok, "Usar carpeta");
    }

    #[test]
    fn rejects_relative_home_root_and_parent_paths() {
        for path in ["", "plugins", "~/Plugins", "./plugins", "/", "/mnt/../etc"] {
            assert_eq!(validate_directory(path), Err(INVALID), "{path:?}");
        }
    }

    #[test]
    fn refuses_custom_directories_that_overlap_an_app_specific_folder() {
        let app = Path::new("/home/a/.config/maibuk");
        assert!(overlaps(app, app, false), "equal");
        assert!(overlaps(&app.join("plugins"), app, false), "inside");
        assert!(overlaps(Path::new("/home/a/.config"), app, false), "parent");
        assert!(!overlaps(
            Path::new("/home/a/.config/maibuk-other"),
            app,
            true
        ));
        let variant = Path::new("/HOME/A/.CONFIG/MAIBUK/Plugins");
        assert!(overlaps(variant, app, true));
        assert!(!overlaps(variant, app, false));
    }

    #[cfg(desktop)]
    #[test]
    fn refuses_a_custom_plugin_directory_inside_an_app_specific_folder() {
        let app = tauri::test::mock_builder()
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let handle = app.handle().clone();
        let data = handle.path().app_data_dir().unwrap();

        assert_eq!(
            validate_custom_directory(&handle, &data.join("plugins")),
            Err(INVALID),
            "a custom folder inside the app data folder is webview-writable"
        );
        assert!(
            validate_custom_directory(&handle, &default_plugin_directory(&handle).unwrap()).is_ok(),
            "the Documents default lives outside every app-specific folder"
        );
    }

    #[cfg(desktop)]
    #[test]
    fn an_approval_that_overlaps_an_app_folder_falls_back_to_the_default() {
        let app = tauri::test::mock_builder()
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let handle = app.handle().clone();
        let overlap = handle.path().app_data_dir().unwrap().join("plugins");
        let default = default_plugin_directory(&handle).unwrap();

        assert_eq!(
            resolve_directory(&handle, Some(overlap)).unwrap(),
            default,
            "an overlapping approval is ignored"
        );
        assert_eq!(
            resolve_directory(&handle, Some(default.clone())).unwrap(),
            default,
            "an approval outside the app folders is kept"
        );
        assert_eq!(
            resolve_directory(&handle, None).unwrap(),
            default,
            "no approval means the default"
        );
    }

    #[cfg(desktop)]
    #[test]
    fn the_desktop_default_lives_under_the_documents_folder() {
        assert_eq!(
            desktop_directory(Path::new("/home/a/Documents"), "Maibuk"),
            Path::new("/home/a/Documents/Maibuk/Plugins")
        );
        assert_eq!(
            desktop_directory(Path::new("/home/a/Documents"), "Maibuk Dev"),
            Path::new("/home/a/Documents/Maibuk Dev/Plugins")
        );
    }

    #[cfg(desktop)]
    #[test]
    fn the_webview_scope_cannot_read_or_write_the_plugin_directory() {
        use tauri_plugin_fs::FsExt;

        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_fs::init())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let handle = app.handle().clone();
        let scope = handle.fs_scope();
        for folder in [
            handle.path().app_config_dir(),
            handle.path().app_data_dir(),
            handle.path().app_local_data_dir(),
            handle.path().app_cache_dir(),
            handle.path().app_log_dir(),
        ]
        .into_iter()
        .flatten()
        {
            scope.allow_directory(&folder, true).unwrap();
        }

        protect(&handle).unwrap();
        let plugins = plugin_directory(&handle).unwrap();

        for folder in [
            handle.path().app_config_dir(),
            handle.path().app_data_dir(),
            handle.path().app_local_data_dir(),
            handle.path().app_cache_dir(),
            handle.path().app_log_dir(),
        ]
        .into_iter()
        .flatten()
        {
            assert!(
                !plugins.starts_with(&folder),
                "the Plugin Directory must stay outside {folder:?}"
            );
        }
        assert!(!scope.is_allowed(plugins.join("manifest.json")));
        assert!(scope.is_forbidden(plugins.join("manifest.json")));
        assert!(!scope.is_allowed(plugins.join("MANIFEST.JSON")));
        let case_variant = plugins
            .parent()
            .unwrap()
            .join("PLUGINS")
            .join("manifest.json");
        assert!(!scope.is_allowed(&case_variant));
    }

    #[cfg(unix)]
    #[test]
    fn a_symlinked_custom_plugin_directory_is_forbidden_under_both_paths() {
        use tauri_plugin_fs::FsExt;

        let dir = temp_dir("forbid");
        let real = dir.join("real");
        std::fs::create_dir_all(&real).unwrap();
        let link = dir.join("link");
        std::os::unix::fs::symlink(&real, &link).unwrap();
        let real = std::fs::canonicalize(&real).unwrap();

        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_fs::init())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let handle = app.handle().clone();
        let scope = handle.fs_scope();
        scope.allow_directory(&dir, true).unwrap();

        trusted::forbid_directory(&handle, &link).unwrap();

        assert!(scope.is_forbidden(link.join("manifest.json")));
        assert!(scope.is_forbidden(real.join("manifest.json")));
        assert!(!scope.is_allowed(link.join("manifest.json")));
        assert!(!scope.is_allowed(real.join("manifest.json")));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_recursive_grant_does_not_beat_a_forbid_on_a_nested_plugin_directory() {
        use tauri_plugin_fs::FsExt;

        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_fs::init())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let handle = app.handle().clone();
        let app_data = handle.path().app_data_dir().unwrap();
        let plugins = app_data.join("plugins");
        let scope = handle.fs_scope();
        scope.allow_directory(&app_data, true).unwrap();

        trusted::forbid_directory(&handle, &plugins).unwrap();

        assert!(!scope.is_allowed(plugins.join("manifest.json")));
        assert!(scope.is_forbidden(plugins.join("manifest.json")));
        assert!(scope.is_allowed(app_data.join("library.sqlite")));
    }
}
