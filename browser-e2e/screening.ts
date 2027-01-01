import type { Page } from '@playwright/test';
import { type Address, encodeAbiParameters, encodeFunctionData, parseAbi } from 'viem';

import type { MainnetRecording } from './mainnetRecording';
import { expect } from './test';

/** Chainalysis's list of high-risk wallets on Ethereum, which the app reads for the connected wallet on every network. */
const SCREENING_ORACLE = '0x40C57923924B5c5c5455c48D93317139ADDaC8fb';
const YES = encodeAbiParameters([{ type: 'bool' }], [true]);

/** Serves `recording` to the page, and lets a test put `account` on the list while the page is open. */
export const serveWithScreening = async (
  page: Page,
  recording: MainnetRecording,
  account: Address
) => {
  let isFlagged = false;
  const askedAbout = encodeFunctionData({
    abi: parseAbi(['function isSanctioned(address account) view returns (bool)']),
    args: [account],
  });
  await recording.serve(page, {
    change: ({ target, callData }, answer) =>
      isFlagged &&
      target.toLowerCase() === SCREENING_ORACLE.toLowerCase() &&
      callData.toLowerCase() === askedAbout.toLowerCase()
        ? YES
        : answer,
  });
  return {
    /** Returns once the page has found the wallet on the list. */
    flag: async () => {
      isFlagged = true;
      // The person comes back to the tab, which has the page read again.
      await page.evaluate(() =>
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
      );
      await expect(page.getByText('Your address is restricted', { exact: true })).toBeVisible();
      await expect(
        page.getByRole('button', { name: `connected as ${account}. disconnect` })
      ).toHaveCount(0);
    },
  };
};
