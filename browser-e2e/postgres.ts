import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Where the browser tests keep what they start: the chain, databases, logs. Never committed. */
export const STATE = path.join(REPO_ROOT, '.e2e');

/** The checkout named by `variable`, or the one beside this repository, known by a file it has: `proof`. */
export const checkout = (variable: string, sibling: string, proof: string) => {
  const directory = path.resolve(process.env[variable] ?? path.join(REPO_ROOT, '..', sibling));
  if (!existsSync(path.join(directory, proof))) {
    throw new Error(`No ${proof} in ${directory}; set ${variable} to a ${sibling} checkout.`);
  }
  return directory;
};

/**
 * Starts a private PostgreSQL the way the devnet does, with dfi-bot-status's `transactions-db.sh` (`DFI_BOT_STATUS_DIR`,
 * by default the checkout beside this repository). `connection` is where a role reaches a database of it; the role
 * `bots_admin` may do anything.
 */
export const startPostgres = () => {
  const botStatus = checkout('DFI_BOT_STATUS_DIR', 'dfi-bot-status', 'scripts/transactions-db.sh');
  const database = (command: string) =>
    execFileSync('bash', [path.join(botStatus, 'scripts/transactions-db.sh'), command], {
      env: { ...process.env, BOT_TRANSACTIONS_DB_DIR: path.join(STATE, 'postgres') },
      encoding: 'utf8',
      // The server it starts outlives the script, and would hold a captured stderr open.
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  const stop = () => {
    database('stop');
  };

  mkdirSync(STATE, { recursive: true });
  try {
    database('start');
    const socket = /host=(\S+)/.exec(database('writer-url'))?.[1];
    if (socket == null) throw new Error('PostgreSQL gave no socket to connect to.');
    const connection = (role: string, name: string) =>
      `postgresql://${role}@localhost/${name}?host=${socket}&port=5432`;
    return { connection, stop };
  } catch (error) {
    stop();
    throw error;
  }
};
