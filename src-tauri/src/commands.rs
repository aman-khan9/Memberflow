use std::path::PathBuf;

use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_notification::NotificationExt;

use crate::csv_export::{members_to_csv, safe_file_name, MemberRow};
use crate::error::{CommandError, CommandResult};
use crate::preferences::{self, Preferences};

fn preferences_path<R: Runtime>(app: &AppHandle<R>) -> CommandResult<PathBuf> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| CommandError::Platform(e.to_string()))?;
    Ok(dir.join("preferences.json"))
}

/// Serialise rows to CSV and save them to a file the user picks in a native dialog.
/// The webview never receives filesystem access; only this command writes, and only
/// to the user-selected path. Returns the saved path, or None if the user cancelled.
#[tauri::command]
pub async fn export_members_csv<R: Runtime>(
    app: AppHandle<R>,
    rows: Vec<MemberRow>,
    suggested_name: String,
) -> CommandResult<Option<String>> {
    let file_name = safe_file_name(&suggested_name)?;
    let csv = members_to_csv(&rows)?;

    let picked = app
        .dialog()
        .file()
        .add_filter("CSV", &["csv"])
        .set_file_name(&file_name)
        .blocking_save_file();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| CommandError::Platform(e.to_string()))?;

    // UTF-8 BOM so spreadsheet apps detect the encoding.
    std::fs::write(&path, format!("\u{feff}{csv}"))?;
    Ok(Some(path.display().to_string()))
}

#[tauri::command]
pub fn get_preferences<R: Runtime>(app: AppHandle<R>) -> CommandResult<Preferences> {
    Ok(preferences::load(&preferences_path(&app)?))
}

#[tauri::command]
pub fn set_preferences<R: Runtime>(app: AppHandle<R>, prefs: Preferences) -> CommandResult<Preferences> {
    preferences::save(&preferences_path(&app)?, &prefs)?;
    Ok(prefs)
}

/// Show a native notification if the user has notifications enabled.
#[tauri::command]
pub fn notify<R: Runtime>(app: AppHandle<R>, title: String, body: String) -> CommandResult<bool> {
    let title = title.trim();
    let body = body.trim();
    if title.is_empty() || title.chars().count() > 80 || body.chars().count() > 300 {
        return Err(CommandError::InvalidInput(
            "title must be 1-80 characters and body at most 300".into(),
        ));
    }
    if !preferences::load(&preferences_path(&app)?).notifications {
        return Ok(false);
    }
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| CommandError::Platform(e.to_string()))?;
    Ok(true)
}
