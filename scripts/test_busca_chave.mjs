import assert from 'node:assert';
import { candidatosChave, chaveValida } from '../lib/buscaChave.js';

// Chaves do book, como estão escritas.
assert.ok(candidatosChave('IFRN-2024-Q22').includes('IFRN-2024-Q22'));
assert.ok(candidatosChave('IFPE-2025.1-Q15').includes('IFPE-2025.1-Q15'));
assert.ok(candidatosChave('IFSC-2025.2-Q08').includes('IFSC-2025.2-Q08'));
assert.ok(candidatosChave('IFSP-2023-B-Q07').includes('IFSP-2023-B-Q07'));

// Variações de digitação.
assert.ok(candidatosChave(' ifrn-2024-q22 ').includes('IFRN-2024-Q22'));
assert.ok(candidatosChave('IFPE_2025.1_Q15').includes('IFPE-2025.1-Q15'));
assert.ok(candidatosChave('IFPE-2025,1-Q15').includes('IFPE-2025.1-Q15'));
assert.ok(candidatosChave('IFPE-2025-1-Q15').includes('IFPE-2025.1-Q15'));
assert.ok(candidatosChave('IFSC-2025.2-Q8').includes('IFSC-2025.2-Q08'));
assert.ok(candidatosChave('IFRN-2024-22').includes('IFRN-2024-Q22'));

// Inválidas.
assert.equal(chaveValida(''), false);
assert.equal(chaveValida('banana'), false);
assert.equal(chaveValida('IFRN-2024'), false);
assert.equal(chaveValida('IFPE-2025.1-Q15'), true);

console.log('test_busca_chave ok');
