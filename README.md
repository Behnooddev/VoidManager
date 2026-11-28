# VoidManager

© 2026 BehnoodShafiei (Behnooddev) (VoidRoot)

VoidManager is an offline-first Windows desktop information manager. This repository currently contains the Phase 01 foundation, a first pass at the Phase 02 design system, and a working initial people workflow.

## Current implementation

- Tauri 2 + React + TypeScript + Vite desktop shell.
- SQLite database initialized through a versioned migration in the application local data directory.
- Local people records with create, edit, search, favorite, archive, trash, restore, and confirmed permanent-delete actions.
- Dedicated person profile with overview, personal data, and characteristics sections. Personal details and characteristics are stored in SQLite through a second migration.
- Reusable custom-field definitions and per-person values are stored separately from the fixed people columns. Text, multiline, number, date, boolean, email, phone, URL, single-choice, and multiple-choice types are supported.
- Tag library supports create, rename, color changes, search, person assignment, and confirmed deletion.
- Manual groups support create, edit, color and icon selection, membership search, and multi-profile membership.
- Dashboard counts and a local activity log for profile changes.
- Dark VoidRoot design system with a warm ambient accent; the app makes no runtime font or other external network requests.
- Version is `0.1.0` in the frontend and Tauri package metadata.

Smart and suggested groups, relationships, sources, files, and the remaining profile sections are roadmap items and are labeled as unfinished in the UI.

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

The database is named `voidmanager.db` and is managed by the Tauri SQL plugin under `%LOCALAPPDATA%\VoidRoot\VoidManager`. User data is not stored beside the installed binaries.

## Roadmap

1. Complete the reusable UI system and primary navigation.
2. Add structured profile data, characteristics, custom fields, relationships, groups, and tags.
3. Add managed files, evidence, and field-level sources.
4. Add advanced search, activity browsing, import/export, backups, archive, and trash management.
5. Perform the dedicated security-hardening phase before making any encryption claims.

The current release does not encrypt the SQLite database or attachments.
