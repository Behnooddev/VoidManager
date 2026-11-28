# VoidManager

© 2026 BehnoodShafiei (Behnooddev) (VoidRoot)

VoidManager is an offline-first Windows desktop information manager. The current build includes the desktop foundation, core profile workflows, and the first advanced search tools.

## Current implementation

- Tauri 2 + React + TypeScript + Vite desktop shell.
- SQLite database initialized through a versioned migration in the application local data directory.
- Local people records with create, edit, search, favorite, archive, trash, restore, and confirmed permanent-delete actions.
- Dedicated person profile with overview, personal data, and characteristics sections. Personal details and characteristics are stored in SQLite through a second migration.
- Reusable custom-field definitions and per-person values are stored separately from the fixed people columns. Text, multiline, number, date, boolean, email, phone, URL, single-choice, and multiple-choice types are supported.
- Tag library supports create, rename, color changes, search, person assignment, and confirmed deletion.
- Manual groups support create, edit, color and icon selection, membership search, and multi-profile membership.
- Relationships can be recorded between profiles with editable relationship types, descriptions, dates, and notes. The initial set includes family member, friend, colleague, classmate, and business partner.
- Advanced local search covers personal data, characteristics, custom fields, relationships, groups, and tags. It supports partial or exact matching, archived profiles, recent search history, and saved searches.
- Dashboard counts and a local activity log for profile changes.
- Dark VoidRoot design system with a warm ambient accent; the app makes no runtime font or other external network requests.
- Version is `0.1.0` in the frontend and Tauri package metadata.

Smart and suggested groups, managed files, field-level sources, import/export, backups, activity browsing, and the remaining profile sections are roadmap items and are labeled as unfinished in the UI.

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

The database is named `voidmanager.db` and is managed by the Tauri SQL plugin under `%LOCALAPPDATA%\VoidRoot\VoidManager`. Versioned migrations currently cover six schema versions. User data is not stored beside the installed binaries.

## Roadmap

1. Complete the reusable UI system and primary navigation.
2. Add managed files, evidence, and field-level sources.
3. Add activity browsing, import/export, and backups.
4. Complete smart and suggested groups and remaining profile sections.
5. Perform the dedicated security-hardening phase before making any encryption claims.

The current release does not encrypt the SQLite database or attachments.
