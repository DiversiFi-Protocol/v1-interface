import { expect, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

import { MADE_UP_BLOCKCHAIN_KEY, modulesServedAt } from './servers';

/**
 * `pnpm deploy:mainnet` (`scripts/deploy-site.mjs`) as Cloudflare's build runs it, against a stand-in for Cloudflare's
 * API on this computer that keeps what it is sent.
 *
 * Intent (docs/decisions/2026-12-28-the-worker-carries-the-sites-files.md): what goes out is the very Worker the other
 * tests visit, with the country check on; the command never takes over an address another Worker answers, never sends
 * a build that could not work as that site, and never prints the key it is given.
 *
 * Plain version: the test runs the real publish command, but points it at a pretend Cloudflare, and looks at what
 * arrived there.
 */
const ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
const TOKEN = 'a-made-up-key-that-opens-nothing-0001';
const ZONE_ID = 'fedcba9876543210fedcba9876543210';

const ROUTES = [
  { id: '1'.repeat(32), pattern: 'app.diversifi.tech/*', script: 'v1-interface' },
  { id: '2'.repeat(32), pattern: 'testnet.diversifi.tech/*', script: 'v1-interface-testnet' },
];

type Answer = { status?: number; result?: unknown; errors?: { code: number; message: string }[] };
type Received = { call: string; authorization?: string; contentType: string; body: Buffer };

/** Cloudflare's API as far as the command uses it: `answers` is by call, and any other call is answered 404. */
const standInForCloudflare = async (answers: Record<string, Answer>) => {
  const received: Received[] = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const call = `${request.method} ${request.url}`;
    received.push({
      call,
      authorization: request.headers.authorization,
      contentType: request.headers['content-type'] ?? '',
      body: Buffer.concat(chunks),
    });
    const notFound: Answer = { status: 404, errors: [{ code: 7003, message: 'No route' }] };
    const { status = 200, result = null, errors = [] } = answers[call] ?? notFound;
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ success: status === 200, errors, messages: [], result }));
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  return {
    received,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/client/v4`,
    stop: () => server.close(),
  };
};

const READS_THE_ZONE = `GET /client/v4/zones?name=diversifi.tech&account.id=${ACCOUNT_ID}`;
const READS_ITS_ROUTES = `GET /client/v4/zones/${ZONE_ID}/workers/routes`;
const WORKER = `/client/v4/accounts/${ACCOUNT_ID}/workers/scripts/v1-interface`;
const UPLOADS = `PUT ${WORKER}?excludeScript=true&bindings_inherit=strict`;
const TURNS_OTHER_ADDRESSES_OFF = `POST ${WORKER}/subdomain`;

/** Runs the command for app.diversifi.tech with the made-up key, and returns how it ended and all it printed. */
const deployMainnet = (apiUrl: string, environment: Record<string, string> = {}) =>
  new Promise<{ exitCode: number | string; printed: string }>((ended) => {
    execFile(
      'pnpm',
      ['deploy:mainnet'],
      {
        env: {
          ...process.env,
          CLOUDFLARE_API_TOKEN: TOKEN,
          CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID,
          CLOUDFLARE_API_BASE_URL: apiUrl,
          VITE_ALCHEMY_API_KEY: MADE_UP_BLOCKCHAIN_KEY,
          ...environment,
        },
      },
      (problem, stdout, stderr) => ended({ exitCode: problem?.code ?? 0, printed: stdout + stderr })
    );
  });

const expectNoCredentialIn = (printed: string) => {
  expect(printed).not.toContain(TOKEN);
  expect(printed).not.toContain(ACCOUNT_ID);
};

test('a publish sends the Worker these tests visit, with its country check on', async () => {
  test.setTimeout(300_000);
  const cloudflare = await standInForCloudflare({
    [READS_THE_ZONE]: { result: [{ id: ZONE_ID, name: 'diversifi.tech' }] },
    [READS_ITS_ROUTES]: { result: ROUTES },
    [UPLOADS]: { result: { id: 'v1-interface' } },
    [TURNS_OTHER_ADDRESSES_OFF]: { result: { enabled: false, previews_enabled: false } },
  });
  try {
    const { exitCode, printed } = await deployMainnet(cloudflare.url);
    expect(printed).toContain('It answers app.diversifi.tech/*.');
    expect(exitCode).toBe(0);
    expectNoCredentialIn(printed);

    // The site's address already belongs to its Worker, so nothing adds it again.
    expect(cloudflare.received.map(({ call }) => call)).toEqual([
      READS_THE_ZONE,
      READS_ITS_ROUTES,
      UPLOADS,
      TURNS_OTHER_ADDRESSES_OFF,
    ]);
    for (const { authorization } of cloudflare.received)
      expect(authorization).toBe(`Bearer ${TOKEN}`);

    const [, , upload, otherAddresses] = cloudflare.received;
    const form = await new Response(new Uint8Array(upload.body), {
      headers: { 'content-type': upload.contentType },
    }).formData();
    expect(JSON.parse(form.get('metadata') as string)).toEqual({
      main_module: 'worker.js',
      compatibility_date: '2026-03-10',
      compatibility_flags: [],
      bindings: [{ type: 'plain_text', name: 'BYPASS_GEOLOCATION_CHECK', text: 'false' }],
    });
    form.delete('metadata');
    const visited = modulesServedAt(Number(process.env.E2E_WORKER_PORT ?? 5201));
    const visitedModules = readdirSync(visited, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(visited.length + 1));
    expect([...form.keys()].sort()).toEqual(visitedModules.sort());
    for (const [name, sent] of form) {
      const bytes = Buffer.from(await (sent as File).arrayBuffer());
      expect(bytes.equals(readFileSync(join(visited, name))), `${name} as visited`).toBe(true);
    }

    expect(JSON.parse(otherAddresses.body.toString())).toEqual({
      enabled: false,
      previews_enabled: false,
    });
  } finally {
    cloudflare.stop();
  }
});

test('an address another Worker answers is never taken over', async () => {
  const cloudflare = await standInForCloudflare({
    [READS_THE_ZONE]: { result: [{ id: ZONE_ID, name: 'diversifi.tech' }] },
    [READS_ITS_ROUTES]: { result: [{ ...ROUTES[0], script: 'another-worker' }, ROUTES[1]] },
  });
  try {
    const { exitCode, printed } = await deployMainnet(cloudflare.url);
    expect(exitCode).toBe(1);
    expect(printed).toContain('app.diversifi.tech/* belongs to the Worker another-worker');
    expect(cloudflare.received.map(({ call }) => call)).toEqual([READS_THE_ZONE, READS_ITS_ROUTES]);
  } finally {
    cloudflare.stop();
  }
});

test('a key Cloudflare refuses ends the publish, and is not printed', async () => {
  const cloudflare = await standInForCloudflare({
    [READS_THE_ZONE]: { status: 403, errors: [{ code: 9109, message: 'Invalid access token' }] },
  });
  try {
    const { exitCode, printed } = await deployMainnet(cloudflare.url);
    expect(exitCode).toBe(1);
    expect(printed).toContain('answered 403: 9109: Invalid access token');
    expectNoCredentialIn(printed);
    expect(cloudflare.received.map(({ call }) => call)).toEqual([READS_THE_ZONE]);
  } finally {
    cloudflare.stop();
  }
});

test('a build for the test network never goes out as app.diversifi.tech', async () => {
  const cloudflare = await standInForCloudflare({});
  try {
    const { exitCode, printed } = await deployMainnet(cloudflare.url, {
      VITE_CHAIN_ID: '11155111',
    });
    expect(exitCode).toBe(1);
    expect(printed).toContain('its build would be for chain 11155111, not 1');
    expect(cloudflare.received).toEqual([]);
  } finally {
    cloudflare.stop();
  }
});

test('a build that could not read the blockchain never goes out', async () => {
  const cloudflare = await standInForCloudflare({});
  try {
    const { exitCode, printed } = await deployMainnet(cloudflare.url, { VITE_ALCHEMY_API_KEY: '' });
    expect(exitCode).toBe(1);
    expect(printed).toContain('VITE_ALCHEMY_API_KEY is empty');
    expect(cloudflare.received).toEqual([]);
  } finally {
    cloudflare.stop();
  }
});
