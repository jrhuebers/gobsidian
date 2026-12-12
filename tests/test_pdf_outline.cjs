'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {installOutlineBridge}=require('../local-heading-numbers/src/outline.cjs');
function fixture(){const calls=[],listeners=[];const ipc={send(...args){assert.equal(this,ipc);calls.push(args);return 'sent'},once(...args){assert.equal(this,ipc);listeners.push(args);return this}};const electron={ipcRenderer:ipc,remote:{unchanged:true}},win={location:{href:'about:blank'},process:{versions:{electron:'43.8.3'}},electron};return{calls,listeners,ipc,electron,win}}
const options={appVersion:'1.14.5',mainWindow:{}};
test('native export adds outline + tagging flags to a COPY without mutating global transport or user settings',()=>{
 const f=fixture(),original=f.ipc.send,bridge=installOutlineBridge(f.win,options);assert.equal(bridge.installed,true);
 const input=Object.freeze({filepath:'/synthetic/paper.pdf',pageSize:'Letter',scale:1,margins:Object.freeze({top:0}),generateTaggedPDF:false});
 const popup=f.win.electron;popup.ipcRenderer.once('print-to-pdf',()=>{});assert.equal(popup.ipcRenderer.send('print-to-pdf',input),'sent');
 const passed=f.calls[0][1];assert.equal(passed.generateTaggedPDF,true);assert.equal(passed.generateDocumentOutline,true);assert.notEqual(passed,input);assert.equal(passed.margins,input.margins);assert.equal(input.generateTaggedPDF,false);assert.equal(input.generateDocumentOutline,undefined);assert.equal(f.ipc.send,original);assert.equal(f.electron.ipcRenderer,f.ipc);assert.equal(f.listeners.length,1);bridge.cleanup();assert.equal(f.win.electron,f.electron);
});
test('unrelated channels and unsupported payloads pass through unchanged',()=>{
 const f=fixture(),bridge=installOutlineBridge(f.win,options),input={x:1};f.win.electron.ipcRenderer.send('other-channel',input,42);assert.equal(f.calls[0][1],input);assert.equal(f.calls[0][2],42);f.win.electron.ipcRenderer.send('print-to-pdf','unexpected');assert.equal(f.calls[1][1],'unexpected');bridge.cleanup();
});
test('main window and non-native documents are never wrapped',()=>{
 const f=fixture();assert.equal(installOutlineBridge(f.win,{...options,mainWindow:f.win}).installed,false);f.win.location.href='app://obsidian.md/index.html';assert.equal(installOutlineBridge(f.win,options).installed,false);assert.equal(f.win.electron,f.electron);
});
test('reviewed auto-update 1.15.1 gets the same popup-scoped flags without changing native scale options',()=>{
 const f=fixture(),bridge=installOutlineBridge(f.win,{...options,appVersion:'1.15.1'});assert.equal(bridge.installed,true);
 const native=Object.freeze({filepath:'synthetic.pdf',pageSize:'Letter',scale:1});f.win.electron.ipcRenderer.send('print-to-pdf',native);
 assert.equal(f.calls[0][1].generateDocumentOutline,true);assert.equal(f.calls[0][1].scale,1);assert.equal(f.calls[0][1].scaleFactor,undefined);assert.equal(native.generateDocumentOutline,undefined);bridge.cleanup();assert.equal(f.win.electron,f.electron);
});
test('unknown Obsidian versions and old installer engines fail closed',()=>{
 const f=fixture();assert.equal(installOutlineBridge(f.win,{...options,appVersion:'future'}).reason,'unsupported-app-version');f.win.process.versions.electron='28.0.0';assert.equal(installOutlineBridge(f.win,options).reason,'installer-engine-too-old');assert.equal(f.win.electron,f.electron);
});
test('read-only namespace and missing transport are not patched',()=>{
 const f=fixture();Object.defineProperty(f.win,'electron',{writable:false});assert.equal(installOutlineBridge(f.win,options).installed,false);assert.equal(f.win.electron,f.electron);const g=fixture();delete g.ipc.once;assert.equal(installOutlineBridge(g.win,options).reason,'unsupported-print-transport');assert.equal(g.win.electron,g.electron);
});
test('cleanup preserves a concurrent namespace owner and disables any retained wrapper',()=>{
 const f=fixture(),bridge=installOutlineBridge(f.win,options),retained=f.win.electron,newOwner={};f.win.electron=newOwner;bridge.cleanup();assert.equal(f.win.electron,newOwner);const input={filepath:'/synthetic/paper.pdf'};retained.ipcRenderer.send('print-to-pdf',input);assert.equal(f.calls[0][1],input);
});
test('exact margins use one popup-owned CSS page rule and never reach Electron as a private marker or conflicting options',()=>{
 const f=fixture(),styles=[];f.win.document={createElement(){return {dataset:{},remove(){this.removed=true}}},head:{append(style){styles.push(style)}}};
 const bridge=installOutlineBridge(f.win,options),m=Object.freeze({top:20,right:18.5,bottom:24,left:22}),input=Object.freeze({filepath:'synthetic.pdf',marginsType:1,margins:Object.freeze({top:0}),localPdfMarginsMm:m,scale:1});
 f.win.electron.ipcRenderer.send('print-to-pdf',input);
 const passed=f.calls[0][1];assert.equal(styles.length,1);assert.match(styles[0].textContent,/@page \{ margin: 20mm 18.5mm 24mm 22mm;/);assert.equal(passed.localPdfMarginsMm,undefined);assert.equal(passed.margins,undefined);assert.equal(passed.marginsType,undefined);assert.equal(passed.generateDocumentOutline,true);assert.equal(input.localPdfMarginsMm,m);assert.equal(input.marginsType,1);assert.equal(input.margins.top,0);
 bridge.cleanup();assert.equal(styles[0].removed,true);
});
test('section-page switch independently flows body H1s, preserves native margins, and is stripped before IPC',()=>{
 const f=fixture(),styles=[];f.win.document={createElement(){return {dataset:{},remove(){this.removed=true}}},head:{append(s){styles.push(s)}}};const bridge=installOutlineBridge(f.win,options);
 const input=Object.freeze({filepath:'synthetic.pdf',margins:Object.freeze({top:0}),marginsType:1,localPdfSectionPages:false});f.win.electron.ipcRenderer.send('print-to-pdf',input);const passed=f.calls[0][1];
 assert.equal(passed.localPdfSectionPages,undefined);assert.equal(passed.margins,input.margins);assert.equal(passed.marginsType,1);assert.equal(input.localPdfSectionPages,false);assert.match(styles[0].textContent,/h1\[data-heading\] \{ break-before: auto/);assert.match(styles[0].textContent,/local-pdf-first-section/);assert.doesNotMatch(styles[0].textContent,/@page/);
 f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'synthetic.pdf',localPdfSectionPages:true});assert.equal(styles[0].removed,true);assert.equal(styles.length,1);assert.equal(f.calls[1][1].localPdfSectionPages,undefined);bridge.cleanup();
});
test('include-date option controls only generated date visibility and never reaches native IPC',()=>{
 const f=fixture(),date={hidden:false}; f.win.document={querySelector:s=>s==='.local-pdf-date'?date:null};
 const bridge=installOutlineBridge(f.win,options);
 const input=Object.freeze({filepath:'synthetic.pdf',localPdfIncludeDate:false});
 f.win.electron.ipcRenderer.send('print-to-pdf',input); assert.equal(date.hidden,true);
 assert.equal(f.calls[0][1].localPdfIncludeDate,undefined); assert.equal(input.localPdfIncludeDate,false);
 f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'synthetic.pdf',localPdfIncludeDate:true}); assert.equal(date.hidden,false);
 assert.throws(()=>f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'synthetic.pdf',localPdfIncludeDate:'no'}),/Invalid PDF date/);
 bridge.cleanup();
});
test('custom PDF title is literal, applies before native print, is stripped, and restores only owned text',()=>{
 const f=fixture(),title={textContent:'Original filename'}; f.win.document={querySelector:s=>s==='.local-pdf-document-title'?title:null};
 const seen=[],native=f.ipc.send; f.ipc.send=function(...args){seen.push(title.textContent);return native.apply(this,args)};
 const bridge=installOutlineBridge(f.win,options),input=Object.freeze({filepath:'unchanged.pdf',localPdfTitle:'<b>Literal title</b>'});
 f.win.electron.ipcRenderer.send('print-to-pdf',input);
 assert.equal(title.textContent,'<b>Literal title</b>'); assert.equal(seen[0],title.textContent);
 assert.equal(f.calls[0][1].localPdfTitle,undefined);assert.equal(f.calls[0][1].filepath,'unchanged.pdf');
 assert.equal(input.localPdfTitle,'<b>Literal title</b>');
 f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'unchanged.pdf',localPdfTitle:''});assert.equal(title.textContent,'');
 assert.throws(()=>f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'unchanged.pdf',localPdfTitle:42}),/Invalid PDF title/);
 bridge.cleanup();assert.equal(title.textContent,'Original filename');
 const g=fixture(),other={textContent:'Original'};g.win.document={querySelector:s=>s==='.local-pdf-document-title'?other:null};
 const b=installOutlineBridge(g.win,options);g.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'p.pdf',localPdfTitle:'Ours'});
 other.textContent='New owner';b.cleanup();assert.equal(other.textContent,'New owner');
});
test('invalid section-page marker cannot silently become a different layout',()=>{
 const f=fixture(),bridge=installOutlineBridge(f.win,options);assert.throws(()=>f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'synthetic.pdf',localPdfSectionPages:'false'}),/Invalid PDF section-page/);assert.equal(f.calls.length,0);bridge.cleanup();
});
test('invalid margin markers stop export rather than silently printing different margins or injecting CSS',()=>{
 for(const value of [null,{top:'20;bad',right:20,bottom:20,left:20},{top:20,right:20,bottom:0,left:20},{top:NaN,right:20,bottom:20,left:20}]){
  const f=fixture(),bridge=installOutlineBridge(f.win,options);assert.throws(()=>f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'synthetic.pdf',localPdfMarginsMm:value}),/Invalid exact PDF margins/);assert.equal(f.calls.length,0);bridge.cleanup();
 }
});
test('native send errors propagate without changing options or swallowing backend failures',()=>{
 const f=fixture();f.ipc.send=()=>{throw Error('transport failure')};const bridge=installOutlineBridge(f.win,options);assert.throws(()=>f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'synthetic.pdf'}),/transport failure/);bridge.cleanup();assert.equal(f.win.electron,f.electron);
});
