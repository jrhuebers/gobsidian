"""Only explicit, typed structural repairs authorized by the human plan."""
import re
from .syntax import require,mask

def apply(text, repairs):
    records=[];removed=[]
    for spec in repairs:
        start,end=spec['start'],spec['end_before']
        require(text.count(start)==1,'Repair start must be unique: '+start)
        a=text.index(start);b=text.find(end,a+len(start))
        require(b>=a,'Missing repair end: '+end)
        original=text[a:b]
        if spec['type']=='list':
            kind=spec['style'];require(kind in ('ordered','bullet'),'Unknown list style')
            pattern=r'(?m)^\d+[.)] 'if kind=='ordered'else r'(?m)^[-+*] '
            found=list(re.finditer(pattern,mask(original,('comment','code','math'))))
            require(len(found)==spec['items'],'Repair list item count changed')
            converted=original
            for m in reversed(found):
                removed.append(original[m.start():m.end()].strip())
                converted=converted[:m.start()]+r'\item '+converted[m.end():]
            env='enumerate'if kind=='ordered'else'itemize'
            replacement='\\begin{'+env+'}\n'+converted.rstrip()+'\n\\end{'+env+'}\n\n'
            records.append({'type':'list','items':len(found),'style':kind,'source':original})
        elif spec['type']=='tab_table':
            rows=[line.split('\t')for line in original.splitlines()if line.strip()]
            require(len(rows)==spec['rows']+1 and all(len(row)==spec['columns']for row in rows),'Table shape changed')
            require(not any('&'in cell or '\\\\'in cell for row in rows for cell in row),'Complex TeX cells need manual table handling')
            replacement='\\begin{tabular}{'+'l'*spec['columns']+'}\n\\hline\n'+' & '.join(rows[0])+r'\\'+'\n\\hline\n'+'\n'.join(' & '.join(row)+r'\\'for row in rows[1:])+'\n\\hline\n\\end{tabular}\n\n'
            records.append({'type':'tab_table','rows':rows,'source':original})
        else: require(False,'Unsupported repair type: '+str(spec.get('type')))
        text=text[:a]+replacement+text[b:]
    return text,records,removed
