mod android_exit;
mod backup;
mod clipboard_image;
mod dictation;
mod exact_alarms;
mod library_db;
mod plugins;
#[cfg(any(target_os = "linux", target_os = "windows"))]
mod resource_usage;
mod tray;
mod tray_host;
mod trusted;
#[cfg(any(target_os = "linux", target_os = "windows"))]
mod updater;
#[cfg(desktop)]
mod window_background;
#[cfg(desktop)]
mod window_restore;

/// The dev desktop build carries a `.dev` suffix so its keychain, Plugin
/// Directory, and tray icon stay separate from the installed app's.
pub(crate) fn is_dev_identifier(identifier: &str) -> bool {
    identifier.ends_with(".dev")
}

/// The X11 `WM_CLASS` (GTK program name) the dev build runs under. Linux
/// panels match a window to a `.desktop` launcher by `WM_CLASS` and draw the
/// launcher's icon, so under the installed app's `maibuk` the dev window would
/// show the release icon and group with the installed app.
#[cfg(any(target_os = "linux", test))]
fn window_class_override(identifier: &str) -> Option<&'static str> {
    is_dev_identifier(identifier).then_some("maibuk-dev")
}

/// WebKitGTK defaults suit a browser. Maibuk serves one local page, so the
/// memory cache for other pages, the back/forward page cache, and the offline
/// application cache only hold memory: `DocumentViewer` keeps the smallest
/// cache, and the page cache never restores a page in a single-page app.
#[cfg(target_os = "linux")]
fn tune_webkit_memory<R: tauri::Runtime>(win: &tauri::WebviewWindow<R>) {
    let _ = win.with_webview(|webview| {
        use webkit2gtk::{CacheModel, SettingsExt, WebContextExt, WebViewExt};
        let view = webview.inner();
        if let Some(context) = view.context() {
            context.set_cache_model(CacheModel::DocumentViewer);
        }
        if let Some(settings) = WebViewExt::settings(&view) {
            settings.set_enable_page_cache(false);
            settings.set_enable_offline_web_application_cache(false);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    // Before GTK starts: the window class is read from the program name.
    #[cfg(target_os = "linux")]
    if let Some(class) = window_class_override(&context.config().identifier) {
        gtk::glib::set_prgname(Some(class));
    }
    #[cfg(all(any(target_os = "linux", target_os = "windows"), debug_assertions))]
    updater::apply_endpoint_override(
        context.config_mut(),
        std::env::var("MAIBUK_UPDATER_ENDPOINT").ok(),
    );

    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder
        .manage(window_restore::PendingWindowRestore::default())
        .manage(plugins::watch::PluginWatcher::default())
        // The paths the newest OS drop carried: the only paths the webview may
        // turn into File Grants (ADR 0036), so nothing else widens what a
        // Plugin can read.
        .manage(plugins::files::LastDrop::default())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            window_restore::show_main_window(app);
        }))
        .plugin(tauri_plugin_deep_link::init())
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                use tauri::Manager;

                window
                    .state::<plugins::files::LastDrop>()
                    .remember(paths.clone());
            }
        })
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished
                && webview.label() == "main"
            {
                window_background::reveal_main_window(tauri::Manager::app_handle(webview));
            }
        });

    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_deep_link::init());

    let builder = builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(library_db::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        // A Plugin File Save writes on desktop and Android alike (ADR 0040).
        .manage(plugins::files::SaveStore::default());

    // File Grants on Android: the document picker and resolver (ADR 0036).
    #[cfg(target_os = "android")]
    let builder = builder.plugin(plugins::files::android::init());

    #[cfg(desktop)]
    let builder = builder
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        .difference(tauri_plugin_window_state::StateFlags::VISIBLE),
                )
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![window_background::MINIMIZED_ARG]),
        ));

    // Update ships for the Linux and Windows NSIS builds (ADR 0037); the web,
    // Android, and the Arch package never reach it, and the adapter reports
    // `unknown` elsewhere.
    #[cfg(any(target_os = "linux", target_os = "windows"))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .manage(dictation::commands::DictationState::default())
        .invoke_handler(tauri::generate_handler![
            tray::set_tray_syncing,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            resource_usage::configure_tray,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            resource_usage::refresh_tray_storage,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            resource_usage::resource_usage_summary,
            #[cfg(desktop)]
            window_background::set_window_background,
            android_exit::exit_app,
            exact_alarms::exact_alarms_allowed,
            exact_alarms::request_exact_alarms,
            library_db::library_execute_atomic,
            clipboard_image::read_clipboard_image_file,
            backup::pick_backup_directory,
            backup::request_backup_directory,
            backup::restore_backup_directory,
            backup::forget_backup_directory,
            plugins::list_plugin_folders,
            plugins::read_plugin_folder,
            plugins::replace_builtin_plugin_folder,
            plugins::pick_plugin_directory,
            plugins::request_plugin_directory,
            plugins::forget_plugin_directory,
            plugins::add_plugin_from_zip,
            plugins::remove_plugin_folder,
            #[cfg(desktop)]
            plugins::add_plugin_from_folder,
            #[cfg(desktop)]
            plugins::open_plugin_directory,
            #[cfg(desktop)]
            plugins::watch_plugin_directory,
            #[cfg(desktop)]
            plugins::unwatch_plugin_directory,
            #[cfg(desktop)]
            plugins::endpoint::plugin_endpoint_sync,
            #[cfg(desktop)]
            plugins::endpoint::plugin_endpoint_respond,
            #[cfg(desktop)]
            plugins::endpoint::plugin_endpoint_chunk,
            #[cfg(desktop)]
            plugins::endpoint::plugin_endpoint_end,
            #[cfg(desktop)]
            plugins::files::plugin_files_pick,
            #[cfg(desktop)]
            plugins::files::plugin_files_pick_folder,
            #[cfg(desktop)]
            plugins::files::plugin_files_pick_many,
            #[cfg(desktop)]
            plugins::files::plugin_files_drop,
            #[cfg(desktop)]
            plugins::files::plugin_files_read,
            #[cfg(desktop)]
            plugins::files::plugin_files_stat,
            #[cfg(desktop)]
            plugins::files::plugin_files_release,
            #[cfg(desktop)]
            plugins::files::plugin_files_list,
            #[cfg(desktop)]
            plugins::files::plugin_files_clear_plugin,
            #[cfg(desktop)]
            plugins::files::plugin_files_clear_all,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_pick,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_pick_folder,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_pick_many,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_read,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_stat,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_release,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_list,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_clear_plugin,
            #[cfg(target_os = "android")]
            plugins::files::android::plugin_files_clear_all,
            plugins::files::plugin_files_save_begin,
            plugins::files::plugin_files_save_write,
            plugins::files::plugin_files_save_commit,
            plugins::files::plugin_files_save_abort,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            plugins::secrets::plugin_secret_set,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            plugins::secrets::plugin_secret_delete,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            plugins::secrets::plugin_secret_list_names,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            plugins::secrets::plugin_secret_read,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            plugins::secrets::plugin_secret_clear_plugin,
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            plugins::secrets::plugin_secret_clear_all,
            dictation::commands::dictation_is_supported,
            dictation::commands::dictation_load,
            dictation::commands::dictation_start,
            dictation::commands::dictation_stop,
            dictation::commands::dictation_set_context,
            dictation::commands::dictation_unload,
            dictation::commands::dictation_input_device,
            dictation::commands::dictation_models_install,
            dictation::commands::dictation_models_cancel,
            dictation::commands::dictation_models_is_complete,
            dictation::commands::dictation_models_list,
            dictation::commands::dictation_models_remove
        ])
        .setup(|app| {
            backup::protect_approval(app.handle())?;

            // The Plugin Directory must exist for the author to drop Plugins
            // into, and must never be readable or writable by the webview
            // (ADR 0020). Both are best-effort: a device without a Documents
            // folder still launches, with no Plugins installed.
            if let Err(error) = plugins::directory::ensure(app.handle()) {
                eprintln!("Plugin Directory unavailable: {error}");
            }
            if let Err(error) = plugins::directory::protect(app.handle()) {
                eprintln!("Plugin Directory protection failed: {error}");
            }

            // The desktop keychain backs Plugin secrets (ADR 0023). Opening it
            // is best-effort: a device whose keychain is missing keeps every
            // secret command reporting that, and still launches.
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            plugins::secrets::init(&app.config().identifier);

            // File Grants (ADR 0036) live in an app data file beside the other
            // device-local Plugin records, never in the Library, so Backups and
            // Sync do not carry them. Without an app data folder they last for
            // this run. Android keeps them too, as document URIs.
            #[cfg(any(desktop, target_os = "android"))]
            {
                use tauri::Manager;

                let grants = match app.path().app_data_dir() {
                    Ok(data) => {
                        plugins::files::GrantStore::new(data.join(plugins::files::GRANTS_FILE))
                    }
                    Err(error) => {
                        eprintln!("File Grants not kept: {error}");
                        plugins::files::GrantStore::in_memory()
                    }
                };
                app.manage(grants);
            }

            #[cfg(desktop)]
            {
                use tauri::Manager;

                // The Plugin Endpoint keeps one port across launches, so an
                // address an author pasted into an Agent still works after a
                // restart (ADR 0031). Without an app data folder it still
                // picks a port for this run.
                let endpoint = match app.path().app_data_dir() {
                    Ok(data) => {
                        plugins::endpoint::EndpointState::new(data.join("plugin-endpoint-port"))
                    }
                    Err(error) => {
                        eprintln!("Plugin Endpoint port not kept: {error}");
                        plugins::endpoint::EndpointState::default()
                    }
                };
                app.manage(endpoint);

                #[cfg(any(target_os = "linux", target_os = "windows"))]
                {
                    app.manage(resource_usage::ResourceUsage::default());
                    let handle = app.handle().clone();
                    tray_host::when_ready(move || {
                        if let Err(error) = tray::setup_tray(&handle) {
                            eprintln!("Tray icon unavailable: {error}");
                        }
                    });
                }

                // The window is created hidden (visible:false in tauri.conf.json)
                // and shown once its page has loaded (`on_page_load` above):
                // WebKitGTK paints a new WebView white until then, whatever its
                // background color (#624). The color still paints the window
                // the theme resolved to last time, or the stylesheet default
                // when the frontend never reported one.
                if let Some(win) = app.get_webview_window("main") {
                    #[cfg(target_os = "linux")]
                    tune_webkit_memory(&win);
                    let color = app
                        .path()
                        .app_data_dir()
                        .ok()
                        .and_then(|dir| window_background::read_background(&dir))
                        .unwrap_or_else(|| {
                            let dark = matches!(win.theme(), Ok(tauri::Theme::Dark));
                            window_background::default_background(dark)
                        });
                    let _ = win.set_background_color(Some(color));
                    let handle = app.handle().clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(window_background::REVEAL_FALLBACK);
                        window_background::reveal_main_window(&handle);
                    });
                }
                window_restore::complete_startup(app.handle());
            }

            Ok(())
        })
        .build(context)
        .expect("error while building tauri application")
        .run(on_run_event());
}

/// Restart now must bring the window back. Tauri's own restart relaunches with
/// this launch's arguments, so a restart of an autostart launch (--minimized)
/// came back hidden in the tray. On the Exit of a restart this relaunches with
/// window_background::shown_args instead. Plugins have handled Exit by then,
/// so the single-instance D-Bus name is free for the new process.
#[cfg(desktop)]
fn on_run_event() -> impl FnMut(&tauri::AppHandle, tauri::RunEvent) {
    let mut restarting = false;
    move |app, event| match event {
        tauri::RunEvent::ExitRequested {
            code: Some(tauri::RESTART_EXIT_CODE),
            ..
        } => restarting = true,
        tauri::RunEvent::Exit if restarting => {
            use tauri::Manager;

            let mut env = app.env();
            env.args_os = window_background::shown_args(env.args_os);
            app.cleanup_before_exit();
            tauri::process::restart(&env);
        }
        _ => {}
    }
}

#[cfg(mobile)]
fn on_run_event() -> impl FnMut(&tauri::AppHandle, tauri::RunEvent) {
    |_, _| {}
}

#[cfg(test)]
mod tests {
    use super::is_dev_identifier;

    #[test]
    fn is_dev_identifier_separates_the_dev_and_installed_identities() {
        assert!(is_dev_identifier("com.massick.maibuk.dev"));
        assert!(!is_dev_identifier("com.massick.maibuk"));
    }

    #[test]
    fn only_the_dev_build_renames_its_window_class() {
        assert_eq!(
            super::window_class_override("com.massick.maibuk.dev"),
            Some("maibuk-dev")
        );
        assert_eq!(super::window_class_override("com.massick.maibuk"), None);
    }
}
