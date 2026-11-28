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
    ];
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().add_migrations("sqlite:voidmanager.db", migrations).build())
        .run(tauri::generate_context!())
        .expect("error while running VoidManager");
}
