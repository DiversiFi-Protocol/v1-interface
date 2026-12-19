import { useEffect, useState } from 'react';

import InfoTip from '@/design/InfoTip';
import { useBasketCoins } from '@/design/useBasketCoins';
import BigNumber from 'bignumber.js';
import { useModal } from 'connectkit';
import { type Address } from 'viem';
import { useAccount } from 'wagmi';

import { chain } from '@/constants/chain';
import { RESERVE_MANAGER_AVAILABLE } from '@/constants/contracts';
import { LISTED_VAULTS, VAULTS_SECTION_SHOWN } from '@/constants/vaults';

import { useWalletPoints } from '@/hooks/Indexer/useIndexer';
import { useAssetBalances } from '@/hooks/useAssetBalances';

import VaultPositionRow from '@/pages/Vaults/VaultPositionRow';

import { HAS_INDEXER } from '@/lib/indexer/indexer';
import { formatDollarsHeld, MustBigNumber } from '@/lib/numbers';
import { formatUnitsWithSymbol } from '@/lib/vaults/amounts';

import s from './account.module.css';
import { formatAccountTotal, formatPoints, formatPointsHour } from './accountFigures';
import { type AccountHolding, type AccountTotal, useAccountHoldings } from './useAccountHoldings';

/** The split bar's colors, in the order the holdings are listed. */
const HOLDING_COLORS = [
  'var(--signal)',
  'var(--usdc)',
  'var(--fdusd)',
  'var(--usdt)',
  'var(--dai)',
];

/** A balance as the wallet holds it, rounded down to the cent; an unread balance is a dash. */
const formatBalance = (balance: string | undefined) =>
  balance == null || balance === ''
    ? '-'
    : MustBigNumber(balance).toFormat(2, BigNumber.ROUND_DOWN);

/** A holding's worth: dollars where it has a price, its own units where not, a dash until it reads. */
const formatHoldingValue = (holding: AccountHolding) => {
  if (holding.dollars === undefined) return '-';
  const value =
    holding.dollars === null
      ? formatUnitsWithSymbol(
          holding.inAssets,
          holding.vault?.assetDecimals,
          holding.vault?.assetSymbol
        )
      : formatDollarsHeld(holding.dollars);
  return holding.leavesOut ? `at least ${value}` : value;
};

/** A holding's part of the total, to one decimal; a dash where the total is unread, zero or leaves it out. */
const shareOfTotal = (holding: AccountHolding, total: AccountTotal) =>
  !total.read || total.dollars.isZero() || holding.dollars == null
    ? undefined
    : holding.dollars.div(total.dollars).times(100);

/** What the wallet holds in DiversiFi, in dollars, and how it splits between its holdings. */
function Holdings() {
  const { holdings, total } = useAccountHoldings();
  const shares = holdings.map((holding) => shareOfTotal(holding, total));
  return (
    <section aria-labelledby="account-holdings" className={s.panel}>
      <h2 id="account-holdings" className={s.panelTitle}>
        in DiversiFi
      </h2>
      <p className={`mono ${s.bigFigure}`} data-testid="account-total">
        {formatAccountTotal(total)}
      </p>
      {shares.some((share) => share != null && share.gt(0)) && (
        <div className={s.splitBar} aria-hidden="true">
          {holdings.map((holding, index) => {
            const share = shares[index];
            return share == null || share.isZero() ? null : (
              <span
                key={holding.id}
                style={{
                  width: `${share.toFixed(4)}%`,
                  background: HOLDING_COLORS[index % HOLDING_COLORS.length],
                }}
              />
            );
          })}
        </div>
      )}
      <dl className={s.balances} data-testid="account-holdings">
        {holdings.map((holding, index) => (
          <div
            key={holding.id}
            className={s.balanceRow}
            data-testid="account-holding"
            data-holding={holding.id}
          >
            <dt>
              <i
                className="sw"
                style={{ background: HOLDING_COLORS[index % HOLDING_COLORS.length] }}
              />
              {holding.name}
            </dt>
            <dd className={s.holdingFigures}>
              <span className="mono" data-testid="account-holding-value">
                {formatHoldingValue(holding)}
              </span>
              <span className={`mono ${s.holdingShare}`} data-testid="account-holding-share">
                {shares[index] == null ? '-' : `${shares[index].toFixed(1)}%`}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The wallet's points from the indexer's points ledger: the total, the hour it is counted to and each activity's. */
function Points({ address }: { address: Address }) {
  const points = useWalletPoints(address);
  const answer = points.data;
  // A failed refresh keeps the last answer, which stands without the note.
  const note =
    !HAS_INDEXER || answer === null
      ? 'Points are not served on this network yet.'
      : points.isError && answer === undefined
        ? 'Your points did not load. They show when they do.'
        : null;
  return (
    <section aria-labelledby="account-points" className={s.panel}>
      <div className={s.panelHead}>
        <h2 id="account-points" className={s.panelTitle}>
          points
        </h2>
        {answer != null && (
          <span className={s.panelAside} data-testid="account-points-as-of">
            {answer.asOf == null ? 'not counted yet' : `as of ${formatPointsHour(answer.asOf)}`}
          </span>
        )}
      </div>
      <p className={`mono ${s.bigFigure} ${s.pointsFigure}`} data-testid="account-points">
        {answer == null ? '-' : formatPoints(answer.points)}
      </p>
      {note != null && <p className={s.note}>{note}</p>}
      {answer != null && answer.accounts.length > 0 && (
        <dl className={s.balances}>
          {answer.accounts.map((account) => (
            <div
              key={`${account.activity}:${account.pool}`}
              className={s.balanceRow}
              data-testid="account-points-row"
            >
              <dt className={s.pointsSource}>
                {account.activity}
                <span className={`mono ${s.pointsPool}`}>
                  pool {account.pool.slice(0, 6)}...{account.pool.slice(-4)}
                </span>
              </dt>
              <dd className="mono">{formatPoints(account.points)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Each reserve coin the connected wallet holds, read from the chain. They are not DiversiFi holdings. */
function ReserveCoins() {
  const { balances, isError } = useAssetBalances();
  const coins = useBasketCoins() ?? [];
  const balanceOf = (address: string) =>
    balances?.find((asset) => asset.address.toLowerCase() === address.toLowerCase())?.balance;
  return (
    <section aria-labelledby="account-reserve-coins" className={s.panel}>
      <div className={s.panelHead}>
        <h2 id="account-reserve-coins" className={s.panelTitle}>
          reserve coins in this wallet
        </h2>
        <InfoTip label="About reserve coins" testId="account-reserve-coins-info">
          Coins DFiUSD is backed by. They are not part of your DiversiFi total.
        </InfoTip>
      </div>
      <dl className={s.balances} data-testid="account-balances">
        {coins.map((coin) => (
          <div key={coin.asset.address} className={s.balanceRow}>
            <dt>
              <i className="sw" style={{ background: coin.color }} />
              {coin.t}
            </dt>
            <dd className="mono">{formatBalance(balanceOf(coin.asset.address))}</dd>
          </div>
        ))}
      </dl>
      {isError && <p className={s.note}>Some balances did not answer. They show when they do.</p>}
    </section>
  );
}

/**
 * The Account page, opened from the account block at the top of the side menu: the connected wallet, everything it
 * holds in DiversiFi in dollars and how that splits (`useAccountHoldings`), its points from the indexer's points
 * ledger, its position in each listed vault with what waits in its requests, the reserve coins in the wallet (not
 * counted), and the app's settings. Every figure is read live; nothing is kept between visits.
 *
 * Plain version: your account's page, with how much you have in DiversiFi, your points, your vault positions and the
 * app's settings.
 */
export default function Account() {
  const { address, isConnected } = useAccount();
  const { setOpen: openConnectKit } = useModal();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const connected = mounted && isConnected && address != null;
  const explorer = chain.blockExplorers?.default;

  return (
    <main className={s.main} data-testid="account-page">
      <div className={s.head}>
        <h1 className={s.title}>my account.</h1>
        {connected ? (
          <div className={s.walletLine}>
            <span className={`mono ${s.address}`} data-testid="account-address">
              {address}
            </span>
            {explorer != null && (
              <a
                href={`${explorer.url}/address/${address}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="account-explorer-link"
              >
                {explorer.name} ↗
              </a>
            )}
          </div>
        ) : (
          <div className={s.walletLine}>
            <p className={s.note}>Connect a wallet to see your account.</p>
            <button
              type="button"
              className="btn btn-primary btn-nav"
              onClick={() => openConnectKit(true)}
            >
              connect wallet
            </button>
          </div>
        )}
      </div>

      {connected && (
        <>
          <div className={s.pair}>
            <Holdings />
            <Points address={address} />
          </div>

          {VAULTS_SECTION_SHOWN && (
            <section aria-labelledby="account-vaults" className={s.panel}>
              <h2 id="account-vaults" className={s.panelTitle}>
                vaults
              </h2>
              <div className={s.rows}>
                {LISTED_VAULTS.map((entry) => (
                  <VaultPositionRow key={entry.address} entry={entry} />
                ))}
              </div>
            </section>
          )}

          {RESERVE_MANAGER_AVAILABLE && <ReserveCoins />}
        </>
      )}

      <section aria-labelledby="account-settings" className={s.panel}>
        <h2 id="account-settings" className={s.panelTitle}>
          settings
        </h2>
        <dl className={s.balances}>
          <div className={s.balanceRow}>
            <dt>language</dt>
            <dd>English</dd>
          </div>
        </dl>
        <p className={s.note}>The app is in English only for now.</p>
      </section>
    </main>
  );
}
