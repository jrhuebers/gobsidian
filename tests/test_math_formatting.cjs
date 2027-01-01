"use strict";
// Pure source/Editor contract tests. No app activation, files or real notes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const filename=path.join(__dirname,'../preset/.obsidian/plugins/local-math-delimiters/main.js');
let command;const notices=[];
const sandbox={module:{exports:{}},require(name){assert.equal(name,'obsidian');return{Plugin:class{addCommand(c){command=c;}},Notice:class{constructor(message){notices.push(message);}}};}};
vm.runInNewContext(fs.readFileSync(filename,'utf8'),sandbox,{filename});
const Formatter=sandbox.module.exports;
const edits=text=>Formatter.mathChanges(text);
function apply(text,changes){for(const c of [...changes].sort((a,b)=>b.from-a.from))text=text.slice(0,c.from)+c.text+text.slice(c.to);return text;}
const format=text=>apply(text,edits(text).changes);
const fixtures=[
 ['empty','',''],
 ['prose','Ordinary prose, 𝟙 and Schrödinger.','Ordinary prose, 𝟙 and Schrödinger.'],
 ['inline trim','$ a=b+c $','$a = b + c$'],
 ['parentheses',String.raw`Before \( x=y+z \) after.`, 'Before $x = y + z$ after.'],
 ['brackets',String.raw`\[x=y+z\]`,'$$ x = y + z $$'],
 ['single display','Before\n$$x=y$$\nAfter','Before\n$$ x = y $$\nAfter'],
 ['wrapped single row','$$\nx=y+\nz\n$$','$$ x = y + z $$'],
 ['wrapped inline','$x=\ny+z$','$x = y + z$'],
 ['explicit rows',String.raw`$$a=b\\c=d$$`,'$$\na = b \\\\\nc = d\n$$'],
 ['row spacing',String.raw`$$a=b\\[2pt]c=d$$`,'$$\na = b \\\\[2pt]\nc = d\n$$'],
 ['star row',String.raw`$$a=b\\*c=d$$`,'$$\na = b \\\\*\nc = d\n$$'],
 ['row optional spacing',String.raw`$$a=b\\ [2pt]c=d$$`,'$$\na = b \\\\ [2pt]\nc = d\n$$'],
 ['aligned',String.raw`$$\begin{aligned} a&=b+c \\ d&=e \end{aligned}$$`,'$$\n\\begin{aligned}\na &= b + c \\\\\nd &= e\n\\end{aligned}\n$$'],
 ['single-row aligned',String.raw`$$\begin{aligned}a&=b\end{aligned}$$`,'$$\n\\begin{aligned}\na &= b\n\\end{aligned}\n$$'],
 ['opening and closing lines normalize', '$$\n\\begin{aligned} a&=b\n c&=d \\end{aligned}\n$$','$$\n\\begin{aligned}\na &= b\nc &= d\n\\end{aligned}\n$$'],
 ['aligned position',String.raw`$$\begin{aligned}[t]a&=b\end{aligned}$$`,'$$\n\\begin{aligned}[t]\na &= b\n\\end{aligned}\n$$'],
 ['wrapped gathered position','$$\\begin{gathered}\n[b]a=b\\end{gathered}$$','$$\n\\begin{gathered}[b]\na = b\n\\end{gathered}\n$$'],
 ['leading unary plus in environment',String.raw`$$\begin{aligned}+a&=b+c\end{aligned}$$`,'$$\n\\begin{aligned}\n+a &= b + c\n\\end{aligned}\n$$'],
 ['explicit environment spacing',String.raw`$$\begin{aligned}a\,b&=c\quad d\end{aligned}$$`,'$$\n\\begin{aligned}\na\\,b &= c\\quad d\n\\end{aligned}\n$$'],
 ['existing multiline','$$\n\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}\n$$','$$\n\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}\n$$'],
 ['matrix',String.raw`$$\begin{pmatrix}a&b\\c&d\end{pmatrix}$$`,'$$\n\\begin{pmatrix}\na&b \\\\\nc&d\n\\end{pmatrix}\n$$'],
 ['text literal',String.raw`$\text{a  b + c = d}+x=y$`,String.raw`$\text{a  b + c = d} + x = y$`],
 ['nested text',String.raw`$x=\text{keep {a = b}  intact}$`,String.raw`$x = \text{keep {a = b}  intact}$`],
 ['operator literal',String.raw`$\operatorname{a=b}+x=y$`,String.raw`$\operatorname{a=b} + x = y$`],
 ['unknown macro argument',String.raw`$\custom[a+b]{a=b}{c  d}+x=y$`,String.raw`$\custom[a+b]{a=b}{c  d} + x = y$`],
 ['known math arguments',String.raw`$\frac{a+b}{c=d}=x$`,String.raw`$\frac{a + b}{c = d} = x$`],
 ['command separator',String.raw`$\alpha   x=\beta y$`,String.raw`$\alpha x = \beta y$`],
 ['spacing commands',String.raw`$a\,b\!c\:d\;e\quad f\ g~h=i$`,String.raw`$a\,b\!c\:d\;e\quad f\ g~h = i$`],
 ['terminal control space',String.raw`$x\ $`,String.raw`$x\ $`],
 ['escaped braces',String.raw`$\{x=y\}$`,String.raw`$\{x = y\}$`],
 ['escaped percent',String.raw`$x=5\%$`,String.raw`$x = 5\%$`],
 ['escaped percent in text',String.raw`$\text{100\%}=x$`,String.raw`$\text{100\%} = x$`],
 ['relations',String.raw`$x\leq y\approx z$`,String.raw`$x \leq y \approx z$`],
 ['relation sequences','$x<=y>=z!=a:=b$','$x <= y >= z != a := b$'],
 ['unary plus/minus','$x=-1+2+(-3)+(+4)$','$x = -1 + 2 + (-3) + (+4)$'],
 ['subscript and superscript','$x_{i+1}=a^{+2}$','$x_{i + 1} = a^{+2}$'],
 ['binary minus left alone','$a-b=c$','$a-b = c$'],
 ['adjacent subscripted letters','$z_jd_j$','$z_j d_j$'],
 ['adjacent scripted chain','$a_ib_jc_k$','$a_i b_j c_k$'],
 ['numeric single-token indices','$x_1y_2$','$x_1 y_2$'],
 ['scripted products alongside operators','$a=z_jd_j+u_kv_l$','$a = z_j d_j + u_k v_l$'],
 ['existing script gap','$z_j d_j$','$z_j d_j$'],
 ['source newline already separates factors','$z_j\nd_j$','$z_j d_j$'],
 ['single-row scripted display','$$z_jd_j$$','$$ z_j d_j $$'],
 ['script product before macro',String.raw`$z_jd_j+\alpha$`,String.raw`$z_j d_j + \alpha$`],
 ['grouped subscript remains grouped','$z_{jd_j}$','$z_{jd_j}$'],
 ['second grouped subscript left alone','$z_jd_{jk}$','$z_jd_{jk}$'],
 ['braced math group left alone','${z_jd_j}$','${z_jd_j}$'],
 ['literal parenthesis cannot close a brace group','${)z_jd_j}$','${)z_jd_j}$'],
 ['literal parenthesis cannot close a bracket group','$[)z_jd_j]$','$[)z_jd_j]$'],
 ['literal bracket cannot close a parenthesis group','$(]z_jd_j)$','$(]z_jd_j)$'],
 ['unmatched nested delimiters stay conservative','${(}z_jd_j$','${(}z_jd_j$'],
 ['a completed group does not hide a later plain pair','${x}z_jd_j$','${x}z_j d_j$'],
 ['parenthesized group left alone','$(z_jd_j)$','$(z_jd_j)$'],
 ['bracketed group left alone','$[z_jd_j]$','$[z_jd_j]$'],
 ['known macro argument unchanged by script rule',String.raw`$\frac{z_jd_j}{n}$`,String.raw`$\frac{z_jd_j}{n}$`],
 ['literal scripted text',String.raw`$\text{z_jd_j}$`,String.raw`$\text{z_jd_j}$`],
 ['opaque scripted macro argument',String.raw`$\custom[z_jd_j]{z_jd_j}$`,String.raw`$\custom[z_jd_j]{z_jd_j}$`],
 ['bare macro arguments not inferred',String.raw`$\custom z_jd_j$`,String.raw`$\custom z_jd_j$`],
 ['macro tail remains conservative across operators',String.raw`$\custom+a=z_jd_j$`,String.raw`$\custom + a = z_jd_j$`],
 ['bare scripted argument is not a new base','$x^a_ib_j$','$x^a_ib_j$'],
 ['malformed repeated script is not a new base','$x_a_ib_j$','$x_a_ib_j$'],
 ['unbraced superscripts not inferred','$x^ay^b$','$x^ay^b$'],
 ['multi-character bare index not inferred','$x_12y_3$','$x_12y_3$'],
 ['ordinary adjacent symbols not inferred','$z_jd$','$z_jd$'],
 ['explicit script spacing intact',String.raw`$z_j\,d_j$`,String.raw`$z_j\,d_j$`],
 ['protected scripted code','`$z_jd_j$`','`$z_jd_j$`'],
 ['unicode','$𝟙_A=α+β$','$𝟙_A = α + β$'],
 ['intentional Unicode spacing','$a\u2009b=x$','$a\u2009b = x$'],
 ['Unicode delimiter-edge spacing','$\u2009x\u2009$','$\u2009x\u2009$'],
 ['code span','Use \\(x=y\\) and `$a=b$`.','Use $x = y$ and `$a=b$`.'],
];
for(const [name,input,expected]of fixtures)test(name,()=>{
 const result=edits(input);assert.equal(result.warnings.length,0);assert.equal(apply(input,result.changes),expected);
 assert.equal(format(expected),expected,'second invocation must be byte-idempotent');
 assert.equal(edits(expected).changes.length,0);
});

const protectedCases=[
 ['backtick fence','```tex\n\\[x=y\\]\n$a=b$\n```'],
 ['tilde fence','~~~tex\n$a=b$\n~~~'],
 ['long fence','````\n```\n$a=b$\n```\n````'],
 ['unfinished fence','```\n$a=b$'],
 ['false four-space fence close','```tex\n    ```\n$a=b$\n```'],
 ['false quoted fence close','```tex\n> ```\n$a=b$\n```'],
 ['false list fence close','```tex\n- ```\n$a=b$\n```'],
 ['nested list quote tilde fence','- > ~~~tex\n  > $a=b$\n  > ~~~'],
 ['quoted indented code','>     $a=b$'],
 ['quoted fence','> ```tex\n> $a=b$\n> ```'],
 ['list fence','- ```tex\n  $a=b$\n  ```'],
 ['long code span','``literal `$a=b$` and \\(x=y\\)``'],
 ['multiline code span','`first\n$a=b$\nlast`'],
 ['indented code','    $a=b$\n\t\\[x=y\\]'],
 ['yaml','---\nmath: $a=b$\n---'],
 ['yaml BOM','\uFEFF---\nmath: $a=b$\n...'],
 ['yaml trailing separator spaces','---   \nmath: $a=b$\n---'],
 ['unfinished yaml','---\nmath: $a=b$'],
 ['HTML comment','<!-- $a=b$ \\(x=y\\) -->'],
 ['Obsidian comment','%% $a=b$ \\(x=y\\) %%'],
 ['bare URL','https://example.test/$a=b$'],
 ['autolink','<https://example.test/$a=b$>'],
 ['link destination','[link](https://example.test/$a=b$)'],
 ['reference destination','[id]: https://example.test/$a=b$'],
 ['HTML attribute','<span title="$a=b$">Text</span>'],
 ['quoted HTML terminator','<span title="> $a=b$">Text</span>'],
 ['quoted link terminator','[link](foo "title ) $a=b$")'],
 ['raw HTML code','<code>$a=b$</code>'],
 ['raw HTML pre','<pre>\n$a=b$\n</pre>'],
 ['escaped dollar',String.raw`Price \$5 and \$10.`],
 ['row spacing outside math',String.raw`Literal \\[2pt] and \\(literal\\).`],
];
for(const [name,input]of protectedCases)test('protected: '+name,()=>{
 assert.equal(format(input),input);assert.equal(edits(input).warnings.length,0);
});

const skippedCases=[
 ['unpaired',String.raw`\(x=y`],
 ['unpaired dollar','$x=y'],
 ['mixed delimiters',String.raw`\(x=y$`],
 ['currency','$5 and $10. Then $a=b$.'],
 ['triple dollars','$$$x=y$$$'],
 ['math inside triple dollar example','$$$ example $a=b$ $$$'],
 ['braces','$x={a+b$'],
 ['extra brace','$x=a}+b$'],
 ['mismatched environment',String.raw`$$\begin{aligned}a=b\end{matrix}$$`],
 ['unknown environment',String.raw`$$\begin{array}{c|c}a&b\end{array}$$`],
 ['comment','$$\nx=y % do not join this\n$$'],
 ['commented delimiter','$$\nx=y % $$ is not the closing delimiter\n$$'],
 ['text with source newline','$$\\text{a\nb}=x$$'],
 ['definition',String.raw`$$\newcommand{\foo}[1]{x=y}$$`],
 ['verb',String.raw`$\verb|a=b|$`],
 ['literal macro',String.raw`$\lstinline|a=b|+x=y$`],
 ['opaque structured argument',String.raw`$$\boxed{\begin{matrix}a&b\\c&d\end{matrix}}$$`],
 ['separate list items','- $$\n- a=b\n- $$'],
 ['list continuation changes membership','- Lead\n  $$\n- a=b\n- $$'],
 ['quote continuation changes membership','> $$\nx=y\n> $$'],
 ['closing quote prefix changes nesting','> $$\n> x=y\n> > $$'],
 ['blank paragraph inside','$$\na=b\n\nc=d\n$$'],
 ['inline explicit rows',String.raw`$a=b\\c=d$`],
 ['multiline display mixed with prose',String.raw`Before $$a=b\\c=d$$ after.`],
 ['cross code delimiter','$unpaired `literal $a=b$`'],
];
for(const [name,input]of skippedCases)test('leave unchanged: '+name,()=>{
 const result=edits(input);assert.equal(apply(input,result.changes),input);assert(result.warnings.length>0);
});

for (const env of ['aligned','gathered','split','cases','matrix','pmatrix','bmatrix','Bmatrix','vmatrix','Vmatrix','smallmatrix']) test('environment boundaries: '+env,()=>{
 const input='$$\\begin{'+env+'}a=b\\end{'+env+'}$$';
 const expected=['$$','\\begin{'+env+'}','a = b','\\end{'+env+'}','$$'].join('\n');
 assert.equal(format(input),expected);assert.equal(format(expected),expected);
});
test('nested environment boundaries and following explicit row remain structurally intact',()=>{
 const input=String.raw`$$\begin{aligned}A&=\begin{pmatrix}a&b\\c&d\end{pmatrix}\\B&=C\end{aligned}$$`;
 const expected=['$$',String.raw`\begin{aligned}`,'A &=',String.raw`\begin{pmatrix}`,String.raw`a&b \\`,'c&d',String.raw`\end{pmatrix}`,String.raw`\\`,'B &= C',String.raw`\end{aligned}`,'$$'].join('\n');
 assert.equal(format(input),expected);assert.equal(format(expected),expected);
});
test('environment in a known math argument keeps surrounding braces',()=>{
 const input=String.raw`$$\frac{\begin{matrix}a&b\\c&d\end{matrix}}{2}$$`;
 const expected=['$$',String.raw`\frac{`,String.raw`\begin{matrix}`,String.raw`a&b \\`,'c&d',String.raw`\end{matrix}`,'}{2}','$$'].join('\n');
 assert.equal(format(input),expected);assert.equal(format(expected),expected);
});
test('binary plus after an environment keeps its existing formatting rule',()=>{
 assert.equal(format(String.raw`$$\begin{matrix}a\end{matrix}+B$$`),'$$\n\\begin{matrix}\na\n\\end{matrix}\n+ B\n$$');
});
test('environment lines preserve list/quote prefixes and original paragraph breaks',()=>{
 for(const prefix of ['> ','- ','- > ']){
  const continuation=prefix==='> '?'> ':prefix==='- '?'  ':'  > ';
  const input='Before\n\n'+prefix+String.raw`$$\begin{aligned}a&=b\end{aligned}$$`+'\n\nAfter';
  const expected='Before\n\n'+prefix+'$$\n'+['\\begin{aligned}','a &= b','\\end{aligned}','$$'].map(s=>continuation+s).join('\n')+'\n\nAfter';
  assert.equal(format(input),expected);assert.equal(format(expected),expected);
 }
});
test('environment line insertions respect CRLF and preserve surrounding Unicode',()=>{
 const input='😀\r\n\r\n'+String.raw`$$\begin{aligned}a&=b\end{aligned}$$`+'\r\n';
 const expected='😀\r\n\r\n$$\r\n\\begin{aligned}\r\na &= b\r\n\\end{aligned}\r\n$$\r\n';
 assert.equal(format(input),expected);assert.equal(format(expected),expected);
});
test('inline or prose-adjacent environments still warn instead of restructuring Markdown',()=>{
 for(const input of [String.raw`$\begin{aligned}a&=b\end{aligned}$`,String.raw`Before $$\begin{aligned}a&=b\end{aligned}$$ after.`]){
  assert.equal(format(input),input);assert(edits(input).warnings.length);
 }
});
test('earlier independent edits survive a later pairing warning; later text is not guessed',()=>{
 const input='$a=b$ then $broken\n\nprose$ and $c=d$';
 const result=edits(input);assert.equal(apply(input,result.changes),'$a = b$ then $broken\n\nprose$ and $c=d$');
 assert(result.warnings.length);
});
test('a skipped, well-paired comment does not hide a later independent expression',()=>{
 const input='$$\nx=y % $$ fake\n$$\n\n$a=b$';
 const result=edits(input);assert.equal(apply(input,result.changes),'$$\nx=y % $$ fake\n$$\n\n$a = b$');
 assert.equal(result.warnings.length,1);
});
test('link-label math formats without touching the destination',()=>{
 const input='[$ a=b $](https://example.test/$a=b$)';
 assert.equal(format(input),'[$a = b$](https://example.test/$a=b$)');
});
test('source paragraph boundaries outside displays are preserved byte-for-byte',()=>{
 const input='Before\n\n$$\nx=y\n$$\n\nAfter\n';
 assert.equal(format(input),'Before\n\n$$ x = y $$\n\nAfter\n');
});
test('list and quote continuation prefixes survive multiline formatting',()=>{
 const list='- $$a=b\\\\c=d$$';
 assert.equal(format(list),'- $$\n  a = b \\\\\n  c = d\n  $$');
 const quote='> $$\n> a=b \\\\\n> c=d\n> $$';
 assert.equal(format(quote),'> $$\n> a = b \\\\\n> c = d\n> $$');
 assert.equal(format(format(quote)),format(quote));
});
test('nested list/quote prefixes share the same math and code container parsing',()=>{
 assert.equal(format('- > $$\n  > x=y\n  > $$'),'- > $$ x = y $$');
 assert.equal(format('> - > $$\n>   > x=y\n>   > $$'),'> - > $$ x = y $$');
 const input='- > $$a=b\\\\c=d$$';
 const expected='- > $$\n  > a = b \\\\\n  > c = d\n  > $$';
 assert.equal(format(input),expected);assert.equal(format(expected),expected);
});
test('single-row quoted and list displays collapse without exposing quote syntax as relations',()=>{
 assert.equal(format('> $$\n> x=y\n> $$'),'> $$ x = y $$');
 assert.equal(format('- $$\n  x=y\n  $$'),'- $$ x = y $$');
});
test('CRLF and Unicode survive; inserted multiline display lines use CRLF',()=>{
 const input='😀\r\n$$a=b\\\\c=d$$\r\n';
 const expected='😀\r\n$$\r\na = b \\\\\r\nc = d\r\n$$\r\n';
 assert.equal(format(input),expected);assert.equal(format(expected),expected);
});
test('diagnostics use original source line numbers',()=>{
 const result=edits('Intro\n\n$broken');assert.equal(result.warnings[0].line,3);
});
test('command retains its hotkey ID and uses one undoable native transaction',()=>{
 new Formatter().onload();assert.equal(command.id,'convert-to-dollars');assert.equal(command.hotkeys[0].key,'S');
 let text='😀 $ a=b $ and \\[c=d\\] and $z_jd_j$',transactions=0;const undo=[];
 const toOffset=pos=>{let offset=0;const lines=text.split('\n');for(let i=0;i<pos.line;i++)offset+=lines[i].length+1;return offset+pos.ch;};
 const editor={getValue:()=>text,offsetToPos(offset){const before=text.slice(0,offset);return{line:before.split('\n').length-1,ch:offset-(before.lastIndexOf('\n')+1)};},transaction(spec,event){
  assert.equal(event,'math-delimiters');assert.deepEqual(Object.keys(spec),['changes']);transactions++;undo.push(text);
  text=apply(text,spec.changes.map(c=>({from:toOffset(c.from),to:toOffset(c.to),text:c.text})));
 }};
 const original=text;command.editorCallback(editor);assert.equal(text,'😀 $a = b$ and $$ c = d $$ and $z_j d_j$');assert.equal(transactions,1);
 command.editorCallback(editor);assert.equal(transactions,1,'already formatted is a no-op');
 text=undo.pop();assert.equal(text,original,'one undo restores exact original bytes');
});
test('environment newlines and later inline edits share one original-document transaction',()=>{
 new Formatter().onload();const original='😀 $a=b$\n\n'+String.raw`$$\begin{aligned}x&=y\end{aligned}$$`+'\n\n$c=d$';
 let text=original,transactions=0;const undo=[];
 const toOffset=pos=>{let offset=0;const lines=text.split('\n');for(let i=0;i<pos.line;i++)offset+=lines[i].length+1;return offset+pos.ch;};
 const editor={getValue:()=>text,offsetToPos(offset){const before=text.slice(0,offset);return{line:before.split('\n').length-1,ch:offset-(before.lastIndexOf('\n')+1)};},transaction(spec,event){
  assert.equal(event,'math-delimiters');assert.equal(spec.changes.length,3);transactions++;undo.push(text);
  text=apply(text,spec.changes.map(c=>({from:toOffset(c.from),to:toOffset(c.to),text:c.text})));
 }};
 command.editorCallback(editor);
 assert.equal(text,'😀 $a = b$\n\n$$\n\\begin{aligned}\nx &= y\n\\end{aligned}\n$$\n\n$c = d$');
 command.editorCallback(editor);assert.equal(transactions,1);assert.equal(undo.pop(),original);
});
test('warnings do not create an empty transaction',()=>{
 new Formatter().onload();notices.length=0;
 command.editorCallback({getValue:()=>'$broken',transaction(){throw Error('must not edit');}});
 assert.equal(notices.length,1);assert.match(notices[0],/Line 1/);
});
test('1000 independent spans produce ordered, disjoint old-document edits and are idempotent',()=>{
 const input=('$a=b$ and \\[x=y\\]\n').repeat(1000),result=edits(input);
 assert.equal(result.warnings.length,0);assert.equal(result.changes.length,2000);
 for(let i=1;i<result.changes.length;i++)assert(result.changes[i-1].to<=result.changes[i].from);
 const formatted=apply(input,result.changes);assert.equal(edits(formatted).changes.length,0);
});
