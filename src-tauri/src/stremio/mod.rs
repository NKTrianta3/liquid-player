//! Client for the Stremio addon protocol. Only direct http(s) streams are playable.
mod parser;
mod scorer;

use crate::error::{AppError, Result};
use futures::future::join_all;
use serde::{Deserialize, Serialize};
use std::time::Duration;

pub use parser::ParsedStream;

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct BehaviorHints {
    pub filename: Option<String>,
    pub video_hash: Option<String>,
    pub video_size: Option<u64>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct RawStream {
    pub url: Option<String>,
    pub name: Option<String>,
    pub title: Option<String>,
    pub description: Option<String>,
    pub behavior_hints: BehaviorHints,
}

#[derive(Deserialize)]
struct StreamResponse {
    #[serde(default)]
    streams: Vec<serde_json::Value>,
}

#[derive(Serialize)]
pub struct StreamResult {
    /// Best first.
    pub streams: Vec<ParsedStream>,
    /// Streams without a direct URL (e.g. infoHash only).
    pub unplayable: usize,
    pub failed_addons: usize,
}

fn addon_base(manifest: &str) -> Result<String> {
    let url = manifest.trim().replacen("stremio://", "https://", 1);
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(AppError::Msg("URL addon non valido".into()));
    }
    url.strip_suffix("/manifest.json")
        .map(str::to_owned)
        .ok_or_else(|| AppError::Msg("l'URL deve terminare con /manifest.json".into()))
}

#[tauri::command]
pub async fn addon_check(client: tauri::State<'_, reqwest::Client>, manifest: String) -> Result<String> {
    let url = format!("{}/manifest.json", addon_base(&manifest)?);
    let value: serde_json::Value = client.get(url).send().await?.error_for_status()?.json().await?;
    value
        .get("name")
        .and_then(|n| n.as_str())
        .map(str::to_owned)
        .ok_or_else(|| AppError::Msg("manifest non valido".into()))
}

async fn query_addon(client: &reqwest::Client, manifest: &str, path: &str) -> Result<Vec<RawStream>> {
    let url = format!("{}/stream/{path}.json", addon_base(manifest)?);
    let res: StreamResponse = client
        .get(url)
        .timeout(Duration::from_secs(12))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    // One malformed entry must not discard the whole addon.
    Ok(res.streams.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect())
}

/// `id` is `tt123` for films and `tt123:season:episode` for series.
#[tauri::command]
pub async fn find_streams(
    client: tauri::State<'_, reqwest::Client>,
    addons: Vec<String>,
    media_type: String,
    id: String,
    language: String,
    resolution: String,
) -> Result<StreamResult> {
    let kind = if media_type == "movie" { "movie" } else { "series" };
    if !id.starts_with("tt") || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == ':') {
        return Err(AppError::Msg("identificativo IMDb non valido".into()));
    }
    let path = format!("{kind}/{id}");
    let answers = join_all(addons.iter().map(|a| query_addon(&client, a, &path))).await;

    let mut streams = Vec::new();
    let (mut unplayable, mut failed_addons) = (0, 0);
    for answer in answers {
        match answer {
            Ok(list) => {
                for raw in list {
                    match raw.url.as_deref() {
                        Some(u) if u.starts_with("http://") || u.starts_with("https://") => {
                            streams.push(parser::parse(&raw, u.to_owned()))
                        }
                        _ => unplayable += 1,
                    }
                }
            }
            Err(_) => failed_addons += 1,
        }
    }
    scorer::sort(&mut streams, &language, &resolution);
    Ok(StreamResult { streams, unplayable, failed_addons })
}
