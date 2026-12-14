import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  type Abi,
  type Address,
  createPublicClient,
  createTestClient,
  createWalletClient,
  erc20Abi,
  getAddress,
  type Hex,
  http,
} from 'viem';
import { hardhat } from 'viem/chains';

/**
 * The private chain the browser tests run against, read from the wiring `scripts/usd-prime-e2e-chain.sh` wrote for
 * the app, so the tests and the page always talk to the same chain and the same contracts. Ported from v2-interface's
 * `browser-e2e/chain.ts`.
 *
 * Plain version: this reads which test chain the app was pointed at, so the test checks the same chain the page
 * shows.
 */
const WIRING_FILE = fileURLToPath(new URL('../.env.e2e.local', import.meta.url));

const readWiring = (): Record<string, string> => {
  let text: string;
  try {
    text = readFileSync(WIRING_FILE, 'utf8');
  } catch {
    throw new Error(
      `No browser test chain: ${WIRING_FILE} is missing. Run \`pnpm e2e:chain\` first.`
    );
  }
  return Object.fromEntries(
    text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#') && line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
  );
};

export const wiring = readWiring();

export const RPC_URL = wiring.VITE_LOCAL_RPC_URL;
const sharedDevnetPorts = ['8546', '8555'];
if (sharedDevnetPorts.includes(new URL(RPC_URL).port)) {
  throw new Error(`${RPC_URL} is a shared devnet; the browser tests only run on their own chain.`);
}

/** The USD Prime deployment the chain script recorded (dfi-vaults' `deployments/usd-prime-devnet.json`). */
const record = JSON.parse(readFileSync(wiring.E2E_USD_PRIME_RECORD, 'utf8')) as Record<
  string,
  string
>;

export const USD_PRIME = {
  vault: getAddress(record.core),
  depositScreener: getAddress(record.depositScreener),
  withdrawalScreener: getAddress(record.withdrawalScreener),
  usdc: getAddress(record.usdc),
  lens: getAddress(record.lens),
  venue: getAddress(record.venue),
  timelock: getAddress(record.timelock),
  feeRecipient: getAddress(record.feeRecipient),
  borrowerDrawer: getAddress(record.borrowerDrawer),
  borrowerReceiver: getAddress(record.borrowerReceiver),
  borrowerId: BigInt(record.borrowerId),
};

/** The DiversiFi world's contracts and role accounts on this chain, from the record the app is built with. */
export const world = () => {
  const deployment = JSON.parse(wiring.E2E_DIVERSIFI_DEPLOYMENT) as {
    contracts: Record<string, string>;
    accounts: Record<string, string>;
  };
  return {
    reserveManager: getAddress(deployment.contracts.reserveManager),
    indexToken: getAddress(deployment.contracts.indexToken),
    timelock: getAddress(deployment.contracts.timelock),
    mintBurnRouter: getAddress(deployment.contracts.mintBurnRouter),
    holder: getAddress(deployment.accounts.userA),
    admin: getAddress(deployment.accounts.admin),
    maintainer: getAddress(deployment.accounts.maintainer),
    governanceMultisig: getAddress(deployment.accounts.governanceMultisig),
  };
};

/** The devnet's accounts, unlocked on anvil, in the roles dfi-vaults' deploy gives them. */
export const ACCOUNTS = {
  operator: getAddress(record.operator),
  whitelistedDepositor: getAddress(record.whitelistedDepositor),
  screenedDepositor: getAddress(record.screenedDepositor),
};

/*
 * No cached block number, since a reverted snapshot leaves a cached one too high, and a short polling interval, since
 * this chain mines each transaction as it is sent.
 */
export const publicClient = createPublicClient({
  chain: hardhat,
  transport: http(RPC_URL),
  cacheTime: 0,
  pollingInterval: 50,
});
export const testClient = createTestClient({
  chain: hardhat,
  mode: 'anvil',
  transport: http(RPC_URL),
});

/** What `owner` holds of `token`, in the token's own units. */
export const balanceOf = (token: Address, owner: Address) =>
  publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [owner],
  });

/** Sends a call as one of the unlocked accounts, with gas to spare, and waits for it to land. */
export const sendAs = async (
  account: Address,
  call: { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] }
) => {
  const wallet = createWalletClient({ account, chain: hardhat, transport: http(RPC_URL) });
  const gas =
    ((await publicClient.estimateContractGas({
      ...call,
      args: call.args ?? [],
      account,
    } as never)) *
      125n) /
    100n;
  const hash = await wallet.writeContract({ ...call, args: call.args ?? [], gas } as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${call.functionName} reverted`);
  return receipt;
};

/** Drops every transaction the chain was sent and has not mined. */
const dropWaitingTransactions = async () => {
  const { pending, queued } = await testClient.getTxpoolContent();
  for (const byNonce of [...Object.values(pending), ...Object.values(queued)]) {
    for (const transaction of Object.values(byNonce)) {
      await testClient.dropTransaction({ hash: transaction.hash });
    }
  }
};

/**
 * Runs `body` with automatic mining off, so the test mines each block itself, and turns it back on afterwards.
 *
 * Whatever is still waiting by then, as when `body` failed before mining it, is dropped first. Mining it as automatic
 * mining resumes would race the revert that follows: anvil can then keep that one block on top of the reverted chain
 * with the blocks below it gone, and every later test in the run reads a chain that is not as it was found.
 */
export const withMiningPaused = async <Result>(body: () => Promise<Result>) => {
  await testClient.setAutomine(false);
  try {
    return await body();
  } finally {
    await dropWaitingTransactions();
    await testClient.setAutomine(true);
  }
};

/**
 * Reverts to `snapshotId` with mining off, and drops what is waiting before mining resumes. The page is still open
 * while `onSnapshot` reverts and can send a transaction then, which mined during the revert would break the chain as
 * `withMiningPaused` says.
 */
const revertTo = async (snapshotId: Hex) => {
  await testClient.setAutomine(false);
  await testClient.revert({ id: snapshotId });
  await dropWaitingTransactions();
  await testClient.setAutomine(true);
};

/** The snapshots `onSnapshot` has taken and not yet reverted, oldest first. */
const openSnapshots: Hex[] = [];

/**
 * Runs `body` and then puts the chain back exactly as it was, so a test that changes it leaves nothing behind for the
 * next one. A test that times out never reaches the `finally`, so the snapshot is also recorded and the shared `test`
 * fixture (`./test.ts`) reverts whatever is still open.
 */
export const onSnapshot = async (body: () => Promise<void>) => {
  const snapshotId = await testClient.snapshot();
  openSnapshots.push(snapshotId);
  try {
    await body();
  } finally {
    const index = openSnapshots.indexOf(snapshotId);
    if (index !== -1) {
      openSnapshots.splice(index);
      await revertTo(snapshotId);
    }
  }
};

/** Puts the chain back to before the oldest snapshot `onSnapshot` left open. */
export const revertOpenSnapshots = async () => {
  const oldest = openSnapshots[0];
  if (oldest == null) return;
  openSnapshots.length = 0;
  await revertTo(oldest);
};
