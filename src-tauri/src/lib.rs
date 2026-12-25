//! Jono Dash on the laptop: the same web app (../dist) in its own window, plus what a browser
//! can't do:
//!
//! - a global shortcut (default Super+N, changeable in Settings) that pops the doing ring: a small
//!   frameless window, on top, centred on the pointer where the desktop allows it;
//! - `jono-dash --ring`: the same from the command line, for desktops where an app can't grab a
//!   global key itself (KDE Plasma on Wayland: bind this command in System Settings → Shortcuts);
//! - a tray icon (the ring, the dashboard, quit) and, optionally, starting with the computer.
//!
//! One copy runs at a time: a second start (`--ring` or not) tells the running one over a socket
//! in $XDG_RUNTIME_DIR and exits at once, before any window is made, so the shortcut is quick.
//! The web side reaches the hub through `hub_post` (only ever a Google Apps Script web app).

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::str::FromStr;
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const DEFAULT_SHORTCUT: &str = "Super+N";
const RING: &str = "ring";
const MAIN: &str = "main";
/// The ring window's size (logical px), as in tauri.conf.json.
const RING_SIZE: f64 = 460.0;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Settings {
    pub shortcut: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { shortcut: DEFAULT_SHORTCUT.into() }
    }
}

/// What the Settings dialog shows (camelCase for the web side).
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DesktopView {
    shortcut: String,
    shortcut_problem: Option<String>,
    autostart: bool,
    ring_command: String,
}

#[derive(Default)]
struct AppState {
    settings: Mutex<Settings>,
    /// why the shortcut isn't working, if we know
    problem: Mutex<Option<String>>,
    /// the shortcut registered now, to take it back when it changes
    registered: Mutex<Option<Shortcut>>,
}

// ---------------------------------------------------------------- start-up messages (one copy at a time)

/// What a second start asks of the running copy.
#[derive(Debug, PartialEq)]
pub enum Ask {
    /// show the ring; with the desktop's activation token, if it gave one (Wayland focus)
    Ring(Option<String>),
    Show,
}

pub fn wants_ring(args: &[String]) -> bool {
    args.iter().any(|a| a == "--ring")
}

pub fn encode(ask: &Ask) -> String {
    match ask {
        Ask::Ring(Some(t)) => format!("ring {}\n", t.replace(['\n', ' '], "")),
        Ask::Ring(None) => "ring\n".into(),
        Ask::Show => "show\n".into(),
    }
}

pub fn decode(line: &str) -> Option<Ask> {
    let mut it = line.trim().splitn(2, ' ');
    match it.next()? {
        "ring" => Some(Ask::Ring(it.next().map(|t| t.trim().to_string()).filter(|t| !t.is_empty()))),
        "show" => Some(Ask::Show),
        _ => None,
    }
}

#[cfg(unix)]
fn socket_path() -> Option<PathBuf> {
    // $XDG_RUNTIME_DIR is the user's own (0700); without it there's no safe place, so no socket.
    std::env::var_os("XDG_RUNTIME_DIR").map(|d| PathBuf::from(d).join("jono-dash.sock"))
}

/// A second start: hand the ask to the running copy. True when one took it.
#[cfg(unix)]
fn tell_running(ask: &Ask) -> bool {
    use std::io::Write;
    use std::os::unix::net::UnixStream;
    let Some(p) = socket_path() else { return false };
    match UnixStream::connect(&p) {
        Ok(mut s) => s.write_all(encode(ask).as_bytes()).is_ok(),
        Err(_) => false,
    }
}
#[cfg(not(unix))]
fn tell_running(_ask: &Ask) -> bool {
    false
}

#[cfg(unix)]
fn listen(app: AppHandle) {
    use std::io::BufReader;
    use std::os::unix::net::UnixListener;
    let Some(p) = socket_path() else { return };
    let _ = std::fs::remove_file(&p); // a stale one from a copy that died
    let Ok(l) = UnixListener::bind(&p) else { return };
    std::thread::spawn(move || {
        for s in l.incoming().flatten() {
            let mut line = String::new();
            let _ = BufReader::new(s).take_line(&mut line);
            match decode(&line) {
                Some(Ask::Ring(token)) => show_ring(&app, token),
                Some(Ask::Show) => show_main(&app),
                None => {}
            }
        }
    });
}
#[cfg(not(unix))]
fn listen(_app: AppHandle) {}

#[cfg(unix)]
trait TakeLine {
    fn take_line(self, out: &mut String) -> std::io::Result<usize>;
}
#[cfg(unix)]
impl<R: std::io::Read> TakeLine for std::io::BufReader<R> {
    /// One line, at most 4 KB.
    fn take_line(self, out: &mut String) -> std::io::Result<usize> {
        use std::io::{BufRead, Read};
        self.take(4096).read_line(out)
    }
}

// ---------------------------------------------------------------- windows

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Shows the ring, centred on the pointer where the desktop lets an app place its window (X11;
/// on Wayland the compositor places it: see the README for KWin's "Under mouse" rule).
fn show_ring(app: &AppHandle, token: Option<String>) {
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Some(w) = app2.get_webview_window(RING) else { return };
        // (a hidden window's own size isn't reliable before it's shown: use the configured one)
        if let Ok(p) = app2.cursor_position() {
            let half = (RING_SIZE * w.scale_factor().unwrap_or(1.0) / 2.0) as i32;
            if std::env::var_os("JONO_DASH_DEBUG").is_some() {
                eprintln!("ring: pointer {:?}, half size {}", p, half);
            }
            if p.x != 0.0 || p.y != 0.0 {
                let _ = w.set_position(PhysicalPosition::new(p.x as i32 - half, p.y as i32 - half));
            }
        }
        #[cfg(target_os = "linux")]
        if let Some(t) = token.as_deref() {
            // Wayland: the token from the desktop's shortcut lets the window take the focus.
            use gtk::prelude::GtkWindowExt;
            if let Ok(g) = w.gtk_window() {
                g.set_startup_id(t);
            }
        }
        #[cfg(not(target_os = "linux"))]
        let _ = token;
        let _ = w.show();
        let _ = w.set_always_on_top(true);
        let _ = w.set_focus();
        let _ = app2.emit("ring-open", ());
    });
}

// ---------------------------------------------------------------- settings

fn config_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("settings.json"))
}

fn load(app: &AppHandle) -> Settings {
    config_file(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, s: &Settings) {
    if let Some(p) = config_file(app) {
        if let Some(d) = p.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        let _ = std::fs::write(p, serde_json::to_string_pretty(s).unwrap_or_default());
    }
}

/// Where this app is started from: the AppImage itself when it's one (not its mount point).
fn exe_path() -> String {
    std::env::var("APPIMAGE")
        .ok()
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::current_exe().ok().map(|p| p.to_string_lossy().into_owned()))
        .unwrap_or_else(|| "jono-dash".into())
}

fn quoted(p: &str) -> String {
    if p.chars().all(|c| c.is_ascii_alphanumeric() || "/._-".contains(c)) { p.into() } else { format!("\"{}\"", p.replace('"', "\\\"")) }
}

pub fn ring_command() -> String {
    format!("{} --ring", quoted(&exe_path()))
}

fn autostart_file() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|p| p.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))?;
    Some(base.join("autostart").join("jono-dash.desktop"))
}

pub fn autostart_entry(exe: &str) -> String {
    format!(
        "[Desktop Entry]\nType=Application\nName=Jono Dash\nComment=Dashboard and the doing ring (in the tray)\nExec={} --hidden\nIcon=jono-dash\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
        quoted(exe)
    )
}

fn autostart_on() -> bool {
    autostart_file().map(|p| p.exists()).unwrap_or(false)
}

fn set_autostart(on: bool) -> Result<(), String> {
    let p = autostart_file().ok_or("no home folder")?;
    if on {
        std::fs::create_dir_all(p.parent().unwrap()).map_err(|e| e.to_string())?;
        std::fs::write(&p, autostart_entry(&exe_path())).map_err(|e| e.to_string())
    } else if p.exists() {
        std::fs::remove_file(&p).map_err(|e| e.to_string())
    } else {
        Ok(())
    }
}

pub fn wayland() -> bool {
    std::env::var("XDG_SESSION_TYPE").map(|s| s == "wayland").unwrap_or(false) || std::env::var_os("WAYLAND_DISPLAY").is_some()
}

/// Accepts "Super+N", "Meta+N", "Ctrl+Alt+Space"…: Meta and Win mean Super.
pub fn parse_shortcut(s: &str) -> Result<Shortcut, String> {
    let norm: Vec<String> = s
        .split('+')
        .map(|p| p.trim())
        .filter(|p| !p.is_empty())
        .map(|p| match p.to_ascii_lowercase().as_str() {
            "meta" | "win" | "windows" | "cmd" | "command" => "Super".to_string(),
            _ => p.to_string(),
        })
        .collect();
    if norm.is_empty() {
        return Err("No shortcut.".into());
    }
    Shortcut::from_str(&norm.join("+")).map_err(|_| format!("\"{s}\" isn't a shortcut this app understands (try Super+N or Ctrl+Alt+N)."))
}

fn register(app: &AppHandle, wanted: &str) -> Option<String> {
    let state = app.state::<AppState>();
    let gs = app.global_shortcut();
    if let Some(old) = state.registered.lock().unwrap().take() {
        let _ = gs.unregister(old);
    }
    let sc = match parse_shortcut(wanted) {
        Ok(sc) => sc,
        Err(e) => return Some(e),
    };
    match gs.register(sc) {
        Ok(()) => {
            *state.registered.lock().unwrap() = Some(sc);
            if wayland() {
                Some("On Wayland the app's own shortcut may only work while an X11 window has the focus.".into())
            } else {
                None
            }
        }
        Err(_) => Some(format!("{wanted} couldn't be registered: another app (or the desktop) may have it.")),
    }
}

fn view(app: &AppHandle) -> DesktopView {
    let state = app.state::<AppState>();
    let shortcut = state.settings.lock().unwrap().shortcut.clone();
    let shortcut_problem = state.problem.lock().unwrap().clone();
    DesktopView { shortcut, shortcut_problem, autostart: autostart_on(), ring_command: ring_command() }
}

// ---------------------------------------------------------------- commands for the web side

#[tauri::command]
fn desktop_settings(app: AppHandle) -> DesktopView {
    view(&app)
}

#[tauri::command]
fn set_desktop_settings(app: AppHandle, shortcut: String, autostart: bool) -> DesktopView {
    let state = app.state::<AppState>();
    let changed = state.settings.lock().unwrap().shortcut != shortcut;
    if changed {
        let problem = register(&app, &shortcut);
        // keep a shortcut that doesn't parse out of the file
        if parse_shortcut(&shortcut).is_ok() {
            let s = Settings { shortcut };
            save(&app, &s);
            *state.settings.lock().unwrap() = s;
        }
        *state.problem.lock().unwrap() = problem;
    }
    if autostart != autostart_on() {
        if let Err(e) = set_autostart(autostart) {
            *state.problem.lock().unwrap() = Some(format!("Couldn't change starting with the computer: {e}"));
        }
    }
    view(&app)
}

/// The only address this posts to is a Google Apps Script web app (`…/macros/s/…/exec`), with the
/// body the page gives (the hub request: key, device, records). Redirects are followed (Google
/// answers a POST with one), as a browser would.
pub fn hub_url_ok(url: &str) -> bool {
    url.starts_with("https://script.google.com/macros/s/") && url.ends_with("/exec") && !url.contains(['?', '#', ' ', '@'])
}

#[tauri::command]
async fn hub_post(url: String, body: String) -> Result<String, String> {
    if !hub_url_ok(&url) {
        return Err("not a hub address".into());
    }
    let client = reqwest::Client::builder().timeout(Duration::from_secs(45)).build().map_err(|_| "network".to_string())?;
    let r = client
        .post(&url)
        .header("Content-Type", "text/plain;charset=utf-8")
        .body(body)
        .send()
        .await
        .map_err(|_| "network".to_string())?;
    r.text().await.map_err(|_| "network".to_string())
}

// ---------------------------------------------------------------- the app

pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let ring_now = wants_ring(&args);
    let token = std::env::var("XDG_ACTIVATION_TOKEN").ok().or_else(|| std::env::var("DESKTOP_STARTUP_ID").ok());
    if tell_running(&if ring_now { Ask::Ring(token.clone()) } else { Ask::Show }) {
        return;
    }
    let hidden = args.iter().any(|a| a == "--hidden");

    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        show_ring(app, None);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![desktop_settings, set_desktop_settings, hub_post])
        .setup(move |app| {
            let handle = app.handle().clone();
            let s = load(&handle);
            let problem = register(&handle, &s.shortcut);
            {
                let st = handle.state::<AppState>();
                *st.settings.lock().unwrap() = s;
                *st.problem.lock().unwrap() = problem;
            }
            listen(handle.clone());

            let ring_item = MenuItem::with_id(app, "ring", "What are you doing?", true, None::<&str>)?;
            let open_item = MenuItem::with_id(app, "open", "Open Jono Dash", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&ring_item, &open_item, &quit_item])?;
            let mut tray = TrayIconBuilder::with_id("tray").tooltip("Jono Dash").menu(&menu).show_menu_on_left_click(false);
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.on_menu_event(|app, e| match e.id.as_ref() {
                "ring" => show_ring(app, None),
                "open" => show_main(app),
                "quit" => app.exit(0),
                _ => {}
            })
            .on_tray_icon_event(|tray, e| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                    show_ring(tray.app_handle(), None);
                }
            })
            .build(app)?;

            if ring_now {
                show_ring(&handle, token.clone());
            } else if !hidden {
                show_main(&handle);
            }
            Ok(())
        })
        .on_window_event(|w, e| {
            // closing the dashboard keeps the app in the tray, so the shortcut still works
            if let WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("Jono Dash couldn't start");

    #[cfg(unix)]
    if let Some(p) = socket_path() {
        let _ = std::fs::remove_file(p);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_round_trip() {
        for a in [Ask::Ring(None), Ask::Ring(Some("abc_123".into())), Ask::Show] {
            assert_eq!(decode(&encode(&a)), Some(a));
        }
        assert_eq!(decode("ring tok en\n"), Some(Ask::Ring(Some("tok en".into()))));
        assert_eq!(decode("nonsense"), None);
        assert_eq!(encode(&Ask::Ring(Some("a b\nc".into()))), "ring abc\n");
    }

    #[test]
    fn shortcuts() {
        assert!(parse_shortcut("Super+N").is_ok());
        assert_eq!(parse_shortcut("Meta+N").unwrap(), parse_shortcut("Super+N").unwrap());
        assert!(parse_shortcut("Ctrl+Alt+Space").is_ok());
        assert!(parse_shortcut("Ctrl+Shift+F12").is_ok());
        assert!(parse_shortcut("").is_err());
        assert!(parse_shortcut("Super+Nonsense").is_err());
    }

    #[test]
    fn hub_urls() {
        assert!(hub_url_ok("https://script.google.com/macros/s/AKfy-x_1/exec"));
        assert!(!hub_url_ok("http://script.google.com/macros/s/x/exec"));
        assert!(!hub_url_ok("https://script.google.com.evil.test/macros/s/x/exec"));
        assert!(!hub_url_ok("https://script.google.com/macros/s/x/exec?y=1"));
        assert!(!hub_url_ok("https://example.com/exec"));
    }

    #[test]
    fn ring_args_and_autostart() {
        assert!(wants_ring(&["jono-dash".into(), "--ring".into()]));
        assert!(!wants_ring(&["jono-dash".into()]));
        let e = autostart_entry("/home/x/Applications/Jono Dash.AppImage");
        assert!(e.contains("Exec=\"/home/x/Applications/Jono Dash.AppImage\" --hidden"));
        assert!(autostart_entry("/opt/jono-dash").contains("Exec=/opt/jono-dash --hidden"));
    }
}
