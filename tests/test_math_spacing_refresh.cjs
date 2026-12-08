"use strict";
// Deterministic lifecycle/cache regression: no application session or real files.
// Run: node tests/test_math_spacing_refresh.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const filename=process.env.OBSIDIAN_SPACING_PLUGIN||path.join(__dirname,'../preset/.obsidian/plugins/local-math-paragraph-spacing/main.js');
class Events {
  constructor(){this.handlers=new Map()}
  on(name,fn){if(!this.handlers.has(name))this.handlers.set(name,new Set());this.handlers.get(name).add(fn);return{off:()=>this.handlers.get(name).delete(fn)}}
  emit(name,...args){for(const fn of this.handlers.get(name)||[])fn(...args)}
  count(){return[...this.handlers.values()].reduce((n,s)=>n+s.size,0)}
}
let next=0;const timers=new Map(),clock={set(fn,ms){assert.equal(ms,150);timers.set(++next,fn);return next},clear(id){timers.delete(id)},flush(){const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn())}};
const workspace=new Events(),vault=new Events();let leaves=[],plugin;
const cleanupNode={dataset:{mathEdgeStart:'true',mathGapBefore:'paragraph',sourceMathSpacing:'true'}};
workspace.getLeavesOfType=type=>{assert.equal(type,'markdown');return leaves};workspace.containerEl={ownerDocument:{querySelectorAll:()=>[cleanupNode]}};
class Plugin {
  constructor(){this.app={workspace,vault};this.cleanups=[]}
  register(fn){this.cleanups.push(fn)}
  registerEvent(ref){this.register(()=>ref.off())}
  registerMarkdownPostProcessor(fn,priority){assert.equal(priority,-100);this.processor=fn}
  unload(){this.cleanups.reverse().forEach(fn=>fn())}
}
const sandbox={module:{exports:{}},require(name){assert.equal(name,'obsidian');return{Plugin}},setTimeout:clock.set,clearTimeout:clock.clear};
vm.runInNewContext(fs.readFileSync(filename,'utf8'),sandbox,{filename});
const tight='Before\n$$ x $$\nAfter',both='Before\n\n$$ x $$\n\nAfter',afterOnly='Before\n$$ x $$\n\nAfter';
function view(file,mode='preview'){
 const node={dataset:{},textContent:'x',classList:{contains:()=>false}},element={querySelectorAll:()=>[node],matches:()=>false};
 const v={file:{path:file},mode,text:tight,node,calls:0,getMode(){return this.mode}};
 let signature=null;
 v.render=full=>{
  const current=v.text.replace(/\s/g,'');
  // Reproduce retained HTML sections: changing source blank lines alone does
  // not cause native incremental rendering to call the postprocessor again.
  if(!full&&signature===current)return;
  signature=current;
  plugin.processor(element,{sourcePath:file,getSectionInfo(){return{text:v.text,lineStart:0,lineEnd:v.text.split('\n').length-1}}});
 };
 v.nativeSet=text=>{v.text=text;v.render(false)};
 v.previewMode={rerender(full){assert.equal(full,true);v.calls++;v.render(true)}};
 return v;
}
const edit=view('Example.md','source'),split=view('Example.md'),other=view('Unrelated.md');leaves=[edit,split,other].map(view=>({view}));
plugin=new sandbox.module.exports();plugin.onload();clock.flush();
assert.equal(edit.calls,0,'hidden preview must never be refreshed with its old text');assert.equal(split.calls,1);assert.equal(other.calls,1);assert.equal(workspace.count(),3);assert.equal(vault.count(),1);
const sides=v=>[v.node.dataset.mathGapBefore,v.node.dataset.mathGapAfter];
assert.deepEqual(sides(split),['tight','tight']);
split.nativeSet(both);assert.deepEqual(sides(split),['tight','tight'],'baseline reproduces stale markers without full refresh');
workspace.emit('editor-change',{},edit);assert.equal(timers.size,1);clock.flush();
assert.deepEqual(sides(split),['paragraph','paragraph']);assert.equal(edit.calls,0);assert.equal(other.calls,1,'unrelated note must not rerender');
edit.mode='preview';edit.nativeSet(both);workspace.emit('layout-change');clock.flush();assert.equal(edit.calls,1);assert.deepEqual(sides(edit),['paragraph','paragraph']);
// More layout notifications cannot create a rendering loop.
for(let i=0;i<5;i++)workspace.emit('layout-change');clock.flush();assert.equal(edit.calls,1);assert.equal(split.calls,2);
// Removal is asymmetric, not only an add-blank-line path.
edit.nativeSet(afterOnly);split.nativeSet(afterOnly);vault.emit('modify',{path:'Example.md'});clock.flush();
assert.deepEqual(sides(edit),['tight','paragraph']);assert.deepEqual(sides(split),['tight','paragraph']);
edit.nativeSet(tight);split.nativeSet(tight);for(let i=0;i<12;i++)workspace.emit('editor-change',{},edit);
assert.equal(timers.size,1,'rapid edits coalesce into one debounce');const previous=edit.calls;clock.flush();assert.equal(edit.calls,previous+1);assert.deepEqual(sides(edit),['tight','tight']);
// Dirty editing view survives any number of quiet flushes until Reading opens.
edit.mode='source';workspace.emit('editor-change',{},edit);clock.flush();const hiddenCalls=edit.calls;workspace.emit('layout-change');clock.flush();assert.equal(edit.calls,hiddenCalls);
edit.mode='preview';edit.nativeSet(both);workspace.emit('active-leaf-change');clock.flush();assert.equal(edit.calls,hiddenCalls+1);assert.deepEqual(sides(edit),['paragraph','paragraph']);
vault.emit('modify',{path:'image.png'});workspace.emit('editor-change',{},{});assert.equal(timers.size,0,'non-Markdown/missing file events ignored');
// Closed leaves are not retained or refreshed.
workspace.emit('editor-change',{},edit);leaves=leaves.filter(l=>l.view!==edit);const closedCalls=edit.calls;clock.flush();assert.equal(edit.calls,closedCalls);
// Disabling cancels the pending work, unregisters listeners and removes markers.
workspace.emit('editor-change',{},split);const late=[...timers.values()][0];assert.equal(timers.size,1);const beforeUnload=split.calls;plugin.unload();assert.equal(timers.size,0);assert.equal(workspace.count(),0);assert.equal(vault.count(),0);assert.deepEqual(cleanupNode.dataset,{});
late();workspace.emit('editor-change',{},split);vault.emit('modify',{path:'Example.md'});assert.equal(timers.size,0);assert.equal(split.calls,beforeUnload);
console.log('PASS: stale-HTML reproduction; add/remove/asymmetric spacing refresh; hidden-view deferral; split/unrelated/closed panes; editor/vault/layout/active-leaf events; debounce; no refresh loop; unload and late-callback cleanup.');
