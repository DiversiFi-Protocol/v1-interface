import { expect, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Address,
  createPublicClient,
  createTestClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  type Hex,
  http,
  pad,
  parseEther,
} from 'viem';
import { sepolia } from 'viem/chains';

import { SEPOLIA_COPY_PORT } from './servers';

/**
 * Sepolia's DFiUSD reserve on a private chain with Sepolia's chain id, so a test can press the testnet build's buttons
 * all the way to a mined transaction and nothing is sent to the public testnet. anvil starts from a saved copy: every
 * contract the redeem test and its page read, with the balances Sepolia held at one block.
 *
 * To save a newer copy, or after the page reads something new, run the redeem test with `E2E_RECORD_SEPOLIA_RPC` set to
 * a public Sepolia RPC, such as https://ethereum-sepolia-rpc.publicnode.com. The chain then forks Sepolia's newest
 * block, and what the run read of that block replaces the saved copy.
 *
 * Plain version: a small private copy of the test network's real contracts, so a test can redeem coins on it offline.
 */
const SAVED_COPY = fileURLToPath(new URL('./recordings/sepoliaReserve.json', import.meta.url));
const RECORD_FROM = process.env.E2E_RECORD_SEPOLIA_RPC;
const RPC_URL = `http://127.0.0.1:${SEPOLIA_COPY_PORT}`;

/** The app's own provider for Sepolia (`src/providers/Web3Provider.tsx`). */
const APP_RPC = /^https:\/\/eth-sepolia\.g\.alchemy\.com\//;

/** The reserve contract, at the same address on Ethereum and on Sepolia. */
export const RESERVE: Address = '0x8978F3A0227453Dd0821bC8A85e4bEF96DAF8327';
const DFIUSD: Address = '0xDF100b8ABd3cd41fC5cC1236AD7c6629A901AfBf';
/** An ordinary account that holds 99,870 DFiUSD on Sepolia. */
const DFIUSD_HOLDER: Address = '0xCaF1f847B6CC342f321eba0745a4989490BFCd97';

/** The part read of the file anvil keeps of what a fork at one block fetched, `~/.foundry/cache/rpc`. */
type ForkCache = {
  accounts: Record<
    Address,
    {
      balance: Hex;
      nonce: number;
      code: { LegacyAnalyzed?: { bytecode: Hex; original_len: number } } | null;
    }
  >;
  storage: Record<Address, Record<Hex, Hex>>;
};

/** Writes what the fork read as the genesis file `anvil --init` starts from. */
const saveCopy = (blockNumber: bigint) => {
  const cacheFile = path.join(homedir(), `.foundry/cache/rpc/sepolia/${blockNumber}/storage.json`);
  const { accounts, storage } = JSON.parse(readFileSync(cacheFile, 'utf8')) as ForkCache;
  const alloc = Object.entries(accounts)
    // anvil funds its own accounts itself. On Sepolia people have delegated them to other contracts.
    .filter(([, { code }]) => code == null || code.LegacyAnalyzed != null)
    .sort(([one], [other]) => one.localeCompare(other))
    .map(([address, { balance, nonce, code }]) => [
      address,
      {
        balance,
        nonce: `0x${nonce.toString(16)}`,
        code: code?.LegacyAnalyzed?.bytecode.slice(0, 2 + 2 * code.LegacyAnalyzed.original_len),
        storage: Object.fromEntries(
          Object.entries(storage[address as Address] ?? {})
            .map(([slot, value]) => [pad(slot as Hex), pad(value)])
            .sort()
        ),
      },
    ]);
  const genesis = {
    config: { chainId: sepolia.id },
    alloc: Object.fromEntries(alloc),
  };
  writeFileSync(SAVED_COPY, `${JSON.stringify(genesis, null, 2)}\n`);
};

/** Starts the copy and returns once it answers. `stop` ends it, after the page is closed. */
export const startSepoliaCopy = async () => {
  const transport = http(RPC_URL);
  const publicClient = createPublicClient({
    chain: sepolia,
    transport,
    cacheTime: 0,
    pollingInterval: 50,
  });
  const testClient = createTestClient({ chain: sepolia, mode: 'anvil', transport });
  const alreadyAnswers = await publicClient.getChainId().then(
    () => true,
    () => false
  );
  if (alreadyAnswers) {
    throw new Error(`Something already answers on ${RPC_URL}; set E2E_SEPOLIA_COPY_PORT.`);
  }

  const anvil = spawn(
    'anvil',
    [
      ...['--port', String(SEPOLIA_COPY_PORT), '--chain-id', String(sepolia.id)],
      ...['--auto-impersonate', '--silent'],
      ...(RECORD_FROM == null ? ['--init', SAVED_COPY] : ['--fork-url', RECORD_FROM]),
    ],
    { stdio: ['ignore', 'inherit', 'inherit'] }
  );
  const ended = once(anvil, 'exit');
  const end = async () => {
    anvil.kill('SIGTERM');
    await ended;
  };

  try {
    await expect(() => publicClient.getChainId()).toPass({ timeout: 30_000 });
  } catch (error) {
    await end();
    throw error;
  }
  const firstBlock = await publicClient.getBlockNumber();

  return {
    rpcUrl: RPC_URL,
    /** Sends what the page asks of the app's Sepolia provider to the copy instead. */
    answerPage: (page: Page) =>
      page.route(APP_RPC, (route) =>
        route.fulfill({ status: 307, headers: { location: RPC_URL } })
      ),
    /**
     * Resolves once the page has read what `account` lets the reserve spend. The page works out a redeem's approvals
     * when the amount is typed, and leaves them all out while it has not read this.
     */
    pageReadsAllowances: async (page: Page, account: Address) => {
      const allowanceCall = encodeFunctionData({
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account, RESERVE],
      }).slice(2);
      const answer = await page.waitForResponse(
        (response) =>
          response.url().startsWith(RPC_URL) &&
          (response.request().postData()?.includes(allowanceCall) ?? false)
      );
      await answer.finished();
    },
    /** Gives `account` DFiUSD from an account that holds it on Sepolia. */
    giveDfiusd: async (account: Address, amount: string) => {
      const wallet = createWalletClient({ account: DFIUSD_HOLDER, chain: sepolia, transport });
      const hash = await wallet.writeContract({
        address: DFIUSD,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [account, parseEther(amount)],
      });
      await publicClient.waitForTransactionReceipt({ hash });
    },
    /** Leaves what is sent from now on waiting until `mineNextTransaction`. */
    pauseMining: () => testClient.setAutomine(false),
    /** Waits for the page to send its next transaction, mines it, and says its hash. */
    mineNextTransaction: async () => {
      await expect
        .poll(async () => (await testClient.getTxpoolStatus()).pending, {
          message: 'the page sends its next transaction',
        })
        .toBe(1);
      await testClient.mine({ blocks: 1 });
      const { transactions } = await publicClient.getBlock();
      return transactions[0];
    },
    stop: async () => {
      await end();
      if (RECORD_FROM != null) saveCopy(firstBlock);
    },
  };
};
