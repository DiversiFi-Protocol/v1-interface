import { useEffect, useState } from 'react';

import { TokenIcon } from '@/design/coins';
import { useBasketCoins } from '@/design/useBasketCoins';
import BigNumber from 'bignumber.js';
import { useModal } from 'connectkit';
import { useAccount } from 'wagmi';

import { chain } from '@/constants/chain';
import { RESERVE_MANAGER_AVAILABLE } from '@/constants/contracts';
import { BACKED_TOKEN } from '@/constants/tokens';
import { LISTED_VAULTS, VAULTS_SECTION_SHOWN } from '@/constants/vaults';

import { useAssetBalances } from '@/hooks/useAssetBalances';

import VaultPositionRow from '@/pages/Vaults/VaultPositionRow';

import { MustBigNumber } from '@/lib/numbers';

import s from './account.module.css';

/** A balance as the wallet holds it, rounded down to the cent; an unread balance is a dash. */
const formatBalance = (balance: string | undefined) =>
  balance == null || balance === ''
    ? '-'
    : MustBigNumber(balance).toFormat(2, BigNumber.ROUND_DOWN);

/** DFiUSD and each reserve coin the connected wallet holds, read from the chain. */
function DfiUsdBalances() {
  const { balances, isError } = useAssetBalances();
  const coins = useBasketCoins() ?? [];
  const balanceOf = (address: string) =>
    balances?.find((asset) => asset.address.toLowerCase() === address.toLowerCase())?.balance;
  const rows = [
    { symbol: BACKED_TOKEN.symbol, address: BACKED_TOKEN.address, swatch: <TokenIcon size={12} /> },
    ...coins.map((coin) => ({
      symbol: coin.t,
      address: coin.asset.address,
      swatch: <i className="sw" style={{ background: coin.color }} />,
    })),
  ];
  return (
    <>
      <dl className={s.balances} data-testid="account-balances">
        {rows.map((row) => (
          <div key={row.address} className={s.balanceRow}>
            <dt>
              {row.swatch}
              {row.symbol}
            </dt>
            <dd className="mono">{formatBalance(balanceOf(row.address))}</dd>
          </div>
        ))}
      </dl>
      {isError && <p className={s.note}>Some balances did not answer. They show when they do.</p>}
    </>
  );
}

/**
 * The Account section: the connected wallet, what it holds here as read from the chain (DFiUSD and the reserve coins
 * where DFiUSD is on the network, its position in each listed vault), and the app's settings.
 *
 * Plain version: your wallet's page, showing what it holds in DiversiFi and the app's settings.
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
        <h1 className={s.title}>account.</h1>
        <p className={s.lead}>What this wallet holds in DiversiFi, read from the chain.</p>
      </div>

      <section aria-labelledby="account-wallet" className={s.panel}>
        <h2 id="account-wallet" className={s.panelTitle}>
          wallet
        </h2>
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
              >
                {explorer.name} ↗
              </a>
            )}
          </div>
        ) : (
          <div className={s.walletLine}>
            <p className={s.note}>Connect a wallet to see what it holds.</p>
            <button
              type="button"
              className="btn btn-primary btn-nav"
              onClick={() => openConnectKit(true)}
            >
              connect wallet
            </button>
          </div>
        )}
      </section>

      {RESERVE_MANAGER_AVAILABLE && connected && (
        <section aria-labelledby="account-dfiusd" className={s.panel}>
          <h2 id="account-dfiusd" className={s.panelTitle}>
            DFiUSD and the reserve coins
          </h2>
          <DfiUsdBalances />
        </section>
      )}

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
