mod desktop;
use tauri::Manager;
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(desktop::Desktop(std::sync::Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![desktop::desktop_data])
        .setup(|app| {
            if !cfg!(debug_assertions) {
                desktop::initialize(app.handle().clone());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<desktop::Desktop>();
                // Never block the window thread: while first-run setup still holds the
                // runtime, hide the window and let the startup thread stop the database
                // and quit once it finishes.
                let lock = state.0.try_lock();
                match lock {
                    Ok(mut runtime) => {
                        runtime.take();
                    }
                    Err(std::sync::TryLockError::WouldBlock) => {
                        desktop::request_quit();
                        api.prevent_close();
                        let _ = window.hide();
                    }
                    Err(std::sync::TryLockError::Poisoned(_)) => {}
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Baloch Builder");
}
