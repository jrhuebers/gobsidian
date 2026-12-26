"use strict";
// Synthetic DOM contract: text-aware terminal-list markers, not :last-child
// guesses. Actual computed padding / MathJax geometry is a separate browser test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const filename = path.join(__dirname, '../preset/.obsidian/plugins/local-math-paragraph-spacing/main.js');
const sandbox = {module:{exports:{}}, require:()=>({Plugin:class{}})};
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, {filename});
const Spacing = sandbox.module.exports;

class Node {
  constructor(tag, ...children) {
    this.nodeType = tag === '#text' ? 3 : 1;
    this.tag = tag; this.dataset = {}; this.parentElement = null;
    this.children = []; this.value = '';
    this.classList = {contains: name => this.classes?.includes(name) || false};
    if (this.nodeType === 3) this.value = children.join('');
    else for (const child of children) this.append(child);
  }
  append(child) {
    if (typeof child === 'string') child = new Node('#text', child);
    child.parentElement = this; this.children.push(child); return child;
  }
  get textContent() {return this.nodeType === 3 ? this.value : this.children.map(c=>c.textContent).join('');}
  get previousSibling() {return this.parentElement?.children[this.parentElement.children.indexOf(this)-1] || null;}
  get nextSibling() {return this.parentElement?.children[this.parentElement.children.indexOf(this)+1] || null;}
  contains(node) {return node === this || this.children.some(c=>c.contains(node));}
  matches(selector) {
    if (this.nodeType !== 1) return false;
    return selector.split(',').some(s=>{
      s=s.trim();
      if (s.startsWith('.')) return this.classList.contains(s.slice(1));
      if (s.startsWith('[data-')) {
        const key=s.slice(6,-1).replace(/-([a-z])/g, (_,c)=>c.toUpperCase());
        return Object.hasOwn(this.dataset,key);
      }
      return this.tag === s;
    });
  }
  closest(selector) {for(let n=this;n;n=n.parentElement) if(n.matches(selector)) return n; return null;}
  querySelectorAll(selector) {
    return this.children.flatMap(c=>[...(c.matches(selector)?[c]:[]), ...c.querySelectorAll(selector)]);
  }
  querySelector(selector) {return this.querySelectorAll(selector)[0] || null;}
}
const el=(tag,...children)=>new Node(tag,...children);
const math=()=>{const n=el('span','x');n.classes=['math','math-block'];return n;};
function fixture({loose=false, tail='', kind='ul', paragraph=false}={}) {
  const display=math();
  const body=loose?el('p','Lead ',display):el('li','Lead ',display);
  if(tail) body.append(tail);
  const item=loose?el('li',body):body;
  const next=el('li','Next');
  const list=el(kind,item,next),root=el('div',list);
  root.classes=['el-'+kind];
  const plugin=new Spacing();plugin.sources=new Map();
  const source='- Lead $$ x $$'+(paragraph?'\n\n':'\n')+'- Next';
  const context={sourcePath:'synthetic.md',getSectionInfo:()=>({text:source,lineStart:0,lineEnd:source.split('\n').length-1})};
  const decorate=()=>plugin.decorate(root,context);
  decorate();
  return{root,list,item,next,display,body,plugin,context,decorate};
}

for(const kind of ['ul','ol']) for(const loose of [false,true]) {
  test(`${kind} ${loose?'loose':'tight'}: terminal math marks the item, keeping its tight gap`,()=>{
    const f=fixture({kind,loose});
    assert.equal(f.item.dataset.mathEdgeEnd,'true');
    assert.equal(f.next.dataset.mathEdgeEnd,undefined);
    assert.equal(f.display.dataset.mathGapAfter,'tight');
    if(loose) assert.equal(f.body.dataset.mathEdgeEnd,'true');
  });
  test(`${kind} ${loose?'loose':'tight'}: trailing prose is never terminal math`,()=>{
    const f=fixture({kind,loose,tail:' Real trailing prose.'});
    assert.equal(f.item.dataset.mathEdgeEnd,undefined);
    assert.equal(f.body.dataset.mathEdgeEnd,undefined);
  });
}

test('blank-line paragraph gap stays paragraph, not rewritten to tight',()=>{
  const f=fixture({paragraph:true});
  assert.equal(f.item.dataset.mathEdgeEnd,'true');
  assert.equal(f.display.dataset.mathGapAfter,'paragraph');
});
test('trailing whitespace is not real prose',()=>{
  const f=fixture({tail:' \n '});assert.equal(f.item.dataset.mathEdgeEnd,'true');
});
test('a following image, input or nested list prevents a terminal marker',()=>{
  for(const tail of [el('img'),el('input'),el('ul',el('li','Nested content'))]) {
    const f=fixture({tail});assert.equal(f.item.dataset.mathEdgeEnd,undefined);
  }
});
test('only the nearest item is marked, never its outer containing item',()=>{
  const f=fixture();
  const outer=el('li',f.list);f.root.children=[];f.root.append(el('ol',outer));
  f.decorate();
  assert.equal(f.item.dataset.mathEdgeEnd,'true');
  assert.equal(outer.dataset.mathEdgeEnd,undefined);
});
test('adding/removing trailing prose clears/reinstates reused item markers',()=>{
  const f=fixture();f.item.append(' Added prose.');f.decorate();
  assert.equal(f.item.dataset.mathEdgeEnd,undefined);
  f.item.children.pop();f.decorate();
  assert.equal(f.item.dataset.mathEdgeEnd,'true');
});
test('removing the display clears a stale item marker on reused HTML',()=>{
  const f=fixture();f.item.children.pop();f.decorate();
  assert.equal(f.item.dataset.mathEdgeEnd,undefined);
});
test('an embedded render does not mark its host list item',()=>{
  const display=math(),root=el('div',display),host=el('li','Host ',root);
  const plugin=new Spacing();plugin.sources=new Map();
  plugin.decorate(root,{sourcePath:'embed.md',getSectionInfo:()=>({text:'$$ x $$',lineStart:0,lineEnd:0})});
  assert.equal(display.dataset.mathGapAfter,'tight');
  assert.equal(host.dataset.mathEdgeEnd,undefined);
});

test('list-only display compact gap is local to math, not ordinary list spacing',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../preset/.obsidian/snippets/compact-display-math.css'),'utf8');
  const selector='.markdown-rendered :is(ul, ol) .math-block';
  const start=css.indexOf(selector+' {');assert.notEqual(start,-1);
  const block=css.slice(start+selector.length+2,css.indexOf('}',start)).trim();
  assert.equal(block,'--compact-block-gap: 4px;');
  assert.match(css,/\[data-math-gap-before="paragraph"\]\s*\{\s*--display-math-gap-before: var\(--p-spacing, 1em\);/);
  assert.match(css,/\[data-math-gap-after="paragraph"\]\s*\{\s*--display-math-gap-after: var\(--p-spacing, 1em\);/);
  const ordinary=fs.readFileSync(path.join(__dirname,'../preset/.obsidian/snippets/comfortable-spacing.css'),'utf8');
  assert.match(ordinary,/--compact-block-gap: 6px;/);
});

test('CSS removes only the two item paddings, never math margins or normal list spacing',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../preset/.obsidian/snippets/compact-lists.css'),'utf8');
  const pattern=/\.markdown-rendered :is\(ul, ol\) > li\[data-math-edge-end\]( \+ li)?\s*\{([^}]+)\}/g;
  const rules=[...css.matchAll(pattern)];assert.equal(rules.length,2);
  assert.equal(rules[0][1],undefined);assert.equal(rules[0][2].trim(),'padding-block-end: 0;');
  assert.equal(rules[1][1],' + li');assert.equal(rules[1][2].trim(),'padding-block-start: 0;');
});
