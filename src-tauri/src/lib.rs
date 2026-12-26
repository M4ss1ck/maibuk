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

pub(crate) fn is_dev_identifier(identifier: &str) -> bool {
    identifier.ends_with(".dev")
}

#[cfg(any(target_os = "linux", test))]
fn window_class_override(identifier: &str) -> Option<&'static str> {
    is_dev_identifier(identifier).then_some("maibuk-dev")
}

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

#[cfg(any(target_os = "linux", test))]
fn software_video_ranks(author_value: Option<String>) -> String {
    const HARDWARE_DECODERS: &str = "vah264dec:NONE,vah265dec:NONE,vavp8dec:NONE,vavp9dec:NONE,vaav1dec:NONE,vaapidecodebin:NONE";
    match author_value.filter(|value| !value.is_empty()) {
        Some(value) => format!("{HARDWARE_DECODERS},{value}"),
        None => HARDWARE_DECODERS.to_string(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    std::env::set_var(
        "GST_PLUGIN_FEATURE_RANK",
        software_video_ranks(std::env::var("GST_PLUGIN_FEATURE_RANK").ok()),
    );
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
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
        .manage(plugins::files::SaveStore::default());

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

            if let Err(error) = plugins::directory::ensure(app.handle()) {
                eprintln!("Plugin Directory unavailable: {error}");
            }
            if let Err(error) = plugins::directory::protect(app.handle()) {
                eprintln!("Plugin Directory protection failed: {error}");
            }

            #[cfg(any(target_os = "linux", target_os = "windows"))]
            plugins::secrets::init(&app.config().identifier);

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

    #[test]
    fn a_rank_the_author_set_comes_after_ours_and_wins() {
        let ranks = super::software_video_ranks(Some("vah264dec:MAX".into()));
        assert!(ranks.starts_with("vah264dec:NONE,"));
        assert!(ranks.ends_with(",vah264dec:MAX"));
        assert!(!super::software_video_ranks(None).ends_with(','));
    }
}
