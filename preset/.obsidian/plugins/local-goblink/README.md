# Local .goblink references 0.2.0

List one note in several vault folders without moving or copying it.

A `.goblink` file is a tiny JSON pointer, for example:

```json
{
  "version": 1,
  "target": "Generative modeling/Diffusion models.md"
}
```

It is a real file in a real folder, so the file explorer shows it, and you can
rename or drag it anywhere. It is **not** a Markdown note: the note index, quick
switcher, graph, backlinks, search and unresolved-link counts never see it, so
it cannot be confused with, or duplicate, the linked note.

## Usage

- Right-click any file → **Create .goblink reference here**. The pointer appears
  next to that note as `Note.goblink` (then `Note 2.goblink`, … if taken), and a
  notice reminds you to drag it. Move it to the folder(s) that should also list
  the note; no dialog is involved.
- In the explorer, pointers are italic and carry a small `↗` marker.
- Click a pointer (or Cmd/Ctrl+click for a new tab) → the referenced note opens
  in that tab.
- Right-click a pointer → **Open referenced note** (useful if automatic follow
  ever fails). Deleting a pointer uses Obsidian's ordinary delete: the pointer is
  a separate small file, so the linked note is never touched. The plugin adds no
  second, duplicate delete action.
- Moving the pointer file keeps working, because the target path is absolute
  from the vault root.

## Moves and renames

Pointers follow their note. When the target file — or any folder above it — is
renamed or moved inside the vault, the plugin rewrites the affected `target`
values (debounced ~120 ms, only pointing at records that actually matched, and
never touching unrelated or unparsable pointers). Native "Automatically update
internal links" only covers Markdown links, so this is done explicitly here.
Moving a pointer file itself never changes its target. If the plugin was
disabled while files moved, re-create the pointer (or edit its `target`).

Broken pointers (renamed/moved/deleted target, invalid JSON, or a reference loop)
show an explanatory pane instead of failing silently.

## Boundaries

- Never edits, moves, copies or deletes the target note.
- No filesystem symlinks: Obsidian's own indexer skips symlinks that resolve
  inside the watched vault, so they cannot appear in the explorer.
- No DOM surgery, no patching of native handlers; public plugin API only.
- The pointer is an ordinary synced file. If you rename or move the **target**,
  re-create the pointer (or edit its `target` value).
- Disabling this plugin returns `.goblink` handling to the app default (external
  open); the pointer files themselves stay in place.
