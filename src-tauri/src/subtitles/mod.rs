//! Priority 1 (embedded tracks) is handled by the player UI. This covers 2 and 3.
mod hash;
mod providers;

use crate::error::{AppError, Result};
use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleRequest {
    pub video_url: String,
    pub video_hash: Option<String>,
    pub imdb_id: String,
    pub language: String, // ISO 639-1
    pub season: Option<u32>,
    pub episode: Option<u32>,
    pub year: Option<u32>,
    pub release_type: Option<String>,
    pub fps: Option<f64>,
}

#[derive(Serialize)]
pub struct SubtitleFile {
    pub path: String,
    /// "hash" (exact file) or "release" (may need manual sync).
    pub matched: &'static str,
}

#[tauri::command]
pub async fn fetch_subtitle(
    app: tauri::AppHandle,
    client: tauri::State<'_, reqwest::Client>,
    request: SubtitleRequest,
    open_subtitles_key: String,
    subdl_key: String,
) -> Result<Option<SubtitleFile>> {
    if request.language.len() != 2 || !request.language.chars().all(|c| c.is_ascii_lowercase()) {
        return Err(AppError::Msg("lingua non valida".into()));
    }
    let mut found = None;

    if !open_subtitles_key.is_empty() {
        let hash = match &request.video_hash {
            Some(h) if h.len() == 16 && h.chars().all(|c| c.is_ascii_hexdigit()) => Some(h.clone()),
            _ => hash::remote(&client, &request.video_url).await.ok(),
        };
        if let Some(h) = hash {
            if let Ok(Some(s)) = providers::by_hash(&client, &open_subtitles_key, &h, &request.language).await {
                found = Some((s, "hash"));
            }
        }
        if found.is_none() {
            if let Ok(Some(s)) = providers::by_release(&client, &open_subtitles_key, &request).await {
                found = Some((s, "release"));
            }
        }
    }
    if found.is_none() && !subdl_key.is_empty() {
        found = providers::subdl(&client, &subdl_key, &request).await?.map(|s| (s, "release"));
    }

    let Some((subtitle, matched)) = found else { return Ok(None) };
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| AppError::Msg(e.to_string()))?
        .join("subtitles");
    std::fs::create_dir_all(&dir)?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let path = dir.join(format!("{stamp}.{}", subtitle.extension));
    std::fs::write(&path, subtitle.bytes)?;
    Ok(Some(SubtitleFile { path: path.to_string_lossy().into_owned(), matched }))
}
