"""Temporary-source/vault tests: never write to the user's research notes."""
import json,os,sys,tempfile,unittest
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from latex_to_obsidian.syntax import spans,ConversionError,safe_note_path,numbering_directive,remove_layout
from latex_to_obsidian.project import Project,write_json,read_json,file_hash
from latex_to_obsidian.storage import convert,validate,render,install,load_plan

class ConverterTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='lto-unit-');self.addCleanup(self.temp.cleanup);self.root=Path(self.temp.name)
        self.project=self.root/'project';self.project.mkdir();self.vault=self.root/'vault';self.vault.mkdir()
        for rel,content in [('_math/preamble.sty','% Existing user notation\n\\def\\L{\\mathcal{L}}\n'),('_bibliography/refs.bib','')]:
            p=self.vault/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(content)
        self.number=0
    def source(self,body,preamble=''):
        (self.project/'main.tex').write_text('\\documentclass{article}\n'+preamble+'\n\\begin{document}\n'+body+'\n\\end{document}\n')
        return Project(self.project)
    def plan(self,p,notes=None,**options):
        self.number+=1;path=self.root/('plan'+str(self.number)+'.json')
        data={'schema':1,'approved':True,'project':str(self.project),'main':'main.tex','source_hashes':p.files,'vault':str(self.vault),'notes':notes or[{'path':'Topic.md','units':[{'id':u['id'],'keep_heading':True}for u in p.units]}]};data.update(options);write_json(path,data);return path
    def stage(self,plan):
        self.number+=1;return convert(plan,self.root/('stage'+str(self.number)))
    def test_lexer_ignores_comments_code_and_escaped_dollars(self):
        text=r'''% $not math$
\verb|\(code\)| \(x\) and \$5.
\begin{verbatim}
$$code$$
\input{not-a-file}
\end{verbatim}
$$ y \\[2pt] z $$'''
        found=[s for s in spans(text)if s.kind=='math'];self.assertEqual([s.text for s in found],[r'\(x\)',r'$$ y \\[2pt] z $$'])
    def test_unclosed_math_fails(self):
        with self.assertRaises(ConversionError):spans('Text $broken')
    def test_note_path_safety(self):
        for bad in ['../x.md','/x.md','.obsidian/x.md','_math/x.md','x#y.md','X\\Y.md','x/../y.md']:
            with self.assertRaises(ConversionError):safe_note_path(bad)
    def test_requires_human_approval(self):
        p=self.source(r'\section{A} Text.');path=self.plan(p,approved=False)
        with self.assertRaises(ConversionError):self.stage(path)
    def test_requires_complete_unique_assignments(self):
        p=self.source(r'\section{A} A. \section{B} B.');path=self.plan(p,notes=[{'path':'A.md','units':[{'id':p.units[0]['id']}]}])
        with self.assertRaises(ConversionError):self.stage(path)
    def test_stale_sources_fail(self):
        p=self.source(r'\section{A} Text.');path=self.plan(p);(self.project/'main.tex').write_text('changed')
        with self.assertRaises(ConversionError):self.stage(path)
    def test_unknown_prose_macros_and_graphics_fail(self):
        for text in [r'\section{A} \myterm{Must not vanish}',r'\section{A}\includegraphics{a.png}',r'\section{A}\newcommand{\foo}{bad}']:
            p=self.source(text)
            with self.assertRaises(ConversionError):self.stage(self.plan(p))
    def test_include_recursion_cycle_and_escape(self):
        (self.project/'a.tex').write_text(r'\section{A} Included.')
        p=self.source(r'\input{a}');self.assertIn('a.tex',p.files);self.assertEqual(p.units[0]['id'],'a.tex::section:1')
        (self.project/'a.tex').write_text(r'\input{a}')
        with self.assertRaises(ConversionError):Project(self.project)
        (self.root/'outside.tex').write_text('private')
        with self.assertRaises(ConversionError):self.source(r'\input{../outside}')
    def test_nested_include_origins(self):
        (self.project/'a.tex').write_text(r'\section{A} A.\input{b}\section{C} C.')
        (self.project/'b.tex').write_text(r'\section{B} B.')
        p=self.source(r'\input{a}\section{D} D.')
        self.assertEqual([u['source']for u in p.units],['a.tex','b.tex','a.tex','main.tex'])
    def test_math_not_expanded_and_exact_multiline_layout(self):
        p=self.source('\\section{A}\nBefore\n$$ \\L(x) $$\ncontinuing.\n\n\\[\nx &= y\\\\[2pt]\nz &= w\n\\]\n\nAfter.')
        root=self.stage(self.plan(p));r=read_json(root/'report.json');self.assertEqual(r['validation']['math'],2);self.assertEqual(r['validation']['exact_display_layouts'],2)
        text=(root/'notes/Topic.md').read_text();self.assertIn(r'$$ \L(x) $$',text);self.assertIn('$$\nx &= y\\\\[2pt]\nz &= w\n$$',text)
        with self.assertRaises(ConversionError):install(root)
    def test_bare_item_math_not_lost_and_list_membership(self):
        p=self.source('\\section{A}\nIntro\n\\begin{itemize}\n\\item$x$ one\n\\item$y$ two\n\\end{itemize}\nOutside.')
        root=self.stage(self.plan(p));r=read_json(root/'report.json');self.assertEqual(r['validation']['math'],2);self.assertEqual(r['notes'][0]['signature']['lists'],[['BulletList',2]])
        self.assertNotIn('Outside',r['notes'][0]['signature']['items'][0][-1]);self.assertIn('- $x$ one\n- $y$ two',(root/'notes/Topic.md').read_text())
    def test_math_in_heading_and_optional_statement_title(self):
        p=self.source(r'\section{A $x$}\begin{theorem}[For $y$]Text $z$.\end{theorem}')
        root=self.stage(self.plan(p));self.assertEqual(read_json(root/'report.json')['validation']['math'],3)
    def test_callout_titles_labels_and_forward_refs(self):
        p=self.source(r'\section{A}\label{sec:a} See \ref{th:main}.\begin{theorem}[Main statement]\label{th:main}Claim.\end{theorem}\begin{proof}Reason.\end{proof}')
        root=self.stage(self.plan(p));r=read_json(root/'report.json');text=(root/'notes/Topic.md').read_text()
        self.assertIn('> [!theorem] Main statement',text);self.assertIn('> [!proof]',text);self.assertEqual(r['validation']['labels'],2)
        self.assertIn('\n^'+r['labels']['th:main']['anchor'],text);self.assertNotIn('> ^',text);self.assertIn('[[Topic#^',text)
    def test_verbatim_and_inline_code_are_not_math(self):
        p=self.source('\\section{A}\n\\verb|\\(code\\)|\n\\begin{verbatim}\n$$ code $$\n- example\n\\end{verbatim}\nReal $x$.')
        root=self.stage(self.plan(p));self.assertEqual(read_json(root/'report.json')['validation']['math'],1)
    def test_explicit_list_table_repairs(self):
        p=self.source('\\section{A}\nIntro\n1. First\n2. Second\nOutside.\nSource\tTarget\nA\tB\nAfter table.')
        uid=p.units[0]['id'];repairs={uid:[{'type':'list','start':'1. First','end_before':'Outside.','style':'ordered','items':2},{'type':'tab_table','start':'Source\tTarget','end_before':'After table.','rows':1,'columns':2}]}
        root=self.stage(self.plan(p,repairs=repairs));sig=read_json(root/'report.json')['notes'][0]['signature'];self.assertEqual(sig['lists'],[['OrderedList',2]]);self.assertEqual(len(sig['tables']),1)
        self.assertIn('|',(root/'notes/Topic.md').read_text())
    def test_citations_require_explicit_merge(self):
        (self.project/'refs.bib').write_text('@article{key, title={A title}, author={Doe, Jane}, year={2020}}\n')
        p=self.source(r'\section{A} See \cite{key}.',r'\addbibresource{refs.bib}')
        with self.assertRaises(ConversionError):self.stage(self.plan(p))
        root=self.stage(self.plan(p,bibliography_merge_keys=['key']));text=(root/'notes/Topic.md').read_text();self.assertIn('@key',text)
        self.assertEqual((self.vault/'_bibliography/refs.bib').read_text(),'')
        render(root);install(root);self.assertIn('@article{key',(self.vault/'_bibliography/refs.bib').read_text())
    def test_does_not_modify_existing_notes_or_workspace(self):
        (self.vault/'Topic.md').write_text('Current user edits');(self.vault/'.obsidian').mkdir();(self.vault/'.obsidian/workspace.json').write_text('current session')
        p=self.source(r'\section{A} New.');root=self.stage(self.plan(p));render(root)
        with self.assertRaises(ConversionError):install(root)
        self.assertEqual((self.vault/'Topic.md').read_text(),'Current user edits');self.assertEqual((self.vault/'.obsidian/workspace.json').read_text(),'current session')
    def test_reviewed_existing_unit_is_reused_without_rewriting(self):
        existing=self.vault/'Entropy.md';existing.write_text('# Existing entropy\n$H(P)$\n');digest=file_hash(existing)
        p=self.source(r'\section{A} New body. \section{Entropy} $H(P)$')
        covered=[{'id':p.units[1]['id'],'path':'Entropy.md','sha256':digest,'review':'Explicitly reviewed same entropy content; preserve current note.'}]
        root=self.stage(self.plan(p,notes=[{'path':'Topic.md','units':[{'id':p.units[0]['id']}]}],covered_units=covered))
        render(root);install(root);self.assertEqual(file_hash(existing),digest);self.assertEqual(read_json(root/'report.json')['validation']['math'],0)
        self.assertEqual(file_hash(root/'before/covered/Entropy.md'),digest)
    def test_covered_units_require_review_hash_unique_coverage_and_no_labels(self):
        existing=self.vault/'Entropy.md';existing.write_text('Existing entropy.');p=self.source(r'\section{A} New. \section{Entropy} Same.')
        c={'id':p.units[1]['id'],'path':'Entropy.md','sha256':file_hash(existing),'review':'Reviewed'};notes=[{'path':'Topic.md','units':[{'id':p.units[0]['id']}]}]
        for changes in [{'review':''},{'sha256':'0'*64},{'path':'../Entropy.md'},{'id':'missing'}]:
            with self.assertRaises(ConversionError):self.stage(self.plan(p,notes=notes,covered_units=[dict(c,**changes)]))
        with self.assertRaises(ConversionError):self.stage(self.plan(p,covered_units=[c]))
        p=self.source(r'\section{A} New. \section{Entropy}\label{entropy} Same.')
        with self.assertRaises(ConversionError):self.stage(self.plan(p,notes=notes,covered_units=[c]))
    def test_changed_covered_note_blocks_install_without_restoring_it(self):
        existing=self.vault/'Entropy.md';existing.write_text('Existing entropy.');p=self.source(r'\section{A} New. \section{Entropy} Same.')
        c={'id':p.units[1]['id'],'path':'Entropy.md','sha256':file_hash(existing),'review':'Reviewed'}
        root=self.stage(self.plan(p,notes=[{'path':'Topic.md','units':[{'id':p.units[0]['id']}]}],covered_units=[c]));render(root);existing.write_text('New user edit.')
        with self.assertRaises(ConversionError):install(root)
        self.assertEqual(existing.read_text(),'New user edit.');self.assertFalse((self.vault/'Topic.md').exists())
    def test_explicit_equation_anchors_preserve_multi_display_prose_and_native_boundaries(self):
        p=self.source('\\section{A}\nIntro\n\\begin{equation}x\\label{e1}\\end{equation}\nContinues\n\\begin{equation}y\\label{e2}\\end{equation}\nEnds. See \\eqref{e1} and \\eqref{e2}.')
        with self.assertRaises(ConversionError):self.stage(self.plan(p))
        root=self.stage(self.plan(p,equation_anchors=True));r=read_json(root/'report.json');self.assertEqual(r['validation']['labels'],2)
        text=(root/'notes/Topic.md').read_text();self.assertIn('$$x$$\n^e1\n\nContinues',text);self.assertIn('$$y$$\n^e2\n\nEnds.',text)
    def asset_plan(self,body=None):
        image=self.project/'figures/a.png';image.parent.mkdir(exist_ok=True);image.write_bytes(b'\x89PNG\r\n\x1a\nfixture-bytes')
        p=self.source(body or r'\section{A}\includegraphics[width=\textwidth]{figures/a.png}');p.files['figures/a.png']=file_hash(image)
        return self.plan(p,assets=[{'source':'figures/a.png','path':'attachments/a.png'}])
    def test_explicit_asset_installs_exact_bytes_with_native_markdown(self):
        root=self.stage(self.asset_plan());text=(root/'notes/Topic.md').read_text();self.assertIn('![image](attachments/a.png)',text);self.assertNotIn('<img',text)
        render(root);result=install(root);self.assertEqual(result['installed'],1);self.assertEqual(result['assets_installed'],1)
        self.assertEqual((self.vault/'attachments/a.png').read_bytes(),(self.project/'figures/a.png').read_bytes())
    def test_existing_asset_is_not_overwritten(self):
        root=self.stage(self.asset_plan());render(root);target=self.vault/'attachments/a.png';target.parent.mkdir();target.write_bytes(b'user bytes')
        with self.assertRaises(ConversionError):install(root)
        self.assertEqual(target.read_bytes(),b'user bytes');self.assertFalse((self.vault/'Topic.md').exists())
    def test_asset_exclusive_create_race_rolls_back_only_our_note(self):
        root=self.stage(self.asset_plan());render(root);target=(self.vault/'attachments/a.png').resolve();original=Path.open
        def racing(path,mode='r',*args,**kwargs):
            if path==target and mode=='xb':target.write_bytes(b'concurrent user image')
            return original(path,mode,*args,**kwargs)
        with patch.object(Path,'open',racing):
            with self.assertRaises(FileExistsError):install(root)
        self.assertEqual(target.read_bytes(),b'concurrent user image');self.assertFalse((self.vault/'Topic.md').exists())
    def test_unused_asset_and_unreviewed_graphics_options_fail(self):
        for body in [r'\section{A} No image.',r'\section{A}\includegraphics[angle=90]{figures/a.png}']:
            with self.assertRaises(ConversionError):self.stage(self.asset_plan(body))
    def test_fractional_graphics_normalize_with_explicit_loss_record(self):
        for fraction in ['0.9','.5','0.001','1','1.000']:
            with self.subTest(fraction=fraction):
                literal=r'\includegraphics[width='+fraction+r'\textwidth]{figures/a.png}'
                root=self.stage(self.asset_plan(r'\section{A} Before. '+literal+' After.'))
                text=(root/'notes/Topic.md').read_text()
                self.assertIn('![image](attachments/a.png)',text)
                self.assertNotIn('{width',text);self.assertNotIn('<img',text)
                records=[a for a in read_json(root/'report.json')['adaptations']if a['type']=='fractional_image_to_full_column']
                self.assertEqual(len(records),1);self.assertEqual(records[0]['fraction'],fraction)
                self.assertEqual(records[0]['tex'],literal);self.assertIn('discarded',records[0]['loss'])
                self.assertIn(literal,(root/'source/main.tex').read_text())
                self.assertEqual((root/'notes/attachments/a.png').read_bytes(),(self.project/'figures/a.png').read_bytes())
    def test_mixed_graphics_widths_normalize_independently(self):
        body=r'\section{A} One. \includegraphics[width=0.9\textwidth]{figures/a.png} Two. \includegraphics{figures/a.png} Three. \includegraphics[width=.5\textwidth]{figures/a.png}'
        root=self.stage(self.asset_plan(body))
        self.assertEqual((root/'notes/Topic.md').read_text().count('![image]'),3)
        self.assertEqual(len([a for a in read_json(root/'report.json')['adaptations']if a['type']=='fractional_image_to_full_column']),2)
    def test_fractional_graphics_reject_unsupported_literal_options(self):
        for option in [r'width=0\textwidth',r'width=0.000\textwidth',r'width=-0.9\textwidth',r'width=+0.9\textwidth',r'width=1.1\textwidth',r'width=2\textwidth',r'width=90%',r'width=0.9\linewidth',r'width=\ratio\textwidth',r'width=0.9*\textwidth',r'width={0.9\textwidth}',r'width=0.9\textwidth,height=2cm',r'angle=90',r'height=2cm',r'width=1e-1\textwidth',r'width=0.9\textwidth,']:
            with self.subTest(option=option),self.assertRaises(ConversionError):
                self.stage(self.asset_plan(r'\section{A}\includegraphics['+option+']{figures/a.png}'))
    def test_fractional_graphics_still_require_mapping_and_hash(self):
        p=self.source(r'\section{A}\includegraphics[width=0.9\textwidth]{figures/a.png}')
        with self.assertRaises(ConversionError):self.stage(self.plan(p))
        path=self.asset_plan(r'\section{A}\includegraphics[width=0.9\textwidth]{figures/a.png}')
        data=read_json(path);del data['source_hashes']['figures/a.png'];write_json(path,data)
        with self.assertRaises(ConversionError):self.stage(path)
    def test_native_image_attributes_cannot_bypass_literal_validation(self):
        from latex_to_obsidian.engine import Engine
        p=self.source(r'\section{A} Text.');engine=Engine(p,{'notes':[],'assets':[{'source':'figures/a.png','path':'attachments/a.png'}]})
        for attrs in [[['width','90%']],[['width','100%']],[['height','2cm']],[['width',r'0.9\textwidth']]]:
            with self.subTest(attrs=attrs),self.assertRaises(ConversionError):
                engine.native_layout({'t':'Image','c':[['',[],attrs],[],['figures/a.png','']]})
    def test_reviewed_vspace_omission_is_exact_counted_and_reported(self):
        for dimension in ['2pt','0.5mm','1.25cm','.5em','2ex']:
            literal=r'\vspace{'+dimension+'}'
            self.assertTrue(numbering_directive(literal))
            p=self.source(r'\section{A} Before. '+literal+' After. '+literal+' End.')
            root=self.stage(self.plan(p,layout_omit=[{'tex':literal,'count':2}]))
            text=(root/'notes/Topic.md').read_text();self.assertIn('Before. After. End.',text)
            records=[a for a in read_json(root/'report.json')['adaptations']if a['type']=='explicit_numbering_layout_omission']
            self.assertEqual(records[0]['tex'],literal);self.assertEqual(records[0]['count'],2)
            self.assertIn(literal,(root/'source/main.tex').read_text())
    def test_vspace_requires_approval_exact_count_and_positive_integer(self):
        literal=r'\vspace{2pt}';p=self.source(r'\section{A} Before. '+literal+' After.')
        with self.assertRaises(ConversionError):self.stage(self.plan(p))
        for count in [0,-1,True,'1',1.0,2]:
            with self.subTest(count=count),self.assertRaises(ConversionError):
                self.stage(self.plan(p,layout_omit=[{'tex':literal,'count':count}]))
        for omissions in [None,{},[{'tex':literal}],[{'tex':literal,'count':1,'extra':True}],[{'tex':literal,'count':1}]*2]:
            with self.subTest(omissions=omissions),self.assertRaises(ConversionError):
                self.stage(self.plan(p,layout_omit=omissions))
        p=self.source(r'\section{A} No spacing.')
        with self.assertRaises(ConversionError):self.stage(self.plan(p,layout_omit=[{'tex':literal,'count':1}]))
    def test_vspace_omission_rejects_nonliteral_or_extra_content(self):
        for literal in [r'\vspace{0pt}',r'\vspace{0.0em}',r'\vspace{-1pt}',r'\vspace{+1pt}',r'\vspace{1in}',r'\vspace{1px}',r'\vspace{\baselineskip}',r'\vspace{1+2pt}',r'\vspace{{1pt}}',r'\vspace*{1pt}',r'\vspace{1pt} prose',r'\vspace{1pt}\hfill',r'\vspace{1pt}\vspace{1pt}',r'\vspace{1pt plus 2pt}']:
            with self.subTest(literal=literal):
                self.assertFalse(numbering_directive(literal))
                p=self.source(r'\section{A} Before. '+literal+' After.')
                with self.assertRaises(ConversionError):self.stage(self.plan(p,layout_omit=[{'tex':literal,'count':1}]))
    def test_vspace_in_protected_regions_does_not_satisfy_count(self):
        literal=r'\vspace{2pt}'
        p=self.source('\\section{A}\n% '+literal+'\n\\verb|'+literal+'|\n$'+literal+'$')
        with self.assertRaises(ConversionError):self.stage(self.plan(p,layout_omit=[{'tex':literal,'count':1}]))
    def test_zero_math_install_and_reinstall_refusal(self):
        p=self.source(r'\section{A} Ordinary text.');root=self.stage(self.plan(p));render(root);self.assertEqual(install(root)['installed'],1)
        with self.assertRaises(ConversionError):install(root)
    def test_tampered_stage_and_current_shared_file_fail(self):
        p=self.source(r'\section{A} Original.');root=self.stage(self.plan(p));(root/'notes/Topic.md').write_text('tampered')
        with self.assertRaises(ConversionError):validate(root)
        root=self.stage(self.plan(p));(root/'source/main.tex').write_text('Tampered source snapshot')
        with self.assertRaises(ConversionError):validate(root)
        root=self.stage(self.plan(p));(self.vault/'_math/preamble.sty').write_text('User new macros')
        with self.assertRaises(ConversionError):validate(root)
    def test_destination_symlink_escape(self):
        outside=self.root/'outside';outside.mkdir();(self.vault/'Escape').symlink_to(outside,target_is_directory=True)
        p=self.source(r'\section{A} Text.');plan=self.plan(p,notes=[{'path':'Escape/Note.md','units':[{'id':p.units[0]['id']}]}]);root=self.stage(plan);render(root)
        with self.assertRaises(ConversionError):install(root)
        self.assertFalse((outside/'Note.md').exists())
    def test_shared_definitions_do_not_override_user_macros(self):
        p=self.source(r'\section{A} $x$.')
        for name in ['L','hat','bar']:
            with self.assertRaises(ConversionError):self.stage(self.plan(p,math_definitions=[{'name':name,'body':'X'}]))
    def test_literal_companion_markdown_with_math_code_and_percent(self):
        p=self.source(r'\section{A} Main $z$.')
        original='# Draft\n100% sure \\(x\\).\n\n```tex\n\\[code\\]\n```\n\n\\[ y \\]\n\n- idk, help me llm\n'
        path=self.project/'Outline.md';path.write_text(original);p.read(path)
        notes=[{'path':'Topic.md','units':[{'id':p.units[0]['id']}]},{'path':'Original outline.md','units':[],'markdown_source':'Outline.md'}]
        root=self.stage(self.plan(p,notes=notes));text=(root/'notes/Original outline.md').read_text()
        self.assertEqual(text,original.replace(r'\(x\)','$x$').replace(r'\[ y \]','$$ y $$'))
        self.assertEqual(read_json(root/'report.json')['validation']['math'],3)
        path.write_text('User edited the source outline')
        with self.assertRaises(ConversionError):validate(root)
    def test_companion_paths_and_mixed_modes_fail(self):
        p=self.source(r'\section{A} Main.')
        (self.root/'outside.md').write_text('Private outside source')
        notes=[{'path':'Topic.md','units':[{'id':p.units[0]['id']}],'markdown_source':'../outside.md'}]
        with self.assertRaises(ConversionError):self.stage(self.plan(p,notes=notes))
        notes.append({'path':'Draft.md','units':[],'markdown_source':'../outside.md'});notes[0].pop('markdown_source')
        with self.assertRaises(ConversionError):self.stage(self.plan(p,notes=notes))
    def test_companion_html_is_not_silently_accepted(self):
        p=self.source(r'\section{A} Main.');path=self.project/'Outline.md';path.write_text('<script>bad()</script>');p.read(path)
        notes=[{'path':'Topic.md','units':[{'id':p.units[0]['id']}]},{'path':'Draft.md','units':[],'markdown_source':'Outline.md'}]
        with self.assertRaises(ConversionError):self.stage(self.plan(p,notes=notes))
    def test_math_powers_and_code_are_not_block_ids(self):
        p=self.source('\\section{A}\\label{d}\n$$\nx ^d\n$$\n\n$$\ny ^d\n$$\n\\begin{verbatim}\n^d\n\\end{verbatim}')
        root=self.stage(self.plan(p));r=read_json(root/'report.json');self.assertEqual(r['validation']['labels'],1);self.assertEqual(r['validation']['math'],2)
        self.assertIn('x ^d',(root/'notes/Topic.md').read_text())
    def test_strip_block_id_after_math_keeps_expression_and_math_carets(self):
        from latex_to_obsidian.markdown import strip_block_ids
        text='$$x$$ ^tag\n\n$$\nx ^tag\n$$\n\n```text\n^tag\n```\n'
        expected='$$x$$\n\n$$\nx ^tag\n$$\n\n```text\n^tag\n```\n'
        self.assertEqual(strip_block_ids(text,['tag']),expected)
    def test_wikilink_like_math_is_not_a_note_link(self):
        p=self.source(r'\section{A} $$\text{[[n|m]]}$$')
        root=self.stage(self.plan(p));self.assertEqual(read_json(root/'report.json')['validation']['wikilinks'],0)
    def test_declared_math_alphabet_alias_does_not_redefine_accent(self):
        p=self.source(r'\section{A} $\H^d$ and $d_\H$.',r'\renewcommand{\H}{\mathbb{H}}')
        aliases=[{'name':'H','body':r'\mathbb{H}','count':2}];root=self.stage(self.plan(p,math_alphabet_aliases=aliases))
        text=(root/'notes/Topic.md').read_text();self.assertIn(r'$\mathbb{H}^d$',text);self.assertIn(r'$d_\mathbb{H}$',text)
        self.assertFalse(read_json(root/'report.json')['shared']['_math/preamble.sty']['changed'])
        self.assertIn(r'\H^d',(root/'source/main.tex').read_text())
    def test_alphabet_alias_requires_source_definition_body_and_count(self):
        for preamble,body,count in [('',r'\mathbb{H}',1),(r'% \renewcommand{\H}{\mathbb{H}}',r'\mathbb{H}',1),(r'\renewcommand{\H}{\mathbb{R}}',r'\mathbb{H}',1),(r'\renewcommand{\H}{\mathbb{H}}',r'\mathbb{H}',2),(r'\renewcommand{\H}{\mathbb{H}}',r'\mathbb{R}',1)]:
            p=self.source(r'\section{A} $\H^d$.',preamble)
            with self.assertRaises(ConversionError):self.stage(self.plan(p,math_alphabet_aliases=[{'name':'H','body':body,'count':count}]))
    def test_alphabet_alias_does_not_expand_rowbreak_or_comments(self):
        p=self.source('\\section{A}\n$$ \\H + 1 % \\H in comment\n\\\\H $$',r'\renewcommand{\H}{\mathbb{H}}')
        root=self.stage(self.plan(p,math_alphabet_aliases=[{'name':'H','body':r'\mathbb{H}','count':1}]))
        text=(root/'notes/Topic.md').read_text();self.assertIn(r'% \H in comment',text);self.assertIn(r'\\H $$',text)
    def test_mathcal_and_symbol_aliases_together_preserve_shared_and_sources(self):
        macros='\n'.join([r'\DeclareMathOperator{\Train}{Train}',r'\newcommand{\U}{\mathcal{U}}',r'\renewcommand{\Q}{\mathcal{Q}}',r'\renewcommand{\O}{\mathcal{O}}',r'\renewcommand{\setminus}{\smallsetminus}'])
        (self.project/'macros.tex').write_text(macros)
        shared=self.vault/'_math/preamble.sty';shared.write_text(shared.read_text()+r'\def\Q{\mathbb{Q}}'+'\n');before=shared.read_bytes()
        p=self.source(r'\section{A} $\U \setminus \Q$ and $\O$.',r'\input{macros}')
        original=(self.project/'main.tex').read_bytes()
        root=self.stage(self.plan(p,math_alphabet_aliases=[{'name':n,'body':'\\mathcal{'+n+'}','count':1}for n in 'UQO'],math_symbol_aliases=[{'name':'setminus','body':r'\smallsetminus','count':1}]))
        text=(root/'notes/Topic.md').read_text();self.assertIn(r'$\mathcal{U} \smallsetminus \mathcal{Q}$',text);self.assertIn(r'$\mathcal{O}$',text)
        r=read_json(root/'report.json');self.assertEqual(r['tool_version'],'0.1.6')
        expansions=[a for a in r['adaptations']if a['type'].startswith('source_math_')]
        self.assertEqual(len(expansions),4);symbol=[a for a in expansions if a['type']=='source_math_symbol_expansion']
        self.assertEqual(symbol,[{'type':'source_math_symbol_expansion','unit':p.units[0]['id'],'math_id':0,'source_macro':r'\setminus','body':r'\smallsetminus','count':1}])
        self.assertEqual(r['math'][0]['original'],r'$\U \setminus \Q$')
        self.assertFalse(r['shared']['_math/preamble.sty']['changed'])
        self.assertEqual((root/'candidate/_math/preamble.sty').read_bytes(),before);self.assertEqual(shared.read_bytes(),before)
        self.assertEqual((root/'source/macros.tex').read_text(),macros);self.assertEqual((root/'source/main.tex').read_bytes(),original)
        self.assertEqual((self.project/'main.tex').read_bytes(),original);self.assertEqual((self.project/'macros.tex').read_text(),macros)

    def test_math_alphabet_alias_accepts_exact_own_ascii_letter_bodies(self):
        from latex_to_obsidian.engine import Engine
        for name in 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz':
            for alphabet in ('mathbb','mathcal'):
                with self.subTest(name=name,alphabet=alphabet):
                    body='\\'+alphabet+'{'+name+'}'
                    p=self.source(r'\section{A} Text.','\\newcommand{\\'+name+'}{'+body+'}')
                    e=Engine(p,{'notes':[],'math_alphabet_aliases':[{'name':name,'body':body,'count':1}]})
                    e.protect('$\\'+name+'$','test')
                    self.assertEqual(e.maths[0]['raw'],'$'+body+'$');self.assertEqual(e.alias_counts,[1])
                    self.assertEqual(e.adaptations[-1]['type'],'source_math_alphabet_expansion')

    def test_math_alias_exact_bounded_schemas(self):
        from latex_to_obsidian.engine import Engine
        p=self.source(r'\section{A} Text.')
        cases={
            'math_alphabet_aliases':[
                {'name':n,'body':b,'count':1}for n,b in [('QQ',r'\mathcal{QQ}'),('é',r'\mathcal{é}'),('Q',r'\mathcal{U}'),('Q',r'\mathbf{Q}'),('Q',r'\mathcal Q'),('Q',r'\mathcal{Q} '),('setminus',r'\smallsetminus'),('Q',None)]],
            'math_symbol_aliases':[
                {'name':n,'body':b,'count':1}for n,b in [('minus',r'\smallsetminus'),('setminus',r'\setminus'),('setminus',r'\smallsetminus{}'),('setminus',r'\smallsetminus '),('setminus',r'\foo'),('Q',r'\mathcal{Q}'),('setminus',None)]]}
        for field,invalid in cases.items():
            base={'name':'Q','body':r'\mathcal{Q}','count':1}if field=='math_alphabet_aliases'else{'name':'setminus','body':r'\smallsetminus','count':1}
            invalid += [dict(base,count=c)for c in (None,True,False,0,-1,1.0,'1')]
            invalid += [dict(base,args=0),{k:v for k,v in base.items()if k!='count'},None,'Q']
            for alias in invalid:
                with self.subTest(field=field,alias=alias):
                    with self.assertRaises(ConversionError)as error:Engine(p,{'notes':[],field:[alias]})
                    self.assertNotIn('source declaration',str(error.exception))
            for value in (None,{},'Q'):
                with self.subTest(field=field,value=value),self.assertRaises(ConversionError):Engine(p,{'notes':[],field:value})

    def test_math_alias_source_proof_absence_mismatch_duplicates_and_exclusions(self):
        from latex_to_obsidian.engine import Engine
        for field,name,body in [('math_alphabet_aliases','Q',r'\mathcal{Q}'),('math_symbol_aliases','setminus',r'\smallsetminus')]:
            declaration='\\renewcommand{\\'+name+'}{'+body+'}'
            invalid=['','% '+declaration,'\\'+declaration,'$'+declaration+'$',r'\verb|'+declaration+'|', '\\begin{verbatim}\n'+declaration+'\n\\end{verbatim}',declaration.replace(body,r'\other'),declaration+'\n'+declaration,declaration+'\n'+declaration.replace(body,r'\other')]
            for preamble in invalid:
                with self.subTest(field=field,preamble=preamble):
                    p=self.source(r'\section{A} Text.',preamble)
                    with self.assertRaisesRegex(ConversionError,'exactly one active source declaration'):Engine(p,{'notes':[],field:[{'name':name,'body':body,'count':1}]})
            # Excluded declarations must not become duplicate active definitions.
            p=self.source(r'\section{A} Text.',declaration+'\n% '+declaration+'\n\\'+declaration+'\n$'+declaration+'$\n\\verb|'+declaration+'|')
            Engine(p,{'notes':[],field:[{'name':name,'body':body,'count':1}]})
            with self.assertRaisesRegex(ConversionError,'Duplicate math'):Engine(p,{'notes':[],field:[{'name':name,'body':body,'count':1}]*2})

    def test_math_alias_occurrence_count_guards(self):
        for field,name,body in [('math_alphabet_aliases','Q',r'\mathcal{Q}'),('math_symbol_aliases','setminus',r'\smallsetminus')]:
            for text,count in [('No math.',1),('$\\'+name+'$',2),('$\\'+name+' + \\'+name+'$',1)]:
                with self.subTest(field=field,text=text,count=count):
                    p=self.source(r'\section{A} '+text,'\\newcommand{\\'+name+'}{'+body+'}')
                    with self.assertRaisesRegex(ConversionError,'occurrence count changed'):self.stage(self.plan(p,**{field:[{'name':name,'body':body,'count':count}]}))

    def test_math_alias_boundaries_and_nonmath_untouched(self):
        from latex_to_obsidian.engine import Engine
        for field,name,body in [('math_alphabet_aliases','Q',r'\mathcal{Q}'),('math_symbol_aliases','setminus',r'\smallsetminus')]:
            command='\\'+name;p=self.source(r'\section{A} Text.','\\providecommand{'+command+'}{'+body+'}')
            for markdown in (False,True):
                with self.subTest(field=field,markdown=markdown):
                    e=Engine(p,{'notes':[],field:[{'name':name,'body':body,'count':3}]})
                    code=('`$'+command+'$`\n```text\n$'+command+'$\n```\n')if markdown else('\\verb|$'+command+'$|\n\\begin{verbatim}\n$'+command+'$\n\\end{verbatim}\n')
                    outside='Prose '+command+'.\n'+code
                    raw='$$ '+command+' + '+command+'Other + \\'+command+' + \\\\'+command+' % '+command+' comment\n'+command+' $$'
                    protected=e.protect(outside+raw,'test',markdown=markdown)
                    self.assertEqual(protected,outside+'LTOBMATH0TOKEN');self.assertEqual(e.alias_counts,[3])
                    expanded=e.maths[0]['raw'];self.assertIn(command+'Other',expanded);self.assertIn('\\'+command,expanded);self.assertIn('% '+command+' comment',expanded)
                    self.assertIn('\\\\'+body,expanded);self.assertEqual(e.maths[0]['original'],raw)
                    self.assertEqual(e.adaptations[-1]['count'],3)

    def test_source_math_aliases_are_never_inferred(self):
        p=self.source(r'\section{A} $\Q \setminus \O$.',r'\renewcommand{\Q}{\mathcal{Q}}\renewcommand{\O}{\mathcal{O}}\renewcommand{\setminus}{\smallsetminus}')
        root=self.stage(self.plan(p));self.assertIn(r'$\Q \setminus \O$',(root/'notes/Topic.md').read_text())
        self.assertFalse(any(a['type'].startswith('source_math_')for a in read_json(root/'report.json')['adaptations']))
    def test_centered_table_is_native_not_an_html_block(self):
        p=self.source(r'\section{A}\begin{center}\begin{tabular}{ll}Header & Value\\\hline A & $x$\end{tabular}\end{center}')
        root=self.stage(self.plan(p));text=(root/'notes/Topic.md').read_text()
        self.assertNotIn('<div',text);self.assertRegex(text,r'\|\s*Header\s*\|\s*Value\s*\|');self.assertRegex(text,r'\|\s*A\s*\|\s*\$x\$\s*\|')
    def test_bibliography_layout_wrapper_never_deletes_prose(self):
        layout=r'\begingroup \emergencystretch=2em \printbibliography[heading=bibintoc] \endgroup'
        self.assertEqual(remove_layout(layout),'')
        self.assertIn('Important science',remove_layout(layout.replace(' \\printbibliography',' Important science \\printbibliography')))
    def test_abstract_callout_and_bibliography_only_layout(self):
        p=self.source(r'\begin{abstract}Working draft.\end{abstract}\section{A} Main.\begingroup\emergencystretch=2em\printbibliography[heading=bibintoc]\endgroup')
        root=self.stage(self.plan(p,environments={'abstract':{'callout':'abstract'}}))
        self.assertIn('> [!abstract]',(root/'notes/Topic.md').read_text());self.assertIn('Working draft.',(root/'notes/Topic.md').read_text())
    def test_note_creation_race_preserves_concurrent_user_file(self):
        p=self.source(r'\section{A} First.\section{B} Second.')
        plan=self.plan(p,notes=[{'path':name,'units':[{'id':u['id']}]}for name,u in zip(['NewA.md','NewB.md'],p.units)])
        root=self.stage(plan);render(root);original=Path.open
        def raced(path,mode='r',*args,**kwargs):
            if path.resolve()==(self.vault/'NewB.md').resolve()and mode=='x':
                with original(path,'w')as f:f.write('Concurrent user content')
                raise FileExistsError(str(path))
            return original(path,mode,*args,**kwargs)
        with patch.object(Path,'open',raced):
            with self.assertRaises(FileExistsError):install(root)
        self.assertFalse((self.vault/'NewA.md').exists());self.assertEqual((self.vault/'NewB.md').read_text(),'Concurrent user content')
    def test_shared_append_race_does_not_overwrite_user_change(self):
        (self.project/'refs.bib').write_text('@article{key,title={Title},year={2020}}')
        p=self.source(r'\section{A} See \cite{key}.',r'\addbibresource{refs.bib}')
        root=self.stage(self.plan(p,bibliography_merge_keys=['key']));render(root);original=os.open;target=self.vault/'_bibliography/refs.bib'
        def raced(path,*args,**kwargs):
            if Path(path).resolve()==target.resolve():target.write_text('% Concurrent user edit\n')
            return original(path,*args,**kwargs)
        with patch('os.open',raced):
            with self.assertRaises(ConversionError):install(root)
        self.assertEqual(target.read_text(),'% Concurrent user edit\n');self.assertFalse((self.vault/'Topic.md').exists())
    def test_partial_append_failure_never_truncates_shared_data(self):
        (self.project/'refs.bib').write_text('@article{key,title={Title},year={2020}}')
        p=self.source(r'\section{A} $\NewNotation$ and \cite{key}.',r'\addbibresource{refs.bib}')
        root=self.stage(self.plan(p,bibliography_merge_keys=['key'],math_definitions=[{'name':'NewNotation','body':'X'}]));before=(self.vault/'_math/preamble.sty').read_bytes()
        # Mock only the renderer report in this installer fault-injection test;
        # the independent real-browser regression tests the actual math gate.
        script=root/'mock-render.cjs';script.write_text('// installer unit test only')
        r=read_json(root/'report.json');r['renderer']={'status':'passed','script':str(script),'script_sha256':file_hash(script)};write_json(root/'report.json',r)
        original=os.fdopen;calls=[]
        class FailingAppend:
            def __init__(self,handle):self.handle=handle
            def __getattr__(self,key):return getattr(self.handle,key)
            def write(self,data):raise OSError('Injected second shared-append failure')
        def opened(fd,*args,**kwargs):
            handle=original(fd,*args,**kwargs);calls.append(fd)
            return FailingAppend(handle)if len(calls)==2 else handle
        with patch('os.fdopen',opened):
            with self.assertRaises(OSError):install(root)
        actual=(self.vault/'_math/preamble.sty').read_bytes();self.assertTrue(actual.startswith(before));self.assertIn(b'NewNotation',actual)
        self.assertEqual((self.vault/'_bibliography/refs.bib').read_text(),'');self.assertFalse((self.vault/'Topic.md').exists());self.assertTrue((root/'INSTALL-FAILED.json').is_file())
    def test_numbering_omission_cannot_delete_trailing_prose(self):
        self.assertTrue(numbering_directive(r'\setcounter{section}{0}'))
        self.assertTrue(numbering_directive(r'\let\mainsectionnumbering\thesection'))
        for value in [r'\setcounter{section}{0} Delete this paragraph.',r'\let\x\thesection Science.',r'\renewcommand{\theResearch}{Erase}',r'\pagenumbering{arabic} Important.']:
            self.assertFalse(numbering_directive(value))
    def test_exact_inline_math_percent_and_math_footnotes(self):
        p=self.source(r'\section{A} 100\% certain: $a   + b$. A note\footnote{Footnote $x$.} then $y$.')
        root=self.stage(self.plan(p));r=read_json(root/'report.json');self.assertEqual(r['validation']['math'],3)
        self.assertEqual(r['notes'][0]['physical_math_ids'],[0,2,1]);self.assertIn('$a   + b$',(root/'notes/Topic.md').read_text())
    def test_actual_item_paragraph_boundaries(self):
        p=self.source('\\section{A}\n\\begin{itemize}\n\\item First paragraph.\n\nSecond paragraph.\n\\item Other item.\n\\end{itemize}\nOutside.')
        root=self.stage(self.plan(p));s=read_json(root/'report.json')['notes'][0]['signature']
        self.assertIn('Secondparagraph.',s['paragraphs']);self.assertIn('Outside.',s['paragraphs'])
    def test_unknown_plan_fields_fail(self):
        p=self.source(r'\section{A} Text.')
        with self.assertRaises(ConversionError):self.stage(self.plan(p,automatic_splitting=True))
    def test_unneeded_definitions_fail(self):
        p=self.source(r'\section{A} $x$.')
        with self.assertRaises(ConversionError):self.stage(self.plan(p,math_definitions=[{'name':'UnusedNotation','body':'X'}]))
    def test_needed_definition_is_only_staged(self):
        p=self.source(r'\section{A} $\NewNotation$.');before=(self.vault/'_math/preamble.sty').read_bytes()
        root=self.stage(self.plan(p,math_definitions=[{'name':'NewNotation','body':r'\mathcal{X}'}]))
        self.assertEqual((self.vault/'_math/preamble.sty').read_bytes(),before)
        self.assertTrue((root/'candidate/_math/preamble.sty').read_bytes().startswith(before))
    def test_duplicate_native_title_is_flagged(self):
        p=self.source(r'\section{Topic} Text.')
        with self.assertRaises(ConversionError):self.stage(self.plan(p))
        root=self.stage(self.plan(p,notes=[{'path':'Topic.md','units':[{'id':p.units[0]['id'],'keep_heading':False}]}]))
        self.assertNotIn('# Topic',(root/'notes/Topic.md').read_text())
    def test_same_name_alias_prefixes_do_not_corrupt_id_stripping(self):
        p=self.source(r'\section{A}\label{sp}\label{sp-long} First. Second paragraph.\par Last paragraph.')
        root=self.stage(self.plan(p));self.assertEqual(read_json(root/'report.json')['validation']['labels'],2)

if __name__=='__main__':unittest.main(verbosity=2)
