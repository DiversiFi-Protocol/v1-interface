/**
 * The module `scripts/site-worker.mjs` writes beside the Worker for each build: every file of the app build, by its
 * address (`/index.html`, `/assets/index-<hash>.js`), with the bytes of its data module.
 */
export type SiteFile = {
  body: ArrayBuffer;
  /** The `Content-Type` it is served with. */
  type: string;
  /** The `Cache-Control` it is served with. */
  cache: string;
  /** Its strong ETag, quoted, from its contents. */
  etag: string;
};

export declare const SITE_FILES: ReadonlyMap<string, SiteFile>;
