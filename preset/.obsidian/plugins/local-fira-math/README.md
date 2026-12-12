# Local Fira Math

Notes-vault copy of the work configuration, using a **real Fira Math font and
its matching MathJax metric/layout data**, not a CSS font replacement or an
upright math alphabet override. It leaves TeX/source files and explicit alphabet commands
unchanged. Used by rendered inline/display math in Reading view and Live Preview.

## Operator sizing (local plugin 1.1.1)

`\star` (U+22C6) renders at **200%** of its original size (+100%);
`\otimes` and `\odot` (U+2297, U+2299) render at **120%** (+20%).
These are relative to the original sizes, not compounded on earlier trials,
and include scripts and bold variants. Scaling is
centred on the math axis. A renderer-owned CHTML operator wrapper uses native
MathJax scaling with corresponding height/depth/advance bounding boxes; ordinary
binary spacing, explicit operator margins and TeX/source remain unchanged.
The official font files/static metrics and shared wrapper classes are not
modified. Fira's package lacks U+22C6: its existing system-fallback star glyph is
retained and enlarged too, not silently replaced with another symbol/font.
Sizing also works after dynamic loading, without cumulative scaling on re-enable.
Other symbols, including `\bigotimes` and
`\bigodot`, are unchanged. This applies to Reading, Live Preview and native
CHTML-based PDF rendering, not literal Source mode or external LaTeX/Pandoc engines.

Reload/re-enable is a human action; already-rendered expressions need reopening.
To revert just this sizing, restore the previous reviewed plugin code (1.0.0),
then reload/reopen; disabling the whole plugin instead restores the original
Obsidian font. No note changes are involved.

Portable metric/CSS checks: `node --test tests/test_fira_operator_scale.cjs` from
the repository root. Browser/app visual acceptance remains a separate check.

## Assets and compatibility

- Installed Obsidian: 1.14.5; bundled MathJax: 4.1.3.
- Official package: `@mathjax/mathjax-fira-font@4.1.3` from
  https://registry.npmjs.org/@mathjax/mathjax-fira-font/-/mathjax-fira-font-4.1.3.tgz
- Verified tarball integrity:
  `sha512-dv+CVEEWNMe15YOKz2hzRXVii1qa1I0Jldtk6JltxazLxT926+RtIcEoa4wCUEi4qiL3Po0JkOFjKiH23kwAOQ==`
- Only the CHTML entry point, CHTML font/metric files and package metadata are
  included in `font/` (under 1MB), plus upstream Fira OFL and Apache licenses.
- No system-font installation, npm install, build scripts, network requests at
  runtime, or additional MathJax engine. Existing vault Syncthing carries assets
  and settings to other devices. Matching native MathJax 4.1 is required there.

The plugin loads the local official component using MathJax's loader and creates
an output renderer with Fira's FontData. It replaces the document/startup/menu
CHTML renderer references together. All dynamic metric blocks are preloaded
before activation, since Obsidian uses synchronous `tex2chtml()` conversions.
It does not patch the TeX parser or change mathematical font-variant semantics.
On a load/compatibility failure it preserves the original renderer and shows a
notice. Re-test after Obsidian/MathJax updates.

Implementation follows MathJax maintainer Davide Cervone's font-switching recipe:
https://groups.google.com/g/mathjax-users/c/1dlSQjDPqBs
Font source and specimens: https://github.com/firamath/firamath

## Activation / undo

Reopen notes once after installation. The earlier `Local Sans-serif Math`
experiment was not copied into notes; keep that experiment disabled in work.

To restore original maths, disable **Local Fira Math** under Settings → Community
plugins and reopen the note/vault. The plugin restores its original renderer on
unload; already-rendered expressions need refreshing. Disabling both math-font
plugins gives the original font. Notes are unchanged, so no note rollback is
needed. The personal vault is untouched.

A browser-rendered comparison is at `~/admin-docs/obsidian-fira-math-preview.png`.
The local browser test (`~/admin-docs/tests/obsidian-fira-math.cjs`) uses the actual
installed MathJax, local font assets, loopback HTTP, and an isolated headless
Chrome profile. Obsidian GUI activation/visual confirmation is still a separate
step for the user.
