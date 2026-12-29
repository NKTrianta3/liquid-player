//! OpenSubtitles hash: file size + sum of the u64 words in the first and last 64 KiB.
use crate::error::{AppError, Result};
use reqwest::{header, StatusCode};

const CHUNK: u64 = 65_536;

pub fn compute(size: u64, head: &[u8], tail: &[u8]) -> String {
    let sum = head.chunks_exact(8).chain(tail.chunks_exact(8)).fold(size, |acc, c| {
        let mut word = [0u8; 8];
        word.copy_from_slice(c);
        acc.wrapping_add(u64::from_le_bytes(word))
    });
    format!("{sum:016x}")
}

async fn range(client: &reqwest::Client, url: &str, from: u64) -> Result<(u64, Vec<u8>)> {
    let res = client
        .get(url)
        .header(header::RANGE, format!("bytes={from}-{}", from + CHUNK - 1))
        .send()
        .await?;
    // A 200 would mean downloading the whole video: refuse.
    if res.status() != StatusCode::PARTIAL_CONTENT {
        return Err(AppError::Msg("il server non supporta le richieste Range".into()));
    }
    let total = res
        .headers()
        .get(header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.rsplit('/').next())
        .and_then(|v| v.parse().ok())
        .ok_or_else(|| AppError::Msg("dimensione del file sconosciuta".into()))?;
    Ok((total, res.bytes().await?.to_vec()))
}

pub async fn remote(client: &reqwest::Client, url: &str) -> Result<String> {
    let (size, head) = range(client, url, 0).await?;
    if size < CHUNK {
        return Err(AppError::Msg("file troppo piccolo".into()));
    }
    let (_, tail) = range(client, url, size - CHUNK).await?;
    Ok(compute(size, &head, &tail))
}

#[cfg(test)]
mod tests {
    #[test]
    fn sums_words_and_wraps() {
        let mut head = vec![0u8; 16];
        head[0] = 1;
        head[8] = 2;
        assert_eq!(super::compute(10, &head, &[0; 8]), "000000000000000d");
        assert_eq!(super::compute(1, &[0xff; 8], &[]), "0000000000000000");
    }
}
