'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../preset/.obsidian/plugins/local-heading-numbers/main.js'),'utf8');
function fixture(){let processor;const callbacks={},observers=[];class Observer{constructor(f){this.callback=f;observers.push(this)}observe(){}disconnect(){this.stopped=true}};
 class Plugin{constructor(){this.app={vault:new Proxy({},{get(){throw Error('no IO')}}),metadataCache:{on(n,f){callbacks[n]=f;return{}}},workspace:{on(){return{}},onLayoutReady(){},getLeavesOfType(){return[]}}}}registerMarkdownPostProcessor(f){processor=f}registerEvent(){}registerEditorExtension(){}}
 const sandbox={module:{exports:{}},console,require(n){if(n==='obsidian')return{Plugin,MarkdownRenderChild:class{}};if(n==='@codemirror/state')return{Prec:{highest:x=>x}};return{ViewPlugin:{fromClass:()=>({})},WidgetType:class{},EditorView:{domEventHandlers:()=>({})}}}};vm.runInNewContext(source,sandbox);const plugin=new sandbox.module.exports();plugin.onload();
 const container={closest:()=>null,ownerDocument:{defaultView:{MutationObserver:Observer}}},children=[];let text='# Root\n## First\n## Existing';
 function section(line){const spans=[];const heading={tagName:'H2',closest:()=>null,querySelectorAll:()=>spans.filter(n=>!n.removed),ownerDocument:{createElement:()=>({dataset:{},closest:()=>null,setAttribute(){},remove(){this.removed=true}})},insertBefore:n=>spans.push(n)};const element={matches:()=>false,closest:()=>null,addEventListener(){},removeEventListener(){},querySelectorAll:s=>s==='h1,h2,h3,h4,h5,h6'?[heading]:spans.filter(n=>!n.removed)};const ctx={sourcePath:'note.md',containerEl:container,getSectionInfo:()=>({text,lineStart:ctx.line,lineEnd:ctx.line}),line,addChild:c=>children.push(c)};processor(element,ctx);return{heading,ctx,number:()=>spans.filter(n=>!n.removed).map(n=>n.textContent).join(',')}}
 return{plugin,section,callbacks,observers,children,container,setText:t=>text=t};
}
test('inserted section refreshes reused siblings even when metadata fired before native render',async()=>{
 const f=fixture(),old=f.section(2);assert.equal(old.number(),'1.2');await Promise.resolve();
 f.callbacks.changed({path:'note.md'});await Promise.resolve();assert.equal(old.number(),'1.2','metadata precedes preview source update');
 f.setText('# Root\n## First\n## Inserted\n## Existing');old.ctx.line=3;const added=f.section(2);assert.equal(added.number(),'1.2');assert.equal(old.number(),'1.2','reproduces the formerly stuck duplicate');
 await Promise.resolve();assert.equal(old.number(),'1.3');assert.equal(added.number(),'1.2');f.plugin.onunload();
});
test('reused-only render updates after native mutation, excludes own labels and disconnects on last child',async()=>{
 const f=fixture(),old=f.section(2);await Promise.resolve();assert.equal(f.observers.length,1);
 f.setText('# Root\n## Existing');old.ctx.line=1;
 f.observers[0].callback([{type:'childList',target:{closest:()=>null},addedNodes:[{dataset:{localHeadingNumber:''}}],removedNodes:[]}]);await Promise.resolve();assert.equal(old.number(),'1.2','own widget insertion cannot trigger a refresh loop');
 f.observers[0].callback([{type:'attributes',target:{closest:()=>null}}]);await Promise.resolve();assert.equal(old.number(),'1.1');
 f.children[0].onunload();assert.equal(f.observers[0].stopped,true);assert.equal(f.plugin.previewObservers.size,0);f.plugin.onunload();
});
test('queued refresh cannot run after plugin unload',async()=>{
 const f=fixture();f.section(2);f.plugin.onunload();await Promise.resolve();assert.equal(f.plugin.records.size,0);assert.equal(f.plugin.pendingPaths.size,0);assert.equal(f.observers[0].stopped,true);
});
