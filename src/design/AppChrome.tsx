import { type ReactNode, useEffect, useState } from 'react';

import { useModal } from 'connectkit';
import { Link } from 'react-router-dom';
import { hardhat } from 'viem/chains';
import { useAccount, useDisconnect } from 'wagmi';

import { chainId as APP_CHAIN_ID } from '@/constants/chain';
import { PageRoutes, TermsRoutes } from '@/constants/routes';
import { VAULTS_SECTION_SHOWN } from '@/constants/vaults';

import s from './app.module.css';
import { FOOTNOTE, SITE } from './coinData';
import { Wordmark } from './coins';
import './design.css';

export type AppSection = 'app' | 'vaults';

/** The network pill's name for the app's network: the local chain is the devnet, every other one is Ethereum. */
const NETWORK_NAME = APP_CHAIN_ID === hardhat.id ? 'DEVNET' : 'ETHEREUM';

const shortAddress = (address?: string) =>
  address ? address.slice(0, 6) + '…' + address.slice(-4) : '';

/**
 * The page frame every screen of the DiversiFi app design shares: the top nav (logo, the app's sections, the network
 * and the wallet button) and the footer with the terms. The Vaults link shows only on a network whose vault list is
 * not empty (`VAULTS_SECTION_SHOWN`). On a phone the section links stay and the network pill hides.
 *
 * Plain version: the bar along the top with the logo, the links and the wallet button, and the small print along the
 * bottom, the same on every page.
 */
export default function AppChrome({
  current,
  onDisconnect,
  children,
}: {
  current: AppSection;
  /** Called after the wallet button disconnects the wallet, for a screen that keeps per-wallet state. */
  onDisconnect?: () => void;
  children: ReactNode;
}) {
  const { address, isConnected, chainId } = useAccount();
  const { disconnect } = useDisconnect();
  const { setOpen: openConnectKit } = useModal();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const connected = mounted && isConnected;
  const wrongNet = connected && chainId !== APP_CHAIN_ID;

  const sectionLink = (section: AppSection, label: string, to: string) =>
    current === section ? (
      <Link to={to} aria-current="page" className={s.current}>
        {label}
      </Link>
    ) : (
      <Link to={to} className={s.navLink}>
        {label}
      </Link>
    );

  return (
    <div className={`dfi-app ${s.page}`}>
      <nav aria-label="app" className={s.nav}>
        <div className={`wrap ${s.navIn}`}>
          <div className={s.navLeft}>
            <a href={SITE} aria-label="DiversiFi home" className={s.logo}>
              <Wordmark />
            </a>
            <div className={s.navLinks}>
              {sectionLink('app', 'app', PageRoutes.Home)}
              {VAULTS_SECTION_SHOWN && sectionLink('vaults', 'vaults', PageRoutes.Vaults)}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span
              className={s.net}
              style={wrongNet ? { color: 'var(--warn)', borderColor: 'var(--warn)' } : undefined}
            >
              {wrongNet ? 'WRONG NETWORK' : NETWORK_NAME}
            </span>
            <button
              type="button"
              className={connected ? s.walletOn : `btn btn-primary btn-nav ${s.walletOff}`}
              onClick={() => {
                if (connected) {
                  disconnect();
                  onDisconnect?.();
                } else {
                  openConnectKit(true);
                }
              }}
              aria-label={connected ? `connected as ${address}. disconnect` : undefined}
            >
              {connected ? shortAddress(address) : 'connect wallet'}
            </button>
          </div>
        </div>
      </nav>

      {children}

      <footer className={s.footer}>
        <div className={`wrap ${s.footIn}`}>
          <p style={{ maxWidth: '64em' }}>
            {FOOTNOTE}{' '}
            <a href={TermsRoutes.GeneralTerms} target="_blank" rel="noopener noreferrer">
              General Terms
            </a>
            {' · '}
            <a href={TermsRoutes.DFiUSDTerms} target="_blank" rel="noopener noreferrer">
              DFiUSD Terms
            </a>
            {' · '}
            <a href={TermsRoutes.DFiUSDMintUserTerms} target="_blank" rel="noopener noreferrer">
              Mint User Agreement
            </a>
          </p>
          <span className="mono">proof, not promises.</span>
        </div>
      </footer>
    </div>
  );
}
