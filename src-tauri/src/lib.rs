// © 2026 BehnoodShafiei (Behnooddev) (VoidRoot)
use tauri_plugin_sql::{Migration, MigrationKind};

fn managed_files_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    let mut directory = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    ensure_real_directory(&directory)?;
    directory.push("Documents");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    ensure_real_directory(&directory)?;
    directory.push("Files");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    ensure_real_directory(&directory)?;
    Ok(directory)
}

fn ensure_real_directory(path: &std::path::Path) -> Result<(), String> {
    let metadata = std::fs::symlink_metadata(path).map_err(|error| error.to_string())?;
    if !metadata.is_dir() || metadata.file_type().is_symlink() {
        return Err("Application storage path must be a real directory".into());
    }
    Ok(())
}

fn write_new_managed_file(path: std::path::PathBuf, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|error| error.to_string())?;
    if let Err(error) = file.write_all(bytes).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = std::fs::remove_file(path);
        return Err(error.to_string());
    }
    Ok(())
}

fn safe_storage_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 120
        && name.bytes().all(|byte| {
            byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_' || byte == b'.'
        })
        && !name.contains("..")
}

fn decode_base64(value: &str) -> Result<Vec<u8>, String> {
    fn digit(byte: u8) -> Option<u8> {
        match byte {
            b'A'..=b'Z' => Some(byte - b'A'),
            b'a'..=b'z' => Some(byte - b'a' + 26),
            b'0'..=b'9' => Some(byte - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let input = value.as_bytes();
    if input.len() % 4 != 0 {
        return Err("Invalid base64 attachment data".into());
    }
    let mut output = Vec::with_capacity(input.len() / 4 * 3);
    for (index, chunk) in input.chunks_exact(4).enumerate() {
        let last = index + 1 == input.len() / 4;
        let a = digit(chunk[0]).ok_or("Invalid base64 attachment data")?;
        let b = digit(chunk[1]).ok_or("Invalid base64 attachment data")?;
        let c = if chunk[2] == b'=' {
            0
        } else {
            digit(chunk[2]).ok_or("Invalid base64 attachment data")?
        };
        let d = if chunk[3] == b'=' {
            0
        } else {
            digit(chunk[3]).ok_or("Invalid base64 attachment data")?
        };
        let pad_c = chunk[2] == b'=';
        let pad_d = chunk[3] == b'=';
        if (pad_c && !pad_d) || ((pad_c || pad_d) && !last) {
            return Err("Invalid base64 attachment padding".into());
        }
        if (pad_c && b & 0x0f != 0) || (pad_d && !pad_c && c & 0x03 != 0) {
            return Err("Invalid base64 attachment padding".into());
        }
        output.push((a << 2) | (b >> 4));
        if !pad_c {
            output.push((b << 4) | (c >> 2));
        }
        if !pad_d {
            output.push((c << 6) | d);
        }
    }
    Ok(output)
}

#[derive(serde::Serialize)]
struct BackupInfo {
    id: String,
    created_at: String,
    snapshot_bytes: u64,
    file_count: usize,
}

fn backup_root(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    let mut path = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    path.push("Backups");
    std::fs::create_dir_all(&path).map_err(|error| error.to_string())?;
    ensure_real_directory(&path)?;
    Ok(path)
}

fn safe_backup_id(id: &str) -> bool {
    id.strip_prefix("backup-")
        .map(|suffix| !suffix.is_empty() && suffix.bytes().all(|byte| byte.is_ascii_digit()))
        .unwrap_or(false)
}

#[cfg(test)]
mod security_tests {
    use super::{decode_base64, safe_backup_id, safe_storage_name};

    #[test]
    fn base64_decoder_handles_padding_and_binary_bytes() {
        assert_eq!(decode_base64("").unwrap(), b"");
        assert_eq!(decode_base64("TQ==").unwrap(), b"M");
        assert_eq!(decode_base64("TWE=").unwrap(), b"Ma");
        assert_eq!(decode_base64("SGVsbG8=").unwrap(), b"Hello");
        assert_eq!(decode_base64("AP8=").unwrap(), [0u8, 255u8]);
    }

    #[test]
    fn base64_decoder_rejects_malformed_data() {
        assert!(decode_base64("AA=A").is_err());
        assert!(decode_base64("AAA").is_err());
        assert!(decode_base64("?AAA").is_err());
        assert!(decode_base64("TR==").is_err());
        assert!(decode_base64("TWF=").is_err());
    }

    #[test]
    fn managed_names_cannot_escape_the_storage_directory() {
        assert!(safe_storage_name("ab12-file_name.png"));
        assert!(!safe_storage_name(""));
        assert!(!safe_storage_name("../private.db"));
        assert!(!safe_storage_name("folder/file.png"));
    }

    #[test]
    fn backup_identifiers_accept_only_numeric_suffixes() {
        assert!(safe_backup_id("backup-1764441000"));
        assert!(!safe_backup_id("backup-"));
        assert!(!safe_backup_id("backup-1/../2"));
    }
}

#[tauri::command]
fn create_backup(
    app: tauri::AppHandle,
    snapshot_json: String,
    storage_names: Vec<String>,
) -> Result<BackupInfo, String> {
    if snapshot_json.len() > 100 * 1024 * 1024 {
        return Err("Backup data exceeds the 100 MB limit".into());
    }
    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    let id = format!("backup-{timestamp}");
    let mut destination = backup_root(&app)?;
    destination.push(&id);
    std::fs::create_dir(&destination).map_err(|error| error.to_string())?;
    let result = (|| -> Result<BackupInfo, String> {
        let snapshot_path = destination.join("voidmanager-data.json");
        std::fs::write(&snapshot_path, snapshot_json.as_bytes())
            .map_err(|error| error.to_string())?;
        let files_directory = destination.join("Files");
        std::fs::create_dir(&files_directory).map_err(|error| error.to_string())?;
        let source_directory = managed_files_dir(&app)?;
        let mut copied = 0;
        for name in storage_names {
            if !safe_storage_name(&name) {
                return Err("Backup contains an invalid attachment name".into());
            }
            let source = source_directory.join(&name);
            let file = std::fs::symlink_metadata(&source).map_err(|error| error.to_string())?;
            if !file.is_file() || file.file_type().is_symlink() {
                return Err("Managed attachment is not a regular file".into());
            }
            let destination = files_directory.join(&name);
            std::fs::copy(&source, destination).map_err(|error| error.to_string())?;
            copied += 1;
        }
        let bytes = std::fs::metadata(&snapshot_path)
            .map_err(|error| error.to_string())?
            .len();
        let created_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|error| error.to_string())?
            .as_secs()
            .to_string();
        Ok(BackupInfo {
            id: id.clone(),
            created_at,
            snapshot_bytes: bytes,
            file_count: copied,
        })
    })();
    if result.is_err() {
        let _ = std::fs::remove_dir_all(&destination);
    }
    result
}

#[tauri::command]
fn list_backups(app: tauri::AppHandle) -> Result<Vec<BackupInfo>, String> {
    let mut backups = Vec::new();
    for entry in std::fs::read_dir(backup_root(&app)?).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let id = entry.file_name().to_string_lossy().to_string();
        let metadata =
            std::fs::symlink_metadata(entry.path()).map_err(|error| error.to_string())?;
        if !safe_backup_id(&id) || !metadata.is_dir() || metadata.file_type().is_symlink() {
            continue;
        }
        let snapshot = entry.path().join("voidmanager-data.json");
        let snapshot_entry = match std::fs::symlink_metadata(&snapshot) {
            Ok(file) if file.is_file() && !file.file_type().is_symlink() => file,
            _ => continue,
        };
        let file_directory = entry.path().join("Files");
        let file_count = std::fs::symlink_metadata(&file_directory)
            .ok()
            .filter(|directory| directory.is_dir() && !directory.file_type().is_symlink())
            .and_then(|_| std::fs::read_dir(file_directory).ok())
            .map(|files| {
                files
                    .filter_map(Result::ok)
                    .filter(|file| {
                        std::fs::symlink_metadata(file.path())
                            .map(|metadata| {
                                metadata.is_file() && !metadata.file_type().is_symlink()
                            })
                            .unwrap_or(false)
                    })
                    .count()
            })
            .unwrap_or(0);
        let created_at = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_secs().to_string())
            .unwrap_or_default();
        backups.push(BackupInfo {
            id,
            created_at,
            snapshot_bytes: snapshot_entry.len(),
            file_count,
        });
    }
    backups.sort_by(|left, right| right.created_at.cmp(&left.created_at));
    Ok(backups)
}

#[tauri::command]
fn read_backup(app: tauri::AppHandle, backup_id: String) -> Result<String, String> {
    if !safe_backup_id(&backup_id) {
        return Err("Invalid backup identifier".into());
    }
    let mut path = backup_root(&app)?;
    path.push(backup_id);
    let metadata = std::fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
    if !metadata.is_dir() || metadata.file_type().is_symlink() {
        return Err("Backup directory is invalid".into());
    }
    path.push("voidmanager-data.json");
    let snapshot_metadata = std::fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
    if !snapshot_metadata.is_file()
        || snapshot_metadata.file_type().is_symlink()
        || snapshot_metadata.len() > 100 * 1024 * 1024
    {
        return Err("Backup snapshot is invalid or exceeds the 100 MB limit".into());
    }
    std::fs::read_to_string(path).map_err(|error| error.to_string())
}

#[tauri::command]
fn restore_backup_files(
    app: tauri::AppHandle,
    backup_id: String,
    storage_names: Vec<String>,
) -> Result<Vec<String>, String> {
    if !safe_backup_id(&backup_id) {
        return Err("Invalid backup identifier".into());
    }
    let mut backup_directory = backup_root(&app)?;
    backup_directory.push(backup_id);
    let metadata =
        std::fs::symlink_metadata(&backup_directory).map_err(|error| error.to_string())?;
    if !metadata.is_dir() || metadata.file_type().is_symlink() {
        return Err("Backup directory is invalid".into());
    }
    let source_directory = backup_directory.join("Files");
    let files_metadata =
        std::fs::symlink_metadata(&source_directory).map_err(|error| error.to_string())?;
    if !files_metadata.is_dir() || files_metadata.file_type().is_symlink() {
        return Err("Backup attachment directory is invalid".into());
    }
    let destination_directory = managed_files_dir(&app)?;
    let mut restored = Vec::new();
    let result = (|| -> Result<(), String> {
        for name in storage_names {
            if !safe_storage_name(&name) {
                return Err("Backup contains an invalid attachment name".into());
            }
            let source = source_directory.join(&name);
            let source_metadata =
                std::fs::symlink_metadata(&source).map_err(|error| error.to_string())?;
            if !source_metadata.is_file() || source_metadata.file_type().is_symlink() {
                return Err("Backup attachment is not a regular file".into());
            }
            let destination = destination_directory.join(&name);
            if destination.exists() {
                if std::fs::read(&destination).map_err(|error| error.to_string())?
                    != std::fs::read(&source).map_err(|error| error.to_string())?
                {
                    return Err("A managed file conflicts with the backup attachment".into());
                }
            } else {
                std::fs::copy(source, destination).map_err(|error| error.to_string())?;
                restored.push(name);
            }
        }
        Ok(())
    })();
    if let Err(error) = result {
        for name in &restored {
            let _ = std::fs::remove_file(destination_directory.join(name));
        }
        return Err(error);
    }
    Ok(restored)
}

#[tauri::command]
fn delete_backup(app: tauri::AppHandle, backup_id: String) -> Result<(), String> {
    if !safe_backup_id(&backup_id) {
        return Err("Invalid backup identifier".into());
    }
    let path = backup_root(&app)?.join(backup_id);
    let metadata = std::fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
    if !metadata.is_dir() || metadata.file_type().is_symlink() {
        return Err("Backup directory is invalid".into());
    }
    std::fs::remove_dir_all(path).map_err(|error| error.to_string())
}

#[tauri::command]
fn store_managed_file(
    app: tauri::AppHandle,
    storage_name: String,
    bytes: Vec<u8>,
) -> Result<(), String> {
    if !safe_storage_name(&storage_name) {
        return Err("Invalid managed file name".into());
    }
    if bytes.len() > 26_214_400 {
        return Err("Files must be 25 MB or smaller".into());
    }
    let mut path = managed_files_dir(&app)?;
    path.push(storage_name);
    write_new_managed_file(path, &bytes)
}

#[tauri::command]
fn read_managed_file(app: tauri::AppHandle, storage_name: String) -> Result<Vec<u8>, String> {
    if !safe_storage_name(&storage_name) {
        return Err("Invalid managed file name".into());
    }
    let mut path = managed_files_dir(&app)?;
    path.push(storage_name);
    let metadata = std::fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
    if !metadata.is_file() || metadata.file_type().is_symlink() {
        return Err("Managed file is not a regular local file".into());
    }
    std::fs::read(path).map_err(|error| error.to_string())
}

#[tauri::command]
fn import_managed_file(
    app: tauri::AppHandle,
    storage_name: String,
    base64_data: String,
) -> Result<(), String> {
    if !safe_storage_name(&storage_name) || base64_data.len() > 36 * 1024 * 1024 {
        return Err("Invalid managed file or file exceeds the 25 MB limit".into());
    }
    let bytes = decode_base64(&base64_data)?;
    if bytes.len() > 25 * 1024 * 1024 {
        return Err("Managed file exceeds the 25 MB limit".into());
    }
    let mut path = managed_files_dir(&app)?;
    path.push(storage_name);
    write_new_managed_file(path, &bytes)
}

#[tauri::command]
fn delete_managed_file(app: tauri::AppHandle, storage_name: String) -> Result<(), String> {
    if !safe_storage_name(&storage_name) {
        return Err("Invalid managed file name".into());
    }
    let mut path = managed_files_dir(&app)?;
    path.push(storage_name);
    match std::fs::symlink_metadata(&path) {
        Ok(metadata) if metadata.is_file() && !metadata.file_type().is_symlink() => {
            std::fs::remove_file(path).map_err(|error| error.to_string())?;
        }
        Ok(_) => return Err("Managed file is not a regular local file".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.to_string()),
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "initial local data model",
            sql: r#"
                PRAGMA foreign_keys = ON;
                CREATE TABLE people (
                    id TEXT PRIMARY KEY NOT NULL,
                    first_name TEXT NOT NULL DEFAULT '', middle_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '',
                    nickname TEXT NOT NULL DEFAULT '', date_of_birth TEXT, occupation TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
                    notes TEXT NOT NULL DEFAULT '', favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
                    archived_at TEXT, deleted_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE INDEX people_name_idx ON people(last_name, first_name);
                CREATE INDEX people_status_idx ON people(archived_at, deleted_at);
                CREATE TABLE groups (
                    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '',
                    group_type TEXT NOT NULL DEFAULT 'manual' CHECK (group_type IN ('manual', 'smart', 'suggested')),
                    color TEXT NOT NULL DEFAULT '#c4a747', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE TABLE group_members (
                    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
                    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    PRIMARY KEY (group_id, person_id)
                );
                CREATE TABLE tags (
                    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL UNIQUE, color TEXT NOT NULL DEFAULT '#8c957c',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE TABLE person_tags (
                    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
                    PRIMARY KEY (person_id, tag_id)
                );
                CREATE TABLE activities (
                    id TEXT PRIMARY KEY NOT NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT,
                    description TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE INDEX activities_created_idx ON activities(created_at DESC);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "personal details and characteristics",
            sql: r#"
                ALTER TABLE people ADD COLUMN place_of_birth TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN gender TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN father_name TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN mother_name TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN phone_numbers TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN email_addresses TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN national_id TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN address TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN country TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN education TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN workplace TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN blood_group TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN marital_status TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN relationship_status TEXT NOT NULL DEFAULT '';
                ALTER TABLE people ADD COLUMN website TEXT NOT NULL DEFAULT '';
                CREATE TABLE characteristics (
                    id TEXT PRIMARY KEY NOT NULL,
                    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    category TEXT NOT NULL,
                    value TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE INDEX characteristics_person_idx ON characteristics(person_id, category);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "flexible custom field definitions and values",
            sql: r#"
                CREATE TABLE custom_field_definitions (
                    id TEXT PRIMARY KEY NOT NULL,
                    label TEXT NOT NULL,
                    section_key TEXT NOT NULL DEFAULT 'personal',
                    field_type TEXT NOT NULL CHECK (field_type IN ('text','multiline','number','date','boolean','email','phone','url','select','multi_select')),
                    options_json TEXT NOT NULL DEFAULT '[]',
                    position INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(section_key, label)
                );
                CREATE TABLE custom_field_values (
                    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    field_id TEXT NOT NULL REFERENCES custom_field_definitions(id) ON DELETE CASCADE,
                    value TEXT NOT NULL DEFAULT '',
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (person_id, field_id)
                );
                CREATE INDEX custom_fields_section_idx ON custom_field_definitions(section_key, position, label);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "manual group presentation",
            sql: r#"
                ALTER TABLE groups ADD COLUMN icon TEXT NOT NULL DEFAULT 'users';
                ALTER TABLE groups ADD COLUMN cover_image TEXT NOT NULL DEFAULT '';
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "structured person relationships",
            sql: r#"
                CREATE TABLE relationship_types (
                    id TEXT PRIMARY KEY NOT NULL,
                    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                INSERT INTO relationship_types (id,name) VALUES
                    ('relationship-family','Family member'),
                    ('relationship-friend','Friend'),
                    ('relationship-colleague','Colleague'),
                    ('relationship-classmate','Classmate'),
                    ('relationship-business','Business partner');
                CREATE TABLE relationships (
                    id TEXT PRIMARY KEY NOT NULL,
                    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    related_person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    relationship_type_id TEXT NOT NULL REFERENCES relationship_types(id) ON DELETE RESTRICT,
                    description TEXT NOT NULL DEFAULT '',
                    date_added TEXT NOT NULL DEFAULT (date('now')),
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    CHECK (person_id <> related_person_id),
                    UNIQUE (person_id, related_person_id, relationship_type_id)
                );
                CREATE INDEX relationships_person_idx ON relationships(person_id, related_person_id);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "saved searches and local search history",
            sql: r#"
                CREATE TABLE search_history (
                    id TEXT PRIMARY KEY NOT NULL,
                    query TEXT NOT NULL,
                    match_mode TEXT NOT NULL CHECK (match_mode IN ('partial','exact')),
                    scope TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE INDEX search_history_created_idx ON search_history(created_at DESC);
                CREATE TABLE saved_searches (
                    id TEXT PRIMARY KEY NOT NULL,
                    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    query TEXT NOT NULL,
                    match_mode TEXT NOT NULL CHECK (match_mode IN ('partial','exact')),
                    scope TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "managed files and field-level sources",
            sql: r#"
                CREATE TABLE sources (
                    id TEXT PRIMARY KEY NOT NULL,
                    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    field_key TEXT NOT NULL DEFAULT 'profile',
                    source_name TEXT NOT NULL,
                    source_type TEXT NOT NULL DEFAULT 'Other',
                    description TEXT NOT NULL DEFAULT '',
                    collected_date TEXT,
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE INDEX sources_person_field_idx ON sources(person_id, field_key);
                CREATE TABLE managed_files (
                    id TEXT PRIMARY KEY NOT NULL,
                    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    source_id TEXT REFERENCES sources(id) ON DELETE SET NULL,
                    field_key TEXT NOT NULL DEFAULT 'profile',
                    storage_name TEXT NOT NULL UNIQUE,
                    original_name TEXT NOT NULL,
                    media_type TEXT NOT NULL DEFAULT 'application/octet-stream',
                    file_size INTEGER NOT NULL CHECK (file_size >= 0),
                    description TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE INDEX managed_files_person_idx ON managed_files(person_id, created_at DESC);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "profile social records",
            sql: r#"
                CREATE TABLE social_profiles (
                    id TEXT PRIMARY KEY NOT NULL,
                    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                    platform TEXT NOT NULL,
                    username TEXT NOT NULL DEFAULT '',
                    profile_url TEXT NOT NULL DEFAULT '',
                    display_name TEXT NOT NULL DEFAULT '',
                    associated_email TEXT NOT NULL DEFAULT '',
                    source_id TEXT REFERENCES sources(id) ON DELETE SET NULL,
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE INDEX social_profiles_person_idx ON social_profiles(person_id, platform COLLATE NOCASE);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "smart group rule definitions",
            sql: r#"
                ALTER TABLE groups ADD COLUMN rule_logic TEXT NOT NULL DEFAULT 'AND' CHECK (rule_logic IN ('AND','OR'));
                CREATE TABLE smart_group_rules (
                    id TEXT PRIMARY KEY NOT NULL,
                    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
                    field_key TEXT NOT NULL,
                    operator TEXT NOT NULL CHECK (operator IN ('contains','equals','starts_with','is_empty','is_not_empty','before','after','between')),
                    value TEXT NOT NULL DEFAULT '',
                    value_to TEXT NOT NULL DEFAULT '',
                    position INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE INDEX smart_group_rules_group_idx ON smart_group_rules(group_id, position);
            "#,
            kind: MigrationKind::Up,
        },
    ];
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            store_managed_file,
            read_managed_file,
            import_managed_file,
            delete_managed_file,
            create_backup,
            list_backups,
            read_backup,
            restore_backup_files,
            delete_backup
        ])
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:voidmanager.db", migrations)
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("error while running VoidManager");
}
