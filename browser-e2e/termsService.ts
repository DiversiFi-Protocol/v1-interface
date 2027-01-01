import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Address } from 'viem';

import { RPC_URL } from './chain';
import { checkout, STATE } from './indexer';
import { TERMS_SERVICE_PORT } from './servers';

/**
 * DiversiFi's own terms service (dfi-indexer's `terms/server.ts`), run against the private chain, so a signature is
 * checked and saved by the program that does it on the live site. `DFI_INDEXER_DIR` is a dfi-indexer checkout with its
 * packages installed, by default the one beside this repository.
 *
 * It saves to an S3 server in the place of Cloudflare R2: `versitygw`, which dfi-indexer's own journeys use too, in the
 * version that checkout's `flake.lock` pins, brought by Nix. As R2 does, it checks the signature of each request and
 * refuses to write over an object when the request says so.
 *
 * Plain version: this starts the real program that keeps the signed terms, and a stand-in for the online storage it
 * keeps them in, and stops both again.
 */
const BUCKET = 'signed-terms';
const BUCKET_KEY = { id: 'test-key-id', secret: 'test-key-secret' };
const LOG = path.join(STATE, 'terms-service.log');

/** One saved acceptance, as the service writes it. */
export type SavedAcceptance = {
  account: string;
  fingerprint: string;
  version: string;
  message: string;
  signature: string;
  receivedAt: string;
};

const freePort = async () => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
};

export const startTermsService = async () => {
  const indexer = checkout('DFI_INDEXER_DIR', 'dfi-indexer', 'terms/server.ts');
  const bucketServer = path.join(
    execFileSync(
      'nix',
      ['build', '--no-link', '--print-out-paths', '--inputs-from', indexer, 'nixpkgs#versitygw'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }
    ).trim(),
    'bin/versitygw'
  );
  // Not under the checkout: a Unix socket's path has room for about a hundred characters.
  const directory = mkdtempSync(path.join(tmpdir(), 'dfi-terms-'));
  const socket = path.join(directory, 'service.sock');
  // The server keeps a bucket as a folder and each object as a file named by its key: `<fingerprint>/<account>`.
  const buckets = path.join(directory, 'buckets');
  const bucket = path.join(buckets, BUCKET);
  const storagePort = await freePort();
  const storageUrl = `http://127.0.0.1:${storagePort}`;
  let service: ChildProcess | undefined;
  let storage: ChildProcess | undefined;

  // The service listens on a Unix socket behind a web server; this is that web server, and it answers 502 while the
  // service is down.
  const front = createServer((request, response) => {
    const { method, url, headers } = request;
    const onward = httpRequest({ socketPath: socket, method, path: url, headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    });
    onward.on('error', () => response.writeHead(502).end());
    request.pipe(onward);
  });

  /** Starts a program that writes to the log, and returns once `isUp` finds it answering. */
  const start = async (
    what: string,
    program: string,
    parameters: string[],
    environment: Record<string, string>,
    isUp: () => Promise<boolean>
  ) => {
    const log = openSync(LOG, 'a');
    const started = spawn(program, parameters, {
      stdio: ['ignore', log, log],
      env: { ...process.env, ...environment },
    });
    closeSync(log);
    const giveUpAt = Date.now() + 30_000;
    while (!(await isUp().catch(() => false))) {
      if (started.exitCode != null || Date.now() > giveUpAt) {
        started.kill('SIGKILL');
        throw new Error(`${what} did not start:\n${readFileSync(LOG, 'utf8').slice(-3000)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return started;
  };

  const kill = async (program: ChildProcess | undefined) => {
    if (program == null || program.exitCode != null || program.signalCode != null) return;
    program.kill('SIGKILL');
    await once(program, 'exit');
  };

  /** Stops the service, as when it crashed or its computer is restarting. */
  const goDown = async () => {
    await kill(service);
    rmSync(socket, { force: true });
  };

  /** Starts the service, and returns once it answers. */
  const comeUp = async () => {
    service = await start(
      'The terms service',
      'node',
      [path.join(indexer, 'terms/server.ts')],
      {
        DFI_RPC_URL: RPC_URL,
        DFI_TERMS_BUCKET_URL: `${storageUrl}/${BUCKET}`,
        DFI_TERMS_ACCESS_KEY_ID: BUCKET_KEY.id,
        DFI_TERMS_SECRET_ACCESS_KEY: BUCKET_KEY.secret,
        DFI_TERMS_SOCKET: socket,
      },
      async () => (await fetch(`http://127.0.0.1:${TERMS_SERVICE_PORT}/`)).status === 404
    );
  };

  /** Takes the storage away while the service stays up. */
  const loseStorage = () => kill(storage);

  /** Starts the storage, with what it held before. */
  const regainStorage = async () => {
    storage = await start(
      'The storage',
      bucketServer,
      [
        ...['--port', `127.0.0.1:${storagePort}`, '--region', 'auto'],
        ...['--access', BUCKET_KEY.id, '--secret', BUCKET_KEY.secret],
        ...['--quiet', 'posix', buckets],
      ],
      {},
      async () => (await fetch(storageUrl)).status > 0
    );
  };

  const stop = async () => {
    try {
      await goDown();
      front.close();
      await loseStorage();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  };

  try {
    mkdirSync(bucket, { recursive: true });
    await regainStorage();
    front.listen(TERMS_SERVICE_PORT, '127.0.0.1');
    await once(front, 'listening');
    await comeUp();
  } catch (error) {
    await stop();
    throw error;
  }

  return {
    goDown,
    comeUp,
    loseStorage,
    regainStorage,
    stop,
    /** What the service has saved for `account`, oldest first, read from the storage's files. */
    acceptancesOf: (account: Address) =>
      readdirSync(bucket, { recursive: true, encoding: 'utf8' })
        .filter((key) => path.basename(key) === account.toLowerCase())
        .map((key) => JSON.parse(readFileSync(path.join(bucket, key), 'utf8')) as SavedAcceptance)
        .sort((one, other) => one.receivedAt.localeCompare(other.receivedAt)),
    /** Forgets every acceptance, so each test starts with accounts that have signed nothing. */
    forgetAll: () => {
      for (const name of readdirSync(bucket)) {
        rmSync(path.join(bucket, name), { recursive: true });
      }
    },
  };
};

export type TermsService = Awaited<ReturnType<typeof startTermsService>>;
