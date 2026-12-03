import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const source = new URL('../src/', import.meta.url);
if (process.argv.includes('--check')) {
  for (const file of readdirSync(source).filter(name => name.endsWith('.js'))) {
    const result = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(file, source))], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
} else {
  const out = new URL('../dist/', import.meta.url);
  mkdirSync(out, { recursive: true });
  cpSync(source, out, { recursive: true });
}
