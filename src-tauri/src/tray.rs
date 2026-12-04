#[cfg(any(target_os = "linux", target_os = "windows"))]
use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager,
};

#[cfg(any(target_os = "linux", target_os = "windows"))]
use crate::resource_usage::{ResourceUsage, QUIT_ID, SHOW_ID};
#[cfg(any(target_os = "linux", target_os = "windows"))]
use crate::window_restore::show_main_window;

/// Builds the tray with the labels and Resource Usage the frontend last sent
/// through `configure_tray`, or English with no usage lines before that.
#[cfg(any(target_os = "linux", target_os = "windows"))]
pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let usage = app.state::<ResourceUsage>();
    let menu = usage.menu(app, usage.is_running())?;

    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().unwrap().clone())
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            SHOW_ID => show_main_window(app),
            QUIT_ID => {
                // Quit bypasses the window close event the plugin saves on;
                // persist the latest window state explicitly first.
                use tauri_plugin_window_state::{AppHandleExt, StateFlags};
                let _ = app.save_window_state(StateFlags::all().difference(StateFlags::VISIBLE));
                app.exit(0);
            }
            id => {
                app.state::<ResourceUsage>().open(app, id);
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

/// Swap the tray icon while a sync is running. No-op on platforms without a
/// tray. Errors are ignored: a failed icon swap must never break sync.
#[tauri::command]
pub fn set_tray_syncing(app: tauri::AppHandle, syncing: bool) {
    #[cfg(any(target_os = "linux", target_os = "windows"))]
    {
        if let Some(tray) = app.tray_by_id("main") {
            let icon = if syncing {
                if crate::is_dev_identifier(&app.config().identifier) {
                    Some(tauri::include_image!("icons-dev/tray-syncing.png"))
                } else {
                    Some(tauri::include_image!("icons/tray-syncing.png"))
                }
            } else {
                app.default_window_icon().cloned()
            };
            let _ = tray.set_icon(icon);
        }
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    let _ = (app, syncing);
}
