const LETRAS = ['A', 'B', 'C', 'D', 'E'];

function limparMarcacao(texto) {
  return String(texto || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/<\/?u>/gi, '');
}

// extras opcional: { redacao: { tema, proposta, forma, texto } }
export async function gerarPdfQuestoes(lista, incluirGabarito, extras = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF();

  const margin = 15;
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  function quebraPagina(minimo = 12) {
    if (y > pageHeight - minimo) {
      doc.addPage();
      y = margin;
    }
  }

  doc.setFontSize(16);
  doc.text('Lista de Questões - Questões IF', margin, y);
  y += 10;

  lista.forEach((q, idx) => {
    doc.setFontSize(10);
    quebraPagina(20);
    doc.setFont(undefined, 'bold');
    const cabecalho = `${idx + 1}. ${q.instituto} ${q.ano} · ${q.disciplina} · ${q.assunto || ''}${q.anulada ? ' · QUESTÃO ANULADA — não pontua' : ''}`;
    doc.text(cabecalho, margin, y);
    y += 6;

    doc.setFont(undefined, 'normal');
    if (q.texto_apoio && q.texto_apoio !== lista[idx - 1]?.texto_apoio) {
      doc.splitTextToSize(limparMarcacao(q.texto_apoio), maxWidth).forEach((linha) => {
        quebraPagina();
        doc.text(linha, margin, y);
        y += 5;
      });
      y += 2;
    }
    const enunciadoLinhas = doc.splitTextToSize(limparMarcacao(q.enunciado), maxWidth);
    enunciadoLinhas.forEach((linha) => {
      quebraPagina();
      doc.text(linha, margin, y);
      y += 5;
    });

    q.opcoes.forEach((opcao, i) => {
      const linhas = doc.splitTextToSize(`${LETRAS[i]}) ${limparMarcacao(opcao)}`, maxWidth - 5);
      linhas.forEach((linha) => {
        quebraPagina();
        doc.text(linha, margin + 5, y);
        y += 5;
      });
    });

    y += 4;
  });

  if (incluirGabarito) {
    doc.addPage();
    y = margin;
    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text('Gabarito', margin, y);
    y += 10;
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    lista.forEach((q, idx) => {
      quebraPagina();
      doc.text(`${idx + 1}. ${q.anulada ? 'anulada' : q.correta}`, margin, y);
      y += 6;
    });
  }

  if (extras.redacao) {
    doc.addPage();
    y = margin;
    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text('Redação', margin, y);
    y += 10;
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    const blocos = [
      `Tema: ${limparMarcacao(extras.redacao.tema)}`,
      limparMarcacao(extras.redacao.proposta),
      extras.redacao.forma === 'foto'
        ? 'Entrega: foto manuscrita anexada no app (arquivo privado do aluno).'
        : `Texto entregue:\n${extras.redacao.texto || '(em branco)'}`,
      'Status: aguardando correção — sem nota automática.',
    ];
    blocos.forEach((bloco) => {
      doc.splitTextToSize(bloco, maxWidth).forEach((linha) => {
        quebraPagina();
        doc.text(linha, margin, y);
        y += 5;
      });
      y += 4;
    });
  }

  doc.save('lista-questoes-if.pdf');
}
