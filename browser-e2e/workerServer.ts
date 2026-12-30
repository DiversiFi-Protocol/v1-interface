import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';

import { serveThroughWorker } from './servers';

/** Serves a build through the site's own Worker while a spec needs it, beside what the config serves. */
export const startWorker = async (options: Parameters<typeof serveThroughWorker>[0]) => {
  const server: ChildProcess = spawn(serveThroughWorker(options), {
    shell: true,
    detached: true,
  });
  const stop = async () => {
    if (server.exitCode != null || server.signalCode != null) return;
    // The shell and the runtime it started are one process group.
    process.kill(-server.pid!);
    await once(server, 'exit');
  };

  const site = `http://127.0.0.1:${options.port}`;
  const giveUpAt = Date.now() + 45_000;
  const answers = async () => (await fetch(site)).ok;
  while (!(await answers().catch(() => false))) {
    if (server.exitCode != null || Date.now() > giveUpAt) {
      await stop();
      throw new Error(
        `The Worker of the ${options.site} site did not start on port ${options.port}.`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { site, stop };
};
