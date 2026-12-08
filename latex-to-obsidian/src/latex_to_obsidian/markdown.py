"""Offset-preserving Markdown code masking for literal companion notes."""
import re
from .syntax import Span,spans,escaped,require

def code_mask(text):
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

def dollar_ranges(text):
    result=[];i=0
    while i<len(text):
        if text[i]!='$'or escaped(text,i):i+=1;continue
        marker='$$'if text.startswith('$$',i)else'$';end=i+len(marker)
        while True:
            end=text.find(marker,end);require(end>=0,'Unclosed Markdown math delimiter')
            if not escaped(text,end):break
            end+=len(marker)
        result.append((i,end+len(marker),marker=='$$'));i=end+len(marker)
    return result

def metadata_mask(text):
    masked=code_mask(text);chars=list(masked)
    for start,end,_ in dollar_ranges(masked):chars[start:end]=['\n'if c=='\n'else' 'for c in masked[start:end]]
    return''.join(chars)

def strip_block_ids(text,anchors):
    for anchor in sorted(anchors,key=len,reverse=True):
        for pattern in (r'(?m)^\^'+re.escape(anchor)+r'[ \t]*$\n?',r'(?m)[ \t]+\^'+re.escape(anchor)+r'[ \t]*$'):
            masked=metadata_mask(text)
            matches=[m for m in re.finditer(pattern,text)if masked[m.start()+m.group().index('^')]=='^']
            for m in reversed(matches):text=text[:m.start()]+text[m.end():]
    return text

def math_spans(text):
    return[Span(s.start,s.end,s.kind,text[s.start:s.end],s.display)for s in spans(code_mask(text),comments=False)if s.kind=='math']
