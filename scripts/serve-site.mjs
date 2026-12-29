/**
 * The browser tests' local server: runs the Worker a deploy would upload for a site (`scripts/site-worker.mjs`), with
 * that site's settings, over an app build, in workerd, Cloudflare's own Workers runtime, on 127.0.0.1 only.
 *
 *   node scripts/serve-site.mjs --site <mainnet|testnet> --build <app build folder> --port <port>
 *
 * The Worker's modules and its workerd config are written to `node_modules/.serve-site/<port>`, emptied first.
 * A request's `X-Test-CF-Blob` header, JSON, becomes its `request.cf`, standing in for what Cloudflare works out from
 * the visitor's address, such as the `country`; only this server reads it.
 *
 * Plain version: this runs the site on this computer the way Cloudflare runs it, for the tests.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import workerdPackage from 'workerd';

import { COMPATIBILITY_DATE, MAIN_MODULE, SITES, siteWorkerModules } from './site-worker.mjs';

// The workerd package is CommonJS and exports the binary's path for this computer as module.exports.default.
const workerdBinary = workerdPackage.default;

const PROJECT_FOLDER = fileURLToPath(new URL('..', import.meta.url));

function readFlags() {
  const { values } = parseArgs({
    options: {
      site: { type: 'string' },
      build: { type: 'string' },
      port: { type: 'string' },
    },
  });
  const site = SITES[values.site];
  if (site === undefined || values.build === undefined || !/^\d+$/.test(values.port ?? '')) {
    throw new Error(
      `Usage: node scripts/serve-site.mjs --site <${Object.keys(SITES).join('|')}> --build <folder> --port <port>`
    );
  }
  return { site, buildFolder: resolve(values.build), port: Number(values.port) };
}

// A Cap'n Proto text literal. Its escapes differ from JSON's for control characters, so those are refused.
function capnpText(value) {
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(`${JSON.stringify(value)} holds a control character.`);
  }
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function workerdConfig({ site, modules, port }) {
  const moduleLines = modules.map(
    ({ name, type }) =>
      `    (name = ${capnpText(name)}, ${type} = embed ${capnpText(`modules/${name}`)}),`
  );
  const bindingLines = Object.entries(site.settings).map(
    ([name, text]) => `    (name = ${capnpText(name)}, text = ${capnpText(text)}),`
  );
  return `using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (
  services = [(name = "site", worker = .site)],
  sockets = [(
    name = "http",
    address = ${capnpText(`127.0.0.1:${port}`)},
    http = (cfBlobHeader = "X-Test-CF-Blob"),
    service = "site",
  )],
);

const site :Workerd.Worker = (
  compatibilityDate = ${capnpText(COMPATIBILITY_DATE)},
  modules = [
${moduleLines.join('\n')}
  ],
  bindings = [
${bindingLines.join('\n')}
  ],
);
`;
}

let configPath;
try {
  const { site, buildFolder, port } = readFlags();
  const modules = await siteWorkerModules(PROJECT_FOLDER, buildFolder);
  // workerd runs the first module its config lists as the Worker's main module.
  if (modules[0].name !== MAIN_MODULE) throw new Error(`The first module is not ${MAIN_MODULE}.`);
  const workFolder = join(PROJECT_FOLDER, 'node_modules/.serve-site', String(port));
  rmSync(workFolder, { recursive: true, force: true });
  for (const { name, bytes } of modules) {
    const path = join(workFolder, 'modules', name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  }
  configPath = join(workFolder, 'config.capnp');
  writeFileSync(configPath, workerdConfig({ site, modules, port }));
  console.log(`Serving ${buildFolder} as ${site.hostname} at http://127.0.0.1:${port}/`);
} catch (problem) {
  console.error(problem.message);
  process.exit(2);
}

// --verbose prints an exception that escapes the Worker as "Uncaught", so a failing test shows its cause.
const workerd = spawn(workerdBinary, ['serve', configPath, '--verbose'], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => workerd.kill(signal));
workerd.on('exit', (code, signal) => process.exit(code ?? (signal === null ? 0 : 1)));
