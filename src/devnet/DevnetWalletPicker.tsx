import { useSyncExternalStore } from 'react';

import s from './DevnetWalletPicker.module.css';
import { devnetWallet } from './devnetWallet';

// Ported from v2-interface's src/devnet/DevnetWalletPicker.tsx (origin/main 4b7316f), redrawn in the v1 app design.

const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

/**
 * Chooses which of anvil's accounts the devnet wallet (`devnetWallet.ts`) is, from the foot of the app shell's
 * side menu. Mount it only when `devnetWalletEnabled`. Connect it like any wallet, through "connect wallet" and "Devnet
 * wallet"; a change of account here reaches the app at once.
 *
 * Plain version: a small menu at the bottom of the test site's side menu picks which test account you are.
 */
export default function DevnetWalletPicker() {
  const wallet = devnetWallet();
  const account = useSyncExternalStore(wallet.subscribeToAccount, wallet.currentAccount);
  return (
    <label className={s.picker}>
      <span className={s.title}>devnet wallet</span>
      <select
        aria-label="Devnet wallet account"
        className={s.select}
        value={account}
        onChange={(event) => wallet.chooseAccount(event.target.value)}
      >
        {wallet.accounts.map((candidate) => (
          <option key={candidate.address} value={candidate.address}>
            {candidate.label} ({shortAddress(candidate.address)})
          </option>
        ))}
      </select>
    </label>
  );
}
