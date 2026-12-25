import csv, subprocess, sys, tempfile, pathlib
root=pathlib.Path(__file__).parent
base=dict(instituto='IFRN',ano='2026',numero_na_prova='1',disciplina='Português',assunto='Interpretação',assunto_familia='Interpretação',enunciado='Texto?',texto_apoio='',opcoes='A) a | B) b | C) c | D) d',correta='D',anulada='nao',fonte_oficial='oficial',arquivo_visual='',pagina_pdf='1',disciplina_v1='Língua Portuguesa',assunto_v1='Interpretação e inferência',bncc_codigos='EF89LP04',bncc_confianca='alta',bncc_sem_correspondencia_direta='nao',bncc_o_que_prova_cobra='Inferir sentido',bncc_descricao_oficial_curta='Inferir efeitos',tipo_questao='objetiva')
def run(rows):
 with tempfile.TemporaryDirectory() as d:
  p=pathlib.Path(d)/'q.csv'; sql=pathlib.Path(d)/'q.sql'
  with p.open('w',newline='') as f:
   w=csv.DictWriter(f,fieldnames=base.keys());w.writeheader();w.writerows(rows)
  r=subprocess.run([sys.executable,str(root/'importar_questoes.py'),str(p),'--gerar-sql',str(sql)],text=True,capture_output=True)
  return r, sql.read_text() if sql.exists() else ''
r,sql=run([base,{**base,'ano':'2015-VC','numero_na_prova':'2','disciplina':'Matemática','disciplina_v1':'Matemática','assunto_v1':'Porcentagem e juros','correta':'A','anulada':'sim'}])
assert r.returncode==0,r.stdout+r.stderr
assert 'IFRN-2026-Q01' in sql and 'IFRN-2015-VC-Q02' in sql and 'EF89LP04' in sql
for bad in [{**base,'opcoes':base['opcoes']+' | E) e'},{**base,'correta':'E'},{**base,'disciplina':'História'},{**base,'tipo_questao':'producao_textual'}]:
 # tipo column not in base header for last: importer defaults objetiva; skip via direct check below
 r,_=run([bad]); assert r.returncode!=0,bad
print('IFRN importer regression OK')
