'use strict';
const { Plugin } = require('obsidian');
const { SelectionBridge } = require('./bridge.cjs');
module.exports = class ReadingSelection extends Plugin {
  onload() {
    const bridge = this.bridge = new SelectionBridge(this.app);
    this.register(() => bridge.destroy());
    // Run before native MathJax consumes the wrappers' literal TeX text.
    this.registerMarkdownPostProcessor((element, context) => bridge.track(element, context), -200);
    this.registerEvent(this.app.workspace.on('layout-change', () => bridge.refresh()));
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => bridge.refresh(true)));
    this.registerEvent(this.app.workspace.on('editor-change', (editor, info) => bridge.editorChanged(editor, info)));
    for (const event of ['modify', 'rename', 'delete']) this.registerEvent(this.app.vault.on(event, file => bridge.invalidate(file)));
    this.app.workspace.onLayoutReady(() => bridge.refresh());
  }
};
