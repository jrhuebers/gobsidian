'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../preset/.obsidian/plugins/local-heading-numbers/main.js'),'utf8');
const {parseDocument}=require('../local-heading-numbers/src/model.cjs');
function setup(){
 const handlers={},opened=[];let processor,extension;
 class Plugin {
  constructor() {
   this.app = {
    vault: new Proxy({}, {get(){throw Error('no vault IO')}}),
    metadataCache: {on(n,f){handlers[n]=f;return{}},getFirstLinkpathDest(){return{path:'note.md'}},getFileCache(){return {headings:[{heading:'Background {.unnumbered}',level:2,position:{start:{line:8}}}]}}},
    workspace: {on(){return{}},onLayoutReady(){},getLeavesOfType(){return[]},getActiveFile(){return null},getLeaf(mode){return{openFile(file,state){opened.push({mode,file,state})}}}}
   };
  }
  registerMarkdownPostProcessor(f){processor=f}
  registerEvent(){}
  registerEditorExtension(e){if(e.cls)extension=e}
 }
 const Decoration={none:Symbol('none'),set:r=>r,widget:spec=>({range:(from)=>({kind:'number',from,spec})}),replace:()=>({range:(from,to)=>({kind:'replace',from,to})})};
 const fields={live:{}};const context={module:{exports:{}},console,require(n){if(n==='obsidian')return{Plugin,MarkdownRenderChild:class{},editorLivePreviewField:fields.live,parseLinktext:s=>({path:s.split('#')[0],subpath:s.includes('#')?'#'+s.split('#').slice(1).join('#'):''}),resolveSubpath(cache,sub){const h=cache.headings.find(h=>h.heading===sub.slice(1));return h?{type:'heading',start:h.position.start}:null}};if(n==='@codemirror/view')return{WidgetType:class{},Decoration,ViewPlugin:{fromClass:(cls,spec)=>({cls,spec})},EditorView:{domEventHandlers:e=>({events:e})}};if(n==='@codemirror/state')return{Prec:{highest:e=>e}};throw Error(n)}};
 vm.runInNewContext(source,context);const Class=context.module.exports;const plugin=new Class();plugin.onload();return{plugin,Class,Decoration,processor,extension,handlers,opened};
}
function state(text,live=true,cursor=0){const lines=text.split('\n'),starts=[];let n=0;for(const l of lines){starts.push(n);n+=l.length+1}return{field:()=>live,doc:{toString:()=>text,line:i=>({from:starts[i-1],to:starts[i-1]+lines[i-1].length})},selection:{ranges:[{from:cursor,to:cursor}]}}}
test('Source remains undecorated; inactive LP hides only marker ranges',()=>{
 const h=setup(),text='# Root\n## Aside {-}\n## Next',m=parseDocument(text),st=state(text,true,0);
 const ranges=h.Class._test.editorDecorations(st,m);assert.deepEqual(Array.from(ranges,r=>r.kind),['number','replace','number']);const marker=ranges.find(r=>r.kind==='replace');assert.equal(text.slice(marker.from,marker.to),' {-}');assert.equal(h.Class._test.editorDecorations(state(text,false),m),h.Decoration.none);
});
test('active LP heading shows editable marker without a label; model refreshes on edit',()=>{
 const h=setup(),text='# Root\n## Aside {.unnumbered}\n## Next',m=parseDocument(text),active=state(text,true,12);
 assert.equal(h.Class._test.editorDecorations(active,m).some(r=>r.kind==='replace'),false);
 const view=new h.extension.cls({state:active});const next=state('# Root\n## Aside\n## Next',true,12);view.update({docChanged:true,state:next,startState:active,selectionSet:false,viewportChanged:false});assert.deepEqual(Array.from(view.decorations,r=>r.spec?.widget.number),['1','1.1','1.2']);
});
test('widget equivalence and labels do not masquerade as source text edits',()=>{
 const {Class}=setup(),W=Class._test.NumberWidget;assert.equal(new W('1.2',2).eq(new W('1.2',2)),true);assert.equal(new W('1.2',2).eq(new W('1.3',2)),false);assert.equal(Class._test.cleanTitle('Background {-}'),'Background');assert.equal(Class._test.cleanTitle('Literal `{-}`'),'Literal `{-}`');
});
test('clean heading links use copied metadata and native line navigation only on user click',()=>{
 const h=setup();const anchor={closest:()=>null,getAttribute:n=>n==='data-href'?'note#Background':null};const event={target:{closest:()=>anchor},button:0,preventDefault(){this.prevented=true},stopPropagation(){}};
 const root={contains:()=>true,closest:()=>null};const cache={headings:[{heading:'Background {.unnumbered}',level:2,position:{start:{line:8}}}]};h.plugin.app.metadataCache.getFileCache=()=>cache;h.plugin.followCleanLink(event,'origin.md',root);assert.equal(event.prevented,true);assert.equal(h.opened.length,1);assert.equal(h.opened[0].state.eState.line,8);assert.equal(cache.headings[0].heading,'Background {.unnumbered}');
 h.plugin.followCleanLink({...event,button:1},'origin.md',root);assert.equal(h.opened.length,1);
});
test('native links that already resolve, block links and foreign embeds are untouched',()=>{
 const h=setup();for(const target of ['note#Background {.unnumbered}','note#^block']){const anchor={getAttribute:()=>target,closest:()=>null};h.plugin.followCleanLink({target:{closest:()=>anchor},button:0,preventDefault(){throw Error('native link intercepted')}},'origin.md',{contains:()=>true,closest:()=>null});}assert.equal(h.opened.length,0);
});
test('Source Ctrl/Cmd Wiki-heading clicks resolve clean titles but literal code does not',()=>{
 const h=setup(),text='[[note#Background|label]]';const event={button:0,metaKey:true,target:{closest:()=>({})},preventDefault(){this.prevented=true},stopPropagation(){}};
 const view={state:{field:()=>({file:{path:'origin.md'}}),doc:{lineAt:()=>({from:0,text})}},posAtCoords:()=>10};
 assert.equal(h.plugin.followEditorLink(event,view),true);assert.equal(event.prevented,true);assert.equal(h.opened[0].state.eState.line,8);
 assert.equal(h.plugin.followEditorLink({...event,defaultPrevented:false,target:{closest:()=>null}},view),false);assert.equal(h.opened.length,1);
});

test('Reading decorates initially detached progressive-render sections before attachment',()=>{
 const h=setup(),spans=[];
 const heading={tagName:'H2',closest:()=>null,querySelectorAll:()=>spans,firstChild:null,
  ownerDocument:{createElement:()=>({dataset:{},setAttribute(){}})},insertBefore:span=>spans.push(span)};
 const element={isConnected:false,matches:()=>false,closest:()=>null,
  querySelectorAll:selector=>selector==='h1,h2,h3,h4,h5,h6'?[heading]:[]};
 const record={element,context:{sourcePath:'note.md',getSectionInfo:()=>({text:'# Root\n\n## Ordinary',lineStart:2,lineEnd:2})},textEdits:[],attributes:[]};
 h.plugin.decorate(record);assert.equal(spans.length,1);assert.equal(spans[0].textContent,'1.1');
 element.isConnected=true;h.plugin.decorate(record);assert.equal(spans.length,1,'attachment preserves the existing label instead of duplicating it');
});

function printRoot(titles){
 const all=[];const doc={createTreeWalker:el=>{let i=0;const nodes=el.textNode?[el.textNode]:[];return{nextNode:()=>nodes[i++]||null}},createElement:()=>({dataset:{},setAttribute(){},remove(){this.removed=true},closest:()=>null})};
 const headings=titles.map(([level,title])=>{const attrs={'data-heading':title},spans=[];const h={tagName:'H'+level,ownerDocument:doc,closest:()=>null,matches:()=>true,hasAttribute:n=>n in attrs,getAttribute:n=>attrs[n]??null,setAttribute:(n,v)=>attrs[n]=v,removeAttribute:n=>delete attrs[n],spans,insertBefore:s=>{spans.push(s);all.push(s)},querySelectorAll:()=>spans.filter(s=>!s.removed)};h.textNode={data:title,parentElement:h};return h});
 const root={tagName:'DIV',ownerDocument:doc,closest:()=>null,matches:s=>s==='.print > .markdown-preview-view',children:[{tagName:'H1'},...headings.map(h=>({tagName:'DIV',children:[h]}))],querySelectorAll:()=>all.filter(s=>!s.removed),addEventListener(){},removeEventListener(){}};
 return{root,headings};
}
test('native full-document PDF numbers its frozen DOM snapshot H1-H6 without vault IO or filename counting',()=>{
 const h=setup(),titles=[[1,'A'],[2,'B'],[3,'C'],[4,'D'],[5,'E'],[6,'F'],[2,'Aside {-}'],[2,'Next']],{root,headings}=printRoot(titles);
 h.processor(root,{sourcePath:'note.md',getSectionInfo:()=>null,addChild(){}});
 assert.deepEqual(headings.map(n=>n.spans[0]?.textContent??null),['1','1.1','1.1.1','1.1.1.1','1.1.1.1.1','1.1.1.1.1.1',null,'1.2']);assert.equal(headings[6].textNode.data,'Aside');h.plugin.decoratePrint([...h.plugin.records][0]);assert.equal(headings[0].spans.filter(s=>!s.removed).length,1);assert.equal(headings[6].spans.filter(s=>!s.removed).length,0);h.plugin.onunload();assert.equal(headings[6].textNode.data,'Aside {-}');
});
test('PDF honors whole-note number-headings:false without reading current source or stale metadata',()=>{
 const h=setup(),{root,headings}=printRoot([[1,'Source'],[2,'Child'],[4,'Deep']]);
 h.processor(root,{sourcePath:'note.md',getSectionInfo:()=>null,frontmatter:{'number-headings':false},addChild(){}});
 assert.equal(headings.every(h=>h.spans.length===0),true);
});

test('public lifecycle registration and empty unload need no app IO or renderer rebuild',()=>{
 const h=setup();assert.equal(typeof h.processor,'function');h.handlers.changed({path:'note.md'});h.plugin.onunload();assert.equal(h.plugin.records.size,0);assert.equal(h.plugin.models.size,0);assert.equal(h.plugin.stopped,true);
});

test('PDF uses number-headings rather than legacy heading even when both are present',()=>{
 const h=setup(),{root,headings}=printRoot([[1,'A'],[2,'B']]);h.processor(root,{sourcePath:'note.md',frontmatter:{heading:false,'number-headings':true},getSectionInfo:()=>null,addChild(){}});assert.deepEqual(headings.map(h=>h.spans[0].textContent),['1','1.1']);
});
