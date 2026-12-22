// Ajustes temporários aplicados no build, depois de extrair o .zip.
import { readFileSync, writeFileSync } from 'node:fs';

function trocar(arquivo, de, para) {
  const texto = readFileSync(arquivo, 'utf8');
  if (!texto.includes(de)) throw new Error(`Trecho não encontrado em ${arquivo}: ${de}`);
  writeFileSync(arquivo, texto.replaceAll(de, () => para));
}

const listas = {
  'Matemática': ['Números e operações', 'Frações', 'Porcentagem', 'Razão e proporção', 'Equações e sistemas', 'Geometria plana', 'Geometria espacial e volumes', 'Grandezas e medidas', 'Estatística e probabilidade', 'Sequências e raciocínio lógico'],
  'Biologia': ['Citologia', 'Seres vivos', 'Corpo humano e saúde', 'Ecologia e ambiente', 'Evolução e reprodução'],
  'Física': ['Mecânica', 'Termologia', 'Eletricidade', 'Óptica e ondas', 'Física moderna'],
  'Química': ['Matéria e misturas', 'Átomos e ligações', 'Transformações e leis químicas', 'Atmosfera'],
  'Geografia': ['Cartografia e fusos', 'Natureza do Brasil', 'População, economia e território do Brasil', 'Geopolítica e mundo', 'Energia e meio ambiente'],
  'História': ['Pré-história e Antiguidade', 'Idade Média e Moderna', 'Revoluções e século XIX', 'Brasil Colônia e Império', 'Brasil República', 'Mundo contemporâneo', 'Cidadania e direitos'],
};
const novas = Object.entries(listas).map(([d, l]) => `  '${d}': ${JSON.stringify(l)},`).join('\n');
const classificar = 'app/api/classificar/route.js';

trocar(classificar, 'const ASSUNTOS_FECHADOS = {\n', `const ASSUNTOS_FECHADOS = {\n${novas}\n`);
// As regras por palavra-chave abaixo só valem para Português.
trocar(classificar, '  const regras = [\n', "  if (disciplina !== 'Língua Portuguesa') return valor;\n  const regras = [\n");
// Na importação em lote, o assunto do classificador passa a ter prioridade.
trocar('app/professor/page.js', 'assunto: q.assunto?.trim() ? q.assunto : (data.assunto || q.assunto),', 'assunto: data.assunto || q.assunto,');
// Explicação também quando o aluno acerta.
trocar('app/page.js', 'if (!acertou) {', '{');
