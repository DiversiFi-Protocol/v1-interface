import { type ComponentType, type LazyExoticComponent, lazy } from 'react';

import { DFIUSD_POOL_ON_CHAIN } from '@/constants/contracts';
import { PageRoutes } from '@/constants/routes';
import { VAULTS_SECTION_SHOWN } from '@/constants/vaults';

/** One of the app's sections: an entry in the side menu and the routes it owns. */
export type AppSection = {
  /** Stable name for the section, used in the menu entry's test id (`section-link-<id>`). */
  id: string;
  /** The menu's name for it, in the design's lowercase voice. */
  title: string;
  /** One line under the name in the menu: what the section is for. */
  caption: string;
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
const Vaults = lazy(() => import('@/pages/Vaults/Vaults'));
const VaultPage = lazy(() => import('@/pages/Vaults/VaultPage'));
const Account = lazy(() => import('@/pages/Account/Account'));

/**
 * Every section of the app, in menu order. A new section (v2-interface's Savings, Claims or portfolio) is one more
 * entry here: its name, its routes and whether this network has it.
 */
export const APP_SECTIONS: AppSection[] = [
  {
    id: 'reserves',
    title: 'reserves',
    caption: 'swap, mint and redeem DFiUSD',
    path: PageRoutes.Reserves,
    // The app opens on it, at `/`, wherever DFiUSD is on the network.
    routes: [
      { path: PageRoutes.Home, page: AppScreen },
      { path: PageRoutes.Reserves, page: AppScreen },
    ],
    availableOnThisNetwork: DFIUSD_POOL_ON_CHAIN,
  },
  {
    id: 'vaults',
    title: 'vaults',
    caption: 'vaults beside DFiUSD',
    path: PageRoutes.Vaults,
    routes: [
      { path: PageRoutes.Vaults, page: Vaults },
      { path: PageRoutes.VaultPage, page: VaultPage },
    ],
    availableOnThisNetwork: VAULTS_SECTION_SHOWN,
  },
  {
    id: 'account',
    title: 'account',
    caption: 'your wallet and settings',
    path: PageRoutes.Account,
    routes: [{ path: PageRoutes.Account, page: Account }],
    availableOnThisNetwork: true,
  },
];

/** The sections this network has, in menu order. */
export const SHOWN_SECTIONS = APP_SECTIONS.filter((section) => section.availableOnThisNetwork);

/**
 * Whether a shown section owns `/`. Where none does (a network without the DFiUSD pool), `/` is the notice that says
 * so (`PoolNotOnChain`).
 */
export const LANDING_IN_A_SECTION = SHOWN_SECTIONS.some((section) =>
  section.routes.some((route) => route.path === PageRoutes.Home)
);
