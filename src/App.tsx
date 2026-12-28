import { lazy } from 'react';

import { Navigate, Route, Routes } from 'react-router-dom';

import { PageRoutes, TermsRoutes } from './constants/routes';
import AppShell from './design/AppShell';
import JurisdictionBanner from './design/JurisdictionBanner';
import { LANDING_IN_A_SECTION, SHOWN_SECTIONS } from './design/sections';
import DFiUSDMintUserTermsPage from './pages/Terms/DFiUSDMintUserTermsPage';
import DFIUSDTermsPage from './pages/Terms/DFiUSDTermsPage';
import GeneralTermsPage from './pages/Terms/GeneralTermsPage';
import PrivacyNoticePage from './pages/Terms/PrivacyNoticePage';
import TermsIndexPage from './pages/Terms/TermsIndexPage';
import USDPrimeTermsPage from './pages/Terms/USDPrimeTermsPage';

const Account = lazy(() => import('./pages/Account/Account'));
const PoolNotOnChain = lazy(() => import('./design/PoolNotOnChain'));
const NotFound = lazy(() => import('./pages/NotFound'));

/**
 * The routes. Every page of the app renders in the one app shell (`design/AppShell.tsx`), which lists the sections
 * this network has (`design/sections.ts`); a section the network does not have has no route. The Account page is no
 * section: the account block at the top of the menu opens it, on every network. The terms stand alone, outside the
 * shell. The banner of a visitor who may not transact from where they are is above them all.
 */
function App() {
  return (
    <>
      <JurisdictionBanner />
      <Routes>
        <Route element={<AppShell />}>
          {SHOWN_SECTIONS.flatMap((section) =>
            section.routes.map(({ path, page: Page }) => (
              <Route key={path} path={path} element={<Page />} />
            ))
          )}
          <Route path={PageRoutes.Account} element={<Account />} />
          {/* A network without a reserve manager opens on a notice that says so. */}
          {!LANDING_IN_A_SECTION && <Route path={PageRoutes.Home} element={<PoolNotOnChain />} />}
          <Route path={PageRoutes.NotFound} element={<NotFound />} />
        </Route>
        {/* The site sent visitors from some countries to a page here until December 2026. */}
        <Route path="/blocked" element={<Navigate to={PageRoutes.Home} replace />} />
        {[
          { path: PageRoutes.Terms, Page: TermsIndexPage },
          { path: TermsRoutes.GeneralTerms, Page: GeneralTermsPage },
          { path: TermsRoutes.USDPrimeTerms, Page: USDPrimeTermsPage },
          { path: TermsRoutes.PrivacyNotice, Page: PrivacyNoticePage },
          { path: TermsRoutes.DFiUSDMintUserTerms, Page: DFiUSDMintUserTermsPage },
          { path: TermsRoutes.DFiUSDTerms, Page: DFIUSDTermsPage },
        ].map(({ path, Page }) => (
          <Route key={path} path={path} element={<Page />} />
        ))}
      </Routes>
    </>
  );
}

export default App;
