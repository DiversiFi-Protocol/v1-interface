/**
 * The Workers that serve app.diversifi.tech and testnet.diversifi.tech (`docs/reference/serving.md`): each one's
 * settings, and its modules built from one app build. The local test server (`scripts/serve-site.mjs`) and the deploy
 * (`scripts/deploy-site.mjs`) both take the Worker from here, so the browser tests run exactly what a deploy uploads.
 *
 * The Worker carries the build's files itself, one data module per file, beside `worker/index.ts` and a generated
 * `site-files.js` that maps each address to its file, type, cache rule and ETag (decided in
 * `docs/decisions/2026-12-28-the-worker-carries-the-sites-files.md`).
 *
 * Plain version: this packs the app's files into the small program in front of the site, so the same package is
 * tested on this computer and sent to Cloudflare.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { build } from 'vite';

/** Each site by the Vite mode its app is built in. */
export const SITES = {
  mainnet: {
    hostname: 'app.diversifi.tech',
    workerName: 'v1-interface',
    chainId: '1',
    settings: { BYPASS_GEOLOCATION_CHECK: 'false' },
  },
  testnet: {
    hostname: 'testnet.diversifi.tech',
    workerName: 'v1-interface-testnet',
    chainId: '11155111',
    settings: { BYPASS_GEOLOCATION_CHECK: 'true' },
  },
};

export const ZONE_NAME = 'diversifi.tech';
export const COMPATIBILITY_DATE = '2026-03-10';
export const MAIN_MODULE = 'worker.js';
const FILES_MODULE = 'site-files.js';

// Every kind of file the build holds today. Any other stops the build, so a new kind of file is never served with a
// guessed type; add it here when the build gains one.
const FILE_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
};

// Vite names a file it writes under assets/ by a hash of its contents, so a browser may keep one for a year: a changed
// file gets a new name. Every other file is checked again on each visit, which is the rule Cloudflare's own file serving
// applies.
const NAMED_BY_ITS_CONTENTS = /^\/assets\/.+-[\w-]{8}\.\w+$/;
const KEPT_FOR_A_YEAR = 'public, max-age=31536000, immutable';
const CHECKED_ON_EACH_VISIT = 'public, max-age=0, must-revalidate';

/** Each file of the app build in `buildFolder` as its address, its data module's name and its bytes. */
function siteFiles(buildFolder) {
  const files = readdirSync(buildFolder, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => {
      const address = `/${relative(buildFolder, path).split(sep).join('/')}`;
      const type = FILE_TYPES[extname(path)];
      if (type === undefined) {
        throw new Error(
          `${address} has no content type in scripts/site-worker.mjs; add its kind of file there.`
        );
      }
      const bytes = readFileSync(path);
      return {
        address,
        module: `site${address}`,
        bytes,
        type,
        cache: NAMED_BY_ITS_CONTENTS.test(address) ? KEPT_FOR_A_YEAR : CHECKED_ON_EACH_VISIT,
        etag: `"${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}"`,
      };
    });
  if (!files.some((file) => file.address === '/index.html')) {
    throw new Error(`${buildFolder} holds no index.html; build the app first.`);
  }
  return files;
}

function filesModule(files) {
  const imports = files.map(
    (file, index) => `import file${index} from ${JSON.stringify(`./${file.module}`)};`
  );
  const entries = files.map(
    ({ address, type, cache, etag }, index) =>
      `  [${JSON.stringify(address)}, { body: file${index}, ...${JSON.stringify({ type, cache, etag })} }],`
  );
  return `${imports.join('\n')}\n\nexport const SITE_FILES = new Map([\n${entries.join('\n')}\n]);\n`;
}

/** `worker/index.ts` as one ES module, by the app's own bundler. */
async function workerModule(projectFolder) {
  const [output] = await build({
    configFile: false,
    root: projectFolder,
    logLevel: 'warn',
    publicDir: false,
    build: {
      lib: { entry: 'worker/index.ts', formats: ['es'], fileName: () => MAIN_MODULE },
      write: false,
      minify: false,
      target: 'es2022',
      reportCompressedSize: false,
      rollupOptions: {
        // Generated per build beside the Worker, so it stays a separate module.
        external: (id) => id === `./${FILES_MODULE}`,
        // Rollup would otherwise rewrite that import relative to its output folder.
        makeAbsoluteExternalsRelative: false,
      },
    },
  });
  const chunks = output.output.filter((item) => item.type === 'chunk');
  if (chunks.length !== 1) {
    throw new Error(`The Worker built into ${chunks.length} modules, not one.`);
  }
  return Buffer.from(chunks[0].code);
}

/**
 * The Worker's modules for the app build in `buildFolder`: the Worker itself (`MAIN_MODULE`) first, the file map, and
 * one data module per file, each `{ name, type, bytes }`, with `type` one of `esModule` and `data`.
 */
export async function siteWorkerModules(projectFolder, buildFolder) {
  const files = siteFiles(buildFolder);
  return [
    { name: MAIN_MODULE, type: 'esModule', bytes: await workerModule(projectFolder) },
    { name: FILES_MODULE, type: 'esModule', bytes: Buffer.from(filesModule(files)) },
    ...files.map((file) => ({ name: file.module, type: 'data', bytes: file.bytes })),
  ];
}
