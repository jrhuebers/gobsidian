"use strict";
// Synthetic renderer/context lifecycle: no app session, vault reads or real notes.
// Native rerender(true) tears down section height; it must never be called here.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const filename=process.env.OBSIDIAN_SPACING_PLUGIN||path.join(__dirname,'../preset/.obsidian/plugins/local-math-paragraph-spacing/main.js');
class Events {
  constructor(){this.handlers=new Map()}
  on(name,fn){if(!this.handlers.has(name))this.handlers.set(name,new Set());this.handlers.get(name).add(fn);return{off:()=>this.handlers.get(name).delete(fn)}}
  emit(name,...args){for(const fn of this.handlers.get(name)||[])fn(...args)}
  count(){return[...this.handlers.values()].reduce((n,s)=>n+s.size,0)}
}
let next=0;const timers=new Map(),clock={set(fn,ms){assert.equal(ms,150);timers.set(++next,fn);return next},clear(id){timers.delete(id)},flush(){const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn())}};
const workspace=new Events(),vault=new Events();let leaves=[],plugin,documentId=0;
const cleanupNode={dataset:{mathEdgeStart:'true',mathGapBefore:'paragraph',sourceMathSpacing:'true'}};
workspace.getLeavesOfType=type=>{assert.equal(type,'markdown');return leaves};workspace.containerEl={ownerDocument:{querySelectorAll:()=>[cleanupNode]}};
class MarkdownRenderChild {
  constructor(element){this.element=element;this.cleanups=[]}
  register(fn){this.cleanups.push(fn)}
  unload(){this.cleanups.splice(0).reverse().forEach(fn=>fn())}
}
class Plugin extends MarkdownRenderChild {
  constructor(){super();this.app={workspace,vault}}
  registerEvent(ref){this.register(()=>ref.off())}
  registerMarkdownPostProcessor(fn,priority){assert.equal(priority,-100);this.processor=fn;
    // Registering a native processor invalidates Reading renderers once. This
    // is Obsidian's user-controlled plugin activation, not a helper rerender.
    for(const {view}of leaves)if(view.mode==='preview')view.render(false);
  }
}
const sandbox={module:{exports:{}},require(name){assert.equal(name,'obsidian');return{Plugin,MarkdownRenderChild}},setTimeout:clock.set,clearTimeout:clock.clear};
vm.runInNewContext(fs.readFileSync(filename,'utf8'),sandbox,{filename});
const tight='Before\n$$ x $$\nAfter',both='Before\n\n$$ x $$\n\nAfter',afterOnly='Before\n$$ x $$\n\nAfter';
function section(view,sourcePath=view.file.path,docId=view.docId){
 const node={dataset:{},textContent:'x',classList:{contains:()=>false},matches:s=>s==='.math-block'};
 const element={dataset:{},parentElement:view.contentEl,mounted:true,nodes:[node],edges:[],matches:()=>false,querySelectorAll(s){return s==='.math-block'?this.nodes:this.edges}};node.parentElement=element;
 const children=[];const context={sourcePath,docId,addChild:c=>children.push(c),getSectionInfo(){view.visits++;return{text:view.text,lineStart:0,lineEnd:view.text.split('\n').length-1}}};
 return{node,element,context,children};
}
function view(file,mode='preview'){
 const v={file:{path:file},mode,text:tight,docId:'document-'+(++documentId),visits:0,scrollTop:4500,domClears:0,getMode(){return this.mode}};
 v.contentEl={contains:element=>element.parentElement===v.contentEl&&element.mounted};
 Object.assign(v,section(v));let signature=null;
 v.render=full=>{const current=v.text.replace(/\s/g,'');if(!full&&signature===current)return;signature=current;plugin.processor(v.element,v.context)};
 v.nativeSet=text=>{v.text=text;v.render(false)};
 v.previewMode={rerender(){v.domClears++;v.scrollTop=0;throw Error('Forced rerender would clamp the viewport')}};
 return v;
}
const edit=view('Example.md','source'),split=view('Example.md'),other=view('Unrelated.md');leaves=[edit,split,other].map(view=>({view}));
plugin=new sandbox.module.exports();plugin.onload();clock.flush();
const sides=v=>[v.node.dataset.mathGapBefore,v.node.dataset.mathGapAfter];
assert.deepEqual(sides(split),['tight','tight']);assert.equal(edit.visits,0);assert.equal(workspace.count(),3);assert.equal(vault.count(),1);
split.nativeSet(both);assert.deepEqual(sides(split),['tight','tight'],'same HTML reproduces stale source markers before metadata refresh');
const unrelated=other.visits;workspace.emit('editor-change',{},edit);assert.equal(timers.size,1);clock.flush();
assert.deepEqual(sides(split),['paragraph','paragraph']);assert.equal(edit.visits,0);assert.equal(other.visits,unrelated);
edit.mode='preview';edit.nativeSet(both);workspace.emit('layout-change');clock.flush();assert.deepEqual(sides(edit),['paragraph','paragraph']);
const quiet=split.visits;for(let i=0;i<5;i++)workspace.emit('layout-change');clock.flush();assert.equal(split.visits,quiet,'no refresh loop');
edit.nativeSet(afterOnly);split.nativeSet(afterOnly);vault.emit('modify',{path:'Example.md'});clock.flush();assert.deepEqual(sides(edit),['tight','paragraph']);assert.deepEqual(sides(split),['tight','paragraph']);
edit.nativeSet(tight);split.nativeSet(tight);for(let i=0;i<12;i++)workspace.emit('editor-change',{},edit);assert.equal(timers.size,1);clock.flush();assert.deepEqual(sides(edit),['tight','tight']);
edit.mode='source';workspace.emit('editor-change',{},edit);clock.flush();const hidden=edit.visits;workspace.emit('layout-change');clock.flush();assert.equal(edit.visits,hidden);
edit.mode='preview';edit.nativeSet(both);workspace.emit('active-leaf-change');clock.flush();assert.deepEqual(sides(edit),['paragraph','paragraph']);
// Offscreen cached sections still belong to the same renderer/document.
const offscreen=section(split);offscreen.element.mounted=false;plugin.processor(offscreen.element,offscreen.context);
split.nativeSet(both);vault.emit('modify',{path:'Example.md'});clock.flush();assert.deepEqual(sides(offscreen),['paragraph','paragraph']);
// Embedded renderers own different contexts and edge markers. Parent refreshes
// must not clear or reinterpret a later-rendered embedded child as parent text.
const embedded=section(split,'Embedded.md','embedded-document');embedded.element.parentElement=split.element;embedded.element.mounted=false;plugin.processor(embedded.element,embedded.context);
const embeddedEdge={dataset:{mathEdgeStart:'true'},parentElement:embedded.element};split.element.nodes.push(embedded.node);split.element.edges.push(embeddedEdge);
const embeddedBefore={...embedded.node.dataset};vault.emit('modify',{path:'Example.md'});clock.flush();assert.deepEqual(embedded.node.dataset,embeddedBefore);assert.equal(embeddedEdge.dataset.mathEdgeStart,'true');
// An entirely detached/background document must remain dirty until mounted.
const beforeDetached=sides(split);split.element.mounted=false;split.nativeSet(tight);vault.emit('modify',{path:'Example.md'});clock.flush();assert.deepEqual(sides(split),beforeDetached);assert(plugin.dirtyPreviews.has(split));split.element.mounted=true;workspace.emit('layout-change');clock.flush();assert.deepEqual(sides(split),['tight','tight']);
// Temporarily missing coordinates preserve existing data and retry later.
const getInfo=split.context.getSectionInfo;split.nativeSet(both);split.context.getSectionInfo=()=>null;const beforeMissing={...split.node.dataset};vault.emit('modify',{path:'Example.md'});clock.flush();assert.deepEqual(split.node.dataset,beforeMissing);assert(plugin.dirtyPreviews.has(split));split.context.getSectionInfo=getInfo;workspace.emit('layout-change');clock.flush();assert.deepEqual(sides(split),['paragraph','paragraph']);
split.nativeSet(tight);split.context.getSectionInfo=node=>node===split.element?getInfo():null;vault.emit('modify',{path:'Example.md'});clock.flush();assert.deepEqual(sides(split),['paragraph','paragraph']);assert(plugin.dirtyPreviews.has(split));split.context.getSectionInfo=getInfo;workspace.emit('layout-change');clock.flush();assert.deepEqual(sides(split),['tight','tight']);
// Coordinate-less embedded processors are still protected ownership boundaries.
const widget=section(split,'Widget.md',undefined);widget.context.docId=undefined;widget.context.getSectionInfo=()=>null;widget.element.parentElement=split.element;plugin.processor(widget.element,widget.context);widget.node.dataset.mathGapBefore='external';const widgetEdge={dataset:{mathEdgeStart:'external'},parentElement:widget.element};split.element.nodes.push(widget.node);split.element.edges.push(widgetEdge);vault.emit('modify',{path:'Example.md'});clock.flush();assert.equal(widget.node.dataset.mathGapBefore,'external');assert.equal(widgetEdge.dataset.mathEdgeStart,'external');
// A view without a file cannot accidentally claim a rendering document.
vault.emit('modify',{path:'Example.md'});const file=split.file;split.file=null;const noFile=split.visits;clock.flush();assert.equal(split.visits,noFile);split.file=file;workspace.emit('layout-change');clock.flush();
// Root/component lifetime is native; detached cached roots persist until unload.
assert(plugin.roots.has(offscreen.element));offscreen.children.forEach(c=>c.unload());assert(!plugin.roots.has(offscreen.element));
vault.emit('modify',{path:'image.png'});workspace.emit('editor-change',{},{});assert.equal(timers.size,0);
workspace.emit('editor-change',{},edit);leaves=leaves.filter(l=>l.view!==edit);const closed=edit.visits;clock.flush();assert.equal(edit.visits,closed);
workspace.emit('editor-change',{},split);const late=[...timers.values()][0];assert.equal(timers.size,1);plugin.unload();assert.equal(timers.size,0);assert.equal(workspace.count(),0);assert.equal(vault.count(),0);assert.equal(plugin.roots.size,0);assert.deepEqual(cleanupNode.dataset,{});
late();workspace.emit('editor-change',{},split);vault.emit('modify',{path:'Example.md'});assert.equal(timers.size,0);
for(const v of[edit,split,other]){assert.equal(v.domClears,0);assert.equal(v.scrollTop,4500,'no scroll/focus setters or height-collapse rebuilds')}
console.log('PASS: retained-HTML marker updates without DOM rebuild/scroll changes; add/remove/asymmetric gaps; hidden deferral; split/unrelated/closed views; offscreen roots; embedded ownership; debounce; lifecycle cleanup; no loops or late callbacks.');
