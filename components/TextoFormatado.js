'use client';

// Renderiza marcação leve do banco sem mostrar os símbolos:
// **negrito**, *itálico* e <u>sublinhado</u>. Texto puro passa intacto.
export function limparMarcacao(texto) {
  return String(texto || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/<\/?u>/gi, '');
}

function renderizarTrecho(trecho, chaveBase) {
  const partes = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|<u>.*?<\/u>)/gi;
  let ultimo = 0;
  let m;
  let i = 0;
  while ((m = regex.exec(trecho)) !== null) {
    if (m.index > ultimo) partes.push(trecho.slice(ultimo, m.index));
    const token = m[0];
    const chave = `${chaveBase}-${i++}`;
    if (token.startsWith('**')) partes.push(<strong key={chave}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith('<u>') || token.startsWith('<U>')) partes.push(<u key={chave}>{limparMarcacao(token)}</u>);
    else partes.push(<em key={chave}>{token.slice(1, -1)}</em>);
    ultimo = m.index + token.length;
  }
  if (ultimo < trecho.length) partes.push(trecho.slice(ultimo));
  return partes;
}

export default function TextoFormatado({ texto, className }) {
  const linhas = String(texto || '').split('\n');
  return (
    <span className={className}>
      {linhas.map((linha, i) => (
        <span key={i}>
          {renderizarTrecho(linha, `l${i}`)}
          {i < linhas.length - 1 && <br />}
        </span>
      ))}
    </span>
  );
}
