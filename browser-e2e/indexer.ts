import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { publicClient, RPC_URL, wiring } from './chain';
import { INDEXER_PORT } from './servers';

/**
 * DiversiFi's own indexer (dfi-indexer), run against the private chain on a private PostgreSQL, so the page reads the
 * history a deployed indexer would serve rather than a written-down answer. It runs from a copy under `.e2e/`, so
 * neither checkout is written.
 *
 * DFI_INDEXER_DIR is a dfi-indexer checkout with its packages installed and DFI_BOT_STATUS_DIR a dfi-bot-status
 * checkout, whose `transactions-db.sh` runs PostgreSQL the way the devnet does; both default to the directories of
 * those names beside this repository.
 *
 * Plain version: this starts the real history service on the test chain, and stops it again.
 */
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
/** Where the browser tests keep what they start: the chain, databases, logs. Never committed. */
export const STATE = path.join(REPO_ROOT, '.e2e');
const COPY = path.join(STATE, 'indexer');
const LOG = path.join(STATE, 'indexer.log');
const POINTS_SCHEDULE = path.join(STATE, 'points-schedule.json');

/** The checkout named by `variable`, or the one beside this repository, known by a file it has: `proof`. */
export const checkout = (variable: string, sibling: string, proof: string) => {
  const directory = path.resolve(process.env[variable] ?? path.join(REPO_ROOT, '..', sibling));
  if (!existsSync(path.join(directory, proof))) {
    throw new Error(`No ${proof} in ${directory}; set ${variable} to a ${sibling} checkout.`);
  }
  return directory;
};

/** The parts read of the indexer's `/v1/status`, which says which block its answers run through. */
type IndexerStatus = { ready: boolean; indexedThrough: { blockNumber: number | string } | null };

/**
 * A points schedule in the shape of dfi-indexer's `DFI_POINTS_SCHEDULE_FILE` (its `docs/reference/points.md`, "The
 * schedule file"): which Uniswap v4 pools earn points, from which block the points sources read, and each pool's
 * periods with their daily points.
 */
export type PointsSchedule = {
  chainId: number;
  startBlock: number;
  activities: {
    id: string;
    kind: 'uniswap-v4-liquidity';
    weights: { liquidity: number; token0: number; token1: number };
    pools: { poolId: string; periods: { start: number; end: number; pointsPerDay: string }[] }[];
  }[];
};

/**
 * Starts the indexer from the vault's deploy block and returns once it has indexed the chain to its head. With
 * `pointsSchedule` it also keeps the points ledger for that schedule; without one, nothing earns points.
 */
export const startIndexer = async ({
  pointsSchedule,
}: { pointsSchedule?: PointsSchedule } = {}) => {
  const indexer = checkout('DFI_INDEXER_DIR', 'dfi-indexer', 'node_modules/.bin/ponder');
  const botStatus = checkout('DFI_BOT_STATUS_DIR', 'dfi-bot-status', 'scripts/transactions-db.sh');
  const database = (command: string) =>
    execFileSync('bash', [path.join(botStatus, 'scripts/transactions-db.sh'), command], {
      env: { ...process.env, BOT_TRANSACTIONS_DB_DIR: path.join(STATE, 'postgres') },
      encoding: 'utf8',
      // The server it starts outlives the script, and would hold a captured stderr open.
      stdio: ['ignore', 'pipe', 'inherit'],
    });

  mkdirSync(COPY, { recursive: true });
  execFileSync('rsync', [
    '-a',
    '--delete',
    ...['.git', 'node_modules', '.ponder', '.e2e'].flatMap((name) => ['--exclude', name]),
    `${indexer}/`,
    `${COPY}/`,
  ]);
  rmSync(path.join(COPY, 'node_modules'), { force: true });
  symlinkSync(path.join(indexer, 'node_modules'), path.join(COPY, 'node_modules'));
  rmSync(path.join(COPY, '.ponder'), { recursive: true, force: true });
  if (pointsSchedule != null) writeFileSync(POINTS_SCHEDULE, JSON.stringify(pointsSchedule));

  let ponder: ChildProcess | undefined;
  const stop = () => {
    try {
      if (ponder?.pid != null) process.kill(-ponder.pid, 'SIGKILL');
    } catch (error) {
      // No process is left in the group to stop.
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    } finally {
      database('stop');
    }
  };

  // Whatever fails from here on, the database and the indexer are stopped again.
  try {
    database('start');
    const socket = /host=(\S+)/.exec(database('writer-url'))?.[1];
    if (socket == null) throw new Error('PostgreSQL gave no socket to connect to.');
    const connection = (role: string, name: string) =>
      `postgresql://${role}@localhost/${name}?host=${socket}&port=5432`;
    execFileSync(
      path.join(COPY, 'node_modules/.bin/tsx'),
      ['scripts/ensure-database.ts', '--fresh'],
      {
        cwd: COPY,
        env: { ...process.env, DFI_DATABASE_ADMIN_URL: connection('bots_admin', 'postgres') },
      }
    );

    const log = openSync(LOG, 'w');
    try {
      ponder = spawn(
        path.join(COPY, 'node_modules/.bin/ponder'),
        ['start', '--port', String(INDEXER_PORT), '--hostname', '127.0.0.1'],
        {
          cwd: COPY,
          // A process group of its own, so stopping it takes its workers with it.
          detached: true,
          stdio: ['ignore', log, log],
          env: {
            ...process.env,
            DFI_DEPLOYMENT_DIR: wiring.E2E_DIVERSIFI_WORLD_DIR,
            DFI_MISC_VAULTS_FILE: path.join(STATE, 'vaults.json'),
            DFI_RPC_URL: RPC_URL,
            DFI_START_BLOCK: wiring.E2E_USD_PRIME_START_BLOCK,
            DATABASE_URL: connection('dfi_indexer', 'dfi_indexer'),
            DATABASE_SCHEMA: 'e2e',
            // An unset value is left out of the child's environment, so a schedule the shell names is not read.
            DFI_POINTS_SCHEDULE_FILE: pointsSchedule == null ? undefined : POINTS_SCHEDULE,
          },
        }
      );
    } finally {
      // The child holds its own copy.
      closeSync(log);
    }
    // A program that cannot be run is reported as an event, and has no pid.
    ponder.on('error', () => {});

    // Ponder's own `/ready` answers once the finalized blocks are in, which leaves the newest for a moment later. A page
    // opened in that moment would show a series without it and not ask again for 30 seconds.
    const head = Number(await publicClient.getBlockNumber({ cacheTime: 0 }));
    const giveUpAt = Date.now() + 90_000;
    for (;;) {
      // A request that is never answered ends with the time allowed for the whole start.
      const signal = AbortSignal.timeout(Math.max(giveUpAt - Date.now(), 1));
      const ready = await fetch(`http://127.0.0.1:${INDEXER_PORT}/v1/status`, { signal })
        .then((response) => response.json() as Promise<IndexerStatus>)
        .then(
          (status) => status.ready && Number(status.indexedThrough?.blockNumber) >= head,
          () => false
        );
      if (ready) return stop;
      if (ponder.pid == null || ponder.exitCode != null || Date.now() > giveUpAt) {
        throw new Error(
          `The indexer did not become ready:\n${readFileSync(LOG, 'utf8').slice(-3000)}`
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } catch (error) {
    stop();
    throw error;
  }
};
