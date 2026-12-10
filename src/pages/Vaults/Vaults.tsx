import { LISTED_VAULTS } from '@/constants/vaults';

import AppChrome from '@/design/AppChrome';

import VaultCard from './VaultCard';
import s from './vaults.module.css';

/**
 * The Vaults page: every vault listed on this network, each as a card that opens its page. These are separate
 * products from DFiUSD, each priced in its own asset. The route exists only while the list is not empty
 * (`VAULTS_SECTION_SHOWN`), so this page never shows an empty list.
 *
 * Plain version: a page listing the vaults you can put money in, each with what it holds, what you have in it and
 * how it can lose money.
 */
export default function Vaults() {
  return (
    <AppChrome current="vaults">
      <main className={s.main}>
        <div className={s.section}>
          <h1 className={s.title}>vaults.</h1>
          <p className={s.lead}>
            Vaults beside DFiUSD, each priced in its own asset. Each one says what it invests in and how it can lose
            money.
          </p>
        </div>
        <div className={s.cardList} data-testid="vault-list">
          {LISTED_VAULTS.map((entry) => (
            <VaultCard key={entry.address} entry={entry} />
          ))}
        </div>
      </main>
    </AppChrome>
  );
}
