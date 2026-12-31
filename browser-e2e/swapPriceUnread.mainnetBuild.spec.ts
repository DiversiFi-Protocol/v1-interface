import type { Page } from '@playwright/test';
import {
  type Address,
  type Hex,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  getAbiItem,
  isAddressEqual,
  multicall3Abi,
} from 'viem';
import { mainnet } from 'viem/chains';

import uniswapV4Quoter from '../src/abi/uniswapV4Quoter';
import { ACCOUNTS } from './chain';
import { expect, test } from './test';
import { openConnected } from './wallet';

/*
 * What the swap form says when it has no price, in the Ethereum build. Intent: as in `swapPriceUnread.dfiusd.spec.ts`,
 * the pool is blamed only when the quoter refused the amount. On Ethereum the price is read inside a Multicall3 batch,
 * where a refusal is an entry that failed and a node's error fails the whole batch.
 *
 * The price, the refusals and the errors are stand-ins, and no other contract answers.
 */
const APP_RPC = /^https:\/\/eth-mainnet\.g\.alchemy\.com\//;
const QUOTER: Address = '0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203';
const UNREAD = 'couldn’t load the price. retrying.';
const POOL_REFUSES = 'the pool can’t fill this amount. try a smaller one.';

type BatchEntry = { success: boolean; returnData: Hex };
type NodeError = { code: number; message: string };
const PRICE: BatchEntry = {
  success: true,
  returnData: encodeFunctionResult({
    abi: uniswapV4Quoter,
    functionName: 'quoteExactInputSingle',
    result: [999_540n, 100_000n],
  }),
};
const FAILED_WITHOUT_DATA: BatchEntry = { success: false, returnData: '0x' };
/** The quoter's `UnexpectedRevertBytes` selector, which Ethereum's quoter answers an amount past its pool with. */
const REFUSED_WITH_DATA: BatchEntry = { success: false, returnData: '0x6190b2b0' };

/** Answers the page's batches: the price read in one as `priceRead` says, and every other read as failed. */
const answerBatches = (page: Page, priceRead: () => BatchEntry | NodeError) =>
  page.route(APP_RPC, async (route) => {
    const { id, method, params } = route.request().postDataJSON() as {
      id: number;
      method: string;
      params: { to: Address; data: Hex }[];
    };
    const isBatch =
      method === 'eth_call' && isAddressEqual(params[0].to, mainnet.contracts.multicall3.address);
    if (!isBatch) return route.abort();
    const { args } = decodeFunctionData({ abi: multicall3Abi, data: params[0].data });
    const reads = args[0];
    const answer = priceRead();
    const asksPrice = reads.some(({ target }) => isAddressEqual(target, QUOTER));
    if (asksPrice && 'code' in answer) {
      return route.fulfill({ json: { jsonrpc: '2.0', id, error: answer } });
    }
    const entries = reads.map(({ target }) =>
      isAddressEqual(target, QUOTER) && 'success' in answer ? answer : FAILED_WITHOUT_DATA
    );
    const { outputs } = getAbiItem({ abi: multicall3Abi, name: 'aggregate3' });
    await route.fulfill({
      json: { jsonrpc: '2.0', id, result: encodeAbiParameters(outputs, [entries]) },
    });
  });

test('a batched price read that got no answer is unread, and only one the quoter refused blames the pool', async ({
  page,
}) => {
  let priceRead: BatchEntry | NodeError = PRICE;
  await answerBatches(page, () => priceRead);
  await openConnected(page, '/dfiusd', ACCOUNTS.screenedDepositor);
  const screen = page.getByRole('region', { name: 'swap, mint and redeem' });
  const amount = screen.getByRole('textbox', { name: 'you pay' });
  await amount.fill('1');
  await expect(screen).toContainText('1 DFiUSD = 0.9995 USDC');

  for (const { typed, answer, said, marked } of [
    { typed: '2', answer: { code: -32000, message: 'header not found' }, said: UNREAD },
    { typed: '3', answer: { code: -32603, message: 'Internal error' }, said: UNREAD },
    { typed: '4', answer: REFUSED_WITH_DATA, said: POOL_REFUSES, marked: true },
    { typed: '5', answer: FAILED_WITHOUT_DATA, said: POOL_REFUSES, marked: true },
  ]) {
    priceRead = answer;
    await amount.fill(typed);
    await expect(screen.getByRole('alert')).toHaveText(said);
    await expect(amount).toHaveAttribute('aria-invalid', String(marked === true));
  }
});
