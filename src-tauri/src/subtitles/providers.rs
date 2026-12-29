use super::SubtitleRequest;
use crate::error::{AppError, Result};
use serde_json::{json, Value};
use std::io::{Cursor, Read};

const OS_API: &str = "https://api.opensubtitles.com/api/v1";
const MAX_SUB_BYTES: u64 = 4 * 1024 * 1024;

pub struct Subtitle {
    pub bytes: Vec<u8>,
    pub extension: &'static str,
}

fn imdb_number(id: &str) -> Option<u64> {
    id.trim_start_matches("tt").parse().ok()
}

async fn os_search(client: &reqwest::Client, key: &str, query: &[(&str, String)]) -> Result<Vec<Value>> {
    // The API asks for alphabetically ordered parameters.
    let mut query = query.to_vec();
    query.sort_by(|a, b| a.0.cmp(b.0));
    let v: Value = client
        .get(format!("{OS_API}/subtitles"))
        .header("Api-Key", key)
        .query(&query)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(v["data"].as_array().cloned().unwrap_or_default())
}

async fn os_download(client: &reqwest::Client, key: &str, item: &Value) -> Result<Subtitle> {
    let file_id = item["attributes"]["files"][0]["file_id"]
        .as_u64()
        .ok_or_else(|| AppError::Msg("risultato senza file".into()))?;
    let v: Value = client
        .post(format!("{OS_API}/download"))
        .header("Api-Key", key)
        .json(&json!({ "file_id": file_id, "sub_format": "srt" }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let link = v["link"].as_str().ok_or_else(|| AppError::Msg("download non disponibile (quota?)".into()))?;
    let bytes = client.get(link).send().await?.error_for_status()?.bytes().await?;
    Ok(Subtitle { bytes: bytes.to_vec(), extension: "srt" })
}

/// Priority 2: only results that the service marks as made for this exact file.
pub async fn by_hash(client: &reqwest::Client, key: &str, hash: &str, lang: &str) -> Result<Option<Subtitle>> {
    let found = os_search(client, key, &[("languages", lang.into()), ("moviehash", hash.into())]).await?;
    match found.iter().find(|i| i["attributes"]["moviehash_match"] == Value::Bool(true)) {
        Some(item) => Ok(Some(os_download(client, key, item).await?)),
        None => Ok(None),
    }
}

fn matches_release(release: &str, wanted: &str) -> bool {
    let r = release.to_ascii_lowercase().replace(['.', '_', ' ', '-'], "");
    match wanted {
        "WEB-DL" => r.contains("webdl") || r.contains("webrip"),
        "BluRay" => r.contains("bluray") || r.contains("bdrip") || r.contains("remux"),
        "HDTV" => r.contains("hdtv"),
        _ => false,
    }
}

/// Priority 3 on OpenSubtitles: title metadata, filtered by release type and frame rate.
pub async fn by_release(client: &reqwest::Client, key: &str, req: &SubtitleRequest) -> Result<Option<Subtitle>> {
    let Some(imdb) = imdb_number(&req.imdb_id) else { return Ok(None) };
    let mut query = vec![("languages", req.language.clone())];
    match (req.season, req.episode) {
        (Some(s), Some(e)) => query.extend([
            ("parent_imdb_id", imdb.to_string()),
            ("season_number", s.to_string()),
            ("episode_number", e.to_string()),
        ]),
        _ => query.push(("imdb_id", imdb.to_string())),
    }
    if let Some(year) = req.year {
        if req.season.is_none() {
            query.push(("year", year.to_string()));
        }
    }
    let found = os_search(client, key, &query).await?;
    let best = found.iter().find(|item| {
        let a = &item["attributes"];
        let release_ok = req
            .release_type
            .as_deref()
            .is_none_or(|w| a["release"].as_str().is_some_and(|r| matches_release(r, w)));
        let fps_ok = match (req.fps, a["fps"].as_f64()) {
            (Some(video), Some(sub)) if sub > 0.0 => (video - sub).abs() < 0.05,
            _ => true,
        };
        release_ok && fps_ok
    });
    match best {
        Some(item) => Ok(Some(os_download(client, key, item).await?)),
        None => Ok(None),
    }
}

fn unzip_first(bytes: &[u8]) -> Result<Option<Subtitle>> {
    let bad = |_| AppError::Msg("archivio sottotitoli non valido".into());
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).map_err(bad)?;
    for i in 0..archive.len() {
        let file = archive.by_index(i).map_err(bad)?;
        let name = file.name().to_ascii_lowercase();
        let Some(extension) = ["srt", "ass", "vtt"].into_iter().find(|e| name.ends_with(&format!(".{e}"))) else {
            continue;
        };
        let mut out = Vec::new();
        file.take(MAX_SUB_BYTES).read_to_end(&mut out)?;
        return Ok(Some(Subtitle { bytes: out, extension }));
    }
    Ok(None)
}

/// Priority 3 on SubDL.
pub async fn subdl(client: &reqwest::Client, key: &str, req: &SubtitleRequest) -> Result<Option<Subtitle>> {
    let mut query = vec![
        ("api_key", key.to_owned()),
        ("imdb_id", req.imdb_id.clone()),
        ("languages", req.language.to_uppercase()),
        ("type", if req.season.is_some() { "tv" } else { "movie" }.to_owned()),
    ];
    if let (Some(s), Some(e)) = (req.season, req.episode) {
        query.extend([("season_number", s.to_string()), ("episode_number", e.to_string())]);
    }
    let v: Value = client
        .get("https://api.subdl.com/api/v1/subtitles")
        .query(&query)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let list = v["subtitles"].as_array().cloned().unwrap_or_default();
    let best = list.iter().find(|s| {
        req.release_type
            .as_deref()
            .is_none_or(|w| s["release_name"].as_str().is_some_and(|r| matches_release(r, w)))
    });
    let Some(path) = best.and_then(|s| s["url"].as_str()).filter(|p| p.starts_with('/')) else {
        return Ok(None);
    };
    let zipped = client.get(format!("https://dl.subdl.com{path}")).send().await?.error_for_status()?.bytes().await?;
    unzip_first(&zipped)
}
