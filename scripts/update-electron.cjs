const { execFileSync } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const cwd = resolve(__dirname, '..');
const registry = 'https://registry.npmjs.org';
const npm = process.env.npm_execpath;
const run = (args, stdio) => execFileSync(process.execPath, [npm, ...args], { cwd, encoding: 'utf8', stdio });
const read = file => JSON.parse(readFileSync(resolve(cwd, file), 'utf8'));
const stable = /^\d+\.\d+\.\d+$/;
const has = file => existsSync(resolve(cwd, file));

try {
  if (!npm) throw new Error('Run via npm run dist:win');
  const latest = JSON.parse(run(['view', 'electron', 'dist-tags.latest', '--json', '--registry', registry, '--fetch-retries=1', '--fetch-timeout=15000']));
  const locked = read('package-lock.json').packages['node_modules/electron'].version;
  if (typeof latest !== 'string' || !stable.test(latest) || !stable.test(locked)) throw new Error('Expected stable Electron versions');
  const comparison = latest.localeCompare(locked, 'en', { numeric: true });
  if (comparison < 0) throw new Error(`Registry latest ${latest} is older than locked Electron ${locked}; refusing to downgrade`);

  const declared = read('package.json').devDependencies.electron;
  if (comparison > 0 || declared !== latest) {
    console.log(`Pinning Electron ${locked} → ${latest}`);
    run(['install', '--include=dev', '--save-dev', '--save-exact', `electron@${latest}`, '--registry', registry, '--no-audit', '--no-fund'], 'inherit');
  } else if (!has('node_modules/electron-builder/package.json') || !has('node_modules/electron/package.json') || read('node_modules/electron/package.json').version !== latest) {
    run(['ci', '--include=dev', '--registry', registry, '--no-audit', '--no-fund'], 'inherit');
  }

  if (read('package.json').devDependencies.electron !== latest || read('package-lock.json').packages['node_modules/electron'].version !== latest || read('node_modules/electron/package.json').version !== latest) {
    throw new Error(`Electron manifest, lockfile and installation must agree with ${latest}`);
  }
  console.log(`Electron stable: ${latest}`);
} catch (error) {
  console.error(`Electron preflight failed: ${error.message}`);
  process.exitCode = 1;
}
