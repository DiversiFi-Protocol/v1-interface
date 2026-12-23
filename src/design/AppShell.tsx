import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import DevnetWalletPicker from '@/devnet/DevnetWalletPicker';
import { devnetWalletEnabled } from '@/devnet/devnetWallet';
import { useModal } from 'connectkit';
import { Link, Outlet, matchPath, useLocation } from 'react-router-dom';
import { hardhat } from 'viem/chains';
import { useAccount, useDisconnect } from 'wagmi';

import { chainId as APP_CHAIN_ID } from '@/constants/chain';
import { TermsRoutes } from '@/constants/routes';

import AccountBlock from './AccountBlock';
import s from './AppShell.module.css';
import PageErrorBoundary from './PageErrorBoundary';
import { SITE, X_PROFILE } from './coinData';
import { Mark, Wordmark } from './coins';
import './design.css';
import { type AppSection, SHOWN_SECTION_GROUPS } from './sections';
import {
  WalletButtonDisconnectContext,
  type WalletButtonDisconnectListeners,
} from './walletButtonDisconnect';

/** The network pill's name for the app's network: the local chain is the devnet, every other one is Ethereum. */
const NETWORK_NAME = APP_CHAIN_ID === hardhat.id ? 'DEVNET' : 'ETHEREUM';

/** Below this width the side menu is a drawer behind the top bar's menu button (`AppShell.module.css` agrees). */
const NARROW_SCREEN_QUERY = '(max-width: 1023.98px)';

const LEARN_LINKS = [
  { label: 'docs', href: 'https://docs.diversifi.tech' },
  { label: 'whitepaper', href: '/docs/whitepaper.pdf' },
  { label: 'audit', href: '/docs/diversifi-audit.pdf' },
];
const SOCIAL_LINKS = [
  { label: 'X', href: X_PROFILE },
  { label: 'Discord', href: 'https://discord.gg/wcCvAmwpy5' },
];
const TERMS_LINKS = [
  { label: 'General Terms', href: TermsRoutes.GeneralTerms },
  { label: 'USD Prime Terms', href: TermsRoutes.USDPrimeTerms },
  { label: 'DFiUSD Terms', href: TermsRoutes.DFiUSDTerms },
  { label: 'Mint User Agreement', href: TermsRoutes.DFiUSDMintUserTerms },
  { label: 'Privacy Notice', href: TermsRoutes.PrivacyNotice },
];

const shortAddress = (address?: string) =>
  address ? address.slice(0, 6) + '…' + address.slice(-4) : '';

const subscribeToNarrowScreen = (onChange: () => void) => {
  const query = window.matchMedia(NARROW_SCREEN_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
const isNarrowScreen = () => window.matchMedia(NARROW_SCREEN_QUERY).matches;

const isCurrentSection = (section: AppSection, pathname: string) =>
  section.routes.some((route) => matchPath({ path: route.path, end: true }, pathname) != null);

/** The network pill and the wallet button, on every section. */
function WalletControl({ listeners }: { listeners: WalletButtonDisconnectListeners }) {
  const { address, isConnected, chainId } = useAccount();
  const { disconnect } = useDisconnect();
  const { setOpen: openConnectKit } = useModal();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const connected = mounted && isConnected;
  const wrongNetwork = connected && chainId !== APP_CHAIN_ID;

  return (
    <div className={s.walletControl}>
      <span className={`${s.network} ${wrongNetwork ? s.networkWrong : ''}`}>
        {wrongNetwork ? 'WRONG NETWORK' : NETWORK_NAME}
      </span>
      <button
        type="button"
        className={connected ? s.walletOn : `btn btn-primary btn-nav ${s.walletOff}`}
        onClick={() => {
          if (connected) {
            disconnect();
            listeners.forEach((listener) => listener());
          } else {
            openConnectKit(true);
          }
        }}
        aria-label={connected ? `connected as ${address}. disconnect` : undefined}
      >
        {connected ? shortAddress(address) : 'connect wallet'}
      </button>
    </div>
  );
}

/**
 * The one frame every page of the app renders in: a side menu with DiversiFi's logo in its top left corner, the
 * wallet's account block (`AccountBlock`) under it and then the sections this network has (`SHOWN_SECTIONS`), a top bar
 * with the network and the wallet button, and a footer with the terms and DiversiFi's links. On a wide screen the menu
 * stays beside the page; below 1024px it is a drawer the top bar's menu button opens, and it closes on a choice, on
 * Escape and on a tap outside it, and the top bar carries the logo's mark while the drawer hides the logo. The devnet
 * wallet's account menu sits in the side menu, in a devnet build only.
 *
 * Plain version: the same menu, wallet button and small print around every page, with the DiversiFi logo in the top
 * left corner and your account under it. On a phone the menu folds away behind a button.
 */
export default function AppShell() {
  const { pathname } = useLocation();
  const narrow = useSyncExternalStore(subscribeToNarrowScreen, isNarrowScreen);
  const [menuOpen, setMenuOpen] = useState(false);
  const [disconnectListeners] = useState<WalletButtonDisconnectListeners>(() => new Set());
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const drawerOpen = narrow && menuOpen;
  const menuOutOfReach = narrow && !menuOpen;

  // A choice in the menu, or a link anywhere, closes the drawer.
  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    closeButton.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    const pageOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.documentElement.style.overflow = pageOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [drawerOpen]);

  return (
    <WalletButtonDisconnectContext.Provider value={disconnectListeners}>
      <div className={`dfi-app ${s.shell}`} data-menu-open={drawerOpen || undefined}>
        {drawerOpen && (
          <div className={s.backdrop} aria-hidden="true" onClick={() => setMenuOpen(false)} />
        )}

        <div id="app-menu" className={s.menu} inert={menuOutOfReach} data-testid="app-menu">
          <div>
            <div className={s.logoRow}>
              <a href={SITE} aria-label="DiversiFi home" className={s.menuLogo}>
                <Wordmark size={22} mark={26} />
              </a>
              <button
                ref={closeButton}
                type="button"
                className={s.closeButton}
                aria-label="close menu"
                onClick={() => {
                  setMenuOpen(false);
                  menuButton.current?.focus();
                }}
              >
                <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true">
                  <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth={1.5} />
                </svg>
              </button>
            </div>
            <AccountBlock />
          </div>

          {SHOWN_SECTION_GROUPS.length > 0 && (
            <nav aria-label="sections" className={s.sections}>
              {SHOWN_SECTION_GROUPS.map(({ group, sections }) => (
                <div key={group} className={s.group}>
                  <h2 className={s.groupHeading} id={`section-group-${group.replace(/ /g, '-')}`}>
                    {group}
                  </h2>
                  <ul aria-labelledby={`section-group-${group.replace(/ /g, '-')}`}>
                    {sections.map((section) => {
                      const current = isCurrentSection(section, pathname);
                      return (
                        <li key={section.id}>
                          <Link
                            to={section.path}
                            aria-current={current ? 'page' : undefined}
                            aria-describedby={`section-caption-${section.id}`}
                            className={current ? s.sectionCurrent : s.section}
                            data-testid={`section-link-${section.id}`}
                          >
                            <span className={s.sectionText}>
                              <span className={s.sectionTitle}>{section.title}</span>
                              {/* The link's description, not part of its name. */}
                              <span
                                id={`section-caption-${section.id}`}
                                className={s.sectionCaption}
                                aria-hidden="true"
                              >
                                {section.caption}
                              </span>
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          )}

          <div className={s.menuFoot}>
            <span className={s.menuNetwork}>network · {NETWORK_NAME}</span>
            {/* Only in a devnet build with the devnet wallet (devnet/devnetWallet.ts). */}
            {devnetWalletEnabled && <DevnetWalletPicker />}
          </div>
        </div>

        <div className={s.content}>
          <header className={s.top}>
            <div className={s.topLeft}>
              <button
                ref={menuButton}
                type="button"
                className={s.menuButton}
                aria-label="menu"
                aria-controls="app-menu"
                aria-expanded={drawerOpen}
                onClick={() => setMenuOpen(true)}
              >
                <svg viewBox="0 0 16 16" width={18} height={18} aria-hidden="true">
                  <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth={1.5} />
                </svg>
              </button>
              <a href={SITE} aria-label="DiversiFi home" className={s.topLogo}>
                <Mark size={26} />
              </a>
            </div>
            <WalletControl listeners={disconnectListeners} />
          </header>

          <Suspense
            fallback={
              <div className={s.loading} role="status">
                <span className="livedot" /> loading
              </div>
            }
          >
            <PageErrorBoundary key={pathname}>
              <Outlet />
            </PageErrorBoundary>
          </Suspense>

          <footer className={s.footer}>
            <div className={s.footLinks}>
              <nav aria-label="terms" className={s.linkGroup}>
                {TERMS_LINKS.map((link) => (
                  <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                    {link.label}
                  </a>
                ))}
              </nav>
              <nav aria-label="learn" className={s.linkGroup}>
                {LEARN_LINKS.map((link) => (
                  <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                    {link.label}
                  </a>
                ))}
              </nav>
              <nav aria-label="social" className={s.linkGroup}>
                {SOCIAL_LINKS.map((link) => (
                  <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                    {link.label}
                  </a>
                ))}
              </nav>
            </div>
          </footer>
        </div>
      </div>
    </WalletButtonDisconnectContext.Provider>
  );
}
