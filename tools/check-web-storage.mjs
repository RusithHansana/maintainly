import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = 'apps/web/src';
const banned = ['localStorage', 'sessionStorage', 'document.cookie'];
let failed = false;

if (existsSync(root)) {
  for (const entry of readdirSync(root, { recursive: true })) {
    if (!/[.](ts|tsx|js|jsx)$/.test(entry)) continue;
    const text = readFileSync(join(root, entry), 'utf8');
    for (const word of banned) {
      if (text.includes(word)) {
        console.error('INV-3 violation: ' + word + ' in ' + entry);
        failed = true;
      }
    }
  }
}
process.exit(failed ? 1 : 0);
