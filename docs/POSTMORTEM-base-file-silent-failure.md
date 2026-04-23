# Postmortem: `.base` file silently fails to create

**Date:** 2026-04-23
**Severity:** High (feature blocking, user-facing)
**Status:** Resolved in v1.0.2

## Summary

The setup wizard appeared to complete successfully, the preset was saved, notes were created, but the `.base` file the preset pointed at was never written. Users saw a working drop zone but an empty gallery. No error was shown anywhere.

## Impact

Every user who ran the wizard without manually clicking "Open Base Builder" in step 4 ended up with a broken gallery. The drop zone accepted images and created notes, but Obsidian had no base file to render them as cards, so the gallery view was empty or missing entirely.

## Timeline

1. User runs setup wizard, clicks through steps 1 to 6, clicks "Create gallery"
2. Plugin creates Notes folder, Thumbnails folder, template file
3. Plugin attempts to create `Gallery.base` via `app.vault.create(path, yaml)`
4. No file appears on disk
5. No error, no Notice, no console output
6. Preset is saved pointing at the non-existent path
7. User drops images, notes get created, base view is empty

## Diagnosis

### Initial hypothesis (wrong)

First guess: the wizard was skipping base creation entirely when the user did not explicitly click "Open Base Builder." Added a fallback that creates a default `.base` file at the end of the wizard if one is not present. Deployed. User reported the same bug.

### Second hypothesis (wrong)

Thought the plugin was not reloading after deploy. Obsidian caches the compiled `main.js` and simply copying a new file to the plugin folder does not trigger a reload. Added a version-bump notice on plugin load so we could confirm the new code was running. User confirmed the notice appeared. Bug persisted.

### Third hypothesis (correct)

`app.vault.create(path, data)` is the Obsidian API for creating new files. It works reliably for `.md`, but for extensions Obsidian does not treat as first-class (like `.base`, which was introduced with the Bases core plugin), `create()` silently resolves without writing anything. No thrown error, no rejected promise. The file just does not exist afterward.

## Root cause

`app.vault.create()` performs extension validation against a built-in allowlist. The `.base` extension is not on that allowlist in the version the user was running. The method returns a resolved promise with no file on disk.

The `try / catch` wrapping the call never fired because nothing threw. The `await` completed normally. The preset was saved with a path pointing at a file that did not exist, and downstream code had no way to detect the failure.

## Fix

Swapped the create call from the high-level Vault API to the low-level adapter API:

```diff
- await this.app.vault.create(basePathNormalized, yaml);
+ await this.app.vault.adapter.write(basePathNormalized, yaml);
```

`vault.adapter.write()` writes directly to the filesystem via the platform adapter. It does not care about extension allowlists. The file appears on disk and Obsidian picks it up through its normal file-watching mechanism.

Also added explicit success and failure Notices so silent failure is impossible in future:

```ts
try {
  const exists = await this.app.vault.adapter.exists(basePathNormalized);
  if (exists) {
    new Notice(`Using existing base file: ${basePathNormalized}`);
  } else {
    await this.app.vault.adapter.write(basePathNormalized, yaml);
    new Notice(`Created base file: ${basePathNormalized}`);
  }
} catch (baseErr) {
  new Notice(`Could not create base file: ${baseErr.message}`);
  return;
}
```

## What made this hard to diagnose

1. **Silent failure with no signal.** A thrown error would have been caught and surfaced. A rejected promise would have been caught. A null return would have been checked. None of those happened.
2. **Caching at two layers.** Obsidian caches the plugin bundle; Google Drive (the user's vault location) caches filesystem state. Several hypotheses were wrong because we were testing against stale code or stale filesystem views.
3. **The happy path appeared to work.** Notes got created, thumbnails got generated, frontmatter was correct. Only the single missing `.base` file was broken, and that file is the one the user does not interact with directly.

## Prevention

1. **Never assume a Vault API succeeded without verifying.** After any `vault.create` or `vault.adapter.write`, check `adapter.exists()` if the result matters.
2. **Prefer `vault.adapter.*` for non-markdown file types.** The high-level `vault.*` API is optimized for the Obsidian note model; anything else is better served by the adapter.
3. **Emit Notices on state transitions the user cannot see.** File creation is invisible; a success Notice costs nothing and turns silent failures into visible ones.
4. **Test on vaults in non-local locations** (Google Drive, iCloud, Dropbox) where filesystem caching behaves differently from local SSDs.

## Related fixes shipped in the same release

- `File.path` on drop events is deprecated in newer Electron; added `webUtils.getPathForFile()` fallback
- `MarkdownView` was being loaded via runtime `require("obsidian")` instead of a static import, which fails on mobile
- Missing template file now falls back to empty body with a Notice rather than throwing
- `validatePresets()` now uses `vault.adapter.exists()` for all folder and file checks, including `.base`
