import { expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  type Abi,
  type Address,
  createPublicClient,
  createTestClient,
  createWalletClient,
  erc20Abi,
  erc4626Abi,
  getAddress,
  type Hex,
  http,
  parseEther,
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
  /** The stand-in for Aave's pool, where the venue keeps what the vault supplies. */
  aavePool: getAddress(record.aavePool),
  timelock: getAddress(record.timelock),
  /** Schedules, runs and cancels the timelock's changes: the admin Safe's stand-in. */
  adminProposer: getAddress(record.adminProposer),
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
    tokens: Record<string, string>;
    underlyingVaults: Record<string, string>;
    swapVenue: {
      poolOperator: string;
      quoter: string;
      universalRouter: string;
      permit2: string;
      pools: Record<
        string,
        { currency0: string; currency1: string; fee: number; tickSpacing: number; hooks: string }
      >;
    };
  };
  return {
    /** The world's mock coins by symbol (mUSDC, mUSDT, mDAI, ...). */
    tokens: Object.fromEntries(
      Object.entries(deployment.tokens).map(([symbol, address]) => [symbol, getAddress(address)])
    ),
    /** The Uniswap v4 venue's pools by name, the contract that put their liquidity in, and what a wallet swaps through. */
    swapVenue: {
      poolOperator: getAddress(deployment.swapVenue.poolOperator),
      quoter: getAddress(deployment.swapVenue.quoter),
      universalRouter: getAddress(deployment.swapVenue.universalRouter),
      permit2: getAddress(deployment.swapVenue.permit2),
      pools: deployment.swapVenue.pools,
    },
    reserveManager: getAddress(deployment.contracts.reserveManager),
    indexToken: getAddress(deployment.contracts.indexToken),
    /** A vault of mDAI that gives its shares, and pays them out, at once. */
    instantVault: getAddress(deployment.underlyingVaults.daiSync),
    timelock: getAddress(deployment.contracts.timelock),
    mintBurnRouter: getAddress(deployment.contracts.mintBurnRouter),
    holder: getAddress(deployment.accounts.userA),
    secondHolder: getAddress(deployment.accounts.userB),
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

/** Has the world's holder put `whole` mDAI in `instantVault`, so they hold shares to withdraw. */
export const giveInstantVaultShares = async (whole: string) => {
  const { holder, instantVault, tokens } = world();
  await sendAs(holder, {
    address: tokens.mDAI,
    abi: erc20Abi,
    functionName: 'approve',
    args: [instantVault, parseEther(whole)],
  });
  await sendAs(holder, {
    address: instantVault,
    abi: erc4626Abi,
    functionName: 'deposit',
    args: [parseEther(whole), holder],
  });
};

/** The transaction from `sender` to `to` that the chain has and has not mined, once the page has sent it. */
export const waitForUnminedTransaction = async (sender: Address, to: Address) => {
  let hash: Hex | undefined;
  await expect
    .poll(async () => {
      const { pending } = await testClient.getTxpoolContent();
      hash = Object.entries(pending)
        .filter(([from]) => from.toLowerCase() === sender.toLowerCase())
        .flatMap(([, byNonce]) => Object.values(byNonce))
        .find((transaction) => transaction.to?.toLowerCase() === to.toLowerCase())?.hash;
      return hash;
    })
    .toBeDefined();
  return hash!;
};

/** Whether a transaction did what it was sent for, once it is mined. */
export const succeeded = async (hash: Hex) =>
  (await publicClient.waitForTransactionReceipt({ hash })).status === 'success';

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
 * Reverts to `snapshotId` with mining off, drops what is still waiting, and only then turns automatic mining back on.
 * A transaction mined while a revert runs, or just after it, stays on the reverted chain: anvil can keep that one block
 * on top with the blocks below it gone, and every later test in the run reads a chain that is not as it was found.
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
 * next one.
 *
 * When `body` fails or the test times out, the snapshot stays open: the page may still be sending, so the shared
 * `test` fixture (`./test.ts`) reverts it once the page is closed and can send nothing more.
 */
export const onSnapshot = async (body: () => Promise<void>) => {
  const snapshotId = await testClient.snapshot();
  openSnapshots.push(snapshotId);
  await body();
  const index = openSnapshots.indexOf(snapshotId);
  if (index !== -1) {
    openSnapshots.splice(index);
    await revertTo(snapshotId);
  }
};

/**
 * Runs `body` with automatic mining off, so the test mines each block itself, and turns it back on once `body` is done.
 *
 * When `body` fails, mining stays off: the page may still be sending, as a split's second request after its first is
 * mined, and what it sends then waits unmined until the fixture's revert drops it. It runs inside `onSnapshot`, whose
 * fixture revert is what turns mining back on after a failure.
 */
export const withMiningPaused = async <Result>(body: () => Promise<Result>) => {
  if (openSnapshots.length === 0) {
    throw new Error(
      'withMiningPaused runs inside onSnapshot, whose revert resumes mining after a failure.'
    );
  }
  await testClient.setAutomine(false);
  const result = await body();
  await testClient.setAutomine(true);
  return result;
};

/** Puts the chain back to before the oldest snapshot `onSnapshot` left open. */
export const revertOpenSnapshots = async () => {
  const oldest = openSnapshots[0];
  if (oldest == null) return;
  openSnapshots.length = 0;
  await revertTo(oldest);
};
