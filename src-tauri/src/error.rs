use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("errore di rete: {0}")]
    Http(reqwest::Error),
    #[error("errore del player: {0}")]
    Mpv(String),
    #[error("errore su file: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Msg(String),
}

/// URLs can carry API keys or debrid tokens: never let them reach the UI or logs.
impl From<reqwest::Error> for AppError {
    fn from(e: reqwest::Error) -> Self {
        AppError::Http(e.without_url())
    }
}

impl From<libmpv2::Error> for AppError {
    fn from(e: libmpv2::Error) -> Self {
        AppError::Mpv(e.to_string())
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, AppError>;
