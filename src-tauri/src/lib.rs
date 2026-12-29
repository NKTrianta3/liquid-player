mod error;
mod player;
mod stremio;
mod subtitles;
mod tmdb;

use tauri_plugin_sql::{Migration, MigrationKind};

pub fn run() {
    let migrations = vec![Migration {
        version: 1,
        description: "init",
        sql: include_str!("../migrations/001_init.sql"),
        kind: MigrationKind::Up,
    }];

    let client = reqwest::Client::builder()
        .user_agent("LiquidPlayer v0.1.0")
        .connect_timeout(std::time::Duration::from_secs(8))
        .timeout(std::time::Duration::from_secs(20))
        .build();
    let client = match client {
        Ok(c) => c,
        Err(e) => {
            eprintln!("HTTP client init failed: {e}");
            return;
        }
    };

    let result = tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().add_migrations("sqlite:app.db", migrations).build())
        .plugin(tauri_plugin_dialog::init())
        .manage(client)
        .manage(player::PlayerState::default())
        .invoke_handler(tauri::generate_handler![
            tmdb::tmdb_get,
            stremio::addon_check,
            stremio::find_streams,
            subtitles::fetch_subtitle,
            player::player_load,
            player::player_stop,
            player::player_set,
            player::player_seek,
            player::player_tracks,
            player::player_sub_add,
            player::player_snapshot,
        ])
        .run(tauri::generate_context!());

    if let Err(e) = result {
        eprintln!("application error: {e}");
    }
}
