"""Local CLI. Organization always comes from an explicit human-approved plan."""
import argparse,json,sys
from pathlib import Path
from .project import Project,read_json,write_json
from .syntax import ConversionError,require
from .storage import convert,validate,render,install,VERSION

def main(argv=None):
    p=argparse.ArgumentParser(prog='latex-to-obsidian',description='Plan-driven, source-preserving LaTeX → Obsidian. Never chooses note boundaries or overwrites notes.')
    p.add_argument('--version',action='version',version=VERSION)
    sub=p.add_subparsers(dest='command',required=True)
    s=sub.add_parser('inspect',help='Inventory source units; does not propose or approve note groupings');s.add_argument('source');s.add_argument('--main');s.add_argument('--output')
    s=sub.add_parser('init-plan',help='Write an UNAPPROVED empty plan from an inspection catalog');s.add_argument('catalog');s.add_argument('--output',required=True)
    s=sub.add_parser('convert',help='Stage a human-approved plan outside the vault');s.add_argument('plan');s.add_argument('--output');s.add_argument('--vault')
    for command,help in [('validate','Check sources, prose/math/lists/citations/labels/raw display layout and shared fingerprints'),('render','Run actual MathJax renderer; required before install'),('install','Exclusive-create new notes only; refuses overwrites')]:
        s=sub.add_parser(command,help=help);s.add_argument('stage')
        if command=='render':s.add_argument('--script');s.add_argument('--node')
    args=p.parse_args(argv)
    try:
        if args.command=='inspect':
            data=Project(args.source,args.main).catalog()
            if args.output:
                require(not Path(args.output).exists(),'Refusing to overwrite output');write_json(args.output,data)
            print(json.dumps(data,ensure_ascii=False,indent=2))
        elif args.command=='init-plan':
            c=read_json(args.catalog);require(not Path(args.output).exists(),'Refusing to overwrite output')
            data={'schema':1,'approved':False,'project':c['project'],'main':c['main'],'source_hashes':c['source_hashes'],'notes':[],'repairs':{},'math_definitions':[],'bibliography_merge_keys':[]}
            write_json(args.output,data);print('Unapproved plan written. Decide note paths and assign every source unit exactly once before setting approved:true.')
        elif args.command=='convert':
            root=convert(args.plan,args.output,args.vault);print(json.dumps({'stage':str(root),'report':str(root/'report.json'),'status':'staged and mechanically validated; not installed'},indent=2))
        elif args.command=='validate':print(json.dumps(validate(args.stage),indent=2))
        elif args.command=='render':print(json.dumps(render(args.stage,args.script,args.node),indent=2))
        elif args.command=='install':print(json.dumps(install(args.stage),indent=2))
        return 0
    except (ConversionError,OSError,ValueError,KeyError) as exc:
        print('ERROR: '+str(exc),file=sys.stderr);return 1

if __name__=='__main__':sys.exit(main())
