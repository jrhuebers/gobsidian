'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseDocument,stripMarker}=require('../local-heading-numbers/src/model.cjs');
const hs=s=>parseDocument(s).headings;
test('equivalent attrs skip increment and keep subsequent numbers consecutive',()=>{
 const source='# Main\n## First\n## Aside {-}\n## Other {.unnumbered}\n## Last';
 const h=hs(source);assert.deepEqual(h.map(h=>h.number),['1','1.1',null,null,'1.2']);assert.deepEqual(h.slice(2,4).map(h=>h.title),['Aside','Other']);assert.equal(source,'# Main\n## First\n## Aside {-}\n## Other {.unnumbered}\n## Last');
});
test('marked parents neither increment nor reset deeper counters',()=>{
 assert.deepEqual(hs('# One\n## A\n### X\n# Aside {-}\n### Y\n## B\n# Two').map(h=>h.number),['1','1.1','1.1.1',null,'1.1.2','1.2','2']);
});
test('H4-H6 unlabelled; missing parent slots do not print zeros',()=>{
 assert.deepEqual(hs('### Deep\n#### Four\n##### Five\n###### Six\n# Root\n### Child').map(h=>h.number),['1',null,null,null,'1','1.1']);
});
test('UTF16 marker offsets preserve CRLF, Unicode, and closing hashes',()=>{
 const s='# 😀\r\n## β {.unnumbered} ###\r\n## Next';const h=hs(s)[1];assert.equal(h.title,'β');assert.equal(s.slice(h.markerFrom,h.markerTo),' {.unnumbered}');assert.equal(s.slice(h.from,h.to),'## β {.unnumbered} ###');assert.equal(h.line,1);
});
test('literal attributes in code/math, escapes, or nonterminal text are not directives',()=>{
 for(const title of ['A `{-}`','A \\{-}','A $x {-}','$x {.unnumbered}','A {-} trailing','A {.unnumberedX}','A{.unnumbered}','A {.UNNUMBERED}'])assert.equal(stripMarker(title).unnumbered,false,title);
 for(const title of ['A {-}','A {.unnumbered}','A `code` {-}','A $x$ {.unnumbered}'])assert.equal(stripMarker(title).unnumbered,true,title);
});
test('ignore YAML, code fences of either kind, display math, comments and HTML blocks',()=>{
 const s=['---','title: Example','# Fake YAML','---','```md','# Fake code','````','~~~','# Fake tilde','~~~','$$','# Fake math','$$','<!--','# Fake comment','-->','<div>','# Fake HTML','</div>','','<script>','# Fake script','</script>','','# Actual','    ## Indented','> ## Quoted','- ## List'].join('\n');assert.deepEqual(hs(s).map(h=>h.title),['Actual']);
});
test('headings nested inside list containers do not consume root counters',()=>{
 assert.deepEqual(hs('# Root\n- item\n  ## Nested {-}\n  ### More\n\n## Outside').map(h=>h.number),['1','1.1']);
});
test('longer fence only closes with matching character and sufficient run',()=>{
 assert.deepEqual(hs('`````\n# X\n```\n# Y\n~~~~~\n# Z\n`````\n# Real').map(h=>h.title),['Real']);
});
test('whole-note number-headings:false suppresses labels without rewriting titles',()=>{
 const m=parseDocument('---\nnumber-headings: false\n---\n# Root\n## Aside {-}');assert.equal(m.disabled,true);assert.deepEqual(m.headings.map(h=>h.number),[null,null]);assert.equal(m.headings[1].title,'Aside');
});
test('single-line Setext headings and markers preserve heading source ranges',()=>{
 const s='Title\n=====\nAside {-}\n---------\nNext\n----';const h=hs(s);assert.deepEqual(h.map(h=>h.number),['1',null,'1.1']);assert.equal(h[1].line,2);assert.equal(h[1].endLine,3);assert.equal(s.slice(h[1].markerFrom,h[1].markerTo),' {-}');
});
test('PDF can number all six levels without changing screen defaults or exclusion semantics',()=>{
 const text='# A\n## B\n### C\n#### D\n##### E\n###### F\n## Aside {-}\n## Next';
 assert.deepEqual(parseDocument(text,{maxLevel:6}).headings.map(h=>h.number),['1','1.1','1.1.1','1.1.1.1','1.1.1.1.1','1.1.1.1.1.1',null,'1.2']);
 assert.equal(parseDocument(text).headings[3].number,null);
 assert.throws(()=>parseDocument(text,{maxLevel:7}),RangeError);
});
test('screen and PDF share raw-title counter and simple frontmatter disable semantics',()=>{
 const {numberHeading,headingDisabled}=require('../local-heading-numbers/src/model.cjs');
 const lines=['# A','## B','### C','## Aside {-}','### Continue','## Entity &amp; name','## Literal \\{-}','## Literal `{-}`'];
 const counters=[0,0,0,0,0,0],model=parseDocument(lines.join('\n'));
 assert.deepEqual(model.headings.map(h=>h.number),model.headings.map(h=>numberHeading(h.level,h.rawTitle,counters).number));
 for(const value of ['false','OFF','no','0','"off"',"'NO'"]){assert.equal(parseDocument('---\nnumber-headings: '+value+'\n---\n# A').disabled,true)}
 for(const value of [false,0,'false','OFF','no','0'])assert.equal(headingDisabled(value),true);
 assert.equal(headingDisabled(true),false);
});
test('duplicate and mathematical titles keep distinct source positions',()=>{
 const h=hs('# $x^2$\n## Same\n## Same {-}\n## Same');assert.deepEqual(h.map(h=>h.line),[0,1,2,3]);assert.deepEqual(h.map(h=>h.number),['1','1.1',null,'1.2']);
});

test('number-headings is the renamed canonical switch; legacy heading no longer controls numbering',()=>{
 assert.deepEqual(parseDocument('---\nnumber-headings: false\n---\n# A\n## B').headings.map(h=>h.number),[null,null]);
 assert.deepEqual(parseDocument('---\nheading: false\n---\n# A\n## B').headings.map(h=>h.number),['1','1.1']);
 assert.deepEqual(parseDocument('---\nheading: false\nnumber-headings: true\n---\n# A').headings.map(h=>h.number),['1']);
});
