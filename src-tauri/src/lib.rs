mod commands;
pub mod csv_export;
mod error;
pub mod preferences;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::export_members_csv,
            commands::get_preferences,
            commands::set_preferences,
            commands::notify
        ])
        .run(tauri::generate_context!())
        .expect("error while running MemberFlow desktop");
}
