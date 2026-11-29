# VoidManager

© 2026 BehnoodShafiei (Behnooddev) (VoidRoot)

VoidManager is an offline-first Windows desktop information manager. Version 0.1.0 includes local profile workflows, groups and tags, evidence files, advanced search, activity history, full-workspace JSON portability, and local backups.

## Current implementation

- Tauri 2 + React + TypeScript + Vite desktop shell.
- VoidRoot-branded multi-size application icons and Windows NSIS bundle metadata.
- SQLite database initialized through a versioned migration in the application local data directory.
- Local people records with create, edit, search, favorite, archive, trash, restore, and confirmed permanent-delete actions.
- Dedicated person profiles with local profile pictures, overview, personal data, characteristics, and per-profile activity history. Personal details and characteristics are stored in SQLite through versioned migrations.
- Reusable custom-field definitions and per-person values are stored separately from the fixed people columns. Text, multiline, number, date, boolean, email, phone, URL, single-choice, and multiple-choice types are supported.
- Tag library supports create, rename, color changes, search, person assignment, and confirmed deletion.
- Manual groups support create, edit, color and icon selection, membership search, multi-profile membership, and profile-level assignment.
- Smart groups support up to ten field, tag, characteristic, relationship, or custom-field rules with AND/OR logic. Membership is evaluated from current profile data when groups are loaded.
- Local suggestions identify shared occupations, cities, tags, characteristics, and birth decades. A suggestion shows its reason and member profiles; it becomes a manual group only after explicit confirmation.
- Relationships can be recorded between profiles with editable relationship types, descriptions, dates, and notes. The initial set includes family member, friend, colleague, classmate, and business partner.
- Files can be copied into managed local storage, previewed when supported, described, associated with profile fields, and linked to a documented source as evidence. Each file is limited to 25 MB.
- Sources can be recorded against a profile field with a name, type, description, collection date, notes, and linked evidence files. Source records document provenance and do not imply verification.
- Social profile records can store a platform, username, link, display name, associated email, notes, and an optional source. The app performs no external discovery.
- Advanced local search covers personal data, characteristics, custom fields, relationships, groups, tags, files, sources, and social records. It supports partial or exact matching, archived profiles, recent search history, and saved searches.
- Dashboard counts and a browsable, filterable local activity history for profile and workspace changes.
- People import supports CSV and profile JSON with a preview and duplicate skipping. Complete-workspace JSON import/export carries all 17 database tables and managed attachment contents; importing replaces the workspace only after explicit confirmation and an automatic safety backup. Profile exports support CSV and JSON, with characteristics and tags available in JSON.
- Backup Management creates a full local table snapshot with copies of managed files, restores a selected snapshot after creating a safety backup, and supports deleting old backups. Backups are not encrypted.
- Settings stores startup-page and deletion-confirmation preferences locally and exposes an SQLite integrity check.
- Dashboard welcome and profile-completion widgets can be shown or hidden from Settings.
- Dark VoidRoot design system with a warm ambient accent; the app makes no runtime font or other external network requests.
- Version is `0.1.0` in the frontend and Tauri package metadata.

Portable complete-workspace JSON is limited to 100 MB total attachment data and 25 MB per file. CSV and profile JSON remain profile-focused formats.

## Development

Prerequisites: Node.js, npm, Rust, and the Windows build tools required by Tauri 2.

```powershell
npm install
npm run tauri dev
```

Create a Windows installer with:

```powershell
npm run tauri build
```

The database is named `voidmanager.db` and is managed by the Tauri SQL plugin under `%LOCALAPPDATA%\VoidRoot\VoidManager`. Managed files are stored under `Documents\Files` inside the same local data directory. Versioned migrations currently cover nine schema versions. User data is not stored beside the installed binaries.

## Roadmap

1. Finish performance and compatibility checks, installer creation, and release documentation.
2. Perform the dedicated security-hardening phase before making any encryption claims.

The current release does not encrypt the SQLite database or attachments.
