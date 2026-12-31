# Provenance and third-party notices

The initial gobsidian snapshot was extracted from the curated Obsidian subtree,
system/converter guides and conversion skill in
[jrhuebers/dotfiles](https://github.com/jrhuebers/dotfiles), at commit
`7dd79619c310c5c98cb4861ebcc75d98bd92cb3b`. Paths were promoted to this repository's
root and documentation/citation-style URLs were updated. Unrelated dotfiles and
the parent repository's history were deliberately not imported. The original
history remains available in that repository. This extraction does not apply a
new blanket license or change the licensing of any included component.

## Original component

**Reading selection handoff** (`local-reading-selection` 0.1.0) is an independent
original desktop plugin by gobsidian contributors; its source and dependency-free
builder live in `local-reading-selection/`, with the bundle in the preset. This
notice does not change the repository-wide licensing boundary above.

## Bundled third-party components

- **Fira Math font assets**: SIL Open Font License 1.1; retained notice at
  `preset/.obsidian/plugins/local-fira-math/font/LICENSE-FIRA-OFL.txt`.
- **MathJax Fira font metrics/code**: Apache License 2.0; retained notice at
  `preset/.obsidian/plugins/local-fira-math/font/LICENSE-MATHJAX-APACHE-2.0.txt`.
  Package/version/origin and observed integrity are recorded in dependencies.json.
- **Compact alphabetic CSL**: derivative of the IEEE CSL, CC BY-SA 3.0. The original
  authors/contributors, template link and license remain in
  `preset/_bibliography/compact-alphabetic.csl`. The modified labels and sorting
  retain the same license. Attribution: the Citation Style Language project and
  contributors at <https://github.com/citation-style-language/styles>.

Third-party community plugin bundles, Minimal's theme binary and Obsidian itself
are not included. Install them from their reviewed upstreams and follow their
licenses. dependencies.json records observed versions, hashes and upstream links;
it is not an authenticity guarantee or permission to redistribute those bundles.

No research notes, populated bibliography, accounts, private project plans,
Syncthing state or working-app history are part of this repository.
