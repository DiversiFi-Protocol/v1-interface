import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Address } from 'viem';

import { RPC_URL } from './chain';
import { checkout, startPostgres, STATE } from './postgres';
import { TERMS_SERVICE_PORT } from './servers';

/**
 * DiversiFi's own terms service (dfi-indexer's `terms/server.ts`), run against the private chain on a private
 * PostgreSQL, so a signature is checked and saved by the program that does it on the live site. `DFI_INDEXER_DIR` is a
 * dfi-indexer checkout with its packages installed, by default the one beside this repository.
 *
 * Plain version: this starts the real program that keeps the signed terms, and stops it again.
 */
const DATABASE = 'dfi_terms';
const LOG = path.join(STATE, 'terms-service.log');

/** One saved acceptance, as the service's table holds it. */
export type SavedAcceptance = {
  account: string;
  fingerprint: string;
  version: string;
  message: string;
  signature: string;
};

type DatabaseClient = {
  connect(): Promise<void>;
  end(): Promise<void>;
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
};

export const startTermsService = async () => {
  const indexer = checkout('DFI_INDEXER_DIR', 'dfi-indexer', 'terms/server.ts');
  // The database client is the service's own package; this repository has none.
  const { Client } = createRequire(path.join(indexer, 'package.json'))('pg') as {
    Client: new (settings: { connectionString: string }) => DatabaseClient;
  };
  // Not under the checkout: a Unix socket's path has room for about a hundred characters.
  const directory = mkdtempSync(path.join(tmpdir(), 'dfi-terms-'));
  const socket = path.join(directory, 'service.sock');
  const postgres = startPostgres();
  let service: ChildProcess | undefined;
  let records: DatabaseClient | undefined;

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

  const isUp = () =>
    fetch(`http://127.0.0.1:${TERMS_SERVICE_PORT}/`).then(
      ({ status }) => status === 404,
      () => false
    );

  /** Stops the service, as when it crashed or its computer is restarting. */
  const goDown = async () => {
    if (service == null || service.exitCode != null) return;
    service.kill('SIGKILL');
    await once(service, 'exit');
    service = undefined;
    rmSync(socket, { force: true });
  };

  /** Starts the service, and returns once it answers. */
  const comeUp = async () => {
    const log = openSync(LOG, 'a');
    const started = spawn('node', [path.join(indexer, 'terms/server.ts')], {
      stdio: ['ignore', log, log],
      env: {
        ...process.env,
        DFI_RPC_URL: RPC_URL,
        DATABASE_URL: postgres.connection(DATABASE, DATABASE),
        DFI_TERMS_SOCKET: socket,
      },
    });
    service = started;
    closeSync(log);
    const giveUpAt = Date.now() + 30_000;
    while (!(await isUp())) {
      if (started.exitCode != null || Date.now() > giveUpAt) {
        throw new Error(
          `The terms service did not start:\n${readFileSync(LOG, 'utf8').slice(-3000)}`
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };

  const stop = async () => {
    try {
      await goDown();
      front.close();
      await records?.end();
    } finally {
      postgres.stop();
      rmSync(directory, { recursive: true, force: true });
    }
  };

  try {
    const admin = new Client({ connectionString: postgres.connection('bots_admin', 'postgres') });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
    await admin.query(`DROP ROLE IF EXISTS ${DATABASE}`);
    await admin.query(`CREATE ROLE ${DATABASE} LOGIN`);
    await admin.query(`CREATE DATABASE ${DATABASE}`);
    await admin.end();
    records = new Client({ connectionString: postgres.connection('bots_admin', DATABASE) });
    await records.connect();
    await records.query(readFileSync(path.join(indexer, 'terms/schema.sql'), 'utf8'));

    front.listen(TERMS_SERVICE_PORT, '127.0.0.1');
    await once(front, 'listening');
    await comeUp();
  } catch (error) {
    await stop();
    throw error;
  }

  const saved = records;
  return {
    goDown,
    comeUp,
    stop,
    /** What the service has saved for `account`, oldest first, read from its database. */
    acceptancesOf: async (account: Address) => {
      const { rows } = await saved.query(
        `SELECT account, fingerprint, version, message, signature FROM acceptances
         WHERE account = $1 ORDER BY received_at`,
        [account.toLowerCase()]
      );
      return rows as SavedAcceptance[];
    },
    /** Forgets every acceptance, so each test starts with accounts that have signed nothing. */
    forgetAll: () => saved.query('TRUNCATE acceptances'),
  };
};

export type TermsService = Awaited<ReturnType<typeof startTermsService>>;
