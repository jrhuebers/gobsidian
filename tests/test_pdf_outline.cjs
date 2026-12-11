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
test('unknown Obsidian versions and old installer engines fail closed',()=>{
 const f=fixture();assert.equal(installOutlineBridge(f.win,{...options,appVersion:'future'}).reason,'unsupported-app-version');f.win.process.versions.electron='28.0.0';assert.equal(installOutlineBridge(f.win,options).reason,'installer-engine-too-old');assert.equal(f.win.electron,f.electron);
});
test('read-only namespace and missing transport are not patched',()=>{
 const f=fixture();Object.defineProperty(f.win,'electron',{writable:false});assert.equal(installOutlineBridge(f.win,options).installed,false);assert.equal(f.win.electron,f.electron);const g=fixture();delete g.ipc.once;assert.equal(installOutlineBridge(g.win,options).reason,'unsupported-print-transport');assert.equal(g.win.electron,g.electron);
});
test('cleanup preserves a concurrent namespace owner and disables any retained wrapper',()=>{
 const f=fixture(),bridge=installOutlineBridge(f.win,options),retained=f.win.electron,newOwner={};f.win.electron=newOwner;bridge.cleanup();assert.equal(f.win.electron,newOwner);const input={filepath:'/synthetic/paper.pdf'};retained.ipcRenderer.send('print-to-pdf',input);assert.equal(f.calls[0][1],input);
});
test('native send errors propagate without changing options or swallowing backend failures',()=>{
 const f=fixture();f.ipc.send=()=>{throw Error('transport failure')};const bridge=installOutlineBridge(f.win,options);assert.throws(()=>f.win.electron.ipcRenderer.send('print-to-pdf',{filepath:'synthetic.pdf'}),/transport failure/);bridge.cleanup();assert.equal(f.win.electron,f.electron);
});
