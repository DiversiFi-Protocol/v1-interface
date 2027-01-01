import { useEffect, useState } from 'react';

import { useModal } from 'connectkit';
import { Link, matchPath, useLocation } from 'react-router-dom';
import { useAccount } from 'wagmi';

import { PageRoutes } from '@/constants/routes';

import { useWalletPoints } from '@/hooks/Indexer/useIndexer';

import { formatAccountTotal, formatPoints } from '@/pages/Account/accountFigures';
import { useAccountHoldings } from '@/pages/Account/useAccountHoldings';

import { truncateAddress } from '@/lib/addressUtils';

import s from './AccountBlock.module.css';

/** The wallet's points as the block shows them; a dash until they read, and where no indexer serves this build. */
function PointsBadge({ text }: { text: string }) {
  return (
    <span className={s.points} data-testid="account-block-points">
      <span className="mono">{text}</span> points
    </span>
  );
}

/**
 * Under the logo at the top of the side menu: the connected wallet's account, on every page. It shows the wallet's
 * address in small text, what it holds in DiversiFi in dollars (`useAccountHoldings`) and its points from the indexer's
 * points ledger, and opens the Account page. Without a wallet it opens the wallet list instead.
 *
 * Plain version: your account, under the logo at the top of the menu, with how much you have in DiversiFi and your
 * points. Press it to see more about your account.
 */
export default function AccountBlock() {
  const { address, isConnected } = useAccount();
  const { setOpen: openConnectKit } = useModal();
  const { pathname } = useLocation();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const connected = mounted && isConnected && address != null;
  const { total } = useAccountHoldings();
  const points = useWalletPoints(connected ? address : undefined).data;

  if (!connected) {
    return (
      <button
        type="button"
        className={s.block}
        onClick={() => openConnectKit(true)}
        data-testid="account-block"
      >
        <span className={s.title}>My Account</span>
        <span className={s.connect}>connect wallet</span>
        <PointsBadge text="-" />
      </button>
    );
  }

  const current = matchPath({ path: PageRoutes.Account, end: true }, pathname) != null;
  return (
    <Link
      to={PageRoutes.Account}
      aria-current={current ? 'page' : undefined}
      className={current ? s.blockCurrent : s.block}
      data-testid="account-block"
    >
      <span className={s.title}>My Account</span>
      <span className={`mono ${s.address}`} data-testid="account-block-address">
        {truncateAddress(address)}
      </span>
      <span className={s.totalLine}>
        <span className={`mono ${s.total}`} data-testid="account-block-total">
          {formatAccountTotal(total)}
        </span>
        <span className={s.totalCaption}>total in DiversiFi</span>
      </span>
      <PointsBadge text={points == null ? '-' : formatPoints(points.points)} />
    </Link>
  );
}
