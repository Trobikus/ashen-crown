mod launch;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  // Das Launcher-Token steht nur beim Prozessstart in der Umgebung. Sofort
  // einlesen und aus der Umgebung löschen, damit Kindprozesse es nicht erben.
  let launch_context = launch::LaunchContext::take_from_env();

  tauri::Builder::default()
    .manage(launch::LaunchState::new(launch_context))
    .invoke_handler(tauri::generate_handler![launch::grimoire_launch_context])
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_process::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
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
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
