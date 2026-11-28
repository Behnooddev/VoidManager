// © 2026 BehnoodShafiei (Behnooddev) (VoidRoot)
use tauri_plugin_sql::{Migration, MigrationKind};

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
    ];
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().add_migrations("sqlite:voidmanager.db", migrations).build())
        .run(tauri::generate_context!())
        .expect("error while running VoidManager");
}
