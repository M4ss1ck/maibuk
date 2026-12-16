pub mod format;
mod process;
mod storage;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, Manager, Runtime, Wry};

use format::Labels;

const PROCESS_INTERVAL: Duration = Duration::from_secs(2);
const FIRST_PROCESS_INTERVAL: Duration = Duration::from_millis(500);
const STORAGE_INTERVAL: Duration = Duration::from_secs(60);

pub const SUMMARY_EVENT: &str = "resource-usage://changed";

pub const SHOW_ID: &str = "show";
pub const QUIT_ID: &str = "quit";
const OPEN_IDS: [&str; 4] = [
    "resource-usage:app",
    "resource-usage:data",
    "resource-usage:backups",
    "resource-usage:plugins",
];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayConfig {
    pub labels: Labels,
    pub resource_usage: bool,
    pub backup_directory: Option<String>,
}

#[derive(Clone, Copy, Default)]
struct Values {
    cpu: Option<f64>,
    ram: Option<(u64, f64)>,
    storage: [Option<u64>; 4],
    total: Option<u64>,
    run: u64,
}

#[derive(Clone)]
struct Lines {
    cpu: MenuItem<Wry>,
    ram: MenuItem<Wry>,
    total: MenuItem<Wry>,
    storage: [MenuItem<Wry>; 4],
}

#[derive(Default)]
struct Signal {
    state: Mutex<(bool, bool)>,
    changed: Condvar,
}

impl Signal {
    fn wait(&self, timeout: Duration) -> bool {
        let guard = self.state.lock().unwrap();
        let (mut guard, _) = self
            .changed
            .wait_timeout_while(guard, timeout, |(stopped, poked)| !*stopped && !*poked)
            .unwrap();
        guard.1 = false;
        !guard.0
    }

    fn poke(&self) {
        self.state.lock().unwrap().1 = true;
        self.changed.notify_all();
    }

    fn stop(&self) {
        self.state.lock().unwrap().0 = true;
        self.changed.notify_all();
    }
}

fn run_every(
    name: &str,
    signal: Arc<Signal>,
    first_interval: Duration,
    interval: Duration,
    mut work: impl FnMut(&Signal) + Send + 'static,
) {
    let _ = std::thread::Builder::new()
        .name(name.into())
        .spawn(move || {
            let mut wait = first_interval;
            loop {
                work(&signal);
                if !signal.wait(wait) {
                    break;
                }
                wait = interval;
            }
        });
}

struct Run {
    process: Arc<Signal>,
    storage: Arc<Signal>,
}

impl Run {
    fn stop(&self) {
        self.process.stop();
        self.storage.stop();
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Summary {
    pub cpu: Option<f64>,
    pub ram: Option<RamSummary>,
    pub storage: StorageSummary,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct RamSummary {
    pub bytes: u64,
    pub share: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct StorageSummary {
    pub total: Option<u64>,
    pub app: Option<u64>,
    pub data: Option<u64>,
    pub backups: Option<u64>,
    pub plugins: Option<u64>,
}

#[derive(Default)]
struct Shared {
    configuring: Mutex<()>,
    app: Mutex<Option<AppHandle<Wry>>>,
    labels: Mutex<Labels>,
    backup_directory: Mutex<Option<PathBuf>>,
    values: Mutex<Values>,
    lines: Mutex<Option<Lines>>,
    run: Mutex<Option<Run>>,
}

#[derive(Default, Clone)]
pub struct ResourceUsage(Arc<Shared>);

impl ResourceUsage {
    pub fn configure(&self, app: &AppHandle<Wry>, config: TrayConfig) -> tauri::Result<()> {
        let _configuring = self.0.configuring.lock().unwrap();
        *self.0.app.lock().unwrap() = Some(app.clone());
        *self.0.labels.lock().unwrap() = config.labels;
        let backup_directory = config
            .backup_directory
            .and_then(|sent| trusted_backup_directory(app, &sent));
        let backups_moved = {
            let mut current = self.0.backup_directory.lock().unwrap();
            let moved = *current != backup_directory;
            *current = backup_directory;
            moved
        };

        let mut run = self.0.run.lock().unwrap();
        match (config.resource_usage, run.is_some()) {
            (true, false) => *run = Some(self.start(app)),
            (false, true) => {
                if let Some(run) = run.take() {
                    run.stop();
                }
                let mut values = self.0.values.lock().unwrap();
                *values = Values {
                    run: values.run + 1,
                    ..Values::default()
                };
            }
            (true, true) if backups_moved => {
                if let Some(run) = run.as_ref() {
                    run.storage.poke();
                }
            }
            _ => {}
        }
        let enabled = run.is_some();
        drop(run);
        if let Some(summary) = self.summary() {
            let _ = app.emit(SUMMARY_EVENT, summary);
        }

        if let Some(tray) = app.tray_by_id("main") {
            tray.set_menu(Some(self.menu(app, enabled)?))?;
        }
        Ok(())
    }

    pub fn menu(&self, app: &AppHandle<Wry>, enabled: bool) -> tauri::Result<Menu<Wry>> {
        let labels = self.0.labels.lock().unwrap().clone();
        let show = MenuItem::with_id(app, SHOW_ID, &labels.show, true, None::<&str>)?;
        let quit = MenuItem::with_id(app, QUIT_ID, &labels.quit, true, None::<&str>)?;
        if !enabled {
            *self.0.lines.lock().unwrap() = None;
            return Menu::with_items(app, &[&show, &quit]);
        }

        let values = *self.0.values.lock().unwrap();
        let text = texts(&labels, &values);
        let disabled = |text: &str| MenuItem::new(app, text, false, None::<&str>);
        let lines = PendingLines {
            cpu: disabled(&text.cpu)?,
            ram: disabled(&text.ram)?,
            total: disabled(&text.total)?,
            storage: [0, 1, 2, 3].map(|i| {
                MenuItem::with_id(
                    app,
                    OPEN_IDS[i],
                    &text.storage[i],
                    values.storage[i].is_some(),
                    None::<&str>,
                )
            }),
        }
        .try_into_lines()?;
        let separator = || PredefinedMenuItem::separator(app);
        let (first, second) = (separator()?, separator()?);
        let menu = Menu::with_items(
            app,
            &[
                &lines.cpu,
                &lines.ram,
                &first,
                &lines.total,
                &lines.storage[0],
                &lines.storage[1],
                &lines.storage[2],
                &lines.storage[3],
                &second,
                &show,
                &quit,
            ],
        )?;
        *self.0.lines.lock().unwrap() = Some(lines);
        let latest = *self.0.values.lock().unwrap();
        self.show(&latest);
        Ok(menu)
    }

    pub fn is_running(&self) -> bool {
        self.0.run.lock().unwrap().is_some()
    }

    pub fn summary(&self) -> Option<Summary> {
        if !self.is_running() {
            return None;
        }
        let values = *self.0.values.lock().unwrap();
        Some(summary_of(&values))
    }

    pub fn refresh_storage(&self) {
        if let Some(run) = self.0.run.lock().unwrap().as_ref() {
            run.storage.poke();
        }
    }

    pub fn open(&self, app: &AppHandle<Wry>, id: &str) -> bool {
        use tauri_plugin_opener::OpenerExt;
        let Some(index) = OPEN_IDS.iter().position(|open| *open == id) else {
            return false;
        };
        let target = match index {
            0 => install_folder(app),
            1 => app.path().app_data_dir().ok(),
            2 => self.backup_directory(app),
            _ => crate::plugins::directory::plugin_directory(app).ok(),
        };
        if let Some(target) = target {
            let _ = app
                .opener()
                .open_path(target.to_string_lossy().into_owned(), None::<&str>);
        }
        true
    }

    fn start(&self, app: &AppHandle<Wry>) -> Run {
        let run = Run {
            process: Arc::default(),
            storage: Arc::default(),
        };
        let generation = {
            let mut values = self.0.values.lock().unwrap();
            values.run += 1;
            values.run
        };

        let this = self.clone();
        let root = std::process::id();
        let mut meter = process::CpuMeter::default();
        run_every(
            "resource-usage-process",
            Arc::clone(&run.process),
            FIRST_PROCESS_INTERVAL,
            PROCESS_INTERVAL,
            move |_| {
                let sample = process::sample(root);
                let cpu = meter.share(&sample);
                this.publish(generation, |values| {
                    values.cpu = cpu;
                    values.ram = sample.memory();
                });
            },
        );

        let this = self.clone();
        let app = app.clone();
        run_every(
            "resource-usage-storage",
            Arc::clone(&run.storage),
            STORAGE_INTERVAL,
            STORAGE_INTERVAL,
            move |_| {
                let mut total = 0;
                storage::measure_each(&this.storage_roots(&app), |line, size| {
                    total += size.unwrap_or(0);
                    this.publish(generation, |values| values.storage[line] = size);
                });
                this.publish(generation, |values| values.total = Some(total));
            },
        );
        run
    }

    fn publish(&self, generation: u64, update: impl FnOnce(&mut Values)) {
        let values = {
            let mut values = self.0.values.lock().unwrap();
            if values.run != generation {
                return;
            }
            update(&mut values);
            *values
        };
        self.show(&values);
    }

    fn show(&self, values: &Values) {
        let text = texts(&self.0.labels.lock().unwrap(), values);
        let app = self.0.app.lock().unwrap().clone();
        if let Some(app) = app {
            let _ = app.emit(SUMMARY_EVENT, summary_of(values));
        }
        let Some(lines) = self.0.lines.lock().unwrap().clone() else {
            return;
        };
        let _ = lines.cpu.set_text(&text.cpu);
        let _ = lines.ram.set_text(&text.ram);
        let _ = lines.total.set_text(&text.total);
        for (i, line) in lines.storage.iter().enumerate() {
            let _ = line.set_text(&text.storage[i]);
            let _ = line.set_enabled(values.storage[i].is_some());
        }
    }

    fn backup_directory(&self, app: &AppHandle<Wry>) -> Option<PathBuf> {
        self.0
            .backup_directory
            .lock()
            .unwrap()
            .clone()
            .or_else(|| Some(app.path().app_config_dir().ok()?.join("backups")))
    }

    fn storage_roots(&self, app: &AppHandle<Wry>) -> Vec<Vec<PathBuf>> {
        let path = app.path();
        let data = [
            path.app_config_dir(),
            path.app_data_dir(),
            path.app_local_data_dir(),
            path.app_cache_dir(),
            path.app_log_dir(),
        ];
        vec![
            install_roots(app),
            data.into_iter().flatten().collect(),
            self.backup_directory(app).into_iter().collect(),
            crate::plugins::directory::plugin_directory(app)
                .into_iter()
                .collect(),
        ]
    }
}

fn install_roots<R: Runtime>(app: &AppHandle<R>) -> Vec<PathBuf> {
    install_roots_of(
        appimage(),
        std::env::current_exe().ok(),
        app.path().resource_dir().ok(),
        cfg!(debug_assertions),
    )
}

fn install_roots_of(
    appimage: Option<PathBuf>,
    exe: Option<PathBuf>,
    resource_dir: Option<PathBuf>,
    dev: bool,
) -> Vec<PathBuf> {
    if let Some(appimage) = appimage {
        return vec![appimage];
    }
    let resource_dir = resource_dir.map(|dir| if dev { dir.join("plugins") } else { dir });
    let libraries = exe
        .as_deref()
        .filter(|_| cfg!(target_os = "linux"))
        .and_then(|exe| exe.parent()?.parent())
        .map(|prefix| prefix.join("lib/maibuk"));
    exe.into_iter()
        .chain(resource_dir)
        .chain(libraries)
        .collect()
}

fn trusted_backup_directory(app: &AppHandle<Wry>, sent: &str) -> Option<PathBuf> {
    let config = app.path().app_config_dir().ok()?;
    let approved =
        crate::backup::approval_dir(&config).and_then(|dir| crate::backup::read_approval(&dir));
    accepted_backup_directory(sent, &config.join("backups"), approved.as_deref())
}

fn accepted_backup_directory(
    sent: &str,
    default: &Path,
    approved: Option<&Path>,
) -> Option<PathBuf> {
    let path = crate::trusted::validate_directory(sent).ok()?;
    (path == default || Some(path.as_path()) == approved).then_some(path)
}

fn install_folder<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    match appimage() {
        Some(appimage) => appimage.parent().map(PathBuf::from),
        None => app.path().resource_dir().ok(),
    }
}

fn appimage() -> Option<PathBuf> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .filter(|path| path.is_file())
}

struct Texts {
    cpu: String,
    ram: String,
    total: String,
    storage: [String; 4],
}

fn summary_of(values: &Values) -> Summary {
    Summary {
        cpu: values.cpu,
        ram: values.ram.map(|(bytes, share)| RamSummary { bytes, share }),
        storage: StorageSummary {
            total: values.total,
            app: values.storage[0],
            data: values.storage[1],
            backups: values.storage[2],
            plugins: values.storage[3],
        },
    }
}

fn texts(labels: &Labels, values: &Values) -> Texts {
    let templates = [&labels.app, &labels.data, &labels.backups, &labels.plugins];
    Texts {
        cpu: labels.cpu_line(values.cpu),
        ram: labels.ram_line(values.ram),
        total: labels.size_line(&labels.storage, values.total),
        storage: [0, 1, 2, 3].map(|i| labels.size_line(templates[i], values.storage[i])),
    }
}

struct PendingLines {
    cpu: MenuItem<Wry>,
    ram: MenuItem<Wry>,
    total: MenuItem<Wry>,
    storage: [tauri::Result<MenuItem<Wry>>; 4],
}

impl PendingLines {
    fn try_into_lines(self) -> tauri::Result<Lines> {
        let [app, data, backups, plugins] = self.storage;
        Ok(Lines {
            cpu: self.cpu,
            ram: self.ram,
            total: self.total,
            storage: [app?, data?, backups?, plugins?],
        })
    }
}

#[tauri::command]
pub async fn configure_tray(
    app: AppHandle<Wry>,
    state: tauri::State<'_, ResourceUsage>,
    config: TrayConfig,
) -> Result<(), String> {
    state.configure(&app, config).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn resource_usage_summary(state: tauri::State<'_, ResourceUsage>) -> Option<Summary> {
    state.summary()
}

#[tauri::command]
pub fn refresh_tray_storage(state: tauri::State<'_, ResourceUsage>) {
    state.refresh_storage();
}

pub fn refresh_storage<R: Runtime>(app: &AppHandle<R>) {
    if let Some(state) = app.try_state::<ResourceUsage>() {
        state.refresh_storage();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Instant;

    fn counter() -> (Arc<AtomicUsize>, impl FnMut(&Signal) + Send + 'static) {
        let runs = Arc::new(AtomicUsize::new(0));
        let r = Arc::clone(&runs);
        (runs, move |_: &Signal| {
            r.fetch_add(1, Ordering::SeqCst);
        })
    }

    fn wait_for(what: impl Fn() -> bool) {
        let deadline = Instant::now() + Duration::from_secs(5);
        while !what() {
            assert!(Instant::now() < deadline, "timed out");
            std::thread::yield_now();
        }
    }

    #[test]
    fn a_run_samples_immediately_then_on_its_short_first_interval() {
        let signal = Arc::new(Signal::default());
        let (runs, work) = counter();
        let started = Instant::now();
        run_every(
            "test",
            Arc::clone(&signal),
            Duration::from_millis(50),
            Duration::from_secs(60),
            work,
        );
        wait_for(|| runs.load(Ordering::SeqCst) >= 1);
        wait_for(|| runs.load(Ordering::SeqCst) >= 2);
        assert!(
            started.elapsed() < Duration::from_secs(1),
            "lines fill within a second"
        );
        signal.stop();
    }

    #[test]
    fn a_poke_runs_the_work_again_before_the_interval() {
        let signal = Arc::new(Signal::default());
        let (runs, work) = counter();
        run_every(
            "test",
            Arc::clone(&signal),
            Duration::from_secs(60),
            Duration::from_secs(60),
            work,
        );
        wait_for(|| runs.load(Ordering::SeqCst) == 1);
        signal.poke();
        wait_for(|| runs.load(Ordering::SeqCst) == 2);
        signal.stop();
    }

    #[test]
    fn a_stopped_run_never_samples_again() {
        let signal = Arc::new(Signal::default());
        let (runs, work) = counter();
        run_every(
            "test",
            Arc::clone(&signal),
            Duration::from_millis(1),
            Duration::from_millis(1),
            work,
        );
        wait_for(|| runs.load(Ordering::SeqCst) >= 1);
        signal.stop();
        let after_stop = runs.load(Ordering::SeqCst);
        assert!(!signal.wait(Duration::from_millis(1)));
        std::thread::sleep(Duration::from_millis(50));
        assert!(runs.load(Ordering::SeqCst) <= after_stop + 1);
    }

    #[test]
    fn an_appimage_install_is_the_appimage_file_alone() {
        let roots = install_roots_of(
            Some("/home/a/Apps/Maibuk.AppImage".into()),
            Some("/tmp/.mount_x/usr/bin/maibuk".into()),
            Some("/tmp/.mount_x/usr/lib/Maibuk".into()),
            false,
        );
        assert_eq!(roots, [PathBuf::from("/home/a/Apps/Maibuk.AppImage")]);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn a_deb_install_counts_the_executable_resources_and_native_libraries() {
        let roots = install_roots_of(
            None,
            Some("/usr/bin/maibuk".into()),
            Some("/usr/lib/Maibuk".into()),
            false,
        );
        let expected: [PathBuf; 3] = [
            "/usr/bin/maibuk".into(),
            "/usr/lib/Maibuk".into(),
            "/usr/lib/maibuk".into(),
        ];
        assert_eq!(roots, expected);
    }

    #[test]
    fn a_dev_build_counts_its_binary_and_bundled_resources_not_the_cargo_output() {
        let roots = install_roots_of(
            None,
            Some("/src/maibuk/src-tauri/target/debug/maibuk".into()),
            Some("/src/maibuk/src-tauri/target/debug".into()),
            true,
        );
        assert!(roots.contains(&PathBuf::from("/src/maibuk/src-tauri/target/debug/maibuk")));
        assert!(roots.contains(&PathBuf::from("/src/maibuk/src-tauri/target/debug/plugins")));
        assert!(!roots.contains(&PathBuf::from("/src/maibuk/src-tauri/target/debug")));
    }

    #[test]
    fn a_sample_from_a_stopped_run_never_lands_in_the_next_one() {
        let usage = ResourceUsage::default();
        usage.0.values.lock().unwrap().run = 2;
        usage.publish(1, |values| values.total = Some(999));
        assert_eq!(
            usage.0.values.lock().unwrap().total,
            None,
            "run 1 was stopped"
        );
        usage.publish(2, |values| values.total = Some(7));
        assert_eq!(usage.0.values.lock().unwrap().total, Some(7));
    }

    #[test]
    fn only_the_default_or_approved_backup_directory_is_measured() {
        let default = Path::new("/home/a/.config/com.massick.maibuk/backups");
        let approved = Path::new("/mnt/backups");
        let accepted = |sent| accepted_backup_directory(sent, default, Some(approved));
        assert_eq!(accepted("/mnt/backups"), Some(approved.to_path_buf()));
        assert_eq!(
            accepted(default.to_str().unwrap()),
            Some(default.to_path_buf())
        );
        assert_eq!(accepted("/home/a/.ssh"), None, "a folder no one approved");
        assert_eq!(accepted("relative/backups"), None);
        assert_eq!(
            accepted_backup_directory("/mnt/backups", default, None),
            None
        );
    }

    #[test]
    fn the_summary_carries_raw_values_for_bars() {
        const MB: u64 = 1024 * 1024;
        let values = Values {
            cpu: Some(0.034),
            ram: Some((412 * MB, 0.026)),
            storage: [Some(98 * MB), Some(1_200 * MB), None, Some(4 * MB)],
            total: Some(1_302 * MB),
            run: 1,
        };
        assert_eq!(
            summary_of(&values),
            Summary {
                cpu: Some(0.034),
                ram: Some(RamSummary {
                    bytes: 412 * MB,
                    share: 0.026,
                }),
                storage: StorageSummary {
                    total: Some(1_302 * MB),
                    app: Some(98 * MB),
                    data: Some(1_200 * MB),
                    backups: None,
                    plugins: Some(4 * MB),
                },
            }
        );
        let mid_walk = Values {
            total: None,
            ..values
        };
        assert_eq!(summary_of(&mid_walk).storage.total, None);
    }

    #[test]
    fn the_total_is_unknown_until_a_whole_walk_ends() {
        const MB: u64 = 1024 * 1024;
        let mid_walk = Values {
            cpu: Some(0.03),
            ram: Some((412 * MB, 0.026)),
            storage: [Some(98 * MB), None, None, None],
            total: None,
            run: 1,
        };
        let text = texts(&Labels::default(), &mid_walk);
        assert_eq!(
            text.total, "Storage —",
            "never a partial sum shown as the total"
        );
        assert_eq!(text.storage[0], "App 98 MB");
        assert_eq!(text.storage[1], "Data —");
        assert_eq!(text.cpu, "CPU 3%");
    }
}
