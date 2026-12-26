// Autosave do rascunho de redação: local (sobrevive sem internet/sair da
// página) + servidor quando a migration 15 estiver aplicada. O esqueleto é
// preenchido pelo aluno; nada aqui escreve a redação por ele.
export function chaveRascunho(userId, tema, tentativaId) {
  return `redacao-rascunho-v2-${userId || 'anon'}-${tema?.instituto || 'IFRN'}-${tema?.prova_codigo || tema?.ano || 'tema'}-${tentativaId || 'treino'}`;
}

export function serializarRascunho({ texto = '', campos = {}, atualizadoEm = Date.now() } = {}) {
  return JSON.stringify({ texto: String(texto || ''), campos: campos || {}, atualizadoEm });
}

export function lerRascunho(bruto) {
  if (!bruto) return null;
  try {
    const d = typeof bruto === 'string' ? JSON.parse(bruto) : bruto;
    if (typeof d?.texto !== 'string' && !d?.campos) return null;
    return {
      texto: String(d.texto || ''),
      campos: d.campos && typeof d.campos === 'object' ? d.campos : {},
      atualizadoEm: Number(d.atualizado_em || d.atualizadoEm) || 0,
    };
  } catch {
    // Formato antigo (só o texto puro): restaura como texto, sem timestamp.
    return typeof bruto === 'string' && bruto.trim()
      ? { texto: bruto, campos: {}, atualizadoEm: 0 }
      : null;
  }
}

// O mais recente vence; empate fica com o local (o que o aluno está vendo).
export function rascunhoMaisRecente(local, servidor) {
  if (!local) return servidor || null;
  if (!servidor) return local;
  return servidor.atualizadoEm > local.atualizadoEm ? servidor : local;
}

export function temConteudo(rascunho) {
  return Boolean(
    rascunho?.texto?.trim() ||
    Object.values(rascunho?.campos || {}).some((v) => String(v || '').trim())
  );
}
