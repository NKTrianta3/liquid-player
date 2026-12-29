use super::RawStream;
use regex::Regex;
use serde::Serialize;
use std::sync::LazyLock;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedStream {
    pub url: String,
    pub resolution: &'static str, // "4K" | "1080p" | "720p" | "480p"
    pub hdr: Vec<&'static str>,
    pub codec: Option<&'static str>,
    pub languages: Vec<&'static str>,
    pub cached: bool,
    pub seeders: u32,
    pub size_bytes: u64,
    pub release_type: Option<&'static str>,
    pub file_name: Option<String>,
    pub video_hash: Option<String>,
}

fn re(pattern: &str) -> Regex {
    // Patterns are compile-time constants covered by the tests below.
    Regex::new(pattern).unwrap_or_else(|e| panic!("invalid built-in regex: {e}"))
}

type Table = LazyLock<Vec<(Regex, &'static str)>>;

fn table(rows: &[(&str, &'static str)]) -> Vec<(Regex, &'static str)> {
    rows.iter().map(|(p, v)| (re(p), *v)).collect()
}

static RESOLUTION: Table = LazyLock::new(|| {
    table(&[
        (r"(?i)\b(2160p|4k|uhd)\b", "4K"),
        (r"(?i)\b1080[pi]\b", "1080p"),
        (r"(?i)\b720p\b", "720p"),
        (r"(?i)\b(480p|576p|dvdrip)\b", "480p"),
    ])
});
static HDR: Table = LazyLock::new(|| {
    table(&[(r"(?i)\b(dv|dovi|dolby[ ._-]?vision)\b", "DV"), (r"(?i)\bhdr(10)?(\+|\b)", "HDR10")])
});
static CODEC: Table = LazyLock::new(|| {
    table(&[
        (r"(?i)\b(hevc|[hx][ ._]?265)\b", "HEVC"),
        (r"(?i)\bav1\b", "AV1"),
        (r"(?i)\b(avc|[hx][ ._]?264)\b", "H.264"),
    ])
});
static LANGUAGE: Table = LazyLock::new(|| {
    table(&[
        (r"(?i)\b(ita|italian|italiano)\b|🇮🇹", "ITA"),
        (r"(?i)\b(eng|english)\b|🇬🇧|🇺🇸", "ENG"),
        (r"(?i)\b(jap|jpn|japanese)\b|🇯🇵", "JAP"),
        (r"(?i)\b(multi|dual[ ._-]?audio)\b", "MULTI"),
    ])
});
static RELEASE: Table = LazyLock::new(|| {
    table(&[
        (r"(?i)\bweb[ ._-]?(dl|rip)\b", "WEB-DL"),
        (r"(?i)\b(blu[ ._-]?ray|bdrip|bdremux|remux)\b", "BluRay"),
        (r"(?i)\bhdtv\b", "HDTV"),
    ])
});
static CACHED: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)\[(rd|ad|tb|pm|dl)\+\]|⚡"));
static SEEDERS: LazyLock<Regex> = LazyLock::new(|| re(r"(?:👤|(?i:seeders?:))\s*(\d+)"));
static SIZE: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)(\d+(?:[.,]\d+)?)\s*(gb|gib|mb|mib)\b"));

fn first(t: &Table, text: &str) -> Option<&'static str> {
    t.iter().find(|(r, _)| r.is_match(text)).map(|(_, v)| *v)
}

fn all(t: &Table, text: &str) -> Vec<&'static str> {
    t.iter().filter(|(r, _)| r.is_match(text)).map(|(_, v)| *v).collect()
}

pub fn parse(raw: &RawStream, url: String) -> ParsedStream {
    let hints = &raw.behavior_hints;
    let text = [&raw.name, &raw.title, &raw.description, &hints.filename]
        .into_iter()
        .flatten()
        .map(String::as_str)
        .collect::<Vec<_>>()
        .join("\n")
        // `_` counts as a word character, which would break \b matching.
        .replace('_', " ");

    let size_from_text = SIZE.captures(&text).and_then(|c| {
        let n: f64 = c[1].replace(',', ".").parse().ok()?;
        let unit = if c[2].to_ascii_lowercase().starts_with('g') { 1u64 << 30 } else { 1 << 20 };
        Some((n * unit as f64) as u64)
    });

    ParsedStream {
        url,
        resolution: first(&RESOLUTION, &text).unwrap_or("480p"),
        hdr: all(&HDR, &text),
        codec: first(&CODEC, &text),
        languages: all(&LANGUAGE, &text),
        cached: CACHED.is_match(&text),
        seeders: SEEDERS.captures(&text).and_then(|c| c[1].parse().ok()).unwrap_or(0),
        size_bytes: hints.video_size.or(size_from_text).unwrap_or(0),
        release_type: first(&RELEASE, &text),
        file_name: hints.filename.clone(),
        video_hash: hints.video_hash.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_a_typical_stream() {
        let raw = RawStream {
            name: Some("[RD+] Addon\n4k DV | HDR".into()),
            title: Some("Film.2024.2160p.WEB-DL.HEVC_GRP\n👤 42 💾 18.5 GB\n🇮🇹 / 🇬🇧".into()),
            ..Default::default()
        };
        let s = parse(&raw, "https://x".into());
        assert_eq!(s.resolution, "4K");
        assert_eq!(s.hdr, vec!["DV", "HDR10"]);
        assert_eq!(s.codec, Some("HEVC"));
        assert_eq!(s.languages, vec!["ITA", "ENG"]);
        assert!(s.cached);
        assert_eq!(s.seeders, 42);
        assert_eq!(s.release_type, Some("WEB-DL"));
        assert!(s.size_bytes > 18 << 30);
    }

    #[test]
    fn download_marker_is_not_cached() {
        let raw = RawStream { name: Some("[RD download] 720p".into()), ..Default::default() };
        let s = parse(&raw, "https://x".into());
        assert!(!s.cached);
        assert_eq!(s.resolution, "720p");
    }
}
