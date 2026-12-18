fn main() {
    // Declare the app's own commands so capabilities can grant them individually
    // (generates `allow-<command>` permissions). Commands not listed in a
    // capability are denied to the webview.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            "export_members_csv",
            "get_preferences",
            "set_preferences",
            "notify",
        ])),
    )
    .expect("failed to run tauri-build");
}
