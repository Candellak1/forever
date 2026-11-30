import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = join(root, '.local');
mkdirSync(directory, { mode: 0o700, recursive: true });
const code = () => randomBytes(24).toString('base64url');
const settings = {
  FOREVER_ORIGIN: 'http://127.0.0.1:4180',
  FOREVER_BIND: '127.0.0.1',
  PGHOST: directory,
  PGUSER: 'push_lab',
  PGDATABASE: 'forever_chat',
  FOREVER_CODE_1: code(),
  FOREVER_CODE_2: code(),
};
writeFileSync(join(root, '.env.chat'), Object.entries(settings).map(([key, value]) => `${key}="${value}"`).join('\n') + '\n',
  { flag: 'wx', mode: 0o600 });
console.log('Два кода входа записаны в .env.chat.');
