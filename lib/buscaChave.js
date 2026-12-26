// Normalização da chave estável de questão para a busca da Central CEO.
// Formato canônico no banco: INSTITUTO-PROVA_CODIGO-QNN
// (ex.: IFRN-2024-Q22, IFPE-2025.1-Q15, IFSC-2025.2-Q08, IFSP-2023-B-Q07).
// Aceita variações de digitação: minúsculas, espaços, underscore, vírgula
// no semestre, semestre separado por hífen e número sem zero à esquerda.

export function candidatosChave(entrada) {
  const bruto = String(entrada || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!bruto) return [];

  const base = bruto.replace(/_/g, '-').replace(/,/g, '.');
  const candidatos = new Set([base]);

  // Número da questão: garante Q + dois dígitos (Q7 -> Q07, 7 -> Q07 no fim).
  const comQ = base.replace(/-Q?(\d{1,3})$/, (m, n) => `-Q${n.padStart(2, '0')}`);
  candidatos.add(comQ);

  // Semestre separado por hífen: IFPE-2025-1-Q15 -> IFPE-2025.1-Q15.
  const semestrePonto = comQ.replace(/^([A-Z]+)-(\d{4})-([12])-(Q\d{2,3})$/, '$1-$2.$3-$4');
  candidatos.add(semestrePonto);

  // Semestre colado sem ponto: IFPE-20251-Q15 -> IFPE-2025.1-Q15.
  const semestreColado = comQ.replace(/^([A-Z]+)-(\d{4})([12])-(Q\d{2,3})$/, '$1-$2.$3-$4');
  candidatos.add(semestreColado);

  return [...candidatos];
}

export function chaveValida(entrada) {
  return candidatosChave(entrada).some((c) => /^[A-Z]{2,}-[A-Z0-9.]+-Q\d{2,3}$/.test(c));
}
