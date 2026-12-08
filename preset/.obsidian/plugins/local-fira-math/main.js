"use strict";
const { Plugin, Notice, loadMathJax } = require("obsidian");
const FAMILY = "mathjax-fira";

module.exports = class LocalFiraMath extends Plugin {
  async onload() {
    let active = true;
    this.register(() => { active = false; });
    await loadMathJax();
    if (!active) return;
    const mj = window.MathJax;
    const doc = mj?.startup?.document;
    const oldOutput = doc?.outputJax;
    if (!/^4\.1\./.test(mj?.version || "") || oldOutput?.name !== "CHTML" ||
        typeof mj.loader?.load !== "function") {
      new Notice("Fira Math needs Obsidian's MathJax 4.1 CHTML renderer; no changes applied.");
      return;
    }

    const resource = this.app.vault.adapter.getResourcePath(
      `${this.app.vault.configDir}/plugins/${this.manifest.id}/font/chtml.js`
    );
    const base = resource.replace(/[?#].*$/, "").replace(/\/chtml\.js$/, "");
    const paths = mj.config.loader.paths;
    const chtml = mj.config.chtml;
    const previous = {
      output: mj.startup.output,
      menu: doc.menu?.jax?.CHTML,
      path: paths[FAMILY],
      font: mj.config.output.font,
      chtml: Object.fromEntries(["font", "fontData", "fontURL", "dynamicPrefix"].map(k => [k, chtml[k]]))
    };
    const changed = { font: FAMILY, fontURL: `${base}/chtml/woff2`, dynamicPrefix: `[${FAMILY}]/chtml/dynamic` };
    let renderer;
    const restore = () => {
      active = false;
      if (renderer && doc.outputJax === renderer) doc.outputJax = oldOutput;
      if (renderer && mj.startup.output === renderer) mj.startup.output = previous.output;
      if (renderer && doc.menu?.jax?.CHTML === renderer) doc.menu.jax.CHTML = previous.menu;
      if (paths[FAMILY] === base) {
        if (previous.path === undefined) delete paths[FAMILY];
        else paths[FAMILY] = previous.path;
      }
      if (mj.config.output.font === FAMILY) mj.config.output.font = previous.font;
      for (const key of Object.keys(changed)) {
        if (chtml[key] === changed[key]) {
          if (previous.chtml[key] === undefined) delete chtml[key];
          else chtml[key] = previous.chtml[key];
        }
      }
    };
    this.register(restore);

    try {
      paths[FAMILY] = base;
      mj.config.output.font = FAMILY;
      chtml.font = FAMILY;
      await mj.loader.load(`[${FAMILY}]/chtml`);
      if (!active) { restore(); return; }
      const exports = mj._?.output?.fonts?.[FAMILY]?.chtml_ts;
      const Font = exports && Object.values(exports).find(value => typeof value === "function");
      if (!Font) throw new Error("Fira's matching MathJax font metrics did not load");
      changed.fontData = Font;
      Object.assign(chtml, changed);
      for (const extension of Font.dynamicExtensions.keys()) {
        mj._.output.fonts[extension]?.chtml?.install?.();
      }
      renderer = new oldOutput.constructor({ ...oldOutput.options, ...changed });
      renderer.setAdaptor(doc.adaptor);
      renderer.initialize();
      // Obsidian calls synchronous tex2chtml(); preload every metric block
      // locally so uncommon symbols never require an asynchronous retry.
      await renderer.font.loadDynamicFiles();
      if (!active) { restore(); return; }
      doc.outputJax = renderer;
      mj.startup.output = renderer;
      if (doc.menu?.jax) doc.menu.jax.CHTML = renderer;
      console.info("Local Fira Math: offline Fira Math font and metrics loaded.");
    } catch (error) {
      restore();
      console.error("Local Fira Math:", error);
      new Notice("Fira Math could not load; the original math renderer has been preserved.");
    }
  }
};
