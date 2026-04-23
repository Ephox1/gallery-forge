# Changelog

## 1.0.2

- Graceful fallback when template file is missing (creates note with frontmatter only, shows Notice)
- Wizard auto-creates default base file on finish using `vault.adapter.write` (robust for `.base` extension)
- Fix: base-writer emitted duplicate `order:` YAML keys for table views
- Fix: `bulk-import` used unsafe `as never` cast and scan condition that was always true
- Fix: `safeGetFilePath` now falls back to Electron `webUtils.getPathForFile` for newer builds
- Fix: `normalize` captures resolved image value into a `const` to avoid stale-closure risk
- Fix: opening multiple notes after creation no longer clobbers each tab
- Validation now uses `vault.adapter.exists` so `.base` files and folders are verified correctly
- Auto-derive gallery folder from display name when none is picked
- Auto-open the drop-zone sidebar on plugin load when presets exist

## 1.0.0 — initial release

- Drag-and-drop image entry creation with auto thumbnail generation
- Multi-preset support (configure any folder in your vault as a gallery)
- Setup wizard for first-run and adding new galleries
- Base Builder — generates `.base` files from config with live YAML preview
- Bulk import from vault folder or external folder (desktop)
- Templater-aware template processing with safe fallback
- Normalize command with dry-run, backups, and configurable fallback priority
- Restore-from-backup command
- Broken-reference detection banner on note open
- Base-mismatch detection with one-click rebuild
