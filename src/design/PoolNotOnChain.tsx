import { Link } from 'react-router-dom';

import { PageRoutes } from '@/constants/routes';
import { VAULTS_SECTION_SHOWN } from '@/constants/vaults';

/**
 * The app screen on a network without a reserve manager (`RESERVE_MANAGER_AVAILABLE`), such as a local chain started
 * without a deployment record: a short notice in the app shell, and the way to the Vaults section when this network
 * lists any, instead of swap, mint and redeem forms that would read contracts that are not there. It is `/` on such a
 * network, where the DFiUSD section is not in the menu (`design/sections.ts`).
 *
 * Plain version: on a network with no DFiUSD contracts, the page says so and points to the vaults.
 */
export default function PoolNotOnChain() {
  return (
    <main className="shell-page" data-testid="dfiusd-not-on-chain">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: '36em' }}>
        <h1 className="h3">DFiUSD is not on this network.</h1>
        <p className="small dim pretty">
          Swap, mint and redeem need DFiUSD's reserve contract, which this network does not have.
        </p>
        {VAULTS_SECTION_SHOWN && (
          <Link to={PageRoutes.Vaults} className="small">
            go to the vaults →
          </Link>
        )}
      </div>
    </main>
  );
}
