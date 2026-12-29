use super::ParsedStream;
use std::cmp::Reverse;

const LADDER: [&str; 4] = ["4K", "1080p", "720p", "480p"];

fn language_rank(s: &ParsedStream, wanted: &str) -> u8 {
    if s.languages.contains(&wanted) {
        0
    } else if s.languages.contains(&"MULTI") {
        1
    } else if s.languages.is_empty() {
        2 // untagged releases are usually original audio
    } else {
        3
    }
}

/// Lower is better. At equal distance, the lower resolution wins (safer to stream).
fn resolution_rank(found: &str, wanted: &str) -> usize {
    let pos = |r: &str| LADDER.iter().position(|x| *x == r).unwrap_or(LADDER.len());
    let (f, w) = (pos(found), pos(wanted));
    f.abs_diff(w) * 2 + usize::from(f < w)
}

/// Order: language, then resolution, then debrid cache, then seeders and size.
pub fn sort(streams: &mut [ParsedStream], language: &str, resolution: &str) {
    streams.sort_by_key(|s| {
        (
            language_rank(s, language),
            resolution_rank(s.resolution, resolution),
            !s.cached,
            Reverse(s.seeders),
            Reverse(s.size_bytes),
        )
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::stremio::{parser::parse, RawStream};

    fn stream(name: &str) -> ParsedStream {
        parse(&RawStream { name: Some(name.into()), ..Default::default() }, name.into())
    }

    #[test]
    fn language_beats_resolution_which_beats_cache() {
        let mut list = vec![stream("[RD+] 1080p ENG"), stream("720p ITA"), stream("1080p ITA"), stream("[RD+] 1080p ITA")];
        sort(&mut list, "ITA", "1080p");
        let order: Vec<_> = list.iter().map(|s| s.url.as_str()).collect();
        assert_eq!(order, ["[RD+] 1080p ITA", "1080p ITA", "720p ITA", "[RD+] 1080p ENG"]);
    }
}
