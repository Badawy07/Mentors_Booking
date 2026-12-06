import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../..', import.meta.url));
export const services = ['api', 'customer', 'owner', 'admin'];
const folders = { api: 'backend', customer: 'frontend/customer', owner: 'frontend/owner', admin: 'frontend/admin' };
const dashboardPorts = { owner: 5173, admin: 5174 };

function readEnv(path) {
  try {
    return parseEnv(readFileSync(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

export function serviceConfig(service) {
  if (!services.includes(service)) throw new Error('Unknown service: ' + service);
  const cwd = join(root, folders[service]);
  const shared = readEnv(join(root, '.env'));
  // Frontend tooling only needs the public settings and proxy destination.
  const base = service === 'api' ? shared : {
    API_ORIGIN: shared.API_ORIGIN,
    DEMO_MODE: shared.DEMO_MODE,
    OWNER_PUBLIC_URL: shared.OWNER_PUBLIC_URL,
    CUSTOMER_HMR: shared.CUSTOMER_HMR,
    CUSTOMER_PORT: shared.CUSTOMER_PORT,
    OWNER_PORT: shared.OWNER_PORT,
    ADMIN_PORT: shared.ADMIN_PORT,
  };
  return {
    cwd,
    env: { ...base, ...readEnv(join(cwd, '.env')), ...process.env },
    require: createRequire(join(cwd, 'package.json')),
  };
}

export function buildCustomer(config) {
  return launch(config, [config.require.resolve('next/dist/bin/next'), 'build']);
}

function launch(config, args) {
  return spawn(process.execPath, args, { cwd: config.cwd, env: config.env, stdio: 'inherit' });
}

export function startService(service, config, mode = 'dev') {
  if (service === 'api') {
    return mode === 'start'
      ? launch(config, ['dist/server.js'])
      : launch(config, [join(dirname(config.require.resolve('tsx/package.json')), 'dist/cli.mjs'), 'watch', 'src/server.ts']);
  }
  if (service === 'customer') {
    const port = config.env.CUSTOMER_PORT ?? '3000';
    const command = mode === 'dev' && config.env.CUSTOMER_HMR === 'true' ? 'dev' : 'start';
    return launch(config, [config.require.resolve('next/dist/bin/next'), command, '-H', '0.0.0.0', '-p', port]);
  }
  const vite = join(dirname(config.require.resolve('vite/package.json')), 'bin/vite.js');
  const port = config.env[service.toUpperCase() + '_PORT'] ?? String(dashboardPorts[service]);
  if (mode === 'build') return launch(config, [vite, 'build']);
  const args = mode === 'start' ? ['preview'] : [];
  return launch(config, [vite, ...args, '--host', '0.0.0.0', '--port', port, '--strictPort']);
}

export function waitForChild(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

export function manageChildren() {
  const children = new Set();
  let stopping = false;
  function stop() {
    stopping = true;
    for (const child of children) child.kill('SIGTERM');
  }
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  return {
    get stopping() { return stopping; },
    stop,
    async run(child) {
      children.add(child);
      try {
        return await waitForChild(child);
      } finally {
        children.delete(child);
      }
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [, , service, mode = 'dev'] = process.argv;
  const config = serviceConfig(service);
  const children = manageChildren();
  const build = service === 'customer' && (mode === 'build' || (mode === 'dev' && config.env.CUSTOMER_HMR !== 'true'));
  if (build) process.exitCode = await children.run(buildCustomer(config));
  if (mode !== 'build' && !children.stopping && !process.exitCode) {
    process.exitCode = await children.run(startService(service, config, mode));
  } else if (mode === 'build' && service !== 'customer') {
    process.exitCode = await children.run(startService(service, config, mode));
  }
}
