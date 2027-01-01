/*
 *   pnpm terms:check                      fails when a terms page changed and no new version was recorded
 *   pnpm terms:record "January 2027"      records what the pages say now as that version
 */
import { createServer } from 'vite';

// Vite loads the TypeScript, because the Node version the repository names (.nvmrc) does not run it.
const loader = await createServer({
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const [command, version] = process.argv.slice(2);
try {
  const { checkTermsVersion, recordTermsVersion } = await loader.ssrLoadModule(
    '/scripts/termsVersion.ts'
  );
  const record =
    command === 'record' ? await recordTermsVersion(version ?? '') : await checkTermsVersion();
  console.log(`Terms version ${record.version}, fingerprint ${record.sha256}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await loader.close();
}
