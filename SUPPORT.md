# Support

## Before opening an issue

1. **Check [TROUBLESHOOTING.md](TROUBLESHOOTING.md).** Most user-reported issues are in there with a fix.
2. **Search [existing issues](https://github.com/Ephox1/gallery-forge/issues?q=is%3Aissue).** Someone may have hit the same thing.
3. **Reproduce in a fresh vault if possible.** Creating a new empty vault and reinstalling the plugin narrows down whether the bug is Gallery Forge itself or a conflict with another plugin / your existing data.

## How to file a useful bug report

Use the [bug report template](.github/ISSUE_TEMPLATE/bug_report.md). The single most helpful thing you can include is:

1. **Exact reproduction steps** starting from a state anyone can reach (fresh vault, freshly installed plugin).
2. **The Gallery Forge version** (shown in the startup Notice as `vX.X.X loaded`).
3. **Developer console output** (`Ctrl+Shift+I`, Console tab). Even "nothing red" is useful information.
4. **Screenshots** of the Notice, sidebar, frontmatter, or base view that shows the unexpected state.

Reports without reproduction steps are slow to diagnose and often get closed as `needs-info`.

## What is in scope

Gallery Forge is a drag-and-drop image gallery builder for Obsidian, backed by Bases. Support is scoped to:

- Bugs in the plugin itself
- Questions about documented features
- Feature requests that fit the scope above

## What is out of scope

- **Obsidian core bugs.** Report those to [obsidianmd/obsidian-releases](https://github.com/obsidianmd/obsidian-releases).
- **Bases syntax questions.** See the Obsidian Bases documentation.
- **Custom template debugging.** If your template works outside Gallery Forge, it will work inside it. If it does not work in either, that is a Templater or Obsidian issue.
- **Vault recovery after data loss.** Always back up before running bulk operations. The Normalize command creates a backup folder automatically. Restore from there.

## Response time

This is a solo project maintained in spare time. Expect 1 to 7 days for a first response. Critical bugs (data loss, crashes) get prioritized.

## Commercial / enterprise support

Not available.
