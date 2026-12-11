use std::path::PathBuf;

fn ensure_builtin_plugins_folder() {
    let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".to_string());
    let plugins_dir = PathBuf::from(manifest_dir).join("../dist/plugins");
    let _ = std::fs::create_dir_all(&plugins_dir);

    let index = plugins_dir.join("index.json");
    if !index.exists() {
        let _ = std::fs::write(&index, "{ \"plugins\": [] }\n");
    }
}

fn main() {
    ensure_builtin_plugins_folder();
    tauri_build::build()
}
