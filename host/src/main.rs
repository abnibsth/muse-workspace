//! Program tray yang memegang sesi Muse dan melayani web serta Android.
#![windows_subsystem = "windows"]

mod agents;
mod api;
mod assets;
mod dpapi;
mod engine;
mod groups;
mod muse;
mod net;
mod relay;
mod updater;
mod view;

use api::{App, PORT};
use engine::Engine;
use muse::MuseEngine;
use std::{error::Error, fs, os::windows::process::CommandExt, path::PathBuf, sync::Arc, time::Duration};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, RunEvent,
};

type Server = Arc<App<MuseEngine>>;

fn data_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    match std::env::var_os("MUSE_WORKSPACE_DIR") {
        Some(dir) => Ok(dir.into()),
        None => app.path().app_local_data_dir(),
    }
}

/// Notifikasi Windows; mengkliknya membuka web di browser bawaan.
// shortcut: lewat PowerShell, sekitar setengah detik per notifikasi; pakai pustaka WinRT bila perlu lebih cepat
fn toast(title: &str, body: &str, hash: &str) {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let result = std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            include_str!("toast.ps1"),
        ])
        .env("MW_TITLE", title.replace('\0', ""))
        .env("MW_BODY", body.replace('\0', ""))
        .env("MW_URL", format!("http://localhost:{PORT}/#{hash}"))
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
    if let Err(e) = result {
        eprintln!("notifikasi gagal: {e}");
    }
}

/// Membuka web dengan kode sekali pakai, agar browser di laptop langsung terhubung.
fn open_web(app: &AppHandle, tab: &str) {
    let code = app.state::<Server>().launch_code(false);
    if let Err(e) = open::that(format!("http://localhost:{PORT}/#code={code}&tab={tab}")) {
        eprintln!("gagal membuka browser: {e}");
    }
}

fn local_dashboard(url: &tauri::Url) -> bool {
    url.scheme() == "http"
        && url.host_str() == Some("localhost")
        && url.port() == Some(PORT)
        && url.path() == "/"
}

/// Memasang ikon taskbar (ICON_BIG) dan titlebar (ICON_SMALL) langsung dari resource
/// `icon.ico` (ID 32512) yang tertanam di `.exe`, karena `WebviewWindowBuilder::icon`
/// di Tauri v2/tao pada Windows tidak selalu memperbarui ikon taskbar besar.
#[cfg(windows)]
pub(crate) fn apply_window_icons(win: &tauri::WebviewWindow) {
    use std::ffi::c_void;
    const IMAGE_ICON: u32 = 1;
    const LR_SHARED: u32 = 0x8000;
    const WM_SETICON: u32 = 0x0080;
    const ICON_SMALL: usize = 0;
    const ICON_BIG: usize = 1;
    const ICON_SMALL2: usize = 2;
    const SM_CXICON: i32 = 11;
    const SM_CYICON: i32 = 12;
    const SM_CXSMICON: i32 = 49;
    const SM_CYSMICON: i32 = 50;
    const GCLP_HICON: i32 = -14;
    const GCLP_HICONSM: i32 = -34;
    const IDI_APP_RESOURCE: *const u16 = 32512usize as *const u16;

    #[link(name = "kernel32")]
    extern "system" {
        fn GetModuleHandleW(name: *const u16) -> *mut c_void;
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetSystemMetrics(index: i32) -> i32;
        fn LoadImageW(
            hinst: *mut c_void,
            name: *const u16,
            kind: u32,
            cx: i32,
            cy: i32,
            flags: u32,
        ) -> *mut c_void;
        fn SendMessageW(hwnd: *mut c_void, msg: u32, wparam: usize, lparam: isize) -> isize;
        fn SetClassLongPtrW(hwnd: *mut c_void, index: i32, new_long: isize) -> isize;
    }

    let Ok(hwnd) = win.hwnd() else { return };
    let hwnd = hwnd.0 as *mut c_void;
    if hwnd.is_null() {
        return;
    }
    // SAFETY: Semua handle berasal dari Win32 API resmi untuk modul proses ini dan HWND valid.
    // Flag LR_SHARED memastikan Windows mengelola masa hidup HICON tanpa kebocoran resource GDI.
    unsafe {
        let hinst = GetModuleHandleW(std::ptr::null());
        let big = LoadImageW(
            hinst,
            IDI_APP_RESOURCE,
            IMAGE_ICON,
            GetSystemMetrics(SM_CXICON),
            GetSystemMetrics(SM_CYICON),
            LR_SHARED,
        );
        let small = LoadImageW(
            hinst,
            IDI_APP_RESOURCE,
            IMAGE_ICON,
            GetSystemMetrics(SM_CXSMICON),
            GetSystemMetrics(SM_CYSMICON),
            LR_SHARED,
        );
        if !big.is_null() {
            let h = big as isize;
            SendMessageW(hwnd, WM_SETICON, ICON_BIG, h);
            SetClassLongPtrW(hwnd, GCLP_HICON, h);
        }
        if !small.is_null() {
            let h = small as isize;
            SendMessageW(hwnd, WM_SETICON, ICON_SMALL, h);
            SendMessageW(hwnd, WM_SETICON, ICON_SMALL2, h);
            SetClassLongPtrW(hwnd, GCLP_HICONSM, h);
        }
    }
}

#[cfg(not(windows))]
pub(crate) fn apply_window_icons(_win: &tauri::WebviewWindow) {}

fn desktop(app: &AppHandle, settings: bool) -> Result<(), Box<dyn Error>> {
    use tauri::{webview::NewWindowResponse, WebviewUrl, WebviewWindowBuilder, WindowEvent};
    // Serialisasi klik cepat dari tray dan peluncuran kedua.
    static OPEN: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = OPEN.lock().unwrap();
    if let Some(win) = app.get_webview_window("dashboard") {
        apply_window_icons(&win);
        win.show()?;
        win.unminimize()?;
        win.set_focus()?;
        if settings {
            win.eval("location.hash = 'tab=pengaturan'")?;
        }
        return Ok(());
    }
    let code = app.state::<Server>().launch_code(true);
    let tab = if settings { "pengaturan" } else { "beranda" };
    let url = format!("http://localhost:{PORT}/#code={code}&tab={tab}").parse()?;
    let mut builder = WebviewWindowBuilder::new(app, "dashboard", WebviewUrl::External(url))
        .title("Muse Workspace | Desktop")
        .inner_size(1180.0, 760.0)
        .min_inner_size(720.0, 480.0)
        .center()
        .data_directory(data_dir(app)?.join("dashboard"))
        .initialization_script("window.__MUSE_DESKTOP__ = true;")
        .on_navigation(local_dashboard)
        .on_new_window(|url, _| {
            if url.scheme() == "https" {
                let _ = open::that_detached(url.as_str());
            }
            NewWindowResponse::Deny
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone())?;
    }
    let win = builder.build()?;
    apply_window_icons(&win);
    let handle = win.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            if handle.hide().is_ok() {
                api.prevent_close();
            }
        }
    });
    Ok(())
}

fn open_desktop(app: &AppHandle, settings: bool) {
    // WebView2 tidak boleh dibuat secara sinkron di callback event Windows.
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if app.try_state::<Server>().is_some() {
            if let Err(e) = desktop(&app, settings) {
                eprintln!("Desktop gagal dibuka: {e}");
                rfd::MessageDialog::new().set_level(rfd::MessageLevel::Warning)
                    .set_title("Muse Workspace | Desktop")
                    .set_description("Jendela Desktop gagal dibuka. Gunakan Buka Web dari ikon di dekat jam dan periksa instalasi WebView2.")
                    .show();
            }
        }
    });
}

/// Nama laptop ini di Tailscale, misalnya `laptop.contoh.ts.net`.
fn tailscale_host() -> Option<String> {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let out = std::process::Command::new("tailscale")
        .args(["status", "--json"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    let status: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    if status["BackendState"] != "Running" {
        return None;
    }
    let name = status["Self"]["DNSName"].as_str()?.trim_end_matches('.').to_ascii_lowercase();
    name.ends_with(".ts.net").then_some(name)
}

fn setup(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    let dir = data_dir(app)?;
    let profiles = dir.join("profiles");
    fs::create_dir_all(&profiles)?;
    let server: Server = App::load(dir.join("data.json"), MuseEngine::new(app.clone(), profiles))?;
    let listener = tauri::async_runtime::block_on(tokio::net::TcpListener::bind(("127.0.0.1", PORT)))
        .map_err(|e| format!("port {PORT} tidak bisa dipakai: {e}"))?;
    app.manage(server.clone());
    // Sebelum akun mana pun dibuka.
    tauri::async_runtime::block_on(server.apply_network());

    let router = api::router(server.clone());
    tauri::async_runtime::spawn(async move {
        if let Err(e) = axum::serve(listener, router).await {
            eprintln!("server berhenti: {e}");
        }
    });
    tauri::async_runtime::spawn(api::watch(server.clone()));
    tauri::async_runtime::spawn(async move {
        loop {
            if let Ok(host) = tokio::task::spawn_blocking(tailscale_host).await {
                server.set_remote_host(host);
            }
            tokio::time::sleep(Duration::from_secs(30)).await;
        }
    });

    let item = |id, text| MenuItem::with_id(app, id, text, true, None::<&str>);
    let menu = Menu::with_items(
        app,
        &[
            &item("beranda", "Buka Desktop")?,
            &item("web", "Buka Web di browser")?,
            &item("pengaturan", "Hubungkan perangkat")?,
            &item("keluar", "Keluar")?,
        ],
    )?;
    TrayIconBuilder::new()
        .icon(app.default_window_icon().ok_or("ikon tidak ditemukan")?.clone())
        .tooltip("muse-workspace")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "keluar" => app.exit(0),
            "web" => open_web(app, "beranda"),
            "pengaturan" => open_desktop(app, true),
            _ => open_desktop(app, false),
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick { .. } = event {
                open_desktop(tray.app_handle(), false);
            }
        })
        .build(app)?;
    open_desktop(app, false);
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| open_desktop(app, false)))
        .setup(|app| {
            if let Err(e) = setup(app.handle()) {
                rfd::MessageDialog::new()
                    .set_level(rfd::MessageLevel::Error)
                    .set_title("muse-workspace gagal dimulai")
                    .set_description(e.to_string())
                    .show();
                std::process::exit(1);
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("muse-workspace gagal dimulai")
        .run(|app, event| {
            if let (RunEvent::Exit, Some(server)) = (&event, app.try_state::<Server>()) {
                tauri::async_runtime::block_on(server.engine.set_network(net::Routes::default()));
            }
            // Tanpa jendela pun program tetap hidup di tray.
            if let RunEvent::ExitRequested { api, code: None, .. } = event {
                api.prevent_exit();
            }
        });
}

#[test]
fn dashboard_only_accepts_its_local_page() {
    assert!(local_dashboard(&"http://localhost:7878/#tab=pengaturan".parse().unwrap()));
    for url in [
        "http://localhost:7879/",
        "http://localhost:7878/api/state",
        "https://example.org/",
        "http://localhost.example.org:7878/",
    ] {
        assert!(!local_dashboard(&url.parse().unwrap()));
    }
}
