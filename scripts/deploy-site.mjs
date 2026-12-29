/**
 * `pnpm deploy:mainnet` and `pnpm deploy:testnet`: put a fresh build on app.diversifi.tech or testnet.diversifi.tech,
 * uploading the site's Worker (`scripts/site-worker.mjs`) through Cloudflare's API with Node's own fetch and FormData.
 *
 *   node scripts/deploy-site.mjs <mainnet|testnet> [--dry-run]
 *
 * It refuses, before building anything, a build for another network than the site's, a build without the key the app
 * reads the blockchain with, and a site whose route Cloudflare gives to another Worker. It then always builds, so
 * whatever was left in `dist`, such as the other site's build, is never what goes out.
 * A real run reads `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the environment and never prints either.
 * `--dry-run` builds and prints what would be uploaded, and sends nothing.
 * `docs/reference/serving.md` owns the detail.
 *
 * Plain version: the script checks that it is about to update the right site, builds the app fresh, and only then
 * sends it to Cloudflare.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadEnv } from 'vite';

import {
  COMPATIBILITY_DATE,
  MAIN_MODULE,
  SITES,
  siteWorkerModules,
  ZONE_NAME,
} from './site-worker.mjs';

const PROJECT_FOLDER = fileURLToPath(new URL('..', import.meta.url));
const BUILD_FOLDER = fileURLToPath(new URL('../dist', import.meta.url));

const MODULE_TYPES = {
  esModule: 'application/javascript+module',
  data: 'application/octet-stream',
};
const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
// The workers.dev call's answer depends on this date header; it is the one Wrangler 4.176.2 sends.
const SUBDOMAIN_API_DATE = '2025-08-01';

// Every line the script prints passes through here, so neither credential can reach the output, whichever message
// carries it: an answer from Cloudflare or an unexpected error.
const credentials = [process.env.CLOUDFLARE_API_TOKEN, process.env.CLOUDFLARE_ACCOUNT_ID].filter(
  Boolean
);
const redact = (text) =>
  credentials.reduce(
    (redacted, credential) => redacted.replaceAll(credential, '<redacted>'),
    String(text)
  );
const print = (text) => console.log(redact(text));

function readArguments() {
  const { values, positionals } = parseArgs({
    options: { 'dry-run': { type: 'boolean', default: false } },
    allowPositionals: true,
  });
  const [mode] = positionals;
  if (positionals.length !== 1 || !Object.hasOwn(SITES, mode)) {
    throw new Error(
      `Usage: node scripts/deploy-site.mjs <${Object.keys(SITES).join('|')}> [--dry-run]`
    );
  }
  return { mode, site: SITES[mode], dryRun: values['dry-run'] };
}

/** Vite's own `loadEnv`, so the checks read exactly what the build will: the env files and the shell. */
function refuseUnfitBuild({ mode, site, dryRun }) {
  const { VITE_CHAIN_ID: chainId, VITE_ALCHEMY_API_KEY: blockchainKey } = loadEnv(
    mode,
    PROJECT_FOLDER,
    'VITE_'
  );
  if (chainId !== site.chainId) {
    throw new Error(
      `Refusing to deploy ${site.hostname}: its build would be for chain ${chainId || '(none)'}, not ${site.chainId}. ` +
        `VITE_CHAIN_ID comes from .env.${mode}, a .local file beside it, or the shell.`
    );
  }
  // No env file in the repository holds this key, and a build without it looks right: every page opens, but none can
  // read a balance, the reserve or a vault.
  if (!blockchainKey) {
    const problem = `VITE_ALCHEMY_API_KEY is empty, so the app could not read the blockchain.`;
    if (!dryRun) {
      throw new Error(
        `Refusing to deploy ${site.hostname}: ${problem} Cloudflare's build holds the key as a build variable.`
      );
    }
    print(`A real run would refuse this build: ${problem}`);
  }
}

function readCloudflareAccess() {
  const token = process.env.CLOUDFLARE_API_TOKEN ?? '';
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
  if (token === '') {
    throw new Error(
      "Set CLOUDFLARE_API_TOKEN to an API token that may edit the account's Workers and the zone's Workers routes."
    );
  }
  if (!/^[0-9a-f]{32}$/.test(accountId)) {
    throw new Error("Set CLOUDFLARE_ACCOUNT_ID to the Cloudflare account's 32-character id.");
  }
  const apiBase = new URL(process.env.CLOUDFLARE_API_BASE_URL ?? CLOUDFLARE_API_BASE);
  // The token travels in every request, so it goes only to Cloudflare's API or to a stand-in on this computer's
  // loopback address, which is how the script is checked without deploying.
  if (apiBase.href !== CLOUDFLARE_API_BASE && !LOOPBACK_HOSTS.has(apiBase.hostname)) {
    throw new Error(
      `CLOUDFLARE_API_BASE_URL must be ${CLOUDFLARE_API_BASE}, or an address on this computer's loopback address.`
    );
  }
  return { token, accountId, apiBase: apiBase.href.replace(/\/$/, '') };
}

// Once read, the Cloudflare variables leave the environment, so no process this one starts, the build or the bundler
// Vite runs for the Worker, is handed the token.
function forgetCloudflareVariables() {
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('CLOUDFLARE_')) delete process.env[name];
  }
}

function cloudflareClient({ token, apiBase }) {
  return async function cloudflare(method, path, { json, form, headers = {} } = {}) {
    const call = `${method} ${path}`;
    let response;
    try {
      response = await fetch(apiBase + path, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(json === undefined ? {} : { 'content-type': 'application/json' }),
          ...headers,
        },
        body: json === undefined ? form : JSON.stringify(json),
        // Every request goes only to the API base checked above; a redirect would send it elsewhere.
        redirect: 'error',
      });
    } catch (problem) {
      throw new Error(
        `${call} could not reach Cloudflare's API: ${problem.cause?.message ?? problem.message}`
      );
    }
    const text = await response.text();
    let answer;
    try {
      answer = JSON.parse(text);
    } catch {
      throw new Error(`${call} answered ${response.status} without JSON.`);
    }
    if (!response.ok || answer.success !== true) {
      const errors = (answer.errors ?? [])
        .map((error) => `${error.code}: ${error.message}`)
        .join('; ');
      throw new Error(`${call} answered ${response.status}: ${errors || 'no error given'}`);
    }
    return answer.result;
  };
}

const routeOf = (site) => `${site.hostname}/*`;

/** Where the site's route is kept and whether it is there, once no other Worker has it. */
async function readRoute(cloudflare, { site, accountId }) {
  const [zone] = await cloudflare('GET', `/zones?name=${ZONE_NAME}&account.id=${accountId}`);
  if (zone === undefined) {
    throw new Error(
      `The Cloudflare account does not hold ${ZONE_NAME}, or the token cannot see it.`
    );
  }
  const routesPath = `/zones/${zone.id}/workers/routes`;
  const route = (await cloudflare('GET', routesPath)).find(
    ({ pattern }) => pattern === routeOf(site)
  );
  if (route !== undefined && route.script !== site.workerName) {
    throw new Error(
      `${routeOf(site)} belongs to ${route.script ? `the Worker ${route.script}` : 'no Worker'}, not ` +
        `${site.workerName}. Change the route in Cloudflare's dashboard first.`
    );
  }
  return { routesPath, routeExists: route !== undefined };
}

function buildSite(mode) {
  print(`\n$ pnpm run build:${mode}`);
  const result = spawnSync('pnpm', ['run', `build:${mode}`], {
    cwd: PROJECT_FOLDER,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(`The build failed: it ended with ${result.status ?? result.signal}.`);
  }
}

function describeCommit() {
  const git = (...words) => execFileSync('git', words, { cwd: PROJECT_FOLDER, encoding: 'utf8' });
  const changes = git('status', '--porcelain').trim() === '' ? '' : ', with uncommitted changes';
  return `commit ${git('rev-parse', 'HEAD').trim()}${changes}`;
}

// The upload states every binding and names no static files. So a setting added to the Worker in Cloudflare's dashboard
// is dropped, and so are the files Wrangler uploaded beside it, some of which were served without the Worker.
const uploadMetadata = (site) => ({
  main_module: MAIN_MODULE,
  compatibility_date: COMPATIBILITY_DATE,
  compatibility_flags: [],
  bindings: Object.entries(site.settings).map(([name, text]) => ({
    type: 'plain_text',
    name,
    text,
  })),
});

function printDryRun({ site, metadata, modules }) {
  print(`\nDry run: nothing is sent. The upload of the Worker ${site.workerName}, from`);
  print(`${describeCommit()}, would carry this metadata:`);
  print(JSON.stringify(metadata, null, 2));
  print('and these modules:');
  for (const { name, type, bytes } of modules) {
    print(`  ${name}  ${MODULE_TYPES[type]}  ${bytes.length} bytes`);
  }
  print('Then its workers.dev address and preview addresses would be turned off,');
  print(`and the route ${routeOf(site)} added if it is missing.`);
}

async function uploadWorker(cloudflare, { workerPath, metadata, modules }) {
  const form = new FormData();
  form.set('metadata', JSON.stringify(metadata));
  for (const { name, type, bytes } of modules) {
    form.set(name, new Blob([bytes], { type: MODULE_TYPES[type] }), name);
  }
  await cloudflare('PUT', `${workerPath}?excludeScript=true&bindings_inherit=strict`, { form });
}

async function turnOtherAddressesOff(cloudflare, workerPath) {
  const answer = await cloudflare('POST', `${workerPath}/subdomain`, {
    json: { enabled: false, previews_enabled: false },
    headers: { 'cloudflare-workers-script-api-date': SUBDOMAIN_API_DATE },
  });
  if (answer?.enabled !== false || answer.previews_enabled !== false) {
    throw new Error(
      `Cloudflare did not confirm that the workers.dev and preview addresses are off: it answered ${JSON.stringify(answer)}.`
    );
  }
}

async function deploy() {
  const { mode, site, dryRun } = readArguments();
  refuseUnfitBuild({ mode, site, dryRun });
  const access = dryRun ? undefined : readCloudflareAccess();
  forgetCloudflareVariables();
  const cloudflare = access && cloudflareClient(access);
  const route = access && (await readRoute(cloudflare, { site, accountId: access.accountId }));

  buildSite(mode);
  const modules = await siteWorkerModules(PROJECT_FOLDER, BUILD_FOLDER);
  const metadata = uploadMetadata(site);
  if (dryRun) {
    printDryRun({ site, metadata, modules });
    return;
  }

  const workerPath = `/accounts/${access.accountId}/workers/scripts/${site.workerName}`;
  await uploadWorker(cloudflare, { workerPath, metadata, modules });
  const totalBytes = modules.reduce((total, { bytes }) => total + bytes.length, 0);
  print(
    `\nUploaded the Worker ${site.workerName} from ${describeCommit()}: ${modules.length} modules, ${totalBytes} bytes.`
  );
  await turnOtherAddressesOff(cloudflare, workerPath);
  print('Its workers.dev address and preview addresses are off.');
  if (!route.routeExists) {
    await cloudflare('POST', route.routesPath, {
      json: { pattern: routeOf(site), script: site.workerName },
    });
  }
  print(`It answers ${routeOf(site)}.`);
}

try {
  await deploy();
} catch (problem) {
  console.error(redact(problem.message));
  process.exitCode = 1;
}
