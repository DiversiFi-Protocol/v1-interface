import { createElement, type ComponentType } from 'react';

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer, type Plugin } from 'vite';

/*
 * The versions of the terms an account signs. Each version is two files in src/terms/versions: the exact text of the
 * signed documents (.txt), and its name, documents, dates and the SHA-256 of that text (.json), which the signed
 * message carries as its fingerprint. The text is kept so that what a signature accepted can be read back and its
 * fingerprint worked out again with `sha256sum`, without this code.
 *
 * Plain version: every edition of the terms is saved word for word with a code worked out from those words. If a word
 * on a terms page changes and no new edition was saved, the check here refuses.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const VERSIONS = path.join(ROOT, 'src/terms/versions');
const CURRENT_VERSION_FILE = path.join(ROOT, 'src/terms/currentVersion.ts');
const SITE = 'https://app.diversifi.tech';
/** Where every deployed copy of the site says which version it serves (`src/lib/transacting/siteAnswer.ts`). */
const SITE_VERSION_PATH = '/terms-version.json';
/** The names the terms service accepts (dfi-indexer, docs/reference/terms.md). */
const VERSION_NAME =
  /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}( \(\d{1,2}\))?$/;

type TermsVersion = {
  version: string;
  documents: { title: string; path: string; lastUpdated: string }[];
  sha256: string;
};
type SignedDocument = { path: string; Page: ComponentType };

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
};

/** A page's words, one line for each paragraph, heading or list item, each link followed by the address it opens. */
const wordsOf = (Page: ComponentType) =>
  renderToStaticMarkup(createElement(Page))
    .replace(/<a [^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>/g, '$2 [$1]')
    .replace(/<\/?(h[1-6]|p|ul|li)( [^>]*)?>/g, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity])
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '');

/** The signed documents as their pages say them now, and the version the app is set to. */
const readPages = async () => {
  const server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    resolve: { alias: { '@': path.join(ROOT, 'src') } },
  });
  try {
    const { SIGNED_TERMS_DOCUMENTS } = (await server.ssrLoadModule(
      '/src/terms/signedDocuments.ts'
    )) as { SIGNED_TERMS_DOCUMENTS: readonly SignedDocument[] };
    const documents = SIGNED_TERMS_DOCUMENTS.map((document) => {
      const words = wordsOf(document.Page);
      const lastUpdated = words
        .map((line) => /^Last updated: (.+)$/.exec(line)?.[1])
        .find((date) => date != null);
      if (lastUpdated == null) throw new Error(`${document.path} says no "Last updated:" date.`);
      return { title: words[0], path: document.path, lastUpdated, words };
    });
    return {
      text: documents
        .map(({ path: address, words }) => `${[`${SITE}${address}`, ...words].join('\n\n')}\n`)
        .join('\n\n'),
      documents: documents.map(({ title, path: address, lastUpdated }) => ({
        title,
        path: address,
        lastUpdated,
      })),
    };
  } finally {
    await server.close();
  }
};

/** `December 2026 (2)` is saved as `december-2026-2`. */
const fileNameOf = (version: string) =>
  version.toLowerCase().replace(/[()]/g, '').replaceAll(' ', '-');

const readVersion = (fileName: string) => ({
  record: JSON.parse(readFileSync(path.join(VERSIONS, `${fileName}.json`), 'utf8')) as TermsVersion,
  text: readFileSync(path.join(VERSIONS, `${fileName}.txt`), 'utf8'),
});

const currentFileName = () => {
  const fileName = /versions\/([a-z0-9-]+)\.json/.exec(
    readFileSync(CURRENT_VERSION_FILE, 'utf8')
  )?.[1];
  if (fileName == null) throw new Error(`${CURRENT_VERSION_FILE} names no version.`);
  return fileName;
};

export const readCurrentVersion = () => readVersion(currentFileName()).record;

/** Fails when a terms page no longer says what the current version recorded, or a saved version was edited. */
export const checkTermsVersion = async () => {
  for (const file of readdirSync(VERSIONS).filter((name) => name.endsWith('.json'))) {
    const { record, text } = readVersion(path.basename(file, '.json'));
    if (sha256(text) !== record.sha256) {
      throw new Error(
        `The saved text of the terms version ${record.version} does not match its fingerprint. Accounts signed ` +
          `that fingerprint, so restore src/terms/versions/${path.basename(file, '.json')}.txt and .json.`
      );
    }
  }

  const current = readVersion(currentFileName());
  const pages = await readPages();
  if (pages.text !== current.text) {
    const recorded = current.text.split('\n');
    const now = pages.text.split('\n');
    const changed = now.findIndex((line, index) => line !== recorded[index]);
    throw new Error(
      `A terms page no longer says what the version ${current.record.version} recorded, so an account would accept ` +
        `words it did not sign.\n` +
        `  recorded: ${(recorded[changed] ?? '(nothing)').slice(0, 300)}\n` +
        `  now:      ${(now[changed] ?? '(nothing)').slice(0, 300)}\n` +
        `Record a new version, which every account then signs: pnpm terms:record "January 2027"`
    );
  }
  return current.record;
};

/** Saves what the pages say now as `version` and makes it the one the app asks accounts to sign. */
export const recordTermsVersion = async (version: string) => {
  if (!VERSION_NAME.test(version)) {
    throw new Error(
      'Name the version by its month, such as "January 2027", or "January 2027 (2)" for the second in one month.'
    );
  }
  const fileName = fileNameOf(version);
  if (existsSync(path.join(VERSIONS, `${fileName}.json`))) {
    throw new Error(
      `The version ${version} is recorded already, and accounts may have signed it. Give the new one its own name.`
    );
  }
  const { text, documents } = await readPages();
  const record: TermsVersion = { version, documents, sha256: sha256(text) };
  writeFileSync(path.join(VERSIONS, `${fileName}.txt`), text);
  writeFileSync(path.join(VERSIONS, `${fileName}.json`), `${JSON.stringify(record, null, 2)}\n`);
  writeFileSync(
    CURRENT_VERSION_FILE,
    `/** The version of the terms the app asks accounts to sign, written by \`pnpm terms:record\`. */\n` +
      `export { default as CURRENT_TERMS } from './versions/${fileName}.json';\n`
  );
  return record;
};

const LOCAL_CHAIN_ID = '31337';

const requireServiceAddress = (environment: Record<string, string | undefined>) => {
  if (environment.VITE_CHAIN_ID === LOCAL_CHAIN_ID) return;
  const address = environment.VITE_TERMS_SERVICE_URL?.trim() ?? '';
  if (!/^https?:$/.test(URL.canParse(address) ? new URL(address).protocol : '')) {
    throw new Error(
      `VITE_TERMS_SERVICE_URL must name the signed-terms service in a build for a public chain, and it is ` +
        `${address === '' ? 'missing' : `"${address}"`}. Without it nobody could transact on the site.`
    );
  }
};

/**
 * Holds every build to the terms: one for a public chain fails without the address of the signed-terms service, and
 * any build fails when a terms page changed without a new version. The site then says which version it serves at
 * `/terms-version.json`, which an open tab compares with its own before it sends.
 */
export const termsVersion = (): Plugin => {
  let isBuild = false;
  return {
    name: 'dfi-terms-version',
    configResolved(config) {
      isBuild = config.command === 'build';
      if (isBuild) requireServiceAddress(config.env);
    },
    async buildStart() {
      if (isBuild) await checkTermsVersion();
    },
    generateBundle() {
      const { version, sha256: fingerprint } = readCurrentVersion();
      this.emitFile({
        type: 'asset',
        fileName: SITE_VERSION_PATH.slice(1),
        source: JSON.stringify({ version, fingerprint }),
      });
    },
    configureServer(server) {
      server.middlewares.use(SITE_VERSION_PATH, (_request, response) => {
        const { version, sha256: fingerprint } = readCurrentVersion();
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ version, fingerprint }));
      });
    },
  };
};
