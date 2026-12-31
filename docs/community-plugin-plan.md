# One community plugin: consolidation plan

Status: **proposal, not an implemented merge or marketplace submission**.

## Goal and boundaries

Distribute the first-party gobsidian runtime as one modular community plugin:
heading numbers, PDF layout, math spacing, explicit math formatting/delimiter conversion, source
editing, Reading-selection handoff, and opt-in appearance modules. The existing preset and standalone
LaTeX converter remain separate tools, not code that installs dependencies or
rewrites an existing vault from plugin startup.

Third-party plugins (Loupe, Extended MathJax, Better Pandoc Reference List) and
Minimal remain optional, independently installed integrations. Do not redistribute
their binaries or install/update/enable them automatically. A complete preset
and a single runtime plugin are different distribution products.

## Decisions required before implementation/release

1. **First-party licence.** The current NOTICE deliberately does not grant a
   blanket redistribution licence. Obtain the rights holder's approval for an
   explicit code licence; MIT is a proposed choice, not yet adopted. Preserve
   separate Fira OFL, MathJax Apache-2.0 and CSL CC BY-SA notices and provenance.
2. **Plugin ID.** The official submission guide says an ID cannot contain
   `obsidian`; consequently `gobsidian` is not a valid proposed directory ID.
   Proposed internal ID: `gobs-notes`, subject to uniqueness validation. Proposed
   display name: Gobsidian, subject to directory/trademark review. Repository
   naming is a separate matter; the canonical repository can remain unchanged.
3. **Initial release scope.** Separate public-API features from experimental,
   desktop-only native-PDF compatibility adapters. Approval cannot be guaranteed.

## Architecture

Use one plugin entry point and independently disposable feature services, not
unchanged Plugin subclasses instantiated with a shared manifest. Preserve math
spacing postprocessor priority -100 and heading processing priority 100.

Use one schema-versioned, namespaced settings store and one serialized writer.
The old margin snapshot writer must not overwrite newer settings from other
features. All feature toggles need cancellation, ownership-aware restoration,
render-child lifetimes and repeated enable/disable tests.

Compile the sixteen original CSS modules into one stylesheet in reviewed cascade
order, gated by feature classes. Appearance changes are opt-in; do not change the
user's theme or Appearance configuration. Test default-theme variable fallbacks
as well as Minimal. Disabling features must remove only owned effects.

The source view retains native TextFileView persistence. File associations for
.csl/.sty/.tex/.bib require explicit enablement and per-extension conflict
handling. Never steal registrations from Loupe or other plugins. Delimiter
conversion remains an explicit editor command, with **no default Mod+S binding**
in the general community release.

Fira needs a separate packaging proof: the community installer downloads the
release's main.js/manifest.json/styles.css, not an arbitrary font directory.
Validate offline, licensed font/metric embedding before claiming one-install Fira
support. Do not download executable font modules or write them into the vault at
runtime as a packaging workaround.

Reading selection currently ships independently as desktop-only
`local-reading-selection` 0.1.0, not as this proposed bundle. Preserve human
enablement and close/reopen-note activation, same-pane native Cmd/Ctrl+E/mode
button, exact supported prose and whole `$…$` / `$$…$$` including delimiters,
selection direction and one reveal. Ambiguous/unsupported generated output must
fail closed; no note edits, focus calls or native patches. Keep its ownership and
cancellation boundaries if a future merge is approved.

## Existing-vault migration

Migration is an explicit checklist/preview, not an activation side effect:

- Back up and review current settings first.
- Disable corresponding old local plugins before enabling merged features.
  Duplicate heading/PDF adapters, math observers and Fira renderer replacement
  must not run concurrently. Warn about conflicts; do not rewrite activation lists.
- Preserve or explicitly migrate the `local-source-editor` view type; account for
  open unsaved source views and saved workspace leaves.
- Review old PDF preferences without silently copying another plugin's settings.
- Explain changed command IDs and let the user migrate hotkeys manually. Never
  rewrite hotkeys or disable native Save automatically.
- Let users disable legacy snippets themselves; do not delete modified files.
- Never overwrite bibliography, preamble, CSL, theme, Sync or workspace settings.
  Any optional template creation must be explicit and exclusive-create.

No live migration is authorized by this planning document.

## Compatibility/review gates

The current native PDF modal and export-popup integrations use private contracts
and support only reviewed Obsidian 1.14.5/1.15.1. Keep their shape/version/ownership
guards and unsupported-version fallbacks. Do not broaden compatibility merely to
pass review. Prefer experimental opt-in separation and request review feedback.
The read-only BPR integration is separately pinned to its reviewed 3.1.4 contract.

Validate release-like fresh installs without the preset, offline font loading,
repeated feature toggles, conflicting plugins, settings races, unsaved source-file
handling, unknown-version fallback, default/Minimal themes, and native desktop
PDF export. Existing synthetic DOM/PDF tests do not establish GUI or mobile proof.

For the independent Reading-selection helper, verify
`node local-reading-selection/build.cjs --check` and
`node --test tests/test_reading_selection_*.cjs`; optional isolated Chrome:
`node tests/reading-selection-browser.cjs`. That fixture models native public APIs
and MathJax-like DOM; it is not actual native GUI, CodeMirror, MathJax or parser
proof. Human actual-native timing/visibility acceptance remains **deferred**.
These tests do not broaden the existing PDF version guard.

## Submission sequence

1. Resolve the licence, ID and scope above.
2. Implement and validate the modular merge outside the live vault.
3. Add root manifest, licence, release documentation and reproducible build.
4. Produce a version-matching GitHub release with main.js, manifest.json and
   optional styles.css attachments. Audit all shipped bytes for privacy/licensing.
5. The owner signs into the Community directory, links GitHub ownership and
   submits the entry; respond to review feedback. No submission or release has
   been made by this plan.

Current official references (reviewed 2026-12-11):

- [Submit your plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin)
- [Developer policies](https://docs.obsidian.md/community-directory/developer-policies)
- [Submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)
- [Plugin guidelines](https://docs.obsidian.md/plugins/releasing/guidelines)

In particular, the developer policies forbid plugins installing/updating themselves
or their dependencies. One bundle must not become a preset/dependency installer.
