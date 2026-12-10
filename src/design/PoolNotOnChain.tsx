import { Link } from 'react-router-dom';

import { PageRoutes } from '@/constants/routes';
import { VAULTS_SECTION_SHOWN } from '@/constants/vaults';

import AppChrome from './AppChrome';

/**
 * The app screen on a network without the DFiUSD pool (`DFIUSD_POOL_ON_CHAIN`), such as the local devnet: a short
 * notice, and the way to the Vaults section when this network lists any, instead of swap, mint and redeem forms that
 * would read contracts that are not there.
 *
 * Plain version: on the test network there is no DFiUSD to trade, so the page says so and points to the vaults.
 */
export default function PoolNotOnChain() {
  return (
    <AppChrome current="app">
      <main
        className="wrap"
        data-testid="dfiusd-not-on-chain"
        style={{ padding: 'clamp(40px, 6vw, 80px) var(--gutter)', minHeight: '50vh' }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: '36em' }}>
          <h1 className="h3">DFiUSD is not on this network.</h1>
          <p className="small dim pretty">
            Swap, mint and redeem need the DFiUSD pool, which this network does not have.
          </p>
          {VAULTS_SECTION_SHOWN && (
            <Link to={PageRoutes.Vaults} className="small">
              go to the vaults →
            </Link>
          )}
        </div>
      </main>
    </AppChrome>
  );
}
