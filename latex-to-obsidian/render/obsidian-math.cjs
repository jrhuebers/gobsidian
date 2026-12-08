"use strict";
// Test the actual bundled Obsidian MathJax, Fira plugin and Extended MathJax
// against converted equations. OBSIDIAN_MATH_FILES may name a JSON array of
// explicit Markdown paths for a new staged conversion. Disposable Chrome profile.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const http = require("node:http");
const { spawn, execFileSync } = require("node:child_process");
const home = os.homedir();
const vault = process.argv[2] || path.join(home, "vaults/notes");
const fira = path.join(vault, ".obsidian/plugins/local-fira-math");
const extended = process.argv[3] || path.join(vault, ".obsidian/plugins/obsidian-latex");
const explicitFiles = process.env.OBSIDIAN_MATH_FILES ? JSON.parse(fs.readFileSync(process.env.OBSIDIAN_MATH_FILES, 'utf8')) : null;
if (!Array.isArray(explicitFiles) || explicitFiles.length === 0) throw Error("Set OBSIDIAN_MATH_FILES to a JSON file containing the explicit Markdown paths to validate; no machine-local note names are inferred.");
const files = explicitFiles;
const pandoc = process.env.OBSIDIAN_PANDOC || "pandoc";
const ast = JSON.parse(execFileSync(pandoc, ["--file-scope", "-f", "markdown+tex_math_dollars+citations", "-t", "json", ...files], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }));
const maths = [];
function walk(value) {
  if (!value || typeof value !== "object") return;
  if (value.t === "Math") maths.push({ display: value.c[0].t === "DisplayMath", content: value.c[1] });
  for (const child of Object.values(value)) walk(child);
}
walk(ast);
if (maths.length === 0) throw Error("Missing converted equations: " + maths.length);
const archive = fs.readFileSync(process.env.OBSIDIAN_APP_ASAR || "/Applications/Obsidian.app/Contents/Resources/obsidian.asar");
const header = JSON.parse(archive.subarray(16, 16 + archive.readUInt32LE(12)));
const dataStart = 8 + archive.readUInt32LE(4);
function appFile(name) {
  let entry = header;
  for (const part of name.split("/")) entry = entry?.files?.[part];
  if (!entry || entry.offset === undefined) return null;
  const start = dataStart + Number(entry.offset);
  return archive.subarray(start, start + entry.size);
}
const html = String.raw`<!doctype html><html><head><meta charset="utf-8"><title>Converted research maths validation</title>
<style>body{font:16px system-ui;margin:35px;color:#202020}.sample{margin:15px 0}#status{white-space:pre-wrap}</style>
<script>
window.MathJax={loader:{paths:{'mathjax-tex':'/app/lib/mathjax/tex-font','mathjax-mhchem-extension':'/app/lib/mathjax/mhchem-font-extension'}},output:{font:'mathjax-tex',fontExtensions:['mathjax-mhchem']},startup:{typeset:false},options:{enableMenu:false,enableEnrichment:false,enableExplorer:false}};
window.notices=[];
window.require=function(name){if(name!=='obsidian')throw Error(name);return{
 Plugin:class{constructor(){this.cleanups=[];this.manifest={id:'local-fira-math'};this.app={vault:{configDir:'.obsidian',adapter:{getResourcePath(){return location.origin+'/font/chtml.js?validation'},async stat(){return{type:'file'}},async read(){return fetch('/preamble.sty').then(r=>r.text())}}}}}register(fn){this.cleanups.push(fn)}addSettingTab(){}async loadData(){return{preamblePath:'_math/preamble.sty'}}unload(){for(const fn of this.cleanups.splice(0).reverse())fn()}},
 PluginSettingTab:class{constructor(app,plugin){this.app=app;this.plugin=plugin}},normalizePath:p=>p,
 Notice:class{constructor(text){notices.push(text)}},loadMathJax:async()=>MathJax.startup.promise};};
window.module={exports:{}};
</script><script src="/app/lib/mathjax/obsidian-mathjax.js"></script><script src="/fira.js"></script>
<script>window.FiraPlugin=module.exports;window.module={exports:{}};</script><script src="/extended.js"></script>
</head><body><h1>Converted research maths</h1><p id="status">Loading…</p><div id="samples"></div><script>
(async()=>{
 await MathJax.startup.promise;
 const fira=new FiraPlugin();await fira.onload();
 const additions=${JSON.stringify(JSON.parse(process.env.OBSIDIAN_MATH_ADDITIONS || '[]'))};
 const handlers=MathJax.startup.document.inputJax[0].parseOptions.handlers;
 for(const name of additions){
  if(['macro','delimiter'].some(kind=>handlers.get(kind)?.lookup(name)))throw Error('Candidate addition conflicts with a MathJax built-in: '+name);
 }
 const originalTex2chtml=MathJax.tex2chtml;
 MathJax.tex2chtml=function(...args){const result=originalTex2chtml.apply(this,args);if(result.querySelector('[data-mjx-error],mjx-merror'))throw Error('Invalid shared/candidate preamble: '+result.textContent);return result};
 const macros=new module.exports.default(fira.app,{id:'obsidian-latex'});await macros.onload();
 MathJax.tex2chtml=originalTex2chtml;
 if(notices.length)throw Error(notices.join('; '));
 const sources=await fetch('/math.json').then(r=>r.json());
 const failures=[];
 for(let i=0;i<sources.length;i++){
  const source=sources[i];const node=MathJax.tex2chtml(source.content,{display:source.display});
  const error=node.querySelector('[data-mjx-error],mjx-merror');
  if(error)failures.push({i,error:error.getAttribute('data-mjx-error')||error.textContent,source:source.content});
  if(i%60===0){const p=document.createElement('div');p.className='sample';p.append(node);document.getElementById('samples').append(p)}
 }
 // Verify L renders as calligraphic L, not just an accepted command.
 const alias=MathJax.tex2chtml('\\L',{display:false});
 const named=MathJax.tex2chtml('\\mathcal{L}',{display:false});
 const glyphs=node=>[...node.querySelectorAll('mjx-c')].map(el=>el.outerHTML).join('');
 if(!glyphs(alias)||glyphs(alias)!==glyphs(named))throw Error('L does not render as calligraphic L');
 for(const content of ['\\L_0','\\L_{\\beta}','\\L(\\theta)']){
  const node=MathJax.tex2chtml(content,{display:false});
  if(node.querySelector('[data-mjx-error],mjx-merror'))throw Error('L alias failed: '+content);
 }
 if(${process.env.OBSIDIAN_MATH_CHECK_INDICATOR === '1'}){
  const indicator=MathJax.tex2chtml('\\1',{display:false});
  if(!/mjx-c1D7D9\b/i.test(indicator.outerHTML)&&!indicator.textContent.includes('𝟙'))throw Error('Indicator does not select double-struck digit U+1D7D9: '+indicator.outerHTML);
 }
 document.head.append(MathJax.chtmlStylesheet());await document.fonts.ready;
 if(failures.length)throw Error(JSON.stringify(failures,null,2));
 if(MathJax.startup.output.font.constructor.NAME!=='MathJaxFira')throw Error('Fira renderer lost');
 if(![...document.fonts].some(f=>f.family.includes('FIRA')&&f.status==='loaded'))throw Error('Fira font not loaded');
 document.body.dataset.testStatus='passed';document.getElementById('status').textContent='PASS: '+sources.length+' equations; actual MathJax + Fira Math + Extended MathJax global preamble; no TeX errors.';
})().catch(e=>{document.body.dataset.testStatus='failed';document.getElementById('status').textContent='FAIL: '+e.stack});
</script></body></html>`;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "obsidian-notes-math-test-"));
const server = http.createServer((req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (name.split("/").includes("..")) throw Error("Invalid path");
    let data;
    if (name === "/") data = Buffer.from(html);
    else if (name === "/math.json") data = Buffer.from(JSON.stringify(maths));
    else if (name === "/preamble.sty") data = fs.readFileSync(process.env.OBSIDIAN_MATH_PREAMBLE || path.join(vault, "_math/preamble.sty"));
    else if (name === "/fira.js") data = fs.readFileSync(path.join(fira, "main.js"));
    else if (name === "/extended.js") data = fs.readFileSync(path.join(extended, "main.js"));
    else if (name.startsWith("/app/lib/mathjax/")) data = appFile(name.slice(5));
    else if (name.startsWith("/font/")) data = fs.readFileSync(path.join(fira, name.slice(1)));
    if (!data) { res.writeHead(404); res.end(); return; }
    res.setHeader("Content-Type", name.endsWith(".js") ? "text/javascript" : name.endsWith(".woff2") ? "font/woff2" : name.endsWith(".json") ? "application/json" : "text/html");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'");
    res.end(data);
  } catch (error) { res.writeHead(404); res.end(error.message); }
});
(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const chrome = spawn(process.env.OBSIDIAN_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
    "--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
    `--user-data-dir=${path.join(temp, "chrome-profile")}`, "--hide-scrollbars", "--window-size=1000,1000",
    "--virtual-time-budget=20000", "--dump-dom", `http://127.0.0.1:${server.address().port}/`
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let dom = "", errors = "";
  chrome.stdout.on("data", chunk => { dom += chunk; });
  chrome.stderr.on("data", chunk => { errors += chunk; });
  const timer = setTimeout(() => chrome.kill("SIGTERM"), 60000);
  const code = await new Promise((resolve, reject) => { chrome.on("error", reject); chrome.on("close", resolve); }).finally(() => clearTimeout(timer));
  const status = dom.match(/<p id="status">([\s\S]*?)<\/p>/)?.[1] || "No test status";
  if (code !== 0 || !dom.includes('data-test-status="passed"')) throw Error(status + "\n" + errors.slice(-1000));
  console.log(status);
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => {
  server.close(); fs.rmSync(temp, { recursive: true, force: true });
});
