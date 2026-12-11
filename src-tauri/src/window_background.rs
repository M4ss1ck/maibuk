use std::{ffi::OsString, path::Path};

use tauri::window::Color;

const FILE_NAME: &str = "window-background";

const LIGHT: Color = Color(250, 250, 249, 255);
const DARK: Color = Color(28, 25, 23, 255);

pub const INVALID: &str = "WINDOW_BACKGROUND_INVALID";

pub fn parse_hex(s: &str) -> Option<Color> {
    let digits = s.trim().strip_prefix('#')?;
    if digits.len() != 6 || !digits.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let channel = |start: usize| u8::from_str_radix(&digits[start..start + 2], 16).ok();
    Some(Color(channel(0)?, channel(2)?, channel(4)?, 255))
}

pub fn read_background(dir: &Path) -> Option<Color> {
    let text = std::fs::read_to_string(dir.join(FILE_NAME)).ok()?;
    parse_hex(&text)
}

pub fn default_background(dark: bool) -> Color {
    if dark {
        DARK
    } else {
        LIGHT
    }
}

fn write_background(dir: &Path, color: Color) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    let text = format!("#{:02x}{:02x}{:02x}", color.0, color.1, color.2);
    let temp = dir.join(format!("{FILE_NAME}.tmp"));
    std::fs::write(&temp, text).map_err(|error| error.to_string())?;
    std::fs::rename(&temp, dir.join(FILE_NAME)).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn set_window_background(app: tauri::AppHandle, color: String) -> Result<(), String> {
    use tauri::Manager;

    let parsed = parse_hex(&color).ok_or_else(|| INVALID.to_string())?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    write_background(&dir, parsed)?;

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_background_color(Some(parsed));
    }
    Ok(())
}

pub const REVEAL_FALLBACK: std::time::Duration = std::time::Duration::from_secs(3);

pub const MINIMIZED_ARG: &str = "--minimized";

pub fn shown_args(args: Vec<OsString>) -> Vec<OsString> {
    args.into_iter()
        .filter(|arg| arg != MINIMIZED_ARG)
        .collect()
}

static REVEALED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn reveal_main_window(app: &tauri::AppHandle) {
    use tauri::Manager;

    let minimized = std::env::args().any(|arg| arg == MINIMIZED_ARG);
    reveal_once(&REVEALED, minimized, || {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.show();
        }
    });
}

fn reveal_once(revealed: &std::sync::atomic::AtomicBool, minimized: bool, show: impl FnOnce()) {
    if revealed.swap(true, std::sync::atomic::Ordering::SeqCst) || minimized {
        return;
    }
    show();
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    #[test]
    fn reveal_shows_once_whichever_of_page_load_and_fallback_comes_first() {
        let revealed = std::sync::atomic::AtomicBool::new(false);
        let mut shows = 0;
        reveal_once(&revealed, false, || shows += 1);
        reveal_once(&revealed, false, || shows += 1);
        assert_eq!(shows, 1);
    }

    #[test]
    fn reveal_never_shows_a_minimized_launch() {
        let revealed = std::sync::atomic::AtomicBool::new(false);
        let mut shows = 0;
        reveal_once(&revealed, true, || shows += 1);
        reveal_once(&revealed, true, || shows += 1);
        assert_eq!(shows, 0);
    }

    #[test]
    fn a_restart_of_an_autostart_launch_comes_back_shown() {
        let args = ["/usr/bin/maibuk", MINIMIZED_ARG]
            .map(OsString::from)
            .to_vec();
        assert_eq!(shown_args(args), vec![OsString::from("/usr/bin/maibuk")]);
    }

    #[test]
    fn a_restart_keeps_every_other_argument_in_order() {
        let args = ["/usr/bin/maibuk", "maibuk://open", MINIMIZED_ARG, "--flag"]
            .map(OsString::from)
            .to_vec();
        let expected = ["/usr/bin/maibuk", "maibuk://open", "--flag"]
            .map(OsString::from)
            .to_vec();
        assert_eq!(shown_args(args), expected);
    }

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "maibuk-window-background-test-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn parses_six_digit_hex() {
        assert_eq!(parse_hex("#fafaf9"), Some(Color(250, 250, 249, 255)));
        assert_eq!(parse_hex("#1C1917"), Some(Color(28, 25, 23, 255)));
        assert_eq!(parse_hex("  #000000  "), Some(Color(0, 0, 0, 255)));
    }

    #[test]
    fn rejects_anything_but_six_digit_hex() {
        for value in [
            "",
            "fafaf9",
            "#fff",
            "#fafaf9f",
            "#fafaf9ff",
            "#gggggg",
            "rgb(250, 250, 249)",
            "#fafaf9;",
            " #faf af9",
        ] {
            assert_eq!(parse_hex(value), None, "{value:?}");
        }
    }

    #[test]
    fn reads_a_persisted_background() {
        let dir = temp_dir("read");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(FILE_NAME), "#1c1917\n").unwrap();

        assert_eq!(read_background(&dir), Some(Color(28, 25, 23, 255)));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_missing_directory_or_file_reads_as_none() {
        let dir = temp_dir("missing");
        assert_eq!(read_background(&dir), None);

        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(read_background(&dir), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn invalid_content_reads_as_none() {
        let dir = temp_dir("invalid");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(FILE_NAME), "white").unwrap();

        assert_eq!(read_background(&dir), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn writes_what_it_reads() {
        let dir = temp_dir("write");
        let color = Color(1, 2, 3, 255);

        write_background(&dir, color).unwrap();

        assert_eq!(read_background(&dir), Some(color));
        assert!(!dir.join(format!("{FILE_NAME}.tmp")).exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn defaults_are_the_documented_values() {
        assert_eq!(default_background(false), Color(250, 250, 249, 255));
        assert_eq!(default_background(true), Color(28, 25, 23, 255));
    }
}
