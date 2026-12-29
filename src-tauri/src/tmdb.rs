use crate::error::{AppError, Result};
use serde_json::Value;
use std::collections::HashMap;

const BASE: &str = "https://api.themoviedb.org/3";
const ALLOWED: [&str; 7] = ["/trending/", "/discover/", "/movie/", "/tv/", "/search/", "/person/", "/genre/"];

async fn request(
    client: &reqwest::Client,
    key: &str,
    path: &str,
    query: &HashMap<String, String>,
    language: &str,
) -> Result<Value> {
    let mut req = client.get(format!("{BASE}{path}")).query(query).query(&[("language", language)]);
    // v4 read tokens are JWTs, v3 keys are short hex strings.
    req = if key.starts_with("eyJ") { req.bearer_auth(key) } else { req.query(&[("api_key", key)]) };
    Ok(req.send().await?.error_for_status()?.json().await?)
}

fn needs_fallback(v: &Value) -> bool {
    match v {
        Value::Object(m) => m.iter().any(|(k, v)| {
            (matches!(k.as_str(), "overview" | "biography") && v.as_str() == Some("")) || needs_fallback(v)
        }),
        Value::Array(a) => a.iter().any(needs_fallback),
        _ => false,
    }
}

/// Fill empty strings in `primary` with the values from `fallback`, matching array items by id.
fn merge(primary: &mut Value, fallback: &Value) {
    match (primary, fallback) {
        (Value::Object(p), Value::Object(f)) => {
            for (k, v) in p.iter_mut() {
                if let Some(other) = f.get(k) {
                    merge(v, other);
                }
            }
        }
        (Value::Array(p), Value::Array(f)) => {
            for item in p.iter_mut() {
                if let Some(other) = f.iter().find(|o| o.get("id").is_some() && o.get("id") == item.get("id")) {
                    merge(item, other);
                }
            }
        }
        (p, f) if p.as_str() == Some("") => *p = f.clone(),
        _ => {}
    }
}

#[tauri::command]
pub async fn tmdb_get(
    client: tauri::State<'_, reqwest::Client>,
    key: String,
    path: String,
    query: HashMap<String, String>,
) -> Result<Value> {
    if key.trim().is_empty() {
        return Err(AppError::Msg("Inserisci la API key di TMDB nelle Impostazioni".into()));
    }
    if !ALLOWED.iter().any(|p| path.starts_with(p)) || path.contains("..") || path.contains(['?', '#']) {
        return Err(AppError::Msg("percorso TMDB non consentito".into()));
    }
    let mut data = request(&client, key.trim(), &path, &query, "it-IT").await?;
    if needs_fallback(&data) {
        if let Ok(en) = request(&client, key.trim(), &path, &query, "en-US").await {
            merge(&mut data, &en);
        }
    }
    Ok(data)
}
