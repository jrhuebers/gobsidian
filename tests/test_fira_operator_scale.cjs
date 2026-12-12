"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const scope = { module: { exports: {} }, require(name) {
  assert.equal(name, "obsidian");
  return { Plugin: class {}, Notice: class {}, loadMathJax: async () => {} };
}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,
  "../preset/.obsidian/plugins/local-fira-math/main.js"), "utf8"), scope);
const Plugin = scope.module.exports;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);
// Minimal wrapper contract; real MathJax/DOM integration is tested separately.
class Mo {
  constructor(text, scale = 1, absolute = false) {
    this.text = text; this.originalScale = scale; this.absolute = absolute;
    this.font = { params: { axis_height: .25 } };
    this.bbox = {}; this.dom = [{}];
    this.adaptor = {
      setStyle(node, key, value) { node[key] = value; },
      getStyle(node, key) { return node[key] || ""; }
    };
    this.getScale(); this.getSpace();
  }
  getText() { return this.text; }
  getScale() { this.bbox.scale = this.bbox.rscale = this.originalScale; }
  getSpace() { this.bbox.L = this.absolute ? .2 / this.bbox.scale : .222; this.bbox.R = .1; }
  computeBBox(bbox) { Object.assign(bbox, { h: .535, d: -.025, w: .6 }); }
  toCHTML() {
    this.dom[0].fontSize = `${this.bbox.rscale * 100}%`;
    if (this.nativeOffset) this.dom[0]["vertical-align"] = this.nativeOffset;
  }
  em(n) { return `${n}em`; }
}
const Scaled = Plugin.operatorWrapper(Mo);
for (const text of ["⋆", "⊗", "⊙"]) {
  test(`${text}: native token and effective bbox grow 30%, centred on axis`, () => {
    const raw = new Mo(text); raw.computeBBox(raw.bbox);
    const op = new Scaled(text); op.computeBBox(op.bbox); op.toCHTML();
    close(op.bbox.scale, 1.3); close(op.bbox.rscale, 1.3);
    close(op.bbox.h * 1.3, raw.bbox.h * 1.3 - .075);
    close(op.bbox.d * 1.3, raw.bbox.d * 1.3 + .075);
    close(op.bbox.w * 1.3, raw.bbox.w * 1.3);
    close(op.bbox.L * 1.3, raw.bbox.L); close(op.bbox.R * 1.3, raw.bbox.R);
    assert.equal(op.dom[0].fontSize, "130%");
    const align = op.dom[0]["vertical-align"];
    assert.match(align, /^calc\(0em - /);
    close(parseFloat(align.split(" - ")[1]) * 1.3, .075);
    op.computeBBox(op.bbox); // recomputation must not compound the shift
    close(op.bbox.h * 1.3, raw.bbox.h * 1.3 - .075);
  });
}
test("script and scriptscript scales grow by 30%, fixed margins remain fixed", () => {
  for (const scale of [.707, .5]) {
    const raw = new Mo("⋆", scale); const op = new Scaled("⋆", scale);
    close(op.bbox.rscale / raw.bbox.rscale, 1.3);
    close(op.bbox.L * op.bbox.rscale, raw.bbox.L * raw.bbox.rscale);
  }
});
test("absolute spacing resolves at original scale, not twice-divided", () => {
  for (const scale of [1, .707]) {
    const raw = new Mo("⊗", scale, true); const op = new Scaled("⊗", scale, true);
    close(op.bbox.L * op.bbox.rscale, raw.bbox.L * raw.bbox.rscale);
    close(op.bbox.scale, scale * 1.3);
  }
});
test("other symbols, large forms and multi-character tokens are unchanged", () => {
  for (const text of ["⨂", "⨀", "∗", "+", "⊕", "A", "⊗A", ""]) {
    const raw = new Mo(text); raw.computeBBox(raw.bbox); raw.toCHTML();
    const op = new Scaled(text); op.computeBBox(op.bbox); op.toCHTML();
    assert.equal(JSON.stringify(op.bbox), JSON.stringify(raw.bbox));
    assert.equal(JSON.stringify(op.dom), JSON.stringify(raw.dom));
  }
});
test("wrapping is instance-local; base and subsequent wrappers do not compound", () => {
  const first = new Scaled("⊙");
  const otherClass = Plugin.operatorWrapper(Mo);
  const again = new otherClass("⊙");
  assert.equal(JSON.stringify(first.bbox), JSON.stringify(again.bbox));
  close(new Mo("⊙").bbox.rscale, 1);
});
test("axis adjustment follows and composes with native centering", () => {
  const op = new Scaled("⊗"); op.nativeOffset = ".02em";
  op.toCHTML();
  assert.match(op.dom[0]["vertical-align"], /^calc\(\.02em - /);
  close(parseFloat(op.dom[0]["vertical-align"].split(" - ")[1]) * 1.3, .075);
});
test("unsupported wrapper interfaces fail closed", () => {
  assert.throws(() => Plugin.operatorWrapper(class {}), /Unsupported/);
});
