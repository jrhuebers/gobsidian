"""Small conservative TeX lexer; never executes TeX or expands macros."""
from dataclasses import dataclass
import re

class ConversionError(Exception):
    pass

def require(condition, message):
    if not condition:
        raise ConversionError(message)

def escaped(text, pos):
    start = pos
    while start and text[start - 1] == '\\':
        start -= 1
    return (pos - start) % 2 == 1

def group(text, pos, opening='{', closing='}'):
    require(pos < len(text) and text[pos] == opening, 'Expected '+opening+' near '+text[max(0,pos-30):pos+60])
    depth, i = 1, pos + 1
    while i < len(text):
        if text[i] == '\\':
            i += 2
            continue
        if text[i] == opening:
            depth += 1
        elif text[i] == closing:
            depth -= 1
            if not depth:
                return text[pos+1:i], i+1
        i += 1
    raise ConversionError('Unclosed '+opening+' group')

@dataclass
class Span:
    start: int
    end: int
    kind: str
    text: str
    display: bool = False

CODE = re.compile(r'\\begin\{(verbatim\*?|Verbatim|lstlisting|minted)\}')
MATH_ENV = re.compile(r'\\begin\{(align\*?|gather\*?|equation\*?|displaymath)\}')

def spans(text,comments=True):
    """Comments, verbatim/code, math; escaped delimiters never open math."""
    out, i = [], 0
    while i < len(text):
        start = i
        if comments and text[i] == '%' and not escaped(text, i):
            i = text.find('\n', i)
            i = len(text) if i < 0 else i
            out.append(Span(start, i, 'comment', text[start:i])); continue
        m = CODE.match(text, i)
        if m and not escaped(text, i):
            end = text.find('\\end{'+m.group(1)+'}', m.end())
            require(end >= 0, 'Unclosed verbatim/code environment '+m.group(1))
            i = end + len('\\end{'+m.group(1)+'}')
            out.append(Span(start, i, 'code', text[start:i])); continue
        if text.startswith('\\verb', i) and not escaped(text, i) and (i+5 == len(text) or not text[i+5].isalpha()):
            j = i+5
            if j < len(text) and text[j] == '*': j += 1
            require(j < len(text) and not text[j].isspace(), 'Malformed \\verb')
            end = text.find(text[j], j+1)
            require(end >= 0 and '\n' not in text[j:end], 'Unclosed \\verb')
            i = end+1; out.append(Span(start, i, 'code', text[start:i])); continue
        m = MATH_ENV.match(text, i)
        opening = closing = None
        display = False
        if m and not escaped(text, i):
            opening, closing, display = m.group(), '\\end{'+m.group(1)+'}', True
        elif not escaped(text, i):
            for a,b,d in [('$$','$$',True),('\\[','\\]',True),('\\(','\\)',False),('$','$',False)]:
                if text.startswith(a, i):
                    opening, closing, display = a,b,d; break
        if opening:
            j = i+len(opening)
            while True:
                end = text.find(closing, j)
                require(end >= 0, 'Unclosed math delimiter '+opening+' near '+text[max(0,start-30):start+80])
                if escaped(text, end): j = end+len(closing); continue
                break
            i = end+len(closing)
            out.append(Span(start, i, 'math', text[start:i], display)); continue
        i += 1
    return out

def mask(text, kinds=('comment','code','math')):
    chars = list(text)
    for s in spans(text):
        if s.kind in kinds:
            chars[s.start:s.end] = ['\n' if c == '\n' else ' ' for c in s.text]
    return ''.join(chars)

HEAD = re.compile(r'\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)(\*)?\s*\{')
LEVEL = {'part':-1,'chapter':0,'section':1,'subsection':2,'subsubsection':3,'paragraph':4,'subparagraph':5}

def headers(text):
    visible = mask(text)
    out = []
    for m in HEAD.finditer(visible):
        title,end = group(text,m.end()-1)
        out.append({'start':m.start(),'end':end,'kind':m.group(1),'level':LEVEL[m.group(1)],'title':title,'starred':bool(m.group(2))})
    return out

def visible_titles(text):
    """PDF bookmark alternatives are metadata, not rendered document content."""
    changes = []
    v = mask(text, ('comment','code'))
    for m in reversed(list(re.finditer(r'\\texorpdfstring\s*\{',v))):
        first,end = group(text,m.end()-1)
        start = end
        while start < len(text) and text[start].isspace(): start += 1
        second,finish = group(text,start)
        text = text[:m.start()]+first+text[finish:]
        changes.append({'type':'pdf_bookmark_alternative','discarded_metadata':second})
    return text,changes

def remove_layout(text):
    # Only known layout/ToC/reference-generation commands, never their prose.
    # This exact wrapper contains bibliography formatting only, never prose.
    wrapper=r'\\begingroup\s*\\emergencystretch\s*=\s*[0-9]+(?:\.[0-9]+)?(?:em|ex|pt|mm|cm)\s*\\printbibliography(?:\[[^\]\n]*\])?\s*\\endgroup'
    visible=mask(text)
    for m in reversed(list(re.finditer(wrapper,visible))):text=text[:m.start()]+text[m.end():]
    visible = mask(text)
    ranges = []
    for m in re.finditer(r'\\(?:maketitle|tableofcontents|clearpage|newpage|appendix|printbibliography|addcontentsline)\b', visible):
        end = m.end()
        while end < len(text) and text[end] in ' \t': end += 1
        if end < len(text) and text[end] == '[': _,end = group(text,end,'[',']')
        if m.group() == '\\addcontentsline':
            for _ in range(3):
                while end < len(text) and text[end].isspace(): end += 1
                _,end = group(text,end)
        ranges.append((m.start(),end))
    for start,end in reversed(ranges): text = text[:start]+text[end:]
    return text

def numbering_directive(literal):
    """One complete numbering directive or literal positive vspace, never prose."""
    m=re.fullmatch(r'\\vspace\{([0-9]+(?:\.[0-9]+)?|\.[0-9]+)(pt|mm|cm|em|ex)\}',literal)
    if m:
        from decimal import Decimal
        return Decimal(m.group(1))>0
    counters={'page','part','chapter','section','subsection','subsubsection','paragraph','equation','secnumdepth','tocdepth'}
    printed={'the'+h+n for h in ('','H')for n in counters}
    if literal==r'\def\labelenumi{\arabic{enumi}.}':return True
    m=re.fullmatch(r'\\let\s*\\([A-Za-z]+)\s*\\([A-Za-z]+)\s*',literal)
    if m:return m.group(1)in printed or m.group(2)in printed
    m=re.match(r'\\(pagenumbering|setcounter|renewcommand)\*?\s*\{',literal)
    if not m:return False
    first,end=group(literal,m.end()-1)
    if m.group(1)=='pagenumbering':return end==len(literal)and first in ('arabic','roman','Roman','alph','Alph','gobble')
    while end<len(literal)and literal[end].isspace():end+=1
    if end>=len(literal)or literal[end]!='{':return False
    _,end=group(literal,end)
    if end!=len(literal):return False
    return first in counters if m.group(1)=='setcounter'else first.startswith('\\')and first[1:]in printed

def safe_note_path(value):
    from pathlib import PurePosixPath
    p = PurePosixPath(value)
    require(isinstance(value,str) and value.endswith('.md') and not p.is_absolute(), 'Note path must be relative and end in .md')
    require(all(part not in ('','..','.') and not part.startswith('.') for part in value.split('/')), 'Unsafe note path: '+value)
    require(not any(c in value for c in '\\:#^[]|\x00\n\r'), 'Unsupported filename characters: '+value)
    require(p.parts[0] not in ('_math','_bibliography'), 'Notes cannot replace shared infrastructure')
    return str(p)
