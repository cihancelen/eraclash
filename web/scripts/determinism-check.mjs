// Native vs wasm determinizm kontrolü (GDD 13):
// native sim maç kaydeder → aynı inputlar wasm'da oynatılır → hash birebir tutmalı.
// Kullanım: web/ içinde `npm run check:determinism`
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const pkgDir = path.join(here, 'wasm-node');

if (!existsSync(path.join(pkgDir, 'eraclash.js'))) {
  console.log('wasm (nodejs hedefi) derleniyor...');
  execSync(`npx wasm-pack build ${path.join(root, 'sim-wasm')} --target nodejs --out-dir ${pkgDir} --out-name eraclash`, {
    stdio: 'inherit',
    cwd: path.join(root, 'web'),
  });
}

console.log('native fikstür üretiliyor...');
const json = execSync('cargo run -p eraclash-sim --example record --release', {
  cwd: root,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
});
const recs = JSON.parse(json.trim().split('\n').pop());

const { Game } = createRequire(import.meta.url)(path.join(pkgDir, 'eraclash.js'));

let fail = 0;
for (const rec of recs) {
  const game = new Game(0, false, 1); // bot kapalı: tüm inputlar dışarıdan
  let k = 0;
  for (let step = 0, tick = 0; step < rec.steps; step++, tick++) {
    const cmds = [];
    while (k < rec.inputs.length && rec.inputs[k][0] === tick) {
      cmds.push([rec.inputs[k][1], rec.inputs[k][2]]);
      k++;
    }
    game.tick_raw(JSON.stringify(cmds));
  }
  const hash = game.state_hash();
  const ok = hash === rec.hash;
  if (!ok) fail++;
  console.log(`seed ${String(rec.seed).padStart(2)}: native ${rec.hash} | wasm ${hash} ${ok ? '✓' : '✗ FARKLI'}`);
}

if (fail > 0) {
  console.error(`\n${fail}/${recs.length} maçta native ve wasm ayrıştı — determinizm KIRIK.`);
  process.exit(1);
}
console.log(`\n${recs.length}/${recs.length} maç birebir: native ve wasm aynı evreni simüle ediyor.`);
