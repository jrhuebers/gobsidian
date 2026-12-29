# Local .goblink references 0.3.0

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

## Copy a file to the macOS clipboard

On macOS desktop, this plugin also adds **Copy file** to a file's context menu.
It puts the selected file on the system clipboard as a native file URL, not
path text or file contents. Paste into Finder or another app that accepts files.
This replaces the current clipboard only when you choose the action; opening a
menu does nothing. The source file stays where it is. Copying a `.goblink` copies
that pointer file, **not** its referenced note. Folders and multiple selections
are not handled by this action. Other platforms keep the reference features
without this menu entry.

Uses macOS's built-in `/usr/bin/osascript` with a static JXA program and a separate
UTF-8 path argument, calling public `NSPasteboard`/`NSURL` APIs. No shell, Finder
scripting, Automation/Accessibility grants, external dependency, app activation,
or background clipboard monitoring. A bounded subprocess reports failures with
a notice; it never falls back to copying path text. Like Finder, copying selects
the on-disk file; the destination app performs the actual paste/copy.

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

- Creating/following references never edits, moves, copies or deletes the target
  note. **Copy file** is an explicit, separate action on the selected file.
- No filesystem symlinks: Obsidian's own indexer skips symlinks that resolve
  inside the watched vault, so they cannot appear in the explorer.
- No DOM surgery or patching of native handlers; public plugin and macOS APIs.
- The pointer is an ordinary synced file. Target moves are tracked while the
  plugin is active; moves made while disabled may need pointer repair.
- Disabling this plugin returns `.goblink` handling to the app default (external
  open); the pointer files themselves stay in place.
