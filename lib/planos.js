// Preços fechados do Extensivo IF em 23/12/2026.
// A migration 08 grava os mesmos valores em public.planos e o banco calcula
// a diferença do upgrade; esta cópia serve só para a tela mostrar a estimativa.
export const PLANOS = [
  {
    codigo: 'treino',
    nome: 'Treino',
    nivel: 1,
    mensalCentavos: 4700,
    cicloCentavos: 12700,
    beneficios: ['Banco de questões', 'Treino por disciplina/assunto', 'Histórico básico'],
  },
  {
    codigo: 'autonomo',
    nome: 'Autônomo',
    nivel: 2,
    mensalCentavos: 15000,
    cicloCentavos: 39700,
    beneficios: [
      'Tudo do Treino',
      'Simulados por instituto',
      'Relatório de desempenho',
      'Cronograma',
      'Aulas gravadas',
    ],
  },
  {
    codigo: 'completo',
    nome: 'Completo',
    nivel: 3,
    mensalCentavos: 24700,
    cicloCentavos: 69700,
    beneficios: [
      'Tudo do Autônomo',
      'Correção ao vivo aos sábados',
      'Acompanhamento da professora',
    ],
  },
];

export function planoPorCodigo(codigo) {
  return PLANOS.find((plano) => plano.codigo === codigo) || null;
}

export function formatarReais(centavos) {
  return (Number(centavos || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function diferencaUpgrade(origem, destino, modalidade) {
  const de = planoPorCodigo(origem);
  const para = planoPorCodigo(destino);
  if (!de || !para || para.nivel <= de.nivel) return null;
  const campo = modalidade === 'ciclo' ? 'cicloCentavos' : 'mensalCentavos';
  return para[campo] - de[campo];
}

export function modalidadeSugerida(acesso) {
  if (!acesso?.inicio_em || !acesso?.fim_em) return 'mensal';
  const dias = (new Date(acesso.fim_em) - new Date(acesso.inicio_em)) / 86400000;
  return dias >= 60 ? 'ciclo' : 'mensal';
}
