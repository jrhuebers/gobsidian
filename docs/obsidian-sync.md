# Migrate an existing vault safely

A real vault is ordinary Markdown plus its attachments, shared bibliography,
notation and `.obsidian` configuration. **gobsidian is a curated reconstruction
kit, not a backup of those files.** For an existing working vault, transfer the
vault itself rather than installing the starter over it.

## Existing vault: synchronization or a reviewed backup

First follow the scope/approval and prerequisite steps in
[the agent runbook](agent-setup.md). Obtain the owner's machine-local administration
instructions and approved source/destination/device/folder details before pairing
or transferring. There is no universal private guide path in this public repo.
If those details or permissions are unavailable, **stop and ask the human**; do
not discover credentials, invent hub addresses or pair new devices speculatively.
The human performs/approves pairing, vault opening, plugin trust and reloads.

1. Back up the current vault independently. A synchronized peer is not a backup:
   mistakes and deletions can propagate.
2. Check the destination before changing it. If it already contains anything,
   stop and review whether it is an existing vault or a backup. Do not merge,
   overwrite, delete metadata or create another vault over it automatically.
3. Use one synchronization mechanism. The established workflow uses Syncthing
   with a complete local copy on each device. Keep any existing folder IDs,
   trusted-device configuration and hub paths; do not invent replacements.
   Pair/share through the existing Syncthing UI. Keep the administration GUI
   loopback-only and keep credentials/device state out of Git.
4. Transfer the complete intended vault, including `.obsidian`, bibliography,
   `_math`, attachments and local plugin/font assets. Preserve existing `.git`
   and `.stfolder` directories. Do not run `git init`, clone vault metadata
   separately, or use an additional rsync job as a second writer.
5. Wait until initial synchronization finishes before opening the destination
   in Obsidian, unless the user explicitly accepts working during transfer.
6. Open the transferred directory as an **existing vault**. Do not run
   `bootstrap.py` against it. Do not install this preset as an overlay/repair.

Do not configure Obsidian Sync, iCloud or another sync plugin as an additional
writer for the same Syncthing-managed files. Coordinate simultaneous edits;
resolve conflict copies by comparing current content, not by restoring an old
conversion report. Installation of sync services, SSH aliases, hub addresses and
institutional permissions belongs in each machine's private administration guide,
not this public repository.

## Check machine-specific dependencies

The copied settings are not proof that executables or community plugins work on
the new device. Use the [system guide](obsidian.md) and `../dependencies.json`:

- Verify compatible Obsidian, Minimal and MathJax/Fira versions and font assets.
- Review third-party plugin trust and actual installed versions. The working
  vault carries its plugin files; gobsidian does not vendor third-party bundles.
- Verify the actual Pandoc executable path in Better Pandoc Reference List.
  macOS GUI PATH can differ from terminal PATH. Preserve bibliography records;
  check the shared bibliography path and compact-alphabetic style/locale cache.
- Check Extended MathJax's shared preamble path. Reload a specific plugin or the
  vault only when needed and under user control.
- Check enabled snippets, readable width, hotkeys and the active-note math
  formatting/delimiter shortcut. Native autosave stays on; code/metadata are
  protected and uncertain math is left unchanged with a warning.
- Desktop Pandoc plugins/render adapters are not a verified mobile setup.

Do not copy accounts, authentication files, Syncthing identities or workspace
history into this public repository. Keep an independent backup even after the
new device is fully synchronized.

## Fresh reconstruction instead

If there is no real vault to migrate, follow the [agent runbook](agent-setup.md) and create
an unshared scratch starter in an absent or completely empty directory. Bootstrap
refuses nonempty targets and never enables plugins, opens the app or downloads
third-party software. Supply your own bibliography and notes separately.
