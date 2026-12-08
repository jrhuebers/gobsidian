"""Read-only project discovery and human-selectable source units."""
from pathlib import Path
import hashlib,json,re
from .syntax import ConversionError,require,group,mask,headers,remove_layout,visible_titles

def sha(data): return hashlib.sha256(data).hexdigest()
def file_hash(path): return sha(Path(path).read_bytes())
def read_json(path): return json.loads(Path(path).read_text())
def write_json(path,data): Path(path).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')

def project_from_plan(plan):
    project=Project(plan['project'],plan.get('main'))
    sources=[n['markdown_source']for n in plan['notes']if n.get('markdown_source')]
    require(len(sources)==len(set(sources)),'Companion Markdown source assigned twice')
    for name in sources:
        require(isinstance(name,str)and name.endswith('.md'),'Companion source must be a local .md file')
        project.read(project.resolve(name))
    from .assets import specs
    for asset in specs(plan,project.root):
        project.files[asset['source']]=file_hash(project.root/asset['source'])
    return project

class Project:
    def __init__(self, source, main=None):
        source = Path(source).expanduser().resolve()
        self.root = source if source.is_dir() else source.parent
        self.main = self.resolve(main or ('main.tex' if source.is_dir() else source.name))
        self.files,self.origins,self.adaptations = {},[],[]
        text = self.read(self.main)
        visible = mask(text)
        begin = re.search(r'\\begin\{document\}',visible)
        if begin:
            end = visible.rfind('\\end{document}')
            require(end > begin.end(),'Missing end of document')
            self.metadata(text[:begin.start()],self.main,())
            offset = begin.end(); body = text[offset:end]
        else:
            offset = 0; body = text
        self.text,self.origins = self.expand(body,self.main,(self.main,),offset)
        self.expanded = self.text
        # Unit positions use expanded text before metadata-only layout deletion.
        hs = [h for h in headers(self.text) if h['kind'] in ('part','chapter','section')]
        self.units = []
        if not hs or mask(remove_layout(self.text[:hs[0]['start']]),('comment',)).strip():
            finish = hs[0]['start'] if hs else len(self.text)
            self.add_unit('front',None,0,finish)
        counters = {}
        for i,h in enumerate(hs):
            origin = self.origin(h['start'])
            key = (origin,h['kind']);counters[key] = counters.get(key,0)+1
            self.add_unit(origin+'::'+h['kind']+':'+str(counters[key]),h,h['start'],hs[i+1]['start'] if i+1<len(hs) else len(self.text))
        require(self.units,'No convertible content')
        self.by_id = {u['id']:u for u in self.units}

    def resolve(self,name,parent=None):
        require(isinstance(name,str) and '\\' not in name and '\x00' not in name,'Computed/unsafe TeX input path: '+repr(name))
        p = Path(name)
        require(not p.is_absolute(),'Absolute input paths are not allowed: '+name)
        candidates = [(self.root/p).resolve()]
        if parent is not None: candidates.append((Path(parent).parent/p).resolve())
        for candidate in candidates: require(candidate.is_relative_to(self.root) if hasattr(candidate,'is_relative_to') else str(candidate).startswith(str(self.root)+'/'),'Input escapes project: '+name)
        existing = list(dict.fromkeys(p for p in candidates if p.is_file()))
        require(len(existing)==1,'Missing or ambiguous project file: '+name)
        return existing[0]

    def read(self,path):
        path=Path(path).resolve()
        require(path.is_relative_to(self.root),'Read escapes project: '+str(path))
        raw = path.read_bytes();self.files[str(path.relative_to(self.root))] = sha(raw)
        try: return raw.decode('utf-8')
        except UnicodeDecodeError: raise ConversionError('Only UTF-8 sources are supported: '+str(path))

    def inputs(self,text,path):
        visible = mask(text)
        for m in re.finditer(r'\\(input|include)\b\s*(\{[^{}]+\}|[^\s{}%]+)',visible):
            literal = text[m.start(2):m.end(2)]
            name = literal[1:-1] if literal.startswith('{') else literal
            if not Path(name).suffix: name += '.tex'
            yield m,self.resolve(name,path)
        # Commands the scanner cannot safely resolve must not reach Pandoc.
        if re.search(r'\\(?:includeonly|import|subimport|inputminted)\b',visible):
            raise ConversionError('Unsupported include/import command; make its content explicit first')

    def metadata(self,text,path,stack):
        require(path not in stack,'Cyclic preamble input: '+str(path))
        for m,child in self.inputs(text,path):
            self.metadata(self.read(child),child,stack+(path,))
        visible = mask(text,('comment','code','math'))
        for m in re.finditer(r'\\(?:addbibresource|bibliography)\s*(?:\[[^\]]*\]\s*)?\{([^{}]+)\}',visible):
            for name in m.group(1).split(','):
                name = name.strip()
                if not Path(name).suffix: name += '.bib'
                self.read(self.resolve(name,path))

    def expand(self,text,path,stack,source_offset=0):
        text,changes=visible_titles(text);self.adaptations.extend(changes)
        chunks=[];origins=[];last=0;position=0
        for m,child in self.inputs(text,path):
            require(child not in stack,'Cyclic body input: '+str(child))
            prefix=text[last:m.start()];chunks.append(prefix)
            origins.append((position,position+len(prefix),str(path.relative_to(self.root)),source_offset+last));position+=len(prefix)
            value,mapping=self.expand(self.read(child),child,stack+(child,),0)
            chunks.append(value);origins.extend((a+position,b+position,name,offset)for a,b,name,offset in mapping);position+=len(value);last=m.end()
        value=text[last:];chunks.append(value);origins.append((position,position+len(value),str(path.relative_to(self.root)),source_offset+last))
        return ''.join(chunks),origins

    def origin(self,pos):
        # Metadata-only title substitutions may change offsets. Origin is exact
        # before substitution; preserve file identity via surrounding spans.
        for start,end,name,_ in self.origins:
            if start<=pos<end: return name
        return str(self.main.relative_to(self.root))

    def add_unit(self,ident,h,start,end):
        text=remove_layout(self.text[start:end])
        origin=self.origin(start)
        self.units.append({'id':ident,'source':origin,'title':h['title'] if h else '(leading prose)','kind':h['kind'] if h else 'front','text':text,'sha256':sha(text.encode())})

    def catalog(self):
        return {'schema':1,'project':str(self.root),'main':str(self.main.relative_to(self.root)),'source_hashes':self.files,'units':[{k:v for k,v in u.items() if k!='text'}for u in self.units],'metadata_adaptations':self.adaptations,'instructions':'Choose note filenames and unit assignments yourself. convert requires approved:true, complete unique unit coverage, and pinned source hashes.'}
