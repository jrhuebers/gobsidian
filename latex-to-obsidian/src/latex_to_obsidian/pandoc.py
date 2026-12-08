"""Sandboxed Pandoc and structural invariants."""
import json,re,shutil,subprocess
from .syntax import ConversionError,require
WRITER='markdown+tex_math_dollars+citations+raw_html+pipe_tables-simple_tables-multiline_tables-grid_tables-auto_identifiers-header_attributes-bracketed_spans-fenced_divs-implicit_figures-smart'
READER='markdown+tex_math_dollars+citations+wikilinks_title_after_pipe-simple_tables-multiline_tables-grid_tables-implicit_figures-smart'

def run(text,source='latex',target='json',executable=None):
    executable=executable or shutil.which('pandoc') or '/opt/homebrew/bin/pandoc'
    try:
        p=subprocess.run([executable,'--sandbox','-f',source,'-t',target,'--wrap=none'],input=text,text=True,capture_output=True,timeout=60)
    except (OSError,subprocess.TimeoutExpired) as e: raise ConversionError('Pandoc failed: '+str(e))
    require(p.returncode==0,'Pandoc error: '+p.stderr.strip())
    require(not p.stderr.strip(),'Pandoc warning needs review: '+p.stderr.strip())
    return json.loads(p.stdout) if target in ('json','csljson') else p.stdout

def walk(value):
    if isinstance(value,dict):
        yield value
        for v in value.values(): yield from walk(v)
    elif isinstance(value,list):
        for v in value: yield from walk(v)

def words(value):
    if isinstance(value,list): return ' '.join(words(v) for v in value)
    if not isinstance(value,dict): return ''
    t,c=value.get('t'),value.get('c')
    if t=='Str': return c
    if t=='Math': return 'MATH'
    if t=='Cite': return 'CITATION '+words(c[0])
    if t=='Code': return c[1]
    if t=='RawInline':
        w=re.fullmatch(r'\[\[([^]|]+)\|([\s\S]*)\]\]',c[1])
        return w.group(2) if w else c[1] if c[0]=='markdown' else ''
    if t=='RawBlock': return ''
    return ' '.join(words(v)for v in value.values())

def normalized_words(value): return re.sub(r'[\s\u2018\u2019\u201c\u201d\x22\x27]','',words(value))

def table_signature(n):
    c=n['c'];rows=c[3][1]+[r for body in c[4]for r in body[2]+body[3]]+c[5][1]
    return {'text':normalized_words(n),'rows':[[[cell[2],cell[3],normalized_words(cell[4])]for cell in row[1]]for row in rows]}

def signature(doc):
    nodes=list(walk(doc));lists=[n for n in nodes if n.get('t')in('BulletList','OrderedList')]
    return {'math':[[n['c'][0]['t'],re.sub(r'\s+','',n['c'][1])]for n in nodes if n.get('t')=='Math'],
            'lists':[[n['t'],len(n['c']if n['t']=='BulletList'else n['c'][1])]for n in lists],
            'items':[[normalized_words(i)for i in(n['c']if n['t']=='BulletList'else n['c'][1])]for n in lists],
            'citations':[c['citationId']for n in nodes if n.get('t')=='Cite'for c in n['c'][0]],
            'citation_details':[[c['citationId'],c['citationMode']['t'],normalized_words(c['citationPrefix']),normalized_words(c['citationSuffix'])]for n in nodes if n.get('t')=='Cite'for c in n['c'][0]],
            'tables':[table_signature(n)for n in nodes if n.get('t')=='Table'],
            'paragraphs':[normalized_words(n)for n in nodes if n.get('t')in('Plain','Para')and normalized_words(n)],
            'prose':normalized_words(doc),
            'code':[[n['t'],n['c'][1]]for n in nodes if n.get('t')in('Code','CodeBlock')],
            'images':[n['c'][2][0]for n in nodes if n.get('t')=='Image']}
