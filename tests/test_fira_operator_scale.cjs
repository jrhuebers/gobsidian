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
const sizes = [["⋆", 2], ["⊗", 1.2], ["⊙", 1.2]];
for (const [text, size] of sizes) {
  test(`${text}: native token and effective bbox scale ${size}, centred on axis`, () => {
    const raw = new Mo(text); raw.computeBBox(raw.bbox);
    const op = new Scaled(text); op.computeBBox(op.bbox); op.toCHTML();
    const shift = (size - 1) * .25;
    close(op.bbox.scale, size); close(op.bbox.rscale, size);
    close(op.bbox.h * size, raw.bbox.h * size - shift);
    close(op.bbox.d * size, raw.bbox.d * size + shift);
    close(op.bbox.w * size, raw.bbox.w * size);
    close(op.bbox.L * size, raw.bbox.L); close(op.bbox.R * size, raw.bbox.R);
    assert.equal(op.dom[0].fontSize, `${size * 100}%`);
    const align = op.dom[0]["vertical-align"];
    assert.match(align, /^calc\(0em - /);
    close(parseFloat(align.split(" - ")[1]) * size, shift);
    op.computeBBox(op.bbox); // recomputation must not compound the shift
    close(op.bbox.h * size, raw.bbox.h * size - shift);
  });
}
test("script and scriptscript apply per-symbol sizes, fixed margins remain fixed", () => {
  for (const [text, size] of sizes) for (const scale of [.707, .5]) {
    const raw = new Mo(text, scale); const op = new Scaled(text, scale);
    close(op.bbox.rscale / raw.bbox.rscale, size);
    close(op.bbox.L * op.bbox.rscale, raw.bbox.L * raw.bbox.rscale);
  }
});
test("absolute spacing resolves at original scale, not twice-divided", () => {
  for (const [text, size] of sizes) for (const scale of [1, .707]) {
    const raw = new Mo(text, scale, true); const op = new Scaled(text, scale, true);
    close(op.bbox.L * op.bbox.rscale, raw.bbox.L * raw.bbox.rscale);
    close(op.bbox.scale, scale * size);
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
  for (const [text, size] of sizes) {
    const op = new Scaled(text); op.nativeOffset = ".02em";
    op.toCHTML();
    assert.match(op.dom[0]["vertical-align"], /^calc\(\.02em - /);
    close(parseFloat(op.dom[0]["vertical-align"].split(" - ")[1]) * size, (size - 1) * .25);
  }
});
test("unsupported wrapper interfaces fail closed", () => {
  assert.throws(() => Plugin.operatorWrapper(class {}), /Unsupported/);
});
