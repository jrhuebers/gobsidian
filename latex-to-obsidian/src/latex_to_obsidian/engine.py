"""Plan-driven conversion. No source writes and no automatic note-boundary decisions."""
import copy,json,re,unicodedata
from .syntax import ConversionError,require,spans,mask,headers,group,LEVEL,numbering_directive,escaped
from .pandoc import run,walk,words,normalized_words,signature,WRITER,READER
from .repairs import apply
from .project import sha

# Preamble definitions are never passed to Pandoc. Unknown prose macros are a
# hard error instead of allowing the LaTeX reader to expand/discard content.
TEXT_COMMANDS=set(('part chapter section subsection subsubsection paragraph subparagraph label ref eqref autoref hyperref href url footnote textbf textit textsl textsc textrm textsf texttt textnormal emph underline sout enquote texorpdfstring begin end item tightlist protect relax smallskip medskip bigskip par noindent centering raggedright hfill quad qquad ldots dots textbackslash textasciitilde textasciicircum LaTeX TeX copyright textcopyright textregistered textendash textemdash textquotedblleft textquotedblright textquoteleft textquoteright textless textgreater textbar linebreak newline nobreak thinspace cite citep citet autocite parencite textcite emph textcolor red green blue multicolumn multirow hline toprule midrule bottomrule cline verb').split())
BASE_ENVS=set(('itemize enumerate description quote quotation center flushleft flushright tabular tabular* longtable verbatim verbatim* Verbatim lstlisting minted').split())
DEFAULT_ENVS={name:{'callout':name}for name in ('theorem','lemma','proposition','proof','corollary','conjecture','definition','remark','example','claim')}
TOKEN=r'LTOBMATH(\d+)TOKEN'
LABEL=r'LTOBLABEL(\d+)TOKEN'

class Engine:
    def __init__(self,project,plan):
        self.project,self.plan=project,plan
        self.maths,self.heads,self.statements,self.label_tokens=[],[],[],[]
        self.labels,self.assigned,self.documents,self.note_ids={},{},{},{}
        self.adaptations=list(project.adaptations)
        self.envs=dict(DEFAULT_ENVS);self.envs.update(plan.get('environments',{}))
        for name,cfg in self.envs.items():
            require(re.fullmatch(r'[a-z][a-z0-9-]*',cfg['callout'])is not None,'Invalid callout type')
        self.paths=[n['path']for n in plan['notes']]
        self.api=None
        self.diagnostics=[]
        omissions=plan.get('layout_omit',[])
        require(isinstance(omissions,list),'layout_omit must be an explicit list')
        for spec in omissions:
            require(isinstance(spec,dict)and set(spec)=={'tex','count'}and isinstance(spec['tex'],str)and type(spec['count'])is int and spec['count']>0,'Layout omissions require exact tex and a positive integer count')
            require(numbering_directive(spec['tex']),'Only one complete reviewed numbering/layout directive may be omitted; never prose')
        require(len({s['tex']for s in omissions})==len(omissions),'Duplicate layout omission')
        self.layout_counts=[0 for _ in omissions]
        self.alphabet_aliases=plan.get('math_alphabet_aliases',[])
        self.symbol_aliases=plan.get('math_symbol_aliases',[])
        self.math_aliases=[]
        self.equation_anchors={}
        for aliases,kind in ((self.alphabet_aliases,'alphabet'),(self.symbol_aliases,'symbol')):
            require(isinstance(aliases,list),'Math '+kind+' aliases must be a list')
            for alias in aliases:
                require(isinstance(alias,dict)and set(alias)=={'name','body','count'},'Math '+kind+' aliases require exactly name, body and count')
                name,body=alias['name'],alias['body']
                require(type(alias['count'])is int and alias['count']>0,'Math '+kind+' aliases require an explicit positive occurrence count')
                if kind=='alphabet':
                    require(isinstance(name,str)and re.fullmatch(r'[A-Za-z]',name)and body in ('\\mathbb{'+name+'}','\\mathcal{'+name+'}'),'Alphabet aliases require a single ASCII letter and its exact own-letter mathbb or mathcal body')
                else:
                    require(name=='setminus'and body==r'\smallsetminus','Symbol aliases support only setminus with its exact smallsetminus body')
            require(len({a['name']for a in aliases})==len(aliases),'Duplicate math '+kind+' alias')
            for alias in aliases:
                self.prove_math_alias(alias,kind)
                self.math_aliases.append((alias,'source_math_'+kind+'_expansion'))
        self.alias_counts=[0 for _ in self.math_aliases]

    def prove_math_alias(self,alias,kind):
        name,body=alias['name'],alias['body']
        definitions=[]
        pattern=r'\\(?:newcommand|renewcommand|providecommand)\s*\{\\'+re.escape(name)+r'\}\s*\{'
        for rel in self.project.files:
            if not rel.endswith('.tex'):continue
            source=(self.project.root/rel).read_text();visible=mask(source)
            for m in re.finditer(pattern,visible):
                if not escaped(source,m.start()):definitions.append(group(source,m.end()-1)[0].strip())
        require(definitions==[body],'Math '+kind+' alias must match exactly one active source declaration; never guess or redefine shared notation: '+name)

    def protect(self,text,unit,markdown=False):
        from .markdown import math_spans
        found=math_spans(text)if markdown else[s for s in spans(text)if s.kind=='math']
        replacements=[]
        for s in found:
            raw=s.text
            prefix=text[text.rfind('\n',0,s.start)+1:s.start]
            base=prefix if not prefix.strip()else''
            raw='\n'.join(line[len(base):]if i and base and line.startswith(base)else line for i,line in enumerate(raw.split('\n')))
            labs=re.findall(r'\\label\{([^}]+)\}',raw)
            raw=re.sub(r'\s*\\label\{[^}]+\}','',raw)
            if raw.startswith('\\begin'):
                env=re.match(r'\\begin\{([^}]+)\}',raw).group(1)
                if env.startswith(('align','gather')):
                    replacement='aligned'if env.startswith('align')else'gathered'
                    raw='$$\n'+raw.replace('{'+env+'}','{'+replacement+'}')+'\n$$'
                else: raw='$$'+re.sub(r'^\\begin\{[^}]+\}|\\end\{[^}]+\}$','',raw)+'$$'
            elif raw.startswith('\\['):raw='$$'+raw[2:-2]+'$$'
            elif raw.startswith('\\('):raw='$'+raw[2:-2].strip()+'$'
            if not s.display:raw='$'+raw[1:-1].strip()+'$'
            for j,(alias,adaptation_type) in enumerate(self.math_aliases):
                comments=[]
                for pct in re.finditer('%',raw):
                    if not escaped(raw,pct.start()):
                        end=raw.find('\n',pct.start());comments.append((pct.start(),len(raw)if end<0 else end))
                matches=[m for m in re.finditer(r'\\'+re.escape(alias['name'])+r'(?![A-Za-z])',raw)if not escaped(raw,m.start())and not any(a<=m.start()<b for a,b in comments)]
                self.alias_counts[j]+=len(matches)
                for m in reversed(matches):raw=raw[:m.start()]+alias['body']+raw[m.end():]
                if matches:self.adaptations.append({'type':adaptation_type,'unit':unit,'math_id':len(self.maths),'source_macro':'\\'+alias['name'],'body':alias['body'],'count':len(matches)})
            mid=len(self.maths)
            self.maths.append({'id':mid,'unit':unit,'display':s.display,'original':s.text,'raw':raw,'content':raw[2:-2]if s.display else raw[1:-1],'labels':labs,'before':re.search(r'\s*$',text[:s.start]).group().count('\n'),'after':re.match(r'\s*',text[s.end:]).group().count('\n')})
            boundary=' 'if re.search(r'\\[A-Za-z]+$',text[:s.start])else''
            replacements.append((s.start,s.end,boundary+'LTOBMATH'+str(mid)+'TOKEN'))
        for a,b,value in reversed(replacements):text=text[:a]+value+text[b:]
        return text

    def check_commands(self,text,unit=None):
        visible=mask(text);replacements=[]
        for cm in reversed(list(re.finditer(r'\\includegraphics\b',visible))):
            image=re.match(r'\\includegraphics(?:\[width=((?:0?\.[0-9]+|1(?:\.0+)?)?)\\textwidth\])?\{([^{}]+)\}',visible[cm.start():])
            require(image is not None and image.group(2)in{a['source']for a in self.plan.get('assets',[])},'Only explicitly pinned local raster images with no options or literal width=(0,1] textwidth are supported')
            fraction=image.group(1)
            if fraction:
                from decimal import Decimal
                require(0<Decimal(fraction)<=1,'Image textwidth fraction must be positive and at most one')
                # Normalize validated source, not arbitrary Pandoc percentages.
                # This also avoids reader-version-specific percentage rounding.
                replacements.append((cm.start(),cm.start()+image.end(),r'\includegraphics[width=\textwidth]{'+image.group(2)+'}'))
                self.adaptations.append({'type':'fractional_image_to_full_column','unit':unit,'source':image.group(2),'tex':image.group(),'fraction':fraction,'loss':'TeX print-width fraction discarded; native full-column image'})
            end=cm.start()+image.end();visible=visible[:cm.start()]+''.join('\n'if c=='\n'else' 'for c in visible[cm.start():end])+visible[end:]
        unknown=set()
        for m in re.finditer(r'\\([A-Za-z]+)',visible):
            if m.group(1)not in TEXT_COMMANDS|set(self.plan.get('color_commands',{})):unknown.add(m.group(1))
        require(not unknown,'Unsupported prose commands (not silently dropped): '+', '.join('\\'+s for s in sorted(unknown)))
        for m in re.finditer(r'\\begin\{([^}]+)\}',visible):
            require(m.group(1)in BASE_ENVS or m.group(1)in self.envs,'Unsupported environment: '+m.group(1))
        require(not re.search(r'\\(?:write|newcommand|def|renewcommand|newenvironment)\b',visible),'Unsupported executable/definition/asset construct in body')
        require(not re.search(r'LTOB(?:MATH|HEAD|STAT|LABEL|ANCHOR)\d+TOKEN',text),'Reserved converter token appears in source')

        for start,end,value in replacements:text=text[:start]+value+text[end:]
        return text

    def prepare_headers(self,text,unit):
        replacements=[]
        for h in headers(text):
            ident=len(self.heads);end=h['end'];labs=[]
            while True:
                m=re.match(r'\s*\\label\{([^}]+)\}',text[end:])
                if not m:break
                labs.append(m.group(1));end+=m.end()
            self.heads.append(dict(h,id=ident,unit=unit,labels=labs))
            replacements.append((h['start'],end,'\\section{LTOBHEAD'+str(ident)+'TOKEN}'))
        for a,b,value in reversed(replacements):text=text[:a]+value+text[b:]
        return text

    def prepare_environments(self,text,unit):
        visible=mask(text);events=list(re.finditer(r'\\(begin|end)\{([^}]+)\}',visible));stack=[];replacements=[]
        for m in events:
            kind,name=m.group(1),m.group(2)
            if name not in self.envs:continue
            if kind=='begin':
                end=m.end();title=None;start=end
                while start<len(text)and text[start].isspace():start+=1
                if start<len(text)and text[start]=='[':title,end=group(text,start,'[',']')
                elif self.envs[name].get('title_argument'):
                    title,end=group(text,start)
                ident=len(self.statements);self.statements.append({'kind':name,'callout':self.envs[name]['callout'],'title':title,'unit':unit,'id':ident})
                stack.append((name,ident));replacements.append((m.start(),end,'\\begin{quote}\nLTOBSTAT'+str(ident)+'TOKEN\n\n'))
            else:
                require(stack and stack[-1][0]==name,'Mismatched statement environment '+name)
                stack.pop();replacements.append((m.start(),m.end(),'\n\\end{quote}'))
        require(not stack,'Unclosed statement environment')
        for a,b,value in reversed(replacements):text=text[:a]+value+text[b:]
        return text

    def prepare_labels(self,text):
        visible=mask(text);replacements=[]
        for m in re.finditer(r'\\label\{([^}]+)\}',visible):
            ident=len(self.label_tokens);self.label_tokens.append(m.group(1));replacements.append((m.start(),m.end(),'LTOBLABEL'+str(ident)+'TOKEN'))
        for a,b,value in reversed(replacements):text=text[:a]+value+text[b:]
        return text

    def to_math(self,value):
        if isinstance(value,list):
            out=[]
            for v in value:
                if isinstance(v,dict)and v.get('t')=='Str':
                    text=v['c'];last=0
                    for m in re.finditer(TOKEN,text):
                        if m.start()>last:out.append({'t':'Str','c':text[last:m.start()]})
                        a=self.maths[int(m.group(1))];out.append({'t':'Math','c':[{'t':'DisplayMath'if a['display']else'InlineMath'},a['content']]});last=m.end()
                    if last<len(text):out.append({'t':'Str','c':text[last:]})
                else:out.append(self.to_math(v))
            return out
        if isinstance(value,dict):return{k:self.to_math(v)for k,v in value.items()}
        return value

    def title_inlines(self,title):
        doc=run(title);require(len(doc['blocks'])==1 and doc['blocks'][0]['t']in('Para','Plain'),'Unsupported heading/title markup: '+title)
        return doc['blocks'][0]['c']

    def head(self,b):
        if b.get('t')!='Header':return None
        m=re.fullmatch(r'LTOBHEAD(\d+)TOKEN',words(b['c'][2]).strip())
        require(m is not None,'Unexpected generated heading')
        return self.heads[int(m.group(1))]

    def plain_title(self,title):
        def mathword(m):
            s=self.maths[int(m.group(1))]['content']
            s=re.sub(r'\\([A-Za-z]+)',r'\1',s)
            return re.sub(r'[{}$]','',s)
        title=re.sub(TOKEN,mathword,title)
        return re.sub(r'\s+',' ',words(run(title)['blocks'])).strip().replace('|','/').replace('[','(').replace(']',')')

    def register(self,label,path,title,kind):
        require(label not in self.labels,'Duplicate LaTeX label: '+label)
        if re.fullmatch(r'[A-Za-z0-9-]+',label):anchor=label
        else:anchor=re.sub(r'[^A-Za-z0-9-]+','-',label).strip('-')+'-'+sha(label.encode())[:8]
        require(bool(anchor),'Empty label')
        self.labels[label]={'path':path,'anchor':anchor,'title':self.plan.get('reference_titles',{}).get(label,title or kind+' '+re.sub(r'^.*?:','',label).replace('-',' ')),'kind':kind}

    def discover_block_labels(self,b):
        labels=[]
        for n in walk(b):
            if n.get('t')=='Str':
                labels.extend(self.label_tokens[int(m.group(1))]for m in re.finditer(LABEL,n['c']))
                for m in re.finditer(TOKEN,n['c']):labels.extend(self.maths[int(m.group(1))]['labels'])
        return labels

    def clean_label_tokens(self,value):
        if isinstance(value,list):
            result=[self.clean_label_tokens(v)for v in value]
            return[v for v in result if not(isinstance(v,dict)and v.get('t')=='Str'and not v['c'])]
        if isinstance(value,dict):
            if value.get('t')=='Str':return{'t':'Str','c':re.sub(LABEL,'',value['c'])}
            return{k:self.clean_label_tokens(v)for k,v in value.items()}
        return value

    def convert_statements(self,value):
        if isinstance(value,list):return[self.convert_statements(v)for v in value]
        if not isinstance(value,dict):return value
        value={k:self.convert_statements(v)for k,v in value.items()}
        if value.get('t')=='BlockQuote'and value['c']:
            m=re.fullmatch(r'LTOBSTAT(\d+)TOKEN',words(value['c'][0]).strip())
            if m:
                st=self.statements[int(m.group(1))]
                content=[{'t':'RawInline','c':['markdown','[!'+st['callout']+']']}]
                if st['title']:content.extend([{'t':'Space'},*self.title_inlines(st['title'])])
                value['c'][0]={'t':'Para','c':content}
        return value

    def rewrite_links(self,value):
        if isinstance(value,list):return[self.rewrite_links(v)for v in value]
        if not isinstance(value,dict):return value
        value={k:self.rewrite_links(v)for k,v in value.items()}
        if value.get('t')=='Link':
            attr,content,target=value['c'];url=target[0]
            if url.startswith('#'):
                label=url[1:];require(label in self.labels,'Unresolved LaTeX cross-reference: '+label)
                info=self.labels[label];alias=words(content).strip()
                if dict(attr[2]).get('reference-type')or alias.strip('[]')==label:alias=info['title']
                require('|'not in alias and ']]'not in alias,'Unsupported reference alias')
                return{'t':'RawInline','c':['markdown','[['+info['path'][:-3]+'#^'+info['anchor']+'|'+alias+']]']}
            mappings=self.plan.get('link_rewrites',{})
            if url in mappings:
                replacement=mappings[url]
                if isinstance(replacement,dict):
                    from .syntax import safe_note_path
                    path=safe_note_path(replacement['note']);require(path in self.paths or self.plan['_vault'].joinpath(path).is_file(),'Missing rewritten note link: '+path)
                    return{'t':'RawInline','c':['markdown','[['+path[:-3]+'|'+words(content).strip()+']]']}
                require(re.match(r'^(?:https?://|mailto:|file://)',replacement),'Rewritten external link must be an explicit URL')
                value['c'][2][0]=replacement
            elif not re.match(r'^(?:https?://|mailto:|file://)',url):
                raise ConversionError('Relative/external asset link needs an explicit link_rewrites entry: '+url)
        return value

    def native_layout(self,value):
        if isinstance(value,list):
            out=[]
            for item in value:
                if isinstance(item,dict)and item.get('t')=='Div':
                    attr,blocks=item['c']
                    require(not attr[0]and not attr[2]and bool(attr[1])and set(attr[1])<={'center','flushleft','flushright'},'Unsupported non-native layout division')
                    out.extend(self.native_layout(blocks))
                    self.adaptations.append({'type':'native_alignment_unwrap','classes':attr[1]})
                else:out.append(self.native_layout(item))
            return out
        if isinstance(value,dict):
            if value.get('t')=='Image':
                attr,alt,target=value['c']
                require(target[0]in{a['source']for a in self.plan.get('assets',[])}and not target[1],'Image requires an exact explicit local asset mapping')
                require(not attr[0]and not attr[1]and attr[2]in([], [['width',r'\textwidth']]),'Image layout options require review')
                if attr[2]:self.adaptations.append({'type':'native_full_column_image','source':target[0]})
                value['c'][0]=['',[],[]]
            return{k:self.native_layout(v)for k,v in value.items()}
        return value

    def rewrite_images(self,value,note):
        if isinstance(value,list):return[self.rewrite_images(v,note)for v in value]
        if not isinstance(value,dict):return value
        value={k:self.rewrite_images(v,note)for k,v in value.items()}
        if value.get('t')=='Image':
            from .assets import image_targets
            from urllib.parse import quote
            source=value['c'][2][0];targets=image_targets(self.plan,note['path'])
            require(source in targets,'Unmapped image')
            value['c'][2][0]=quote(targets[source],safe='/')
            self.adaptations.append({'type':'local_asset_link','path':note['path'],'source':source,'target':value['c'][2][0]})
        return value

    def display_anchor_blocks(self,blocks):
        if not self.plan.get('equation_anchors'):return blocks
        out=[]
        for b in blocks:
            if b.get('t')not in('Para','Plain'):out.append(b);continue
            chunk=[]
            for inline in b['c']:
                chunk.append(inline)
                m=re.fullmatch(TOKEN,inline.get('c',''))if inline.get('t')=='Str'else None
                if m and self.maths[int(m.group(1))]['labels']:
                    out.append({'t':b['t'],'c':chunk});chunk=[]
                    self.adaptations.append({'type':'native_labeled_display_boundary','math_id':int(m.group(1))})
            if any(n.get('t')not in('Space','SoftBreak')for n in chunk):out.append({'t':b['t'],'c':chunk})
        return out

    def build(self):
        pieces={};repairs_by_unit=self.plan.get('repairs',{})
        covered={c['id']:c for c in self.plan.get('covered_units',[])}
        for unit in self.project.units:
            if unit['id']in covered:
                self.adaptations.append({'type':'reviewed_existing_unit_coverage','unit':unit['id'],'unit_sha256':unit['sha256'],**covered[unit['id']]})
                continue
            original=unit['text']
            for j,spec in enumerate(self.plan.get('layout_omit',[])):
                literal=spec['tex']
                visible=mask(original);starts=[m.start()for m in re.finditer(re.escape(literal),visible)if not escaped(visible,m.start())]
                self.layout_counts[j]+=len(starts)
                for pos in reversed(starts):original=original[:pos]+original[pos+len(literal):]
                if starts:self.adaptations.append({'type':'explicit_numbering_layout_omission','unit':unit['id'],'tex':literal,'count':len(starts)})
            original=self.check_commands(original,unit['id'])
            repaired,records,removed=apply(original,repairs_by_unit.get(unit['id'],[]))
            self.adaptations.extend(dict(record,unit=unit['id'])for record in records)
            # Typed repairs may change only list markers/table structure.
            original_protected=self.protect(original,unit['id'])
            start_ids=[a['id']for a in self.maths if a['unit']==unit['id']]
            # Reapply the explicit repairs to protected prose (anchors may use
            # math, so require literal non-math boundary phrases in v1).
            protected,_,_=apply(original_protected,repairs_by_unit.get(unit['id'],[]))
            before=run(original_protected)
            for command,color in self.plan.get('color_commands',{}).items():
                require(re.fullmatch(r'[A-Za-z]+',command)and re.fullmatch(r'[A-Za-z]+',color),'Unsafe color command')
                visible=mask(protected)
                for cm in reversed(list(re.finditer(r'\\'+re.escape(command)+r'\s*\{',visible))):
                    value,end=group(protected,cm.end()-1)
                    protected=protected[:cm.start()]+'\\textcolor{'+color+'}{'+value+'}'+protected[end:]
            prepared=self.prepare_labels(self.prepare_environments(self.prepare_headers(protected,unit['id']),unit['id']))
            doc=self.native_layout(run(prepared));doc['blocks']=self.display_anchor_blocks(doc['blocks']);self.api=doc['pandoc-api-version']
            citation_fallbacks={id(v)for n in walk(doc)if n.get('t')=='Cite'for v in walk(n['c'][1])if v.get('t')=='RawInline'}
            unsupported=[n for n in walk(doc)if n.get('t')in('RawInline','RawBlock')and id(n)not in citation_fallbacks]
            require(not unsupported,'Unsupported raw LaTeX/image survived parsing in '+unit['id']+': '+json.dumps(unsupported[:3],ensure_ascii=False))
            for n in walk(doc):
                if n.get('t')=='Table':
                    rows=n['c'][3][1]+[r for body in n['c'][4]for r in body[2]+body[3]]+n['c'][5][1]
                    require(all(cell[2:4]==[1,1]for row in rows for cell in row[1]),'Merged table cells require explicit manual review; not silently flattened')
                if n.get('t')=='CodeBlock'and not n['c'][0][1]:
                    n['c'][0][1]=['text']
                    self.adaptations.append({'type':'fenced_plain_code','unit':unit['id']})
            parsed_ids=[int(m.group(1))for n in walk(doc)if n.get('t')=='Str'for m in re.finditer(TOKEN,n['c'])]
            parsed_ids.extend(int(m.group(1))for b in doc['blocks']if b['t']=='Header'for m in re.finditer(TOKEN,self.head(b)['title']))
            parsed_ids.extend(int(m.group(1))for s in self.statements if s['unit']==unit['id']for m in re.finditer(TOKEN,s['title']or''))
            require(sorted(parsed_ids)==start_ids,'Pandoc lost or duplicated protected mathematics in '+unit['id'])
            pieces[unit['id']]={'blocks':doc['blocks'],'source':protected,'raw_before':before,'removed_markers':removed,'root':self.head(doc['blocks'][0])if doc['blocks']and doc['blocks'][0]['t']=='Header'else None}
        # Register labels before rendering references, including forward links.
        for note in self.plan['notes']:
            for member in note['units']:
                p=pieces[member['id']]
                for b in p['blocks']:
                    h=self.head(b)if b['t']=='Header'else None
                    if h:
                        for label in h['labels']:self.register(label,note['path'],self.plain_title(h['title']),'section')
                    for label in self.discover_block_labels(b):self.register(label,note['path'],None,'equation'if any(n.get('t')=='Str'and re.search(TOKEN,n['c'])for n in walk(b))else'statement')
        for note in self.plan['notes']:
            out=[];pending=[];note_sources=[]
            if note.get('markdown_source'):
                original=self.project.read(self.project.resolve(note['markdown_source']))
                require(not re.search(r'LTOB(?:MATH|HEAD|STAT|LABEL|ANCHOR)\d+TOKEN',original),'Reserved converter token in companion source')
                note['_markdown_template']=self.protect(original,'markdown:'+note['markdown_source'],markdown=True)
                md=run(note['_markdown_template'],READER);self.api=md['pandoc-api-version']
                require(not any(n.get('t')in('RawInline','RawBlock','Image','Div')for n in walk(md)),'Unsupported raw TeX/HTML/image in companion Markdown')
                require(all(not a['labels']for a in self.maths if a['unit']=='markdown:'+note['markdown_source']),'TeX labels inside companion Markdown math need explicit review')
                for n in walk(md):
                    if n.get('t')=='Link':require(re.match(r'^(?:https?://|mailto:|file://)',n['c'][2][0]),'Relative companion Markdown links need explicit review')
                out=md['blocks']
                self.adaptations.append({'type':'literal_markdown_companion','source':note['markdown_source'],'path':note['path']})
            for member in note['units']:
                p=pieces[member['id']];keep=member.get('keep_heading',True);root=p['root'];stack=[]
                if root:stack=[(root['level'],1 if keep else 0)]
                for i,b in enumerate(copy.deepcopy(p['blocks'])):
                    labels=[];h=self.head(b)if b['t']=='Header'else None
                    if h:
                        labels=list(h['labels'])
                        if i==0 and not keep:pending.extend(labels);continue
                        if i==0:
                            if not out:
                                from pathlib import PurePosixPath
                                require(self.plain_title(h['title']).casefold()!=PurePosixPath(note['path']).stem.casefold(),'Root heading duplicates the native filename title; set keep_heading:false for '+member['id'])
                            level=1
                        else:
                            while stack and stack[-1][0]>=h['level']:stack.pop()
                            level=(stack[-1][1]if stack else 0)+1
                            stack.append((h['level'],level))
                        if h['kind']in('paragraph','subparagraph'):level=self.plan.get('paragraph_level',4)+(h['kind']=='subparagraph')
                        require(1<=level<=6,'Heading hierarchy exceeds H6')
                        b={'t':'Header','c':[level,['',[],[]],self.title_inlines(h['title'])]}
                    labels.extend(self.discover_block_labels(b))
                    if self.plan.get('equation_anchors')and b['t']in('Para','Plain'):
                        mids=[int(m.group(1))for n in walk(b)if n.get('t')=='Str'for m in re.finditer(TOKEN,n['c'])]
                        for mid in mids:
                            math=self.maths[mid]
                            if not math['labels']:continue
                            require(math['display']and len(math['labels'])==1,'Only one label per top-level display is supported by equation_anchors')
                            label=math['labels'][0];require(label not in self.assigned,'Equation label assigned twice')
                            self.equation_anchors[mid]=self.labels[label]['anchor'];self.assigned[label]=note['path'];labels.remove(label)
                            self.adaptations.append({'type':'native_display_block_anchor','math_id':mid,'label':label})
                    require(h is not None or len(labels)<=1,'Multiple labels in one body block need explicit restructuring: '+member['id'])
                    b=self.clean_label_tokens(self.convert_statements(b))
                    if labels:
                        own=labels.pop(0);pending.extend(labels)
                    elif pending and b['t']not in('Null',):own=pending.pop(0)
                    else:own=None
                    out.append(b)
                    if own:
                        require(own not in self.assigned,'Label assigned twice: '+own);self.assigned[own]=note['path']
                        out.append({'t':'RawBlock','c':['markdown','LTOBANCHOR'+str(list(self.labels).index(own))+'TOKEN']})
                require(not pending,'Insufficient content blocks to retain distinct label aliases in '+member['id'])
                note_sources.append(p['source'])
            # Links/callouts are deterministic adaptations before round-trip checks.
            if not note.get('markdown_source'):out=self.rewrite_links(self.rewrite_images(out,note))
            for nav in note.get('navigation',[]):
                title=nav.get('heading','Related notes');out.append({'t':'Header','c':[1,['',[],[]],[{'t':'Str','c':title}]]})
                items=[]
                for link in nav['links']:
                    path=link['path'];alias=link.get('title',path.rsplit('/',1)[-1][:-3]);require('|'not in alias and ']]'not in alias,'Unsafe navigation alias')
                    require(path in self.paths or self.plan['_vault'].joinpath(path).is_file(),'Missing navigation target: '+path)
                    items.append([{'t':'Plain','c':[{'t':'RawInline','c':['markdown','[['+path[:-3]+'|'+alias+']]']}]}])
                out.append({'t':'BulletList','c':items})
            self.documents[note['path']]={'pandoc-api-version':self.api,'meta':{},'blocks':out}
            self.note_ids[note['path']]=[int(m.group(1))for n in walk(out)if n.get('t')=='Str'for m in re.finditer(TOKEN,n['c'])]
            note['_sources']=note_sources
        used_images={a['source']for a in self.adaptations if a['type']=='local_asset_link'}
        require(used_images=={a['source']for a in self.plan.get('assets',[])},'Only copy assets actually referenced by converted source')
        require(all(count==spec['count']for count,spec in zip(self.layout_counts,self.plan.get('layout_omit',[]))),'Explicit layout omission count changed')
        require(all(c==a['count']for c,(a,_) in zip(self.alias_counts,self.math_aliases)),'Math alias occurrence count changed')
        require(set(self.assigned)==set(self.labels),'Unplaced source labels')
        coverage=sorted(i for ids in self.note_ids.values()for i in ids)
        require(coverage==list(range(len(self.maths))),'Missing or duplicate source mathematics across note plan')
        return self.documents

    def restore(self,text):
        for match in reversed(list(re.finditer(TOKEN,text))):
            a=self.maths[int(match.group(1))];start,end=match.span();raw=a['raw']
            if not a['display']:text=text[:start]+raw+text[end:];continue
            line_start=text.rfind('\n',0,start)+1;line=text[line_start:start]
            q=re.match(r'(?:[ \t]*>[ \t]?)*',line).group();rest=line[len(q):];indent=re.match(r' *',rest).group();rest=rest[len(indent):];bullet=re.match(r'(?:[-+*]|\d+[.)]) +',rest)
            prefix=q+indent+(' '*len(bullet.group())if bullet else'');leading=len(q+indent)+(len(bullet.group())if bullet else 0)
            before=after='';left=start;right=end
            if a['before']and line[leading:].strip():
                while left>line_start and text[left-1]in' \t':left-=1
                before='\n'*min(a['before'],2)+prefix
            tail_end=text.find('\n',end);tail_end=len(text)if tail_end<0 else tail_end
            if a['after']and text[end:tail_end].strip():
                while right<tail_end and text[right]in' \t':right+=1
                after='\n'*min(a['after'],2)+prefix
            rendered=raw.replace('\n','\n'+prefix)
            if a['id']in self.equation_anchors:
                require(not q and not indent and not bullet,'Equation anchors are only supported on top-level displays, outside lists and callouts')
                rendered+='\n^'+self.equation_anchors[a['id']]
                if not after and(right==len(text)or text[right]!='\n'):rendered+='\n'
            text=text[:left]+before+rendered+after+text[right:]
        lines=text.splitlines();drop=set()
        for i,line in enumerate(lines):
            m=re.fullmatch(r'LTOBANCHOR(\d+)TOKEN',line.strip())
            if not m:continue
            key=list(self.labels)[int(m.group(1))];anchor=self.labels[key]['anchor'];j=i-1
            while j>=0 and not lines[j].strip():j-=1
            require(j>=0,'Unattached label')
            if lines[j].lstrip().startswith('>')or lines[j].rstrip().endswith('$$'):lines[i]='^'+anchor
            else:lines[j]+=' ^'+anchor;drop.add(i)
        return'\n'.join(line for i,line in enumerate(lines)if i not in drop)+'\n'

    def compact_lists(self,text,note):
        expected=[]
        for source in note['_sources']:
            stack=[]
            for m in re.finditer(r'\\begin\{(itemize|enumerate)\}|\\end\{(itemize|enumerate)\}|\\item\b',mask(source,('comment','code','math'))):
                if m.group(1):stack.append(0)
                elif m.group(2):require(bool(stack),'List mismatch');stack.pop()
                else:
                    require(bool(stack),'Unsupported list/item context')
                    expected.append(None if not stack[-1]else max(0,re.search(r'\s*$',source[:m.start()]).group().count('\n')-1));stack[-1]+=1
            require(not stack,'Unclosed list')
        for nav in note.get('navigation',[]):expected.extend([None]+[0]*(len(nav['links'])-1))
        # Native writer code blocks can contain list-looking text. Mask fenced
        # code before matching; maths similarly cannot contribute item markers.
        lines=text.splitlines();indices=[];display=False;fence=None
        for i,line in enumerate(lines):
            c=re.match(r'^\s*(`{3,}|~{3,})',line)
            if c:
                if fence is None:fence=c.group(1)
                elif c.group(1)[0]==fence[0]and len(c.group(1))>=len(fence):fence=None
                continue
            if fence:continue
            if line.count('$$')%2:display=not display;continue
            if not display and re.match(r'^(?:[ \t]*>[ \t]?)*[ \t]*(?:[-+*]|\d+[.)]) +',line):indices.append(i)
        require(len(indices)==len(expected),'List marker count requires review (description lists/custom/code syntax are not auto-repaired)')
        drops=set()
        for i,wanted in zip(indices,expected):
            if wanted is None:continue
            j=i-1
            while j>=0 and not lines[j].strip().strip('>'):j-=1
            for k in range(j+1,i-wanted):drops.add(k)
        return'\n'.join(line for i,line in enumerate(lines)if i not in drops)+'\n'

    def without_ids(self,text):
        from .markdown import strip_block_ids
        return strip_block_ids(text,[v['anchor']for v in self.labels.values()])

    def render(self,note):
        doc=self.documents[note['path']];baseline=self.to_math(copy.deepcopy(doc))
        # Raw block IDs are syntax, not part of the research prose signature.
        baseline['blocks']=[b for b in baseline['blocks']if b['t']!='RawBlock']
        template=note['_markdown_template']if note.get('markdown_source')else run(json.dumps(doc),'json',WRITER)
        note['_physical_math_ids']=[int(m.group(1))for m in re.finditer(TOKEN,template)]
        require(sorted(note['_physical_math_ids'])==sorted(self.note_ids[note['path']]),'Markdown writer lost or duplicated protected math')
        text=self.restore(template)
        if not note.get('markdown_source'):text=self.compact_lists(text,note)
        require(not re.search(r'LTOB(?:MATH|HEAD|STAT|LABEL|ANCHOR)\d+TOKEN',text),'Unrestored token')
        parsed=run(self.without_ids(text),READER)
        expected,actual=signature(baseline),signature(parsed)
        if expected!=actual:self.diagnostics.append({'path':note['path'],'expected':expected,'actual':actual})
        require(expected==actual,'Markdown round-trip changed prose/math/list membership/citations/table/code in '+note['path'])
        # The initial source proof is exact physical restoration; retain all
        # original/converted strings for the independent stage audit.
        return text,signature(baseline)
