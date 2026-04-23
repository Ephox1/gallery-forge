# Troubleshooting

Common issues and how to resolve them. If your problem is not listed, see [SUPPORT.md](SUPPORT.md).

## Table of contents

1. [Gallery is empty even though notes were created](#gallery-is-empty-even-though-notes-were-created)
2. [`original-path` frontmatter field is empty](#original-path-frontmatter-field-is-empty)
3. [Template file not found error](#template-file-not-found-error)
4. [Changes to the plugin code are not taking effect](#changes-to-the-plugin-code-are-not-taking-effect)
5. [Base file shows a mismatch warning on load](#base-file-shows-a-mismatch-warning-on-load)
6. [Drop zone does not appear in the sidebar](#drop-zone-does-not-appear-in-the-sidebar)

## Gallery is empty even though notes were created

**Symptom:** You drag images into the drop zone, notes get created in the Notes folder, thumbnails appear in the Thumbnails folder, but opening your Gallery.base file shows zero results.

**Likely cause:** The canonical image field in your preset does not match the `image:` field the base file is looking at. For example, your preset is configured for `canonicalImageField: "image"` but the base file reads `note.feature`, or the other way around.

**How to verify:**
1. Open Settings, Gallery Forge, click "Validate all presets"
2. Open any created note and check its frontmatter has a non-empty value for the field named in your preset
3. Open the `.base` file in a text view and check the `image: note.X` line matches that field name

**Fix:**
- Open Settings, find your preset, click "Rebuild from config" next to the base file path. This regenerates the base file using the preset's canonical image field.
- Or edit the base file directly and change the `image:` line to match.

## `original-path` frontmatter field is empty

**Symptom:** New notes get created with `original-path: ""` even though you selected a real file.

**Likely cause:** You used the click-to-pick file chooser instead of drag-and-drop. Browsers and newer Electron versions do not expose absolute filesystem paths to `<input type="file">` uploads. Only drag-and-drop events give us access to the original path.

**Fix:**
- Drag-and-drop the image onto the drop zone instead of clicking it.
- If you already created notes with empty `original-path`, open each note and either leave the field empty or manually paste the path.

**Why it matters:** `original-path` is the pointer back to your source image on disk. An empty value does not break anything, but you lose the "jump to original" affordance and the broken-reference banner cannot warn you if the source file moves.

## Template file not found error

**Symptom:** Notice says `Template file missing: path/to/_template.md, creating note with frontmatter only.`

**Likely cause:** The preset's template file path points at a file that was moved, renamed, or deleted.

**Fix:**
1. Open Settings, Gallery Forge
2. Find the affected preset
3. Either re-point the template file picker at the current location of your template, or recreate the file at the path the preset expects

**Note:** As of v1.0.2, a missing template no longer blocks note creation. The note still gets created with frontmatter populated; it just has an empty body. Check the Notice in the top-right for the exact path that was missing.

## Changes to the plugin code are not taking effect

**Symptom:** You updated a file in `.obsidian/plugins/gallery-forge/` (or the plugin was updated) but Obsidian is still running the old behavior.

**Likely cause:** Obsidian caches the compiled plugin bundle in memory. Copying a new `main.js` to disk does not reload it.

**Fix:**
1. Settings, Community plugins
2. Toggle Gallery Forge off
3. Toggle it back on
4. Confirm you see the `Gallery Forge vX.X.X loaded` notice

If the notice does not appear, the plugin did not reload. Try `Ctrl+P`, "Reload app without saving" for a nuclear option.

## Base file shows a mismatch warning on load

**Symptom:** A notice appears on startup saying something like:

> Gallery "My Gallery" expects base to use `note.image` but uses `note.feature`. Fix manually or rebuild.

**Likely cause:** The base file was hand-edited at some point and its `image:` line no longer matches the preset's canonical image field.

**Fix (two options):**
- **Option A, change the base:** Click "Rebuild base" on the notice, or open Settings, Gallery Forge, find the preset, and click "Rebuild from config."
- **Option B, change the preset:** If the base's field name is actually what you want, edit the preset's "Canonical image field" to match.

Either approach aligns the two. The plugin will not auto-edit your base file.

## Drop zone does not appear in the sidebar

**Symptom:** You enabled the plugin but the right sidebar has no Gallery Forge panel.

**Likely causes and fixes:**

1. **No presets configured.** The sidebar auto-opens only when at least one preset exists. Run Settings, Gallery Forge, "Add new gallery" to create one.
2. **The sidebar leaf was closed.** Click the Gallery Forge ribbon icon (the image-with-plus icon on the left), or use `Ctrl+P`, "Gallery Forge: Open drop zone."
3. **Plugin failed to load.** Check Ctrl+Shift+I (developer console) for errors. If you see a load error, report it with the console output.

## Still stuck?

Open an issue using the bug report template at [.github/ISSUE_TEMPLATE/bug_report.md](.github/ISSUE_TEMPLATE/bug_report.md). Include:
- Obsidian version
- Gallery Forge version (visible in the startup notice)
- Steps to reproduce
- What you expected vs what happened
- Any console errors (Ctrl+Shift+I, Console tab)
