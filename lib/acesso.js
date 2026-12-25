// Helpers de acesso por plano. A fonte da verdade é o banco:
// meu_acesso() devolve role, plano vigente e recursos liberados.

export async function carregarAcesso(supabase) {
  const { data, error } = await supabase.rpc('meu_acesso');
  if (error) throw error;
  return Array.isArray(data) ? data[0] || null : data || null;
}

export function ehEquipe(acesso, profile) {
  return (
    acesso?.role === 'professor' ||
    acesso?.role === 'admin' ||
    profile?.role === 'professor' ||
    profile?.role === 'admin' ||
    profile?.is_professor === true
  );
}

export function temRecurso(acesso, recurso, profile) {
  if (ehEquipe(acesso, profile)) return true;
  return Array.isArray(acesso?.recursos) && acesso.recursos.includes(recurso);
}

export function nomePlano(acesso) {
  if (!acesso?.plano_codigo) return null;
  return {
    treino: 'Treino',
    autonomo: 'Autônomo',
    completo: 'Completo',
  }[acesso.plano_codigo] || acesso.plano_codigo;
}

export function papel(acesso, profile) {
  return ehEquipe(acesso, profile) ? 'professora' : 'aluno';
}

export function ehAluno(acesso, profile) {
  return !ehEquipe(acesso, profile);
}

// Recurso de aluno não vale para a conta da professora: ela gerencia na área
// do professor, não faz simulado/desempenho/redação como aluna.
export function temRecursoAluno(acesso, recurso, profile) {
  return ehAluno(acesso, profile)
    && Array.isArray(acesso?.recursos) && acesso.recursos.includes(recurso);
}

export function destinoInicial(acesso, profile) {
  return ehEquipe(acesso, profile) ? '/professor' : '/';
}
