"use strict";
const { Plugin } = require("obsidian");

// Old-document offsets: Editor.transaction maps the native cursor/selections
// through all these changes. No setValue, disk writes, or background formatting.
function delimiterChanges(text) {
  const dollars = { "(": "$", ")": "$", "[": "$$", "]": "$$" };
  const changes = [];
  for (const match of text.matchAll(/\\(\(|\)|\[|\])/g)) {
    let slashes = 0;
    for (let i = match.index - 1; i >= 0 && text[i] === "\\"; i--) slashes++;
    // In particular, preserve TeX's \\[2pt] row-spacing syntax and literal
    // escaped backslashes. Only unescaped \(, \), \[, \] are delimiters.
    if (slashes % 2) continue;
    changes.push({ from: match.index, to: match.index + 2, text: dollars[match[1]] });
  }
  return changes;
}

module.exports = class LocalMathDelimiters extends Plugin {
  onload() {
    this.addCommand({
      id: "convert-to-dollars",
      name: "Convert LaTeX math delimiters to dollars (whole active note)",
      hotkeys: [{ modifiers: ["Mod"], key: "S" }],
      editorCallback: (editor) => {
        const edits = delimiterChanges(editor.getValue());
        if (!edits.length) return;
        editor.transaction({
          changes: edits.map((edit) => ({
            from: editor.offsetToPos(edit.from),
            to: editor.offsetToPos(edit.to),
            text: edit.text,
          })),
        }, "math-delimiters");
      },
    });
  }
};
