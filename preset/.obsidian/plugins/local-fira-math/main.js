"use strict";
const { Plugin, Notice, loadMathJax } = require("obsidian");
const FAMILY = "mathjax-fira";
const OPERATOR_SCALES = new Map([
  [0x22C6, 2],   // star: +100% of original size
  [0x2297, 1.2], // otimes: +20%
  [0x2299, 1.2]  // odot: +20%
]);

module.exports = class LocalFiraMath extends Plugin {
  // A renderer-owned wrapper uses MathJax's native size/bbox machinery. This
  // also covers star, which the official Fira package renders via mjx-utext.
  // No shared prototypes, font tables, parser, or authored notation are changed.
  static operatorWrapper(Base) {
    for (const method of ["getScale", "getSpace", "computeBBox", "toCHTML"]) {
      if (typeof Base?.prototype?.[method] !== "function") {
        throw new Error("Unsupported Fira CHTML operator interface");
      }
    }
    return class OperatorSizedMo extends Base {
      getScale() {
        super.getScale();
        const text = this.getText();
        this.operatorScale = [...text].length === 1
          ? (OPERATOR_SCALES.get(text.codePointAt(0)) || 1) : 1;
        this.bbox.scale *= this.operatorScale;
        this.bbox.rscale *= this.operatorScale;
      }

      getSpace() {
        // Resolve absolute lengths at the original scale before expressing
        // all margins in the enlarged token's em units.
        const scale = this.bbox.scale;
        this.bbox.scale /= this.operatorScale;
        try { super.getSpace(); }
        finally { this.bbox.scale = scale; }
        this.bbox.L /= this.operatorScale;
        this.bbox.R /= this.operatorScale;
      }

      computeBBox(bbox, recompute = false) {
        super.computeBBox(bbox, recompute);
        const shift = (this.operatorScale - 1) * this.font.params.axis_height;
        bbox.h -= shift / this.operatorScale;
        bbox.d += shift / this.operatorScale;
      }

      toCHTML(parents) {
        super.toCHTML(parents);
        if (this.operatorScale === 1) return;
        const shift = (this.operatorScale - 1) * this.font.params.axis_height;
        // Apply after native symmetric/largeop centering, which otherwise
        // overwrites vertical-align during ChtmlMo.toCHTML().
        for (const dom of this.dom) {
          if (!dom) continue;
          const offset = this.adaptor.getStyle(dom, "vertical-align") || "0em";
          this.adaptor.setStyle(dom, "vertical-align",
            `calc(${offset} - ${this.em(shift / this.operatorScale)})`);
        }
      }
    };
  }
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
      renderer.factory.setNodeClass("mo",
        this.constructor.operatorWrapper(renderer.factory.getNodeClass("mo")));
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
