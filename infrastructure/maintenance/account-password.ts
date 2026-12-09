import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { updateAccountPassword } from '../../backend/src/account-password.js';
import { db } from '../../backend/src/core.js';
import { accountEmail, accountPassword } from '../../backend/src/modules/auth.js';

class CommandError extends Error {}

async function readPassword() {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new CommandError('Run this command in an interactive terminal.');
  }

  const output = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const terminal = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  const cancel = new AbortController();
  terminal.once('close', () => cancel.abort());

  async function ask(prompt: string) {
    process.stderr.write(prompt);
    try {
      return await terminal.question('', { signal: cancel.signal });
    } catch {
      throw new CommandError('Password update canceled.');
    } finally {
      process.stderr.write('\n');
    }
  }

  try {
    const password = await ask('New password: ');
    if (!accountPassword.safeParse(password).success) {
      throw new CommandError('Password must be 8 to 128 characters.');
    }
    if (password !== await ask('Confirm new password: ')) {
      throw new CommandError('Passwords do not match.');
    }
    return password;
  } finally {
    terminal.close();
  }
}

async function main() {
  const [flag, value, ...extra] = process.argv.slice(2);
  const email = accountEmail.safeParse(value);
  if (flag !== '--email' || !email.success || extra.length) {
    throw new CommandError('Usage: npm run accounts:password -- --email admin@mentors.test');
  }
  if (!process.env.DATABASE_URL) {
    throw new CommandError('Set DATABASE_URL in the environment or root .env file.');
  }

  const revoked = await updateAccountPassword(email.data, await readPassword());
  if (revoked === null) throw new CommandError('No account found for that email.');
  console.log(`Password updated for ${email.data}. Sessions revoked: ${revoked}.`);
}

try {
  try {
    await main();
  } finally {
    await db.$disconnect();
  }
} catch (error) {
  console.error(error instanceof CommandError ? error.message : 'Could not complete the password update.');
  process.exitCode = 1;
}
