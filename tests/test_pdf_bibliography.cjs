'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {getBibliographySnapshot}=require('../local-heading-numbers/src/bibliography.cjs');
function entry(key){return{getAttribute:n=>n==='data-citekey'?key:null,cloneNode:()=>({key,removed:[],removeAttribute(n){this.removed.push(n)}})}}
function root(cites=[],existing=false){return{querySelector:()=>existing?{}:null,querySelectorAll:selector=>selector==='.csl-bib-body'?(existing?[{}]:[]):cites.map(([key,path='note.md'])=>({getAttribute:n=>n==='data-citekey'?key:path}))}}
function provider(entries){return{manifest:{version:'3.1.4'},bibManager:{getCacheForPath:path=>({bib:{querySelectorAll:()=>entries}})}}}
test('no rendered citations needs no citation-provider access',()=>{
 const app={get plugins(){throw Error('unexpected provider lookup')}};assert.deepEqual(getBibliographySnapshot(app,root(),'note.md').entries,[]);
});
test('exact frozen cited set cloned in existing CSL order without cache mutations',()=>{
 const entries=[entry('b'),entry('unused'),entry('a')],p=provider(entries),app={plugins:{getPlugin:id=>{assert.equal(id,'better-pandoc-reference-list');return p}}};
 const out=getBibliographySnapshot(app,root([['a|b'],['a'],['embedded','other.md']]),'note.md');assert.deepEqual(out.entries.map(e=>e.key),['b','a']);assert.deepEqual(out.missingKeys,[]);assert.equal(entries[0].removed,undefined);assert.notEqual(out.entries[0],entries[0]);
});
test('missing references are reported rather than fabricated',()=>{
 const out=getBibliographySnapshot({plugins:{getPlugin:()=>provider([entry('a')])}},root([['a|missing']]),'note.md');assert.deepEqual(out.missingKeys,['missing']);assert.equal(out.entries.length,1);
});
test('unsupported provider version is a visible-warning result, not private API guessing',()=>{
 const p=provider([]);p.manifest.version='future';p.bibManager.getCacheForPath=()=>{throw Error('must not call incompatible contract')};const out=getBibliographySnapshot({plugins:{getPlugin:()=>p}},root([['a']]),'note.md');assert.match(out.warning,/version/);assert.deepEqual(out.missingKeys,['a']);
});
test('existing formatted bibliography is never duplicated',()=>{
 const app={get plugins(){throw Error('must not read provider')}};assert.equal(getBibliographySnapshot(app,root([],true),'note.md').existing,true);
});
test('provider failure degrades to diagnostic without refresh or source writes',()=>{
 const p=provider([]);p.bibManager.getCacheForPath=()=>{throw Error('not ready')};const out=getBibliographySnapshot({plugins:{getPlugin:()=>p}},root([['a']]),'note.md');assert.equal(out.entries.length,0);assert.deepEqual(out.missingKeys,['a']);assert.match(out.warning,/safely/);
});
