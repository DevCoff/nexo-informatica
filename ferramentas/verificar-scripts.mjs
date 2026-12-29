// Valida que a lista ordenada de scripts em public/js/manifesto-scripts.json
// está sincronizada com public/index.html, public/sw.js e os arquivos em disco.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const manifesto = JSON.parse(readFileSync('public/js/manifesto-scripts.json', 'utf8'));
assert.ok(Array.isArray(manifesto) && manifesto.length > 0, 'manifesto-scripts.json deve conter uma lista não vazia');
assert.equal(new Set(manifesto).size, manifesto.length, 'manifesto-scripts.json contém entradas duplicadas');

for (const rel of manifesto) {
  assert.ok(existsSync('public/' + rel), `Script ausente em disco: public/${rel}`);
}

const html = readFileSync('public/index.html', 'utf8');
const scriptsHtml = [...html.matchAll(/<script\s+defer\s+src="([^"]+)"><\/script>/g)].map(m => m[1]);
assert.deepEqual(
  scriptsHtml,
  manifesto,
  'Ordem/lista de <script defer> em public/index.html diverge de public/js/manifesto-scripts.json'
);

const sw = readFileSync('public/sw.js', 'utf8');
const blocoPrecache = sw.match(/const\s+PRECACHE\s*=\s*\[([\s\S]*?)\];/);
assert.ok(blocoPrecache, 'PRECACHE não encontrado em public/sw.js');
const itensSw = [...blocoPrecache[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const scriptsSw = itensSw.filter(item => item.endsWith('.js'));
assert.deepEqual(
  new Set(scriptsSw),
  new Set(manifesto),
  'Scripts listados em PRECACHE de public/sw.js divergem de public/js/manifesto-scripts.json'
);

console.log(`ferramentas/verificar-scripts.mjs OK (${manifesto.length} scripts sincronizados entre manifesto, index.html e sw.js)`);
