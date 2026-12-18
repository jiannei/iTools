#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod http;
#[cfg(target_os = "macos")]
mod macos;

use tauri::{Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

struct Hotkey(bool);

#[tauri::command]
fn shortcut_ready(state: tauri::State<Hotkey>) -> bool {
    state.0
}

#[tauri::command]
fn hide_window(window: WebviewWindow) {
    let _ = window.hide();
}

#[derive(Clone, Copy, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum Layout {
    Launcher,
    Market,
    Editor,
    Http,
    Library,
}

#[tauri::command]
fn set_layout(window: WebviewWindow, layout: Layout, panel_height: u32) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    return macos::layout(&window, layout, panel_height);

    #[cfg(not(target_os = "macos"))]
    {
        use tauri::LogicalSize;
        if window.is_fullscreen()? || window.is_maximized()? {
            return Ok(());
        }
        let (width, height) = match layout {
            Layout::Market => (900., 560.),
            Layout::Editor => (920., 610.),
            Layout::Http => (760., 530.),
            Layout::Library => (960., 640.),
            Layout::Launcher => (720., 28. + panel_height.min(548) as f64),
        };
        window.set_min_size(Some(LogicalSize::new(
            640.,
            if layout == Layout::Launcher {
                108.
            } else {
                380.
            },
        )))?;
        window.set_size(LogicalSize::new(width, height))?;
        window.center()
    }
}

// The OS picker determines the destination. The webview never gets arbitrary disk write access.
#[tauri::command]
async fn save_json(app: tauri::AppHandle, content: String) -> Result<Option<String>, String> {
    let Some(file) = app
        .dialog()
        .file()
        .add_filter("JSON", &["json"])
        .set_file_name("data.json")
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.file_name().map(|s| s.to_string_lossy().into_owned()))
}

fn show(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .manage(http::Pending::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_focused().unwrap_or(false)
                                && !win.is_minimized().unwrap_or(false)
                            {
                                let _ = win.hide();
                            } else {
                                show(app);
                            }
                        }
                    }
                })
                .build(),
        )
        .setup(|app| {
            let shortcut = Shortcut::new(Some(Modifiers::ALT), Code::Space);
            let registered = app.global_shortcut().register(shortcut).is_ok();
            app.manage(Hotkey(registered));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if cfg!(target_os = "macos") {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            http::send_http,
            http::cancel_http,
            save_json,
            hide_window,
            set_layout,
            shortcut_ready
        ])
        .build(tauri::generate_context!())
        .expect("无法启动 iTools")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                show(_app);
            }
        });
}
