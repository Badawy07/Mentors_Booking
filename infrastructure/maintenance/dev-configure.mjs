import { appendFileSync, chmodSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';

const path = '.env';
let settings;
try {
  settings = parseEnv(readFileSync(path, 'utf8'));
} catch (error) {
  if (error.code === 'ENOENT') throw new Error('Copy .env.example to .env first');
  throw error;
}
const identityKey = settings.IDENTITY_ENCRYPTION_KEY;
if (identityKey && !/^[a-f\d]{64}$/i.test(identityKey)) {
  throw new Error('Correct the configured identity key without replacing it');
}
const additions = [];
if (!identityKey) additions.push('IDENTITY_ENCRYPTION_KEY=' + randomBytes(32).toString('hex'));
if (!settings.DEMO_ACCOUNT_PASSWORD) {
  additions.push('DEMO_ACCOUNT_PASSWORD=' + randomBytes(24).toString('hex'));
}
if (!settings.DATABASE_URL) {
  const password = settings.LOCAL_POSTGRES_PASSWORD || randomBytes(24).toString('hex');
  if (!settings.LOCAL_POSTGRES_PASSWORD) additions.push('LOCAL_POSTGRES_PASSWORD=' + password);
  additions.push('DATABASE_URL=postgresql://mentors:' + encodeURIComponent(password) + '@127.0.0.1:5432/mentors');
} else if (!settings.LOCAL_POSTGRES_PASSWORD) {
  const database = new URL(settings.DATABASE_URL);
  if (['127.0.0.1','localhost'].includes(database.hostname) && database.username === 'mentors' && database.password) {
    additions.push('LOCAL_POSTGRES_PASSWORD=' + JSON.stringify(decodeURIComponent(database.password)));
  }
}
if (additions.length) {
  chmodSync(path, 0o600);
  appendFileSync(path, '\n' + additions.join('\n') + '\n');
}
