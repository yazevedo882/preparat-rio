#!/usr/bin/env python3
"""Importador dry-run/rerunnable das questões extraídas para o Questões IF.

Padrão: NÃO escreve em banco nenhum. Valida o CSV, imprime relatório e,
com --gerar-sql, escreve um arquivo .sql revisável para colar no
Supabase > SQL Editor DEPOIS da migration 06. Rodar o SQL gerado duas
vezes não duplica: upsert por chave_estavel (questões) e por
(instituto, prova_codigo, tipo='original') (simulados).

Uso:
  python3 importar_questoes.py ../ifba-ifpe-extracao-lote-visual.csv
  python3 importar_questoes.py ../ifba-ifpe-extracao-lote-visual.csv \
      --gerar-sql importacao-gerada.sql

Decisões explícitas (nada silencioso):
  - ano '2027.1' (IFPE) vira ano=2027, prova_codigo='2027.1', periodo='1'.
  - chave_estavel = INSTITUTO-PROVA_CODIGO-QNN (ex.: IFPE-2027.1-Q01).
  - opcoes 'A) x | B) y' vira jsonb ["x","y"] (app já mostra a letra).
  - assunto = assunto_familia (filtro treinável); assunto_original = assunto.
  - texto_apoio original é embutido no enunciado por padrão, porque a
    listagem atual do app não renderiza a coluna texto_apoio; a coluna
    também é gravada. Use --texto-apoio coluna só depois que a UI
    renderizar texto_apoio.
  - descrição textual de charge/gráfico/imagem/tabela etc. (texto_apoio
    começando por rótulo descritivo e com recorte visual) vai para
    descricao_visual e NÃO é embutida: na UI ela fica oculta atrás do
    botão discreto “Ver descrição”, com a imagem como elemento principal
    e opção de ampliar. Texto de apoio original continua visível.
  - anulada sem gabarito entra com correta=NULL (migration 06), anulada=true e
    DENTRO do simulado, na posição original, com pontua=false: aparece
    identificada como “Questão anulada”, sem contar erro, nota ou
    estatística por assunto.
  - arquivo_visual é caminho local de recorte, NÃO é URL: imagem_url fica
    null até subir os recortes para o Storage e mapear as URLs.
  - disciplinas são normalizadas só pelo mapa abaixo, impresso no relatório.
"""

import argparse
import csv
import json
import re
import sys
from collections import Counter, defaultdict

MAPA_DISCIPLINA = {
    "Português": "Língua Portuguesa",
    "Língua Portuguesa/Linguagens": "Língua Portuguesa",
    "Conhecimentos Gerais — Ciências da Natureza": "Ciências da Natureza",
    "Conhecimentos Gerais — História": "História",
    "Conhecimentos Gerais — Geografia": "Geografia",
}
LETRAS = "ABCDE"
# Rótulos com que a extração descreve o elemento visual em texto_apoio.
# Só esses viram descricao_visual oculta; texto de apoio original da prova
# (reportagem, poema, trecho etc.) continua visível como texto_apoio.
DESCRICAO_VISUAL_RE = re.compile(
    r"^(charge|figura|gr[aá]fico|tabela|quadro|imagem|imagens|tirinha|tira|"
    r"mapa|mapa-m[uú]ndi|esquema|infogr[aá]fico|fotografia|foto|climograma|"
    r"desenho|ilustra[cç][aã]o)\b",
    re.I,
)


def sql_texto(valor):
    if valor is None or valor == "":
        return "null"
    return "'" + str(valor).replace("'", "''") + "'"


def parse_opcoes(bruto):
    partes = [p.strip() for p in bruto.split(" | ")]
    opcoes = []
    for i, parte in enumerate(partes):
        m = re.match(r"^([A-Ea-e])\)\s*(.*)$", parte, re.S)
        if not m or m.group(1).upper() != LETRAS[i]:
            return None, f"opção {i + 1} fora do padrão 'X) texto': {parte[:60]!r}"
        opcoes.append(m.group(2).strip())
    if len(opcoes) not in (4, 5):
        return None, f"{len(opcoes)} opções (esperado 4 ou 5)"
    return opcoes, None


def normalizar(linha, texto_apoio_modo):
    instituto = linha["instituto"].strip().upper()
    ano_bruto = linha["ano"].strip()
    # Variantes oficiais preservam código na chave: 2015-VC, 2016-CANG.
    # Também aceita prova_codigo explícito no manifesto do auditor.
    prova_codigo = (linha.get("prova_codigo") or "").strip().upper() or ano_bruto.upper()
    m = re.match(r"^(\d{4})(?:\.(\d)|-([A-Z]+))?$", prova_codigo)
    if not m:
        return None, f"ano/prova_codigo inválido: {prova_codigo!r}"
    ano, periodo = int(m.group(1)), m.group(2)
    numero = int(linha["numero_na_prova"])
    anulada = linha["anulada"].strip().lower() in ("sim", "true", "1")
    correta = linha["correta"].strip().upper()
    opcoes, erro = parse_opcoes(linha["opcoes"])
    if erro:
        return None, erro
    if anulada:
        correta = correta or None
    elif correta not in LETRAS[: len(opcoes)]:
        return None, f"correta {correta!r} incompatível com {len(opcoes)} opções"
    enunciado = linha["enunciado"].strip()
    texto_apoio = (linha.get("texto_apoio") or "").strip()
    arquivo_visual = (linha.get("arquivo_visual") or "").strip() or None
    descricao_visual = None
    if arquivo_visual and texto_apoio and DESCRICAO_VISUAL_RE.match(texto_apoio):
        # Descrição do elemento visual: preservada, mas oculta na UI atrás
        # de “Ver descrição”; nunca embutida no enunciado.
        descricao_visual = texto_apoio
        texto_apoio = ""
    if texto_apoio and texto_apoio_modo == "embutir":
        enunciado = texto_apoio + "\n\n" + enunciado
    disciplina = MAPA_DISCIPLINA.get(linha["disciplina"].strip(), linha["disciplina"].strip())
    tipo_questao = (linha.get("tipo_questao") or linha.get("tipo") or "objetiva").strip().lower()
    if tipo_questao not in ("objetiva", "multipla_escolha", "múltipla escolha"):
        return None, f"tipo fora do banco objetivo: {tipo_questao!r} (produção textual não entra)"
    if instituto == "IFRN":
        if disciplina not in ("Língua Portuguesa", "Matemática"):
            return None, f"IFRN é LP+Matemática; disciplina incompatível: {disciplina!r}"
        if len(opcoes) != 4:
            return None, f"IFRN exige 4 alternativas A-D; vieram {len(opcoes)}"
    assunto = (linha.get("assunto_familia") or "").strip() or linha["assunto"].strip()
    if not instituto or not disciplina or not assunto or not enunciado:
        return None, "instituto/disciplina/assunto/enunciado obrigatório vazio"
    return {
        "chave_estavel": f"{instituto}-{prova_codigo}-Q{numero:02d}",
        "instituto": instituto,
        "ano": ano,
        "prova_codigo": prova_codigo,
        "periodo": periodo,
        "numero_na_prova": numero,
        "disciplina": disciplina,
        "disciplina_original": disciplina,
        "assunto": assunto,
        "assunto_original": linha["assunto"].strip(),
        "assunto_familia": (linha.get("assunto_familia") or "").strip() or None,
        "enunciado": enunciado,
        "texto_apoio": texto_apoio or None,
        "descricao_visual": descricao_visual,
        "opcoes": opcoes,
        "correta": correta,
        "anulada": anulada,
        "fonte_oficial": (linha.get("fonte_oficial") or "").strip() or None,
        "arquivo_visual": arquivo_visual,
        "pagina_pdf": int(linha["pagina_pdf"]) if (linha.get("pagina_pdf") or "").strip().isdigit() else None,
        "disciplina_v1": (linha.get("disciplina_v1") or "").strip() or disciplina,
        "assunto_v1": (linha.get("assunto_v1") or "").strip() or None,
        "bncc_codigos": (linha.get("bncc_codigos") or "").strip() or None,
        "bncc_confianca": (linha.get("bncc_confianca") or "").strip() or None,
        "bncc_sem_correspondencia_direta": (linha.get("bncc_sem_correspondencia_direta") or "").strip().lower() in ("sim", "true", "1"),
        "bncc_o_que_prova_cobra": (linha.get("bncc_o_que_prova_cobra") or "").strip() or None,
        "bncc_descricao_oficial_curta": (linha.get("bncc_descricao_oficial_curta") or "").strip() or None,
    }, None


def gerar_sql(questoes, sequencias=None):
    linhas = [
        "-- Gerado por importar_questoes.py. Revisar antes de rodar.",
        "-- Pré-requisito: migration 06 aplicada. Rerunnable (upsert).",
        "begin;",
        "do $$ begin",
        "  if to_regclass('public.simulados') is null then",
        "    raise exception 'Rode a migration 06 antes da importação.';",
        "  end if;",
        "  if exists (select 1 from information_schema.columns where table_schema='public'",
        "    and table_name='questoes' and column_name='correta' and is_nullable='NO') then",
        "    raise exception 'questoes.correta ainda é NOT NULL: rode a migration 06 reconciliada.';",
        "  end if;",
        "end $$;",
    ]
    for q in questoes:
        linhas.append(
            "insert into public.questoes (chave_estavel, instituto, ano, prova_codigo,"
            " periodo, numero_na_prova, disciplina, assunto, assunto_original,"
            " assunto_familia, enunciado, texto_apoio, descricao_visual, opcoes,"
            " correta, anulada, fonte_oficial, arquivo_visual, pagina_pdf,"
            " disciplina_v1, assunto_v1, bncc_codigos, bncc_confianca,"
            " bncc_sem_correspondencia_direta, bncc_o_que_prova_cobra,"
            " bncc_descricao_oficial_curta) values ("
            + ", ".join([
                sql_texto(q["chave_estavel"]), sql_texto(q["instituto"]), str(q["ano"]),
                sql_texto(q["prova_codigo"]), sql_texto(q["periodo"]),
                str(q["numero_na_prova"]), sql_texto(q["disciplina"]),
                sql_texto(q["assunto"]), sql_texto(q["assunto_original"]),
                sql_texto(q["assunto_familia"]), sql_texto(q["enunciado"]),
                sql_texto(q["texto_apoio"]), sql_texto(q["descricao_visual"]),
                sql_texto(json.dumps(q["opcoes"], ensure_ascii=False)) + "::jsonb",
                sql_texto(q["correta"]), "true" if q["anulada"] else "false",
                sql_texto(q["fonte_oficial"]), sql_texto(q["arquivo_visual"]),
                str(q["pagina_pdf"]) if q["pagina_pdf"] else "null",
                sql_texto(q["disciplina_v1"]), sql_texto(q["assunto_v1"]),
                sql_texto(q["bncc_codigos"]), sql_texto(q["bncc_confianca"]),
                "true" if q["bncc_sem_correspondencia_direta"] else "false",
                sql_texto(q["bncc_o_que_prova_cobra"]),
                sql_texto(q["bncc_descricao_oficial_curta"]),
            ])
            + ") on conflict (chave_estavel) where chave_estavel is not null do update set"
              " disciplina = excluded.disciplina, assunto = excluded.assunto,"
              " assunto_original = excluded.assunto_original,"
              " assunto_familia = excluded.assunto_familia,"
              " enunciado = excluded.enunciado, texto_apoio = excluded.texto_apoio,"
              " descricao_visual = excluded.descricao_visual,"
              " opcoes = excluded.opcoes, correta = excluded.correta,"
              " anulada = excluded.anulada, fonte_oficial = excluded.fonte_oficial,"
              " arquivo_visual = excluded.arquivo_visual,"
              " pagina_pdf = excluded.pagina_pdf,"
              " disciplina_v1 = excluded.disciplina_v1, assunto_v1 = excluded.assunto_v1,"
              " bncc_codigos = excluded.bncc_codigos, bncc_confianca = excluded.bncc_confianca,"
              " bncc_sem_correspondencia_direta = excluded.bncc_sem_correspondencia_direta,"
              " bncc_o_que_prova_cobra = excluded.bncc_o_que_prova_cobra,"
              " bncc_descricao_oficial_curta = excluded.bncc_descricao_oficial_curta;"
        )
    if sequencias:
        # Sequência pedagógica: diagnóstico/treino/reteste e slots aguardando
        # prova. Questão continua única no banco; simulado só referencia.
        for sim in sequencias:
            linhas.append(
                "insert into public.simulados (codigo_estavel, instituto, prova_codigo,"
                " ano, titulo, semana, formato, tempo_minutos, tipo, status) values ("
                + ", ".join([
                    sql_texto(sim["codigo"]), sql_texto(sim["instituto"]),
                    sql_texto(sim["prova_codigo"]), str(sim["ano"]),
                    sql_texto(sim["titulo"]), str(sim["semana"]),
                    sql_texto(sim["formato"]), str(sim["tempo_minutos"] or "null"),
                    sql_texto(sim["tipo"]), sql_texto(sim["status"]),
                ])
                + ") on conflict (codigo_estavel) where codigo_estavel is not null do update set"
                  " instituto = excluded.instituto, prova_codigo = excluded.prova_codigo,"
                  " ano = excluded.ano, titulo = excluded.titulo, semana = excluded.semana,"
                  " formato = excluded.formato, tempo_minutos = excluded.tempo_minutos,"
                  " tipo = excluded.tipo;"
                " -- status não é rebaixado em rerun: publicação é ato da professora."
            )
        for sim in sequencias:
            if sim["reteste_de"]:
                linhas.append(
                    "update public.simulados s set simulado_origem_id = o.id"
                    " from public.simulados o"
                    f" where s.codigo_estavel = {sql_texto(sim['codigo'])}"
                    f" and o.codigo_estavel = {sql_texto(sim['reteste_de'])};"
                )
            for item in sim["itens"]:
                linhas.append(
                    "insert into public.simulado_questoes (simulado_id, questao_id, numero, pontua)"
                    " select s.id, q.id, " + str(item["numero"]) + ", "
                    + ("true" if item["pontua"] else "false") +
                    " from public.simulados s join public.questoes q"
                    f" on q.chave_estavel = {sql_texto(item['chave'])}"
                    f" where s.codigo_estavel = {sql_texto(sim['codigo'])}"
                    " on conflict (simulado_id, numero) do update set"
                    " questao_id = excluded.questao_id, pontua = excluded.pontua;"
                )
    else:
        provas = sorted({(q["instituto"], q["prova_codigo"], q["ano"]) for q in questoes})
        for instituto, prova_codigo, ano in provas:
            titulo = f"{instituto} {prova_codigo}"
            codigo = f"{instituto}-{prova_codigo}"
            linhas.append(
                "insert into public.simulados (codigo_estavel, instituto, prova_codigo, ano, titulo, tipo, status)"
                f" values ({sql_texto(codigo)}, {sql_texto(instituto)}, {sql_texto(prova_codigo)}, {ano},"
                f" {sql_texto(titulo)}, 'original', 'rascunho')"
                " on conflict (codigo_estavel) where codigo_estavel is not null do nothing;"
            )
        for q in questoes:
            linhas.append(
                "insert into public.simulado_questoes (simulado_id, questao_id, numero, pontua)"
                " select s.id, q.id, " + str(q["numero_na_prova"]) + ", "
                + ("false" if q["anulada"] else "true") +
                " from public.simulados s join public.questoes q"
                f" on q.chave_estavel = {sql_texto(q['chave_estavel'])}"
                f" where s.codigo_estavel = {sql_texto(q['instituto'] + '-' + q['prova_codigo'])}"
                " on conflict (simulado_id, numero) do update set"
                " questao_id = excluded.questao_id, pontua = excluded.pontua;"
            )
    linhas.append("commit;")
    linhas.append("-- Simulados nascem 'rascunho': publicar e liberar é ato da professora.")
    return "\n".join(linhas) + "\n"



def carregar_sequencias(caminhos, chaves_validas):
    sequencias = {}
    erros = []
    for caminho in caminhos or []:
        with open(caminho, encoding="utf-8-sig", newline="") as f:
            for linha in csv.DictReader(f):
                codigo = linha["simulado_id"].strip()
                sim = sequencias.setdefault(codigo, {
                    "codigo": codigo,
                    "instituto": linha["instituto"].strip().upper(),
                    "semana": int(linha["semana"]),
                    "tipo": linha["tipo"].strip(),
                    "prova_codigo": linha["prova_origem"].strip(),
                    "ano": int(re.match(r"^(\d{4})", linha["prova_origem"].strip()).group(1)),
                    "formato": linha["formato"].strip() or None,
                    "tempo_minutos": int(linha["tempo_minutos"]) if linha["tempo_minutos"].strip() else None,
                    "status": "aguardando_prova" if linha["status"].strip() == "aguardando_prova" else "rascunho",
                    "reteste_de": linha["reteste_de_simulado_id"].strip() or None,
                    "titulo": f"{linha['instituto'].strip().upper()} semana {linha['semana']} — {linha['prova_origem'].strip()}",
                    "itens": [],
                })
                chave = (linha.get("chave_questao") or "").strip()
                if chave:
                    if chave not in chaves_validas:
                        erros.append(f"{codigo}: chave fora do CSV de questões: {chave}")
                    sim["itens"].append({
                        "numero": int(linha["ordem_no_simulado"]),
                        "chave": chave,
                        "pontua": linha["pontua"].strip().lower() in ("sim", "true", "1"),
                    })
    return list(sequencias.values()), erros


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("csv")
    ap.add_argument("--gerar-sql", metavar="ARQUIVO")
    ap.add_argument("--texto-apoio", choices=["embutir", "coluna"], default="embutir")
    ap.add_argument("--simulados", action="append", default=[],
                    help="CSV de sequência (pode repetir); sem ele, cria 1 simulado por prova")
    args = ap.parse_args()

    with open(args.csv, encoding="utf-8-sig", newline="") as f:
        brutas = list(csv.DictReader(f))

    questoes, erros = [], []
    for i, linha in enumerate(brutas, start=2):
        q, erro = normalizar(linha, args.texto_apoio)
        if erro:
            erros.append(f"linha {i}: {erro}")
        else:
            questoes.append(q)

    chaves = Counter(q["chave_estavel"] for q in questoes)
    duplicadas = [c for c, n in chaves.items() if n > 1]
    por_prova = Counter((q["instituto"], q["prova_codigo"]) for q in questoes)
    anuladas = [q for q in questoes if q["anulada"]]

    print(f"Linhas no CSV: {len(brutas)} | válidas: {len(questoes)} | erros: {len(erros)}")
    for e in erros[:20]:
        print("  ERRO", e)
    print(f"Chaves estáveis duplicadas: {duplicadas or 'nenhuma'}")
    print(f"Anuladas (dentro dos simulados, pontua=false): {len(anuladas)}")
    print(f"Vínculos simulado_questoes: {len(questoes)} "
          f"({len(questoes) - len(anuladas)} pontuáveis + {len(anuladas)} anuladas)")
    print(f"Descrições visuais ocultas (“Ver descrição”): "
          f"{sum(1 for q in questoes if q['descricao_visual'])}")
    print(f"Com recorte visual (arquivo local, sem URL ainda): "
          f"{sum(1 for q in questoes if q['arquivo_visual'])}")
    print(f"Com texto de apoio: {sum(1 for q in questoes if q['texto_apoio'])}"
          f" (modo: {args.texto_apoio})")
    print("Disciplinas após normalização:")
    for d, n in Counter(q["disciplina"] for q in questoes).most_common():
        print(f"  {d}: {n}")
    print(f"Provas/simulados originais: {len(por_prova)}")
    for (inst, prova), n in sorted(por_prova.items()):
        fora = sum(1 for q in anuladas if q["instituto"] == inst and q["prova_codigo"] == prova)
        print(f"  {inst} {prova}: {n} questões no simulado "
              f"({n - fora} pontuáveis, {fora} anuladas sem pontuar)")

    sequencias, erros_seq = carregar_sequencias(
        args.simulados, {q["chave_estavel"] for q in questoes})
    erros.extend(erros_seq)
    if sequencias:
        vinculos = sum(len(sim["itens"]) for sim in sequencias)
        slots = sum(1 for sim in sequencias if sim["status"] == "aguardando_prova")
        print(f"Sequência pedagógica: {len(sequencias)} simulados, {vinculos} vínculos, "
              f"{slots} slot(s) aguardando prova")
    if erros or duplicadas:
        print("NÃO gerar SQL com erro/duplicata. Corrigir o CSV primeiro.")
        return 1
    if args.gerar_sql:
        with open(args.gerar_sql, "w", encoding="utf-8") as f:
            f.write(gerar_sql(questoes, sequencias))
        print(f"SQL gerado em {args.gerar_sql} (revisar antes de rodar no Supabase).")
    else:
        print("Dry-run: nada foi escrito. Use --gerar-sql ARQUIVO para gerar a importação.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
