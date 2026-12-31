# gobsidian maintenance

This public repository owns the curated research-note setup, local plugin code,
CSS, shared notation, compact alphabetic citation style, conservative LaTeX import
CLI, synthetic tests and portable assistant workflow. Read README.md first.
For setup requests, execute [docs/agent-setup.md](docs/agent-setup.md) in order;
component descriptions and a proposed future bundle are not installation plans.

## Rules

- For an existing clone, `git pull --ff-only` before edits; stop on divergence.
- Verify changes, commit only intended files, and push to origin before reporting
  completion. Do not include unrelated working-tree changes.
- Never publish research notes, real bibliography records, private plans/audits,
  credentials, accounts, workspace/history or synchronization identities.
- Only copy explicitly reviewed setup files. Never snapshot a whole live vault
  or `.obsidian` directory. Preserve upstream font/CSL licenses and attribution;
  third-party plugin/theme binaries and the proprietary app are not vendored.
- Live files are copies, not symlinks. Do not silently deploy changes or overwrite
  current vaults. Back up affected settings and preserve current user edits.
- Bootstrap is absent/empty-only, never migration/merge/repair. Prefer migrating
  the complete existing vault with its established synchronization mechanism.
- Maintain exact preset hashes in snapshot.json after reviewing changed bytes;
  hashes do not authorize publishing a file. Keep starter community plugins off,
  core Sync disabled, and bibliography empty.
- Keep behavior, README, relevant docs and dependency metadata consistent. Every
  docs/*.md file must appear in the index below. Machine-local records stay out.
- Test synthetic fixtures/disposable vaults, never rewrite research to pass old
  counts. Distinguish isolated browser/renderer tests from actual app GUI checks.
- Do not force an app reload, activate the Obsidian runtime CLI, change sync,
  install dependencies, or move focus merely to test a layout change.
- Import boundaries and plan approvals are human decisions. No force/refresh mode,
  semantic-equivalence inference, global notation overrides or old-note restore.

## Setup completion rules

- Distinguish new/empty reconstruction, existing-vault transfer and installing
  features into an unrelated existing vault. The third requires a separate plan.
- Loupe is optional; recommended setup is seven local plugins plus Extended MathJax
  and Better Pandoc Reference List (nine plugins total), with Minimal. Do not
  install Heading Decorator as an additional numbering provider.
- Preserve bootstrap-provided plugin data.json when adding runtime assets; compare
  recorded versions/hashes and treat differences as compatibility decisions.
- Human handoffs include destination/installation approval, vault opening,
  community-code trust/activation, theme selection and any reload/native export.
  Do not infer permission for private runtime calls, CLI activation or sync pairing.
- Reading selection handoff is independent and desktop-only: human enable, then
  close/reopen the note. Same-pane native Cmd/Ctrl+E/mode button maps exact
  supported prose and whole dollar-delimited math (including delimiters), retains
  direction and reveals once; ambiguity/unsupported generated output fails closed.
  No note edits, focus calls or native patches. Modeled browser fixtures are not
  native GUI/CodeMirror/MathJax/parser proof; human timing/visibility is deferred.
- Report versions, scope/deviations and acceptance results as pass/fail/deferred.
  Preset integrity is not application compatibility or actual native GUI proof.

## Documentation index

- [docs/agent-setup.md](docs/agent-setup.md): ordered setup execution, prerequisites,
  asset paths/hashes, human handoffs and acceptance/reporting checklist.

- [docs/obsidian.md](docs/obsidian.md): system layers, daily workflow, math/font,
  citations, appearance, trust, verification and troubleshooting.
- [docs/latex-to-obsidian.md](docs/latex-to-obsidian.md): converter deployment,
  approved-plan workflow, bounded features, rendering and preservation safeguards.
- [docs/obsidian-sync.md](docs/obsidian-sync.md): generic existing-vault migration,
  synchronization boundaries and machine-specific checks, without hub identities.

- [docs/community-plugin-plan.md](docs/community-plugin-plan.md): proposed modular
  community-plugin consolidation, licensing/ID decisions and release/migration gates;
  not an implemented merge or submitted release.

See [NOTICE.md](NOTICE.md) for extraction provenance and third-party licenses.
