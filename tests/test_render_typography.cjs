'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {smartDashes,decorateDashes,restoreDashes}=require('../local-heading-numbers/src/typography.cjs');
test('TeX double/triple dash ligatures leave single hyphens and existing Unicode alone',()=>{
 assert.equal(smartDashes('a--b --- c-d – —'),'a–b — c-d – —');
 assert.equal(smartDashes('---- ----- ------'),'—- —– ——');
 assert.equal(smartDashes('https://example--site.test/a---b www.a--b.test x--y'),'https://example--site.test/a---b www.a--b.test x–y');
});
test('render-only typography skips protected nodes and restores only owned unchanged bytes',()=>{
 const nodes=[{data:'prose--word --- end',parentElement:{closest:()=>null}},{data:'code--math---url',parentElement:{closest:()=>({})}}];let i=0;
 const root={closest:()=>null,ownerDocument:{createTreeWalker:()=>({nextNode:()=>nodes[i++]||null})}},edits=[];
 decorateDashes(root,edits);assert.equal(nodes[0].data,'prose–word — end');assert.equal(nodes[1].data,'code--math---url');assert.equal(edits.length,1);
 restoreDashes(edits);assert.equal(nodes[0].data,'prose--word --- end');assert.equal(edits.length,0);
 i=0;decorateDashes(root,edits);nodes[0].data='new native content';restoreDashes(edits);assert.equal(nodes[0].data,'new native content');
});
