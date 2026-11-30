import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const index = await readFile(resolve(root, 'index.html'), 'utf8');
const normalized = index.replace(/\r\n/g, '\n');
const actual = createHash('sha256').update(normalized).digest('hex');
const approved = 'fd2e415186c9cce83a3b20ba3ce37cd4ffa6f39fa85403dab5d4e4567b6c3699';
if (actual !== approved) {
  throw new Error('O bundle publicado mudou. Revise visual, comportamento e dados antes de atualizar a referência aprovada.');
}
console.log('Bundle aprovado preservado, incluindo o fluxo de OS e o assistente de melhorias validados.');
