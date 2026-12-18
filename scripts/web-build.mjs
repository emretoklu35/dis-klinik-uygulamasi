/**
 * Web yayını derlemesi (Cloudflare Pages: `npm run build:web`, çıktı `dist`).
 *
 * Expo, yazı tipi ve simge dosyalarını `dist/assets/node_modules/...` altına koyar.
 * Cloudflare Pages adında `node_modules` geçen klasörleri yayına almaz; dosya yerine
 * index.html döner ve simgeler boş kare görünür. Bu yüzden klasör `vendor` olarak
 * taşınır ve derlenmiş dosyalardaki yollar buna göre güncellenir.
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = 'dist';
execSync(`npx expo export --platform web --output-dir ${out}`, { stdio: 'inherit' });

const from = join(out, 'assets', 'node_modules');
const to = join(out, 'assets', 'vendor');
if (!existsSync(from)) {
  console.log('assets/node_modules yok, taşınacak bir şey yok.');
  process.exit(0);
}
renameSync(from, to);

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(js|html|json|css)$/.test(name)) yield p;
  }
}

let changed = 0;
for (const file of files(out)) {
  const text = readFileSync(file, 'utf8');
  if (!text.includes('/assets/node_modules/')) continue;
  writeFileSync(file, text.replaceAll('/assets/node_modules/', '/assets/vendor/'));
  changed += 1;
}
if (changed === 0) {
  console.error('Uyarı: hiçbir dosyada /assets/node_modules/ yolu bulunamadı; simgeler eksik kalabilir.');
  process.exit(1);
}
console.log(`assets/node_modules → assets/vendor taşındı, ${changed} dosyada yol güncellendi.`);
