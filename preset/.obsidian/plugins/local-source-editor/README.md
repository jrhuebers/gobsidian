# Local source editor 0.1.1

An original, optional local plugin for Obsidian 1.8.7 or newer. Manually enable
**Local source editor** in Community plugins after reviewing/trusting the code.
Installation alone does not activate it. It registers only `.csl`, `.sty`, `.tex`
and `.bib`, making these files visible in the file explorer and opening them in
a plain-text pane. Click the pane to edit; the plugin never moves focus for you.
No “show unsupported files” setting is needed. The file context menu **Edit
source** and command **Edit active source file** deliberately open this view for
these four extensions even when another plugin owns their default association.
They do not act on other files or open a pane until explicitly invoked.

The native textarea provides selection and undo/redo, with a 14px monospace font and
an accessible label. Everything is literal: dollars, `\(...\)`, TeX commands,
BibTeX and Unicode are not transformed. There is no highlighting, Markdown
rendering, TeX execution/compilation, or MathJax/preamble reload. Editing a style
file alone does not apply it to a renderer. A `.csl` file is a Citation Style
Language XML document controlling citation labels and bibliography formatting;
it is separate from `.bib` reference records. The bundled compact-alphabetic CSL
is part of this setup and should be retained. `.cls` (a LaTeX document class) is
not one of this editor's registered extensions. Spellcheck and text correction are off.

Actual input changes call public `TextFileView.requestSave()` (native two-second
debounce). Ctrl/Cmd+S inside this textarea requests that same native save and
blocks the key from reaching note-conversion shortcuts. Other keys use native
textarea behavior. A new file gets a fresh textarea and undo history; external
refreshes retain selection and scroll where possible. No autofocus is performed.

Unedited data is returned exactly, including BOM, CRLF, lone CR, mixed separators
and absent final newline. Edits splice the changed middle using the loaded file's
first line separator (LF if none), preserving untouched prefix/suffix separators.
If deletion brings lone CR immediately beside LF, the CR becomes CRLF to avoid
collapsing two logical newlines into one. Undo back to the loaded normalized text
restores the exact loaded text. This is
plain string preservation, not an encoding or binary-file editor.

Only public `Plugin.registerView`, `registerExtensions`, `TextFileView` and
component cleanup APIs are used. No libraries, network, direct vault I/O, private
registries, runtime reloads, or global editor callbacks. Extension registrations
are attempted separately: a conflict leaves its existing owner in place and
shows a warning; other extensions can still register. Loupe 1.1.5 already claims
`.tex`. To give this editor the default `.tex` association, manually disable Loupe,
enable Local source editor, then re-enable Loupe. There is no private-registry
steal or automatic activation change. Alternatively use **Edit source** without
changing the default owner. Obsidian updates the file
explorer on registration. Native plugin cleanup unregisters the view/extensions;
the plugin does not proactively detach leaves on disable. Base TextFileView owns
persistence, save-on-file-unload and native external-change merging (including
unsaved changes); this plugin does not override save or unload.

## Synthetic checks only

From the repository root: `node tests/test_source_editor.cjs`.
The VM harness mocks Obsidian and a minimal DOM. It checks registration,
conflicts, raw-text preservation, editing, selection, key handling and listener
cleanup. It does **not** run Obsidian, implement its disk persistence/three-way
merge, prove explorer appearance, reproduce browser undo, or provide GUI/mobile
verification. Native lifecycle and rendering still need separate app testing.
