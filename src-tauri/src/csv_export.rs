//! CSV serialisation for member exports.
//!
//! Cells that a spreadsheet would interpret as a formula (leading `=`, `+`,
//! `-`, `@`, tab or carriage return) are prefixed with `'` (OWASP CSV
//! injection guidance). Quoting/escaping is handled by the `csv` crate.

use serde::Deserialize;

use crate::error::{CommandError, CommandResult};

pub const MAX_ROWS: usize = 10_000;
const MAX_CELL_CHARS: usize = 500;

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MemberRow {
    pub name: String,
    pub email: String,
    pub role: String,
    pub plan: String,
    pub membership_status: String,
    pub joined: String,
}

const HEADERS: [&str; 6] = ["Name", "Email", "Role", "Plan", "Membership status", "Joined"];
const ROLES: [&str; 3] = ["owner", "admin", "member"];
const STATUSES: [&str; 5] = ["active", "pending", "inactive", "expired", "none"];

/// Neutralise spreadsheet formula prefixes.
pub fn sanitize_cell(value: &str) -> String {
    match value.chars().next() {
        Some('=' | '+' | '-' | '@' | '\t' | '\r') => format!("'{value}"),
        _ => value.to_owned(),
    }
}

fn validate_row(index: usize, row: &MemberRow) -> CommandResult<()> {
    let fields = [
        &row.name,
        &row.email,
        &row.role,
        &row.plan,
        &row.membership_status,
        &row.joined,
    ];
    if fields.iter().any(|f| f.chars().count() > MAX_CELL_CHARS) {
        return Err(CommandError::InvalidInput(format!("row {index}: a value is too long")));
    }
    if !row.email.contains('@') {
        return Err(CommandError::InvalidInput(format!("row {index}: invalid email")));
    }
    if !ROLES.contains(&row.role.as_str()) {
        return Err(CommandError::InvalidInput(format!("row {index}: unknown role")));
    }
    if !STATUSES.contains(&row.membership_status.as_str()) {
        return Err(CommandError::InvalidInput(format!(
            "row {index}: unknown membership status"
        )));
    }
    Ok(())
}

/// Validate and serialise rows to a CSV document (with header row, CRLF line endings).
pub fn members_to_csv(rows: &[MemberRow]) -> CommandResult<String> {
    if rows.len() > MAX_ROWS {
        return Err(CommandError::InvalidInput(format!(
            "at most {MAX_ROWS} rows can be exported"
        )));
    }
    for (i, row) in rows.iter().enumerate() {
        validate_row(i + 1, row)?;
    }
    let mut writer = csv::WriterBuilder::new()
        .terminator(csv::Terminator::CRLF)
        .from_writer(Vec::new());
    writer
        .write_record(HEADERS)
        .map_err(|e| CommandError::Serialize(e.to_string()))?;
    for row in rows {
        writer
            .write_record([
                sanitize_cell(&row.name),
                sanitize_cell(&row.email),
                sanitize_cell(&row.role),
                sanitize_cell(&row.plan),
                sanitize_cell(&row.membership_status),
                sanitize_cell(&row.joined),
            ])
            .map_err(|e| CommandError::Serialize(e.to_string()))?;
    }
    let bytes = writer
        .into_inner()
        .map_err(|e| CommandError::Serialize(e.to_string()))?;
    String::from_utf8(bytes).map_err(|e| CommandError::Serialize(e.to_string()))
}

/// Restrict the suggested file name to a safe basename ending in `.csv`.
pub fn safe_file_name(suggested: &str) -> CommandResult<String> {
    let trimmed = suggested.trim();
    if trimmed.is_empty() || trimmed.len() > 100 {
        return Err(CommandError::InvalidInput("file name must be 1-100 characters".into()));
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        || trimmed.starts_with('.')
    {
        return Err(CommandError::InvalidInput(
            "file name may only contain letters, numbers, '-', '_' and '.'".into(),
        ));
    }
    Ok(if trimmed.to_ascii_lowercase().ends_with(".csv") {
        trimmed.to_owned()
    } else {
        format!("{trimmed}.csv")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(name: &str) -> MemberRow {
        MemberRow {
            name: name.into(),
            email: "ada@example.test".into(),
            role: "member".into(),
            plan: "Monthly".into(),
            membership_status: "active".into(),
            joined: "2026-01-05".into(),
        }
    }

    #[test]
    fn serializes_header_and_rows_with_crlf() {
        let csv = members_to_csv(&[row("Ada Lovelace")]).unwrap();
        assert_eq!(
            csv,
            "Name,Email,Role,Plan,Membership status,Joined\r\nAda Lovelace,ada@example.test,member,Monthly,active,2026-01-05\r\n"
        );
    }

    #[test]
    fn quotes_commas_quotes_and_newlines() {
        let csv = members_to_csv(&[row("Lovelace, \"Ada\"\nCountess")]).unwrap();
        assert!(csv.contains("\"Lovelace, \"\"Ada\"\"\nCountess\""));
    }

    #[test]
    fn neutralises_formula_injection() {
        for evil in ["=HYPERLINK(\"x\")", "+1", "-2", "@SUM(A1)", "\tcmd"] {
            let csv = members_to_csv(&[row(evil)]).unwrap();
            let second_line = csv.lines().nth(1).unwrap();
            assert!(
                second_line.starts_with("'") || second_line.starts_with("\"'"),
                "not escaped: {second_line}"
            );
        }
        assert_eq!(sanitize_cell("plain"), "plain");
    }

    #[test]
    fn empty_export_has_only_headers() {
        assert_eq!(
            members_to_csv(&[]).unwrap(),
            "Name,Email,Role,Plan,Membership status,Joined\r\n"
        );
    }

    #[test]
    fn rejects_invalid_rows() {
        let mut bad = row("x");
        bad.role = "superuser".into();
        assert!(matches!(members_to_csv(&[bad]), Err(CommandError::InvalidInput(_))));

        let mut bad = row("x");
        bad.email = "no-at-sign".into();
        assert!(members_to_csv(&[bad]).is_err());

        let mut bad = row("x");
        bad.name = "a".repeat(MAX_CELL_CHARS + 1);
        assert!(members_to_csv(&[bad]).is_err());
    }

    #[test]
    fn rejects_too_many_rows() {
        let rows = vec![row("x"); MAX_ROWS + 1];
        assert!(members_to_csv(&rows).is_err());
    }

    #[test]
    fn file_names_are_sanitised() {
        assert_eq!(safe_file_name("members-2026").unwrap(), "members-2026.csv");
        assert_eq!(safe_file_name("export.CSV").unwrap(), "export.CSV");
        assert!(safe_file_name("../etc/passwd").is_err());
        assert!(safe_file_name("C:\\Windows\\x").is_err());
        assert!(safe_file_name(".hidden").is_err());
        assert!(safe_file_name("").is_err());
    }
}
