"""Stage validation, append-only shared additions, guarded new-file-only install."""
from pathlib import Path
import json,os,re,shutil,subprocess,tempfile,unicodedata,datetime
from .project import Project,project_from_plan,sha,file_hash,read_json,write_json
from .syntax import require,ConversionError,safe_note_path,spans,escaped
from .engine import Engine
from .markdown import metadata_mask,strip_block_ids
from .pandoc import run,walk,signature,READER

VERSION='0.1.5'
SHARED=['_math/preamble.sty','_bibliography/refs.bib']

def under(path,root):
    try:Path(path).resolve().relative_to(Path(root).resolve());return True
    except ValueError:return False

def load_plan(path,vault=None):
    p=read_json(path);require(p.get('schema')==1,'Unsupported plan schema');require(p.get('approved')is True,'A human-approved plan (approved:true) is required')
    require(p.get('notes'),'Plan has no notes; decide the organization first')
    known={'schema','approved','project','main','source_hashes','vault','notes','repairs','math_definitions','bibliography_merge_keys','environments','reference_titles','link_rewrites','color_commands','paragraph_level','layout_omit','math_alphabet_aliases','math_symbol_aliases','covered_units','assets','equation_anchors'}
    require(not(set(p)-known),'Unknown plan fields: '+', '.join(sorted(set(p)-known)))
    require(type(p.get('paragraph_level',4))is int and 1<=p.get('paragraph_level',4)<=5,'paragraph_level must be an integer from 1 to 5')
    require(type(p.get('equation_anchors',False))is bool,'equation_anchors must be boolean')
    paths=[]
    for n in p['notes']:
        require(not(set(n)-{'path','units','navigation','markdown_source'}),'Unknown note fields')
        n['path']=safe_note_path(n['path']);require(n.get('units')is not None,'Missing units for '+n['path']);paths.append(unicodedata.normalize('NFC',n['path']).casefold())
        for member in n['units']:
            require(isinstance(member,dict)and isinstance(member.get('id'),str),'Units must be objects with id and optional keep_heading')
            require(not(set(member)-{'id','keep_heading'}),'Unknown unit fields; use keep_heading, not an inferred split')
            require(type(member.get('keep_heading',True))is bool,'keep_heading must be boolean')
        for nav in n.get('navigation',[]):
            require(bool(nav.get('links')),'Navigation must contain at least one link')
            for link in nav['links']:safe_note_path(link['path'])
    require(len(paths)==len(set(paths)),'Duplicate/case-equivalent output paths')
    for n in p['notes']:
        if n.get('markdown_source'):require(not n['units']and not n.get('navigation'),'Companion Markdown notes must be literal, with no TeX units or generated navigation')
    project=project_from_plan(p)
    require(p.get('source_hashes')==project.files,'Plan source hashes are stale or absent; inspect and review again')
    covered=p.get('covered_units',[])
    require(isinstance(covered,list),'covered_units must be an explicit list')
    for c in covered:
        require(isinstance(c,dict)and set(c)=={'id','path','sha256','review'}and isinstance(c['review'],str)and bool(c['review'].strip()),'Covered units require id, existing path/hash and explicit human review')
        c['path']=safe_note_path(c['path']);target=p.get('vault')or Path.home()/'vaults/notes'
        target=Path(vault or target).expanduser().resolve()/c['path']
        require(under(target,Path(vault or p.get('vault')or Path.home()/'vaults/notes'))and target.is_file()and file_hash(target)==c['sha256'],'Covered existing note changed or is missing; review current content, never restore it')
        require(c['id']in project.by_id,'Unknown covered source unit')
        from .syntax import mask
        require(not re.search(r'\\label\b',mask(project.by_id[c['id']]['text'],('comment','code'))),'Covered source labels require explicit link mapping; not silently discarded')
    assignments=[m['id']for n in p['notes']for m in n['units']]+[c['id']for c in covered]
    require(len(assignments)==len(set(assignments)),'A source unit was assigned more than once')
    require(set(assignments)==set(project.by_id),'Plan must assign every source unit exactly once; missing/extra: '+str(set(assignments)^set(project.by_id)))
    require(set(p.get('repairs',{}))<=set(project.by_id),'Repair points to an unknown unit')
    p['_vault']=Path(vault or p.get('vault')or Path.home()/'vaults/notes').expanduser().resolve()
    require(p['_vault'].is_dir(),'Vault does not exist')
    return p,project

def bib_entries(text):
    """Keep entry bytes; comments/string macros are not silently imported."""
    from .syntax import group
    result={};i=0
    pattern=re.compile(r'@([A-Za-z]+)\s*\{')
    while True:
        m=pattern.search(text,i)
        if not m:break
        content,end=group(text,m.end()-1);kind=m.group(1).lower();i=end
        if kind in('comment','preamble','string'):continue
        require(','in content,'Malformed bibliography entry')
        key=content.split(',',1)[0].strip();require(key and key not in result,'Duplicate/empty bibliography key: '+key)
        result[key]=text[m.start():end]
    return result

def candidates(plan,project,engine,root):
    records={};vault=plan['_vault']
    for rel in SHARED:
        path=vault/rel;require(path.is_file(),'Missing shared vault infrastructure: '+rel)
        before=path.read_bytes();after=before
        if rel.startswith('_math'):
            additions=[]
            definitions=plan.get('math_definitions',[])
            names=[spec['name']for spec in definitions]
            require(len(names)==len(set(names)),'Duplicate planned math definition')
            required=set(re.findall(r'\\([A-Za-z]+|1)', '\n'.join(a['content']for a in engine.maths)))
            for _ in definitions:
                for spec in definitions:
                    if spec['name']in required:required.update(re.findall(r'\\([A-Za-z]+|1)',spec['body']))
            require(set(names)<=required,'Only add math definitions actually used by this document')
            for spec in definitions:
                name=spec['name'];body=spec['body'];argc=spec.get('args',0)
                require(re.fullmatch(r'[A-Za-z]+|1',name)is not None and isinstance(argc,int)and 0<=argc<=9,'Invalid math definition')
                require(not re.search(r'\\(?:usepackage|input|include|newcommand|renewcommand|def|write)\b',body),'Package/definition/file operations are not accepted in math bodies')
                require(not re.search(r'\\(?:newcommand|renewcommand|providecommand|DeclareMathOperator)\*?\s*(?:\{\\'+re.escape(name)+r'\}|\\'+re.escape(name)+r'\b)|\\def\\'+re.escape(name)+r'\b',before.decode()),'Do not override an existing shared command: '+name)
                require(name not in ('L','hat','bar','t','u','Re','Im','P','Vert','setminus'),'Protected/built-in macro: '+name)
                additions.append('\\newcommand{\\'+name+'}'+('['+str(argc)+']'if argc else'')+'{'+body+'}')
            if additions:after=before+(b''if before.endswith(b'\n')else b'\n')+('\n% Explicitly approved conversion-plan notation.\n'+'\n'.join(additions)+'\n').encode()
        else:
            existing=bib_entries(before.decode());available={}
            for relsrc in project.files:
                if relsrc.endswith('.bib'):
                    for key,value in bib_entries((project.root/relsrc).read_text()).items():
                        require(key not in available or available[key]==value,'Conflicting source bibliography key: '+key);available[key]=value
            additions=[]
            for key in plan.get('bibliography_merge_keys',[]):
                require(key in available,'Missing selected source bibliography key: '+key)
                if key in existing:require(existing[key]==available[key],'Existing bibliography entry differs; resolve manually: '+key)
                else:additions.append(available[key])
            if additions:after=before+(b''if before.endswith(b'\n')else b'\n')+('\n'+'\n\n'.join(additions)+'\n').encode()
            cited={key for doc in engine.documents.values()for key in signature(engine.to_math(doc))['citations']}
            require(cited<=set(bib_entries(after.decode())),'Unresolved citations: '+', '.join(sorted(cited-set(bib_entries(after.decode())))))
            # Let Pandoc check syntax as well, without generating references in notes.
            if cited:run(after.decode(),'biblatex','csljson')
        target=root/'candidate'/rel;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(after)
        backup=root/'before'/rel;backup.parent.mkdir(parents=True,exist_ok=True);backup.write_bytes(before)
        records[rel]={'before':sha(before),'after':sha(after),'changed':before!=after}
    return records

def convert(plan_path,output=None,vault=None):
    plan,project=load_plan(plan_path,vault)
    root=Path(output).expanduser().resolve()if output else Path(tempfile.mkdtemp(prefix='latex-to-obsidian-'))
    require(not under(root,plan['_vault'])and not under(root,project.root),'Staging must be outside the vault and original project')
    if output:require(not root.exists(),'Output already exists; choose a fresh staging directory');root.mkdir(parents=True)
    # Errors leave an auditable failed stage, never a partially installed vault.
    try:
        for rel,digest in project.files.items():
            p=root/'source'/rel;p.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(project.root/rel,p)
        original_plan=read_json(plan_path);write_json(root/'plan.json',original_plan)
        for c in plan.get('covered_units',[]):
            dest=root/'before/covered'/c['path'];dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(plan['_vault']/c['path'],dest)
        from .assets import stage_assets
        assets=stage_assets(plan,project,root)
        engine=Engine(project,plan);engine.build();shared=candidates(plan,project,engine,root)
        notes=[]
        for note in plan['notes']:
            text,sig=engine.render(note);dest=root/'notes'/note['path'];dest.parent.mkdir(parents=True,exist_ok=True);dest.write_text(text)
            notes.append({'path':note['path'],'sha256':file_hash(dest),'signature':sig,'math_ids':engine.note_ids[note['path']],'physical_math_ids':note['_physical_math_ids']})
        inventory={str(p.relative_to(plan['_vault'])):file_hash(p)for p in plan['_vault'].rglob('*.md')if p.is_file()and'.git'not in p.parts and'.trash'not in p.parts}
        write_json(root/'vault-notes-before.json',inventory)
        report={'schema':1,'tool_version':VERSION,'stage':str(root),'vault':str(plan['_vault']),'project':str(project.root),'main':str(project.main.relative_to(project.root)),'source_hashes':project.files,'plan_sha256':file_hash(root/'plan.json'),'notes':notes,'assets':assets,'covered_units':plan.get('covered_units',[]),'labels':engine.labels,'math':engine.maths,'adaptations':engine.adaptations,'shared':shared,'validation':None,'renderer':None,'installed':False,'created_at':datetime.datetime.now().isoformat()}
        require(project_from_plan(plan).files==project.files,'Sources changed during conversion')
        write_json(root/'report.json',report);validate(root)
        return root
    except BaseException as exc:
        if 'engine'in locals()and engine.diagnostics:write_json(root/'roundtrip-diagnostics.json',engine.diagnostics)
        write_json(root/'FAILED.json',{'error':str(exc),'status':'not installed'});raise

def strip_ids(text,labels):
    return strip_block_ids(text,[x['anchor']for x in labels.values()])

def validate(root):
    root=Path(root).resolve();r=read_json(root/'report.json')
    require(file_hash(root/'plan.json')==r['plan_sha256'],'Staged plan changed')
    checked,project=load_plan(root/'plan.json',r['vault'])
    require(project.files==r['source_hashes'],'Original source/dependencies changed since staging')
    require(r.get('covered_units',[])==checked.get('covered_units',[]),'Covered-unit review records changed')
    for c in r.get('covered_units',[]):require(file_hash(root/'before/covered'/c['path'])==c['sha256'],'Covered-note snapshot changed')
    from .assets import validate_assets
    validate_assets(r,root)
    require([{k:a[k]for k in('source','path')}for a in r.get('assets',[])]==checked.get('assets',[]),'Asset assignments changed from approved plan')
    for rel,digest in r['source_hashes'].items():
        snapshot=root/'source'/rel
        require(under(snapshot,root/'source')and file_hash(snapshot)==digest,'Source snapshot changed: '+rel)
    all_paths={n['path']for n in r['notes']};anchors={};coverage=[];displays=0;math_total=0;links=0
    for n in r['notes']:
        path=root/'notes'/safe_note_path(n['path']);require(under(path,root/'notes'),'Staged path escapes stage')
        require(file_hash(path)==n['sha256'],'Staged note changed: '+n['path'])
        text=path.read_text();plain=strip_ids(text,r['labels']);doc=run(plain,READER)
        require(signature(doc)==n['signature'],'Staged Markdown validation failed: '+n['path'])
        anchors[n['path']]=re.findall(r'(?:^|[ \t])\^([A-Za-z0-9-]+)[ \t]*$',metadata_mask(text),re.M)
        require(len(anchors[n['path']])==len(set(anchors[n['path']])),'Duplicate block ID')
        coverage.extend(n['math_ids']);math_total+=len(n['math_ids'])
        # Independent exact-byte checks for every inline/display expression,
        # not just an AST comparison that normalizes mathematical whitespace.
        masked=markdown_code_mask(plain)
        found=dollar_math(masked)
        expected=[r['math'][i]for i in n['physical_math_ids']]
        require(len(found)==len(expected),'Physical math count mismatch')
        for (start,end,display),a in zip(found,expected):
            value=plain[start:end];prefix=plain[plain.rfind('\n',0,start)+1:start]
            q=re.match(r'(?:[ \t]*>[ \t]?)*',prefix).group();rest=prefix[len(q):];indent=re.match(r' *',rest).group();bullet=re.match(r'(?:[-+*]|\d+[.)]) +',rest[len(indent):])
            if display:require(not rest[len(indent):].strip()or bullet is not None,'Unexpected display prefix')
            continuation=q+indent+(' '*len(bullet.group())if bullet else'')
            if continuation:value=value.replace('\n'+continuation,'\n')
            require(display==a['display']and value==a['raw'],'Raw math/layout changed in '+n['path'])
            displays+=int(display)
        for target,alias in re.findall(r'\[\[([^]|]+)\|([^]]+)\]\]',metadata_mask(plain)):
            relative,_,anchor=target.partition('#');relative=safe_note_path(relative+'.md')
            require(relative in all_paths or(Path(r['vault'])/relative).is_file(),'Broken wikilink: '+target)
            if anchor:
                require(anchor.startswith('^'),'Only explicit block reference links are generated')
                require(relative in all_paths,'External block links need separate review')
            links+=1
    require(sorted(coverage)==list(range(len(r['math']))),'Missing/duplicate math coverage')
    for original,info in r['labels'].items():require(info['anchor']in anchors[info['path']],'Missing LaTeX label: '+original)
    for n in r['notes']:
        masked=metadata_mask((root/'notes'/n['path']).read_text())
        for target,_ in re.findall(r'\[\[([^]|]+)\|([^]]+)\]\]',masked):
            relative,_,anchor=target.partition('#')
            if anchor:require(anchor[1:]in anchors[relative+'.md'],'Unresolved block link')
    for rel,data in r['shared'].items():
        require(file_hash(root/'candidate'/rel)==data['after'],'Shared candidate changed')
        require(file_hash(root/'before'/rel)==data['before'],'Shared backup changed')
        require(file_hash(Path(r['vault'])/rel)==(data['after']if r['installed']else data['before']),'Current shared file changed; revalidate against current state')
    r['validation']={'status':'passed','notes':len(r['notes']),'math':math_total,'exact_display_layouts':displays,'labels':len(r['labels']),'wikilinks':links}
    write_json(root/'report.json',r);return r['validation']

def dollar_math(text):
    result=[];i=0
    while i<len(text):
        if text[i]!='$'or escaped(text,i):i+=1;continue
        marker='$$'if text.startswith('$$',i)else'$';end=i+len(marker)
        while True:
            end=text.find(marker,end)
            require(end>=0,'Unclosed Markdown math delimiter')
            if not escaped(text,end):break
            end+=len(marker)
        result.append((i,end+len(marker),marker=='$$'));i=end+len(marker)
    return result

def markdown_code_mask(text):
    # Pandoc's writer emits fenced code. Mask those ranges plus exact backtick
    # code spans, preserving offsets and line breaks for display-layout checks.
    chars=list(text);ranges=[];start=None;fence=None;offset=0
    for line in text.splitlines(True):
        m=re.match(r'^(?:[ \t]*>[ \t]?)*[ \t]*(`{3,}|~{3,})',line)
        if m:
            if fence is None:start=offset;fence=m.group(1)
            elif m.group(1)[0]==fence[0]and len(m.group(1))>=len(fence):ranges.append((start,offset+len(line)));start=fence=None
        offset+=len(line)
    if start is not None:ranges.append((start,len(text)))
    for a,b in ranges:chars[a:b]=['\n'if c=='\n'else' 'for c in text[a:b]]
    visible=''.join(chars);i=0
    while i<len(visible):
        if visible[i]!='`':i+=1;continue
        j=i
        while j<len(visible)and visible[j]=='`':j+=1
        marker=visible[i:j];end=j
        while True:
            end=visible.find(marker,end)
            if end<0:break
            if(end==0 or visible[end-1]!='`')and(end+len(marker)==len(visible)or visible[end+len(marker)]!='`'):break
            end+=len(marker)
        if end<0:i=j;continue
        finish=end+len(marker);chars[i:finish]=['\n'if c=='\n'else' 'for c in text[i:finish]];i=finish
    return''.join(chars)

def render(root,script=None,node=None):
    root=Path(root).resolve();validate(root);r=read_json(root/'report.json')
    if not r['math']:
        require(not r['shared']['_math/preamble.sty']['changed'],'No math requires preamble additions')
        r['renderer']={'status':'passed','math':0,'method':'No mathematical expressions'}
    else:
        package=Path(__file__).resolve().parents[2]
        script=Path(script)if script else package/'render/obsidian-math.cjs'
        node=node or shutil.which('node')or str(Path.home()/'.local/share/pi-node/current/bin/node')
        files=[str(root/'notes'/n['path'])for n in r['notes']]
        existing={};extra_math=0
        if r['shared']['_math/preamble.sty']['changed']:
            vault=Path(r['vault'])
            for path in sorted(vault.rglob('*.md')):
                if any(part.startswith('.')for part in path.relative_to(vault).parts)or not path.is_file():continue
                require(under(path,vault),'Existing math regression path escapes vault')
                existing[str(path.relative_to(vault))]=file_hash(path)
                extra_math+=len(signature(run(path.read_text(),'markdown+tex_math_dollars+citations'))['math'])
                files.append(str(path))
        write_json(root/'math-files.json',files)
        names=[d['name']for d in read_json(root/'plan.json').get('math_definitions',[])]
        env=dict(os.environ,OBSIDIAN_MATH_FILES=str(root/'math-files.json'),OBSIDIAN_MATH_PREAMBLE=str(root/'candidate/_math/preamble.sty'),OBSIDIAN_MATH_ADDITIONS=json.dumps(names))
        r['renderer']={'status':'failed','reason':'Renderer has not successfully completed this run'};write_json(root/'report.json',r)
        try:p=subprocess.run([node,str(script),r['vault'],str(Path(r['vault'])/'.obsidian/plugins/obsidian-latex')],text=True,capture_output=True,env=env,timeout=100)
        except (OSError,subprocess.TimeoutExpired)as e:raise ConversionError('MathJax renderer unavailable/failed: '+str(e))
        (root/'renderer.log').write_text(p.stdout+'\n'+p.stderr)
        require(p.returncode==0 and ('PASS: '+str(len(r['math'])+extra_math)+' equations;')in p.stdout,'Actual MathJax validation failed; see '+str(root/'renderer.log'))
        for rel,digest in existing.items():require(file_hash(Path(r['vault'])/rel)==digest,'Existing note changed during shared-preamble regression; rerun render without overwriting it')
        r['renderer']={'status':'passed','math':len(r['math']),'existing_math':extra_math,'existing_notes':existing,'script':str(script),'script_sha256':file_hash(script),'method':'actual MathJax/Fira/Extended MathJax, isolated browser (not app GUI)'}
    write_json(root/'report.json',r);return r['renderer']

def install(root):
    root=Path(root).resolve();validate(root);r=read_json(root/'report.json');vault=Path(r['vault']).resolve()
    require(not r['installed'],'Already installed; no refresh/overwrite mode exists')
    require((r.get('renderer')or{}).get('status')=='passed','Run render successfully before install')
    if r['math']:require(file_hash(Path(r['renderer']['script']))==r['renderer']['script_sha256'],'Renderer changed since validation; render again before installation')
    for rel,digest in r['renderer'].get('existing_notes',{}).items():
        require(file_hash(vault/rel)==digest,'Existing note changed since shared-preamble regression; render again, never restore the old note')
    from .assets import safe_asset_path
    creations=r['notes']+r.get('assets',[])
    asset_paths={a['path']for a in r.get('assets',[])}
    for n in creations:
        rel=safe_asset_path(n['path'])if n['path']in asset_paths else safe_note_path(n['path'])
        path=vault/rel;require(under(path,vault),'Destination symlink escapes vault')
        require(not path.exists(),'Refusing to overwrite existing note: '+str(path))
    created=[];opened=[]
    try:
        # Hold shared files open only if appending an approved change. No
        # truncate/replace operation can erase concurrent user additions.
        for rel,data in r['shared'].items():
            if not data['changed']:continue
            p=vault/rel;require(under(p,vault),'Shared symlink escapes vault')
            original=(root/'before'/rel).read_bytes();updated=(root/'candidate'/rel).read_bytes();require(updated.startswith(original),'Shared changes must be append-only')
            require(not p.is_symlink(),'Shared file must not be a symlink')
            fd=os.open(str(p),os.O_RDWR|os.O_APPEND|getattr(os,'O_NOFOLLOW',0))
            handle=os.fdopen(fd,'a+b');opened.append((handle,p,original,updated))
            handle.seek(0);require(sha(handle.read())==data['before'],'Shared file changed immediately before install')
        for n in creations:
            path=vault/n['path'];path.parent.mkdir(parents=True,exist_ok=True)
            if n['path']in asset_paths:
                with path.open('xb')as handle:handle.write((root/'notes'/n['path']).read_bytes())
            else:
                with path.open('x')as handle:handle.write((root/'notes'/n['path']).read_text())
            created.append((path,n['sha256']))
        for handle,p,original,updated in opened:
            handle.seek(0);require(sha(handle.read())==sha(original),'Concurrent shared-file edit; aborting')
            handle.seek(0,2);handle.write(updated[len(original):]);handle.flush();os.fsync(handle.fileno());require(file_hash(p)==sha(updated),'Concurrent shared edit/rename detected; preserve user edits and review')
    except BaseException:
        # Roll back only newly created notes which still match our bytes.
        for p,digest in created:
            if p.is_file()and file_hash(p)==digest:p.unlink()
        # Do NOT truncate shared files or restore stale snapshots over user edits.
        write_json(root/'INSTALL-FAILED.json',{'error':'Installation failed; unchanged new note files removed. Any successfully appended shared definitions/entries are retained; review report and current files, never restore whole snapshots blindly.'})
        raise
    finally:
        for handle,*_ in opened:handle.close()
    r['installed']=True;r['installed_at']=datetime.datetime.now().isoformat();write_json(root/'report.json',r)
    write_json(root/'live-files.json',[str(vault/n['path'])for n in creations]);return{'installed':len(r['notes']),'assets_installed':len(asset_paths),'reload_required':r['shared']['_math/preamble.sty']['changed']}
