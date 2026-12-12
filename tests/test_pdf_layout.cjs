'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {tocDepth,authorNames,exportDate,bindFooterFont}=require('../local-heading-numbers/src/pdf.cjs');
test('export date uses local calendar yyyy-mm-dd, padded independently of locale',()=>{
 assert.equal(exportDate(new Date(2026,0,2,23,59)), '2026-01-02');
 assert.equal(exportDate(new Date(2026,11,12)), '2026-12-12');
});
test('TOC defaults to useful H1-H3 depth and accepts only levels one through six',()=>{
 assert.equal(tocDepth(undefined),3);assert.equal(tocDepth(0),3);assert.equal(tocDepth(6),6);assert.equal(tocDepth('6'),3);
});
function fontRoot(){let print=false,font='Georgia, serif';const values=new Map([['--local-pdf-footer-font','Original']]),events={},style={getPropertyValue:n=>values.get(n)||'',getPropertyPriority:()=>'',setProperty:(n,v)=>values.set(n,v),removeProperty:n=>values.delete(n)};const win={getComputedStyle:()=>({fontFamily:font,getPropertyValue:()=> 'Georgia, serif'}),matchMedia:()=>({matches:print}),addEventListener:(n,f)=>events[n]=f,removeEventListener:n=>delete events[n]};return{root:{ownerDocument:{documentElement:{style},defaultView:win}},values,events,setPrintFont:f=>{print=true;font=f}}}
test('footer tracks the exact print main font before capture, then restores its owned variable',()=>{
 const h=fontRoot(),cleanup=bindFooterFont(h.root);assert.equal(h.values.get('--local-pdf-footer-font'),'Georgia, serif');h.setPrintFont('Palatino, serif');h.events.beforeprint();assert.equal(h.values.get('--local-pdf-footer-font'),'Palatino, serif');cleanup();assert.equal(h.values.get('--local-pdf-footer-font'),'Original');assert.equal(h.events.beforeprint,undefined);
});
test('footer cleanup does not overwrite another component change',()=>{
 const h=fontRoot(),cleanup=bindFooterFont(h.root);h.values.set('--local-pdf-footer-font','New owner');cleanup();assert.equal(h.values.get('--local-pdf-footer-font'),'New owner');
});

test('authors are an ordered non-mutating list of literal names, not executable markup',()=>{
 const input=[' Alice Example ','Bob <Research>','Zoë Example'];assert.deepEqual(authorNames(input),['Alice Example','Bob <Research>','Zoë Example']);assert.equal(input[0],' Alice Example ');assert.deepEqual(authorNames(undefined),[]);assert.deepEqual(authorNames([]),[]);
 for(const bad of ['Alice',42,['Alice',null],[''],[{name:'Alice'}]])assert.equal(authorNames(bad),null);
});
