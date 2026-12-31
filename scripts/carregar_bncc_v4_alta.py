#!/usr/bin/env python3
"""Loader BNCC v4 alta: valida fonte e gera SQL. Nao executa nada.
Uso: carregar_bncc_v4_alta.py classificacao-consolidada-ef-em-v4.csv > carga.sql
Gate: SHA-256 exato, 4558 linhas, alta=500/media=3490/baixa=568.
Grava SOMENTE alta em colunas bncc_v4_*; media/baixa ficam NULL."""
import csv, hashlib, sys
ESPERADO = "dfccb3348a251de321d94b56ccb40a5622e907fde84d323b7c1ca72d21574988"
path = sys.argv[1]
h = hashlib.sha256(open(path, "rb").read()).hexdigest()
assert h == ESPERADO, f"SHA divergente: {h}"
rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
from collections import Counter
c = Counter(r["confianca_final"].strip().lower() for r in rows)
assert len(rows) == 4558 and c == {"alta": 500, "média": 3490, "baixa": 568}, (len(rows), c)
alta = [r for r in rows if r["confianca_final"].strip().lower() == "alta"]
assert all(r["codigo_bncc_final"].strip() for r in alta), "alta sem codigo"
assert len({r["chave"] for r in alta}) == 500, "chave duplicada na alta"
def q(s): return "'" + (s or "").replace("'", "''") + "'"
print("begin;")
print("update public.questoes set bncc_v4_codigo=null,bncc_v4_assunto=null,bncc_v4_confianca=null,bncc_v4_justificativa=null where bncc_v4_codigo is not null;")
for r in alta:
    print(f"update public.questoes set bncc_v4_codigo={q(r['codigo_bncc_final'].strip())},"
          f"bncc_v4_assunto={q(r.get('assunto_novo',''))},bncc_v4_confianca='alta',"
          f"bncc_v4_justificativa={q(r.get('justificativa_final',''))} "
          f"where chave_estavel={q(r['chave'])};")
print("do $$ declare n int; begin select count(*) into n from public.questoes where bncc_v4_confianca='alta';"
      " if n<>500 then raise exception 'alta=% esperado 500',n; end if; end $$;")
print("commit;")
print(f"-- OK dry-run: 500 alta, media/baixa fora", file=sys.stderr)
