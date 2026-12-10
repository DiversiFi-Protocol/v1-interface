import { Suspense, lazy } from 'react';

import { Route, Routes } from 'react-router-dom';

import LoadingSpinner from './components/LoadingSpinner';
import { DFIUSD_POOL_ON_CHAIN } from './constants/contracts';
import { PageRoutes, TermsRoutes } from './constants/routes';
import { VAULTS_SECTION_SHOWN } from './constants/vaults';
import { useBreakpoints } from './hooks/useBreakpoints';
import RootLayout from './layouts/RootLayout';
import SidebarLayout from './layouts/SidebarLayout';
import Blocked from './pages/Blocked';
import DFiUSDMintUserTermsPage from './pages/Terms/DFiUSDMintUserTermsPage';
import DFIUSDTermsPage from './pages/Terms/DFiUSDTermsPage';
import GeneralTermsPage from './pages/Terms/GeneralTermsPage';

const AppScreen = lazy(() => import('./design/AppScreen'));
const PoolNotOnChain = lazy(() => import('./design/PoolNotOnChain'));
const Settings = lazy(() => import('./pages/Account/Settings'));
const NotFound = lazy(() => import('./pages/NotFound'));
const Vaults = lazy(() => import('./pages/Vaults/Vaults'));
const VaultPage = lazy(() => import('./pages/Vaults/VaultPage'));

function App() {
  const { isTablet } = useBreakpoints();

  return (
    <Routes>
      <Route element={<RootLayout />}></Route>
      {/*
       * The DiversiFi app screen (src/design): our own nav, layout and footer, so it sits outside the sidebar layout.
       * A network without the DFiUSD pool, such as the local devnet, gets a short notice instead.
       */}
      <Route
        path={PageRoutes.Home}
        element={
          <Suspense fallback={<LoadingSpinner />}>
            {DFIUSD_POOL_ON_CHAIN ? <AppScreen /> : <PoolNotOnChain />}
          </Suspense>
        }
      />
      {/* The Vaults section exists only on a network whose vault list is not empty (constants/vaults.ts). */}
      {VAULTS_SECTION_SHOWN && (
        <>
          <Route
            path={PageRoutes.Vaults}
            element={
              <Suspense fallback={<LoadingSpinner />}>
                <Vaults />
              </Suspense>
            }
          />
          <Route
            path={PageRoutes.VaultPage}
            element={
              <Suspense fallback={<LoadingSpinner />}>
                <VaultPage />
              </Suspense>
            }
          />
        </>
      )}
      <Route element={isTablet ? <RootLayout /> : <SidebarLayout />}>
        <Route
          path={PageRoutes.Account}
          element={
            <Suspense fallback={<LoadingSpinner />}>
              <Settings />
            </Suspense>
          }
        />
        <Route
          path={PageRoutes.NotFound}
          element={
            <Suspense fallback={<LoadingSpinner />}>
              <NotFound />
            </Suspense>
          }
        />
      </Route>
      <Route
        path={PageRoutes.Blocked}
        element={
          <Suspense fallback={<LoadingSpinner />}>
            <Blocked />
          </Suspense>
        }
      />
      <Route
        path={TermsRoutes.GeneralTerms}
        element={
          <Suspense fallback={<LoadingSpinner />}>
            <GeneralTermsPage />
          </Suspense>
        }
      />
      <Route
        path={TermsRoutes.DFiUSDMintUserTerms}
        element={
          <Suspense fallback={<LoadingSpinner />}>
            <DFiUSDMintUserTermsPage />
          </Suspense>
        }
      />
      <Route
        path={TermsRoutes.DFiUSDTerms}
        element={
          <Suspense fallback={<LoadingSpinner />}>
            <DFIUSDTermsPage />
          </Suspense>
        }
      />
    </Routes>
  );
}

export default App;
