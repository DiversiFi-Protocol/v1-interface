import { type ComponentType, type LazyExoticComponent, lazy } from 'react';

import { RESERVE_MANAGER_AVAILABLE } from '@/constants/contracts';
import { PageRoutes, vaultPagePath } from '@/constants/routes';
import { MENU_VAULT, VAULTS_SECTION_SHOWN } from '@/constants/vaults';

/**
 * The side menu's headings, in menu order. A section sits under one; a heading with no section on this network is
 * not drawn.
 */
export const SECTION_GROUPS = [
  'diversified tokens',
  'diversified savings',
  'vaults',
  'my portfolio overview',
] as const;
export type SectionGroup = (typeof SECTION_GROUPS)[number];

/** One of the app's sections: an entry in the side menu and the routes it owns. */
export type AppSection = {
  /** Stable name for the section, used in the menu entry's test id (`section-link-<id>`). */
  id: string;
  /** The menu's name for it, in the design's lowercase voice. */
  title: string;
  /** One line under the name in the menu: what the section is for. */
  caption: string;
  /** The menu heading it sits under. */
  group: SectionGroup;
  /** Where the menu entry goes. */
  path: string;
  /** Every route the section owns, each with its page; the menu marks the section current on any of them. */
  routes: { path: string; page: LazyExoticComponent<ComponentType> }[];
  /**
   * Whether this network has anything for the section to show. A section without is not in the menu and has no
   * route, so the app never shows an empty section.
   */
  availableOnThisNetwork: boolean;
};

const AppScreen = lazy(() => import('./AppScreen'));
const VaultPage = lazy(() => import('@/pages/Vaults/VaultPage'));
const OpenMenuVault = lazy(() => import('@/pages/Vaults/OpenMenuVault'));
const Account = lazy(() => import('@/pages/Account/Account'));

/**
 * Every section of the app, in menu order. A new section (v2-interface's Savings, Claims or portfolio) is one more
 * entry here: its name, its heading, its routes and whether this network has it.
 */
export const APP_SECTIONS: AppSection[] = [
  {
    id: 'dfiusd',
    title: 'DFiUSD',
    caption: 'swap, mint and redeem DFiUSD',
    group: 'diversified tokens',
    path: PageRoutes.DFiUSD,
    // The app opens on it, at `/`, wherever the network has a reserve manager: the v1 BackingPool on Ethereum and
    // Sepolia, the v2 reserve manager from the deployment record on the local devnet.
    routes: [
      { path: PageRoutes.Home, page: AppScreen },
      { path: PageRoutes.DFiUSD, page: AppScreen },
    ],
    availableOnThisNetwork: RESERVE_MANAGER_AVAILABLE,
  },
  {
    id: 'vaults',
    title: 'USD Prime',
    caption: 'Real World Lending Vault',
    group: 'vaults',
    // There is no page listing every vault: the entry opens one vault's page, and each listed vault has its own.
    // `/vaults` opens the same page as the entry, so a link to it still lands on a vault.
    path: MENU_VAULT ? vaultPagePath(MENU_VAULT.address) : PageRoutes.Vaults,
    routes: [
      { path: PageRoutes.Vaults, page: OpenMenuVault },
      { path: PageRoutes.VaultPage, page: VaultPage },
    ],
    availableOnThisNetwork: VAULTS_SECTION_SHOWN,
  },
  {
    id: 'account',
    title: 'account',
    caption: 'your wallet and settings',
    group: 'my portfolio overview',
    path: PageRoutes.Account,
    routes: [{ path: PageRoutes.Account, page: Account }],
    availableOnThisNetwork: true,
  },
];

/** The sections this network has, in menu order. */
export const SHOWN_SECTIONS = APP_SECTIONS.filter((section) => section.availableOnThisNetwork);

/** The menu as drawn: each heading that has a section on this network, with its sections in menu order. */
export const SHOWN_SECTION_GROUPS = SECTION_GROUPS.map((group) => ({
  group,
  sections: SHOWN_SECTIONS.filter((section) => section.group === group),
})).filter(({ sections }) => sections.length > 0);

/**
 * Whether a shown section owns `/`. Where none does (a network without a reserve manager), `/` is the notice that
 * says so (`PoolNotOnChain`).
 */
export const LANDING_IN_A_SECTION = SHOWN_SECTIONS.some((section) =>
  section.routes.some((route) => route.path === PageRoutes.Home)
);
