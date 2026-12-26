import type { Page, Route } from '@playwright/test';
import {
  type Address,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  maxUint256,
  parseAbi,
  zeroHash,
} from 'viem';

import { onSnapshot, publicClient, RPC_URL, sendAs, testClient, world } from './chain';
import { expect, test } from './test';

/*
 * DFiUSD's reserve figures under the swap panel, on the chain holding the DiversiFi world. Intent: this app shows
 * everything the main app shows for DFiUSD. Every expected figure is worked out here from the chain's own contracts.
 */

const reserveAbi = parseAbi([
  'function getTotalReservesScaled() view returns (uint256)',
  'function getAvailableReservesScaled() view returns (uint256)',
  'function getSpecificReservesScaled(address) view returns (uint256)',
  'function getSurplus() view returns (int256)',
  'function getCurrentAssetParams() view returns ((address assetAddress, uint88 targetAllocationQ88, uint8 decimals)[])',
  'function getIsMintEnabled() view returns (bool)',
  'function setIsMintEnabled(bool)',
  'function ADMIN_ROLE() view returns (bytes32)',
  'function grantRole(bytes32 role, address account)',
  'function getBurnFeeQ96() view returns (uint256)',
  'function setBurnFeeQ96(uint256)',
]);
const timelockAbi = parseAbi([
  'function getMinDelay() view returns (uint256)',
  'function schedule(address target, uint256 value, bytes data, bytes32 predecessor, bytes32 salt, uint256 delay)',
]);

const reserve = <T>(functionName: string, args?: readonly unknown[]) =>
  publicClient.readContract({
    address: world().reserveManager,
    abi: reserveAbi,
    functionName,
    args,
  } as never) as Promise<T>;

/** The saved world leaves its timelock without a role, so a test about the timelock first makes it an admin. */
const makeTheTimelockAnAdmin = async () => {
  const { admin, timelock, reserveManager } = world();
  await testClient.impersonateAccount({ address: admin });
  await testClient.setBalance({ address: admin, value: 10n ** 20n });
  await sendAs(admin, {
    address: reserveManager,
    abi: reserveAbi,
    functionName: 'grantRole',
    args: [await reserve<`0x${string}`>('ADMIN_ROLE'), timelock],
  });
};

const routerAbi = parseAbi([
  'struct AssetAmount { address assetAddress; uint256 amount; }',
  'function mint(uint256 mintAmount, AssetAmount[] maxInputs, uint256 deadline)',
  'function burn(uint256 burnAmount, bool isUnsafe, AssetAmount[] minOutputs, uint256 deadline)',
]);

/** A holder mints 100 DFiUSD through the router and redeems 40, as the mint and redeem tabs do. */
const mintAndRedeem = async () => {
  const { holder, indexToken, mintBurnRouter } = world();
  const basket = await reserve<{ assetAddress: Address }[]>('getCurrentAssetParams');
  const approve = (token: Address) =>
    sendAs(holder, {
      address: token,
      abi: erc20Abi,
      functionName: 'approve',
      args: [mintBurnRouter, maxUint256],
    });
  await testClient.impersonateAccount({ address: holder });
  await testClient.setBalance({ address: holder, value: 10n ** 20n });
  for (const token of [...basket.map(({ assetAddress }) => assetAddress), indexToken]) {
    await approve(token);
  }
  const deadline = (await publicClient.getBlock()).timestamp + 1200n;
  await sendAs(holder, {
    address: mintBurnRouter,
    abi: routerAbi,
    functionName: 'mint',
    args: [
      100n * 10n ** 18n,
      basket.map(({ assetAddress }) => ({ assetAddress, amount: maxUint256 })),
      deadline,
    ],
  });
  await sendAs(holder, {
    address: mintBurnRouter,
    abi: routerAbi,
    functionName: 'burn',
    args: [
      40n * 10n ** 18n,
      false,
      basket.map(({ assetAddress }) => ({ assetAddress, amount: 0n })),
      deadline,
    ],
  });
};

const dollars = (scaled: bigint) =>
  new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' }).format(Number(scaled) / 1e18);
/** A holding in the reserve's 18-decimal scale, to the cent. */
const coinAmount = (scaled: bigint) =>
  new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Number(scaled) / 1e18
  );
const percent = (fraction: number) =>
  new Intl.NumberFormat('en', {
    style: 'percent',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(fraction);

test('the reserve figures are the ones the chain holds, split against the coins held', async ({
  page,
}) => {
  const [total, available, surplus, supply, basket] = await Promise.all([
    reserve<bigint>('getTotalReservesScaled'),
    reserve<bigint>('getAvailableReservesScaled'),
    reserve<bigint>('getSurplus'),
    publicClient.readContract({
      address: world().indexToken,
      abi: erc20Abi,
      functionName: 'totalSupply',
    }),
    reserve<{ assetAddress: Address; targetAllocationQ88: bigint }[]>('getCurrentAssetParams'),
  ]);
  const coins = await Promise.all(
    basket.map(async ({ assetAddress, targetAllocationQ88 }) => {
      const held = await reserve<bigint>('getSpecificReservesScaled', [assetAddress]);
      const symbol = await publicClient.readContract({
        address: assetAddress,
        abi: erc20Abi,
        functionName: 'symbol',
      });
      return {
        symbol,
        held,
        share: Number(held) / Number(available),
        target: Number(targetAllocationQ88) / 2 ** 88,
      };
    })
  );

  await page.goto('/dfiusd');
  await expect(page.getByTestId('reserve-total')).toHaveText(dollars(total));
  await expect(page.getByTestId('reserve-stat-collateralization')).toContainText(
    percent(Number(total) / Number(supply))
  );
  await expect(page.getByTestId('reserve-stat-assets')).toContainText(`${basket.length}`);
  await expect(page.getByTestId('reserve-stat-max-drift')).toContainText(
    percent(Math.max(...coins.map(({ share, target }) => Math.abs(share - target))))
  );
  await expect(page.getByTestId('reserve-stat-surplus')).toContainText(dollars(surplus));
  // What is not held as coins is lent out, and the sentence says how much is each.
  await expect(page.getByTestId('reserves-draw-breakdown')).toContainText(
    `${dollars(available)} in coins`
  );
  if (total > available) {
    await expect(page.getByTestId('reserves-draw-breakdown')).toContainText(
      dollars(total - available)
    );
  }

  const bar = page.getByRole('complementary', { name: 'backing' });
  await expect(page.getByTestId('reserve-coins-held')).toHaveText(coinAmount(available));
  for (const { symbol, held, share, target } of coins) {
    const row = page.getByTestId('reserve-assets').locator(`tr[data-symbol="${symbol}"]`);
    await expect(row.locator('[data-column="share"]')).toHaveText(percent(share));
    await expect(row.locator('[data-column="target"]')).toHaveText(percent(target));
    const ringRow = page.getByTestId('reserve-composition').locator(`li[data-slice="${symbol}"]`);
    await expect(ringRow.locator('[data-column="share"]')).toHaveText(percent(share));
    await expect(ringRow.locator('[data-column="amount"]')).toHaveText(coinAmount(held));
    // The backing bar shows the same split, to one decimal.
    await expect(bar).toContainText(`${(share * 100).toFixed(1).slice(0, -1)}`);
  }
});

// Intent: the backing panel says LIVE with a time only while its reserve figures have been read, and says plainly when
// they could not be.
const backingPanel = (page: Page) => page.getByRole('complementary', { name: 'backing' });

const expectNoFigures = async (page: Page) => {
  const panel = backingPanel(page);
  await expect(panel).toContainText('COULD NOT BE READ');
  await expect(panel).toContainText('could not read the reserve contract');
  await expect(panel).not.toContainText('LIVE');
  await expect(panel).not.toContainText('UTC');
  await expect(panel).not.toContainText(/\d%/);
};

const expectLive = async (page: Page, time: string) => {
  const panel = backingPanel(page);
  await expect(panel).toContainText(`LIVE · ${time} UTC`);
  await expect(panel).toContainText(/\d\.\d%/);
  await expect(panel).not.toContainText('COULD NOT BE READ');
};

/** Stands between the page and its chain, whose requests are answered, refused, or held until `answer` is called. */
const chainBehind = async (page: Page) => {
  let mode: 'answer' | 'refuse' | 'hold' = 'answer';
  const held: Route[] = [];
  await page.route(
    (url) => url.origin === new URL(RPC_URL).origin,
    async (route) => {
      if (mode === 'hold') held.push(route);
      else await (mode === 'refuse' ? route.abort() : route.fallback());
    }
  );
  return {
    refuse: () => void (mode = 'refuse'),
    hold: () => void (mode = 'hold'),
    isAsked: () => expect.poll(() => held.length).toBeGreaterThan(0),
    answer: async () => {
      mode = 'answer';
      await Promise.all(held.splice(0).map((route) => route.fallback()));
    },
  };
};

/** Every text the panel changes to from now on, so a wrong one that shows only for a moment counts too. */
const panelTextsFromNow = async (page: Page) => {
  const recorder = await backingPanel(page).evaluateHandle((panel) => {
    const texts: string[] = [];
    new MutationObserver(() => texts.push(panel.textContent ?? '')).observe(panel, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    return texts;
  });
  return () => recorder.jsonValue();
};

const expectLiveOnlyAt = (texts: string[], time: string) =>
  expect(texts.filter((text) => text.includes('LIVE') && !text.includes(time))).toEqual([]);

test('the backing panel is LIVE only while the chain answers, and comes back by itself', async ({
  page,
}) => {
  const chain = await chainBehind(page);
  chain.refuse();
  await page.clock.install({ time: new Date('2026-12-26T10:00:00Z') });

  await page.goto('/dfiusd');
  await expectNoFigures(page);

  await chain.answer();
  await page.clock.fastForward('10:00');
  await expectLive(page, '10:10');
  // Targets that failed to read at first are read again too: unread ones would make every coin look off its target.
  await expect(backingPanel(page)).toContainText('balanced');

  chain.refuse();
  await page.clock.fastForward('10:00');
  await expectNoFigures(page);

  await chain.answer();
  await page.clock.fastForward('10:00');
  await expectLive(page, '10:30');
});

test('the time beside LIVE is that of the latest read, and a screen reader is not told each new one', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-26T10:00:00Z') });
  await page.goto('/dfiusd');
  await expectLive(page, '10:00');
  const announced = backingPanel(page).locator('[aria-live]');
  await expect(announced).toContainText('as of 10:00 UTC');
  const statusSaid = await announced.ariaSnapshot();
  expect(statusSaid).toContain('balanced');

  await page.clock.fastForward('05:00');
  await expectLive(page, '10:05');
  await expect(announced).toContainText('as of 10:05 UTC');
  expect(await announced.ariaSnapshot()).toBe(statusSaid);
});

test('the backing panel stops saying LIVE offline, until the first answer after coming back', async ({
  page,
  context,
}) => {
  const chain = await chainBehind(page);
  await page.clock.install({ time: new Date('2026-12-26T10:00:00Z') });
  await page.goto('/dfiusd');
  await expectLive(page, '10:00');

  await context.setOffline(true);
  // One round is enough: figures this recent are still too old once a newer read has failed.
  await page.clock.fastForward('00:10');
  await expectNoFigures(page);

  chain.hold();
  const panelTexts = await panelTextsFromNow(page);
  await page.clock.fastForward('10:00');
  await context.setOffline(false);
  await chain.isAsked();
  await expectNoFigures(page);
  await chain.answer();
  await expectLive(page, '10:10');
  expectLiveOnlyAt(await panelTexts(), '10:10');
});

test('after a gap in the reads, as when a laptop sleeps, old figures are not LIVE before a new answer', async ({
  page,
}) => {
  const chain = await chainBehind(page);
  await page.clock.install({ time: new Date('2026-12-26T10:00:00Z') });
  await page.goto('/dfiusd');
  await expectLive(page, '10:00');

  chain.hold();
  await page.clock.fastForward('10:00');
  await chain.isAsked();
  const panel = backingPanel(page);
  await expect(panel).toContainText('READING');
  const panelTexts = await panelTextsFromNow(page);
  await expect(panel).toContainText('reading the reserve contract');
  await expect(panel).not.toContainText('UTC');
  await chain.answer();
  await expectLive(page, '10:10');
  expectLiveOnlyAt(await panelTexts(), '10:10');
});

test('the backing panel keeps reading while its tab is hidden', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-26T10:00:00Z') });
  await page.goto('/dfiusd');
  await expectLive(page, '10:00');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden' });
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward('05:00');
  await expectLive(page, '10:05');
});

test('the trust strip says when the maintainer pauses minting, and burning stays open', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await page.goto('/dfiusd');
    const strip = page.getByTestId('dfiusd-trust-strip');
    const valueOf = (item: string) =>
      strip.locator(`[data-item="${item}"]`).getByTestId('trust-value');
    await expect(valueOf('mint')).toHaveText('Open');
    await expect(valueOf('price')).toHaveText(/^\d\.\d{4} mUSDC$/);

    await testClient.impersonateAccount({ address: world().maintainer });
    await testClient.setBalance({ address: world().maintainer, value: 10n ** 20n });
    await sendAs(world().maintainer, {
      address: world().reserveManager,
      abi: reserveAbi,
      functionName: 'setIsMintEnabled',
      args: [false],
    });

    await expect(valueOf('mint')).toHaveText('Paused by the maintainer');
    await expect(valueOf('burn')).toHaveText('Always open');
  });
});

// Intent: the descriptions of tokens and vaults carry no audits tag
// (docs/decisions/2026-12-20-no-audits-tag-on-tokens-and-vaults.md).
test('the trust strip shows the price, minting and burning, and the page body names no audits', async ({
  page,
}) => {
  await page.goto('/dfiusd');
  await expect(page.getByTestId('dfiusd-trust-strip').getByTestId('trust-item')).toHaveText([
    /^price now.*\d\.\d{4} mUSDC$/,
    /^mint.*Open$/,
    /^burn.*Always open$/,
  ]);
  await expect(page.getByRole('main')).not.toContainText(/audit/i);
});

test('a burn fee scheduled on the timelock is announced with when it can take effect', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const { timelock, governanceMultisig, reserveManager } = world();
    const delay = await publicClient.readContract({
      address: timelock,
      abi: timelockAbi,
      functionName: 'getMinDelay',
    });
    await makeTheTimelockAnAdmin();
    const current = await reserve<bigint>('getBurnFeeQ96');
    // Half of one percent, in the contract's fixed point.
    const proposed = (1n << 96n) / 200n;

    await testClient.impersonateAccount({ address: governanceMultisig });
    await testClient.setBalance({ address: governanceMultisig, value: 10n ** 20n });
    await sendAs(governanceMultisig, {
      address: timelock,
      abi: timelockAbi,
      functionName: 'schedule',
      args: [
        reserveManager,
        0n,
        encodeFunctionData({ abi: reserveAbi, functionName: 'setBurnFeeQ96', args: [proposed] }),
        zeroHash,
        zeroHash,
        delay,
      ],
    });

    await page.goto('/dfiusd');
    const change = page.getByTestId('pending-change').and(page.locator('[data-kind="burn-fee"]'));
    const asPercent = (feeQ96: bigint) =>
      new Intl.NumberFormat('en', {
        style: 'percent',
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      }).format(Number(feeQ96) / 2 ** 96);
    await expect(change).toContainText(
      `Burn fee from ${asPercent(current)} to ${asPercent(proposed)}`
    );
    await expect(change).toContainText('can take effect');
  });
});

test('protocol activity shows the mint and the redeem made on the chain', async ({ page }) => {
  await onSnapshot(async () => {
    await mintAndRedeem();

    await page.goto('/dfiusd');
    const tile = (label: string) =>
      page.getByTestId('activity-tile').and(page.locator(`[data-label="${label}"]`));
    // The saved world holds no other mint or burn.
    await expect(tile('Minted')).toContainText('100.00 DFiUSD');
    await expect(tile('Minted')).toContainText('1 mint');
    await expect(tile('Burned')).toContainText('40.00 DFiUSD');
    await expect(tile('Burned')).toContainText('1 burn');
  });
});

test('Who runs DFiUSD is folded, and lists the accounts holding each role now', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const { admin, maintainer, timelock, governanceMultisig } = world();
    const delay = await publicClient.readContract({
      address: timelock,
      abi: timelockAbi,
      functionName: 'getMinDelay',
    });
    await makeTheTimelockAnAdmin();

    await page.goto('/dfiusd');
    const section = page.getByTestId('dfiusd-governance-section');
    const holder = (account: Address, role: string) =>
      section.locator(`[data-role="${role}"][data-account="${getAddress(account).toLowerCase()}"]`);
    await expect(holder(maintainer, 'maintainer')).toBeHidden();

    await section.getByRole('heading', { name: 'Who runs DFiUSD' }).click();
    await expect(holder(maintainer, 'maintainer')).toBeVisible();
    // On this chain the account that deployed the reserve also holds its allocator role.
    await expect(holder(admin, 'allocator')).toBeVisible();
    await expect(holder(timelock, 'governance-timelock')).toBeVisible();
    await expect(holder(governanceMultisig, 'governance-proposer')).toBeVisible();
    await expect(section.getByTestId('dfiusd-governance-delay').first()).toHaveAttribute(
      'data-seconds',
      `${delay}`
    );
  });
});
