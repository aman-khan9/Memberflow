use serde::{Serialize, Serializer};

/// Errors returned to the webview. Messages are user-safe; no paths or secrets
/// beyond what the user chose themselves.
#[derive(Debug, thiserror::Error)]
pub enum CommandError {
    #[error("invalid input: {0}")]
    InvalidInput(String),
    #[error("could not write the file: {0}")]
    Io(#[from] std::io::Error),
    #[error("could not serialize data: {0}")]
    Serialize(String),
    #[error("{0}")]
    Platform(String),
}

impl Serialize for CommandError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type CommandResult<T> = Result<T, CommandError>;
