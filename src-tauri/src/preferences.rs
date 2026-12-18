//! Local, non-sensitive preferences stored as JSON in the app config directory.
//! Never store tokens or personal data here: the session lives in memory only.

use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::{CommandError, CommandResult};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
    #[default]
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Preferences {
    pub theme: Theme,
    pub page_size: u16,
    pub notifications: bool,
    /// Last organization the user viewed (an ID, not a secret).
    pub last_organization_id: Option<String>,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            theme: Theme::System,
            page_size: 25,
            notifications: true,
            last_organization_id: None,
        }
    }
}

fn is_uuid(value: &str) -> bool {
    value.len() == 36
        && value.chars().enumerate().all(|(i, c)| match i {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_hexdigit(),
        })
}

impl Preferences {
    pub fn validate(&self) -> CommandResult<()> {
        if !(10..=100).contains(&self.page_size) {
            return Err(CommandError::InvalidInput(
                "page size must be between 10 and 100".into(),
            ));
        }
        if let Some(id) = &self.last_organization_id {
            if !is_uuid(id) {
                return Err(CommandError::InvalidInput("organization id must be a UUID".into()));
            }
        }
        Ok(())
    }
}

/// Load preferences; a missing or corrupt file yields defaults (never an error the user must fix).
pub fn load(path: &Path) -> Preferences {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Preferences>(&raw).ok())
        .filter(|p| p.validate().is_ok())
        .unwrap_or_default()
}

/// Validate, then write atomically (temp file + rename).
pub fn save(path: &Path, prefs: &Preferences) -> CommandResult<()> {
    prefs.validate()?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let json = serde_json::to_string_pretty(prefs).map_err(|e| CommandError::Serialize(e.to_string()))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_through_disk() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("nested").join("preferences.json");
        let prefs = Preferences {
            theme: Theme::Dark,
            page_size: 50,
            notifications: false,
            last_organization_id: Some("3f0b6d4e-8a7b-4c1d-9e2f-1a2b3c4d5e6f".into()),
        };
        save(&path, &prefs).unwrap();
        assert_eq!(load(&path), prefs);
    }

    #[test]
    fn missing_or_corrupt_file_gives_defaults() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("preferences.json");
        assert_eq!(load(&path), Preferences::default());
        fs::write(&path, "{not json").unwrap();
        assert_eq!(load(&path), Preferences::default());
        fs::write(
            &path,
            r#"{"theme":"dark","pageSize":5000,"notifications":true,"lastOrganizationId":null}"#,
        )
        .unwrap();
        assert_eq!(load(&path), Preferences::default());
    }

    #[test]
    fn rejects_invalid_values() {
        let p = Preferences {
            page_size: 5,
            ..Default::default()
        };
        assert!(p.validate().is_err());
        let p = Preferences {
            last_organization_id: Some("../../etc".into()),
            ..Default::default()
        };
        assert!(p.validate().is_err());
    }

    #[test]
    fn unknown_fields_and_bad_enums_are_rejected_on_deserialize() {
        assert!(serde_json::from_str::<Preferences>(
            r#"{"theme":"neon","pageSize":25,"notifications":true,"lastOrganizationId":null}"#
        )
        .is_err());
        assert!(serde_json::from_str::<Preferences>(
            r#"{"theme":"dark","pageSize":25,"notifications":true,"lastOrganizationId":null,"accessToken":"x"}"#
        )
        .is_err());
    }

    #[test]
    fn invalid_preferences_are_not_saved() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("preferences.json");
        let p = Preferences {
            page_size: 0,
            ..Default::default()
        };
        assert!(save(&path, &p).is_err());
        assert!(!path.exists());
    }
}
