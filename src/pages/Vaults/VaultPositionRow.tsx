import { Link } from 'react-router-dom';
import { useAccount } from 'wagmi';

import { vaultPagePath } from '@/constants/routes';
import type { VaultEntry } from '@/constants/vaults';

import { useVaultSnapshot } from '@/hooks/Vaults/useVaults';

import { truncateAddress } from '@/lib/addressUtils';
import {
  USD_PRIME_SHARE_PRICE_DECIMALS,
  formatSharePrice,
  formatUnitsWithSymbol,
} from '@/lib/vaults/amounts';
import { NoVaultContractError } from '@/lib/vaults/overview';

import Figure from './Figure';
import { describeWalletPosition } from './vaultFigures';
import s from './vaults.module.css';

/**
 * The wallet's position in one listed vault, for the Account page: the vault's name, the shares the wallet holds,
 * what one share is worth, the same position figure and waiting lines as its card, read from the chain, and a link to
 * its page.
 *
 * Plain version: how much you have in one vault, with a link to it.
 */
export default function VaultPositionRow({ entry }: { entry: VaultEntry }) {
  const { isConnected } = useAccount();
  const snapshot = useVaultSnapshot(entry);
  const vault = snapshot.data;
  const name = vault?.name ?? truncateAddress(entry.address);
  const { position, waitingLines, leftOutNote } = describeWalletPosition(
    entry.kind,
    vault,
    isConnected
  );
  const lines = leftOutNote == null ? waitingLines : [...waitingLines, leftOutNote];

  return (
    <div
      className={s.positionRow}
      data-testid="account-vault"
      data-vault={entry.address.toLowerCase()}
    >
      <div className={s.cardHead}>
        <span className={s.cardName}>{name}</span>
        {vault != null && <span className={`${s.mono} ${s.small}`}>{vault.symbol}</span>}
        <Link to={vaultPagePath(entry.address)} className={s.positionLink}>
          open →
        </Link>
      </div>
      {snapshot.isError && vault?.wallet == null && (
        <p className={s.smallCrit}>
          {snapshot.error instanceof NoVaultContractError
            ? snapshot.error.message
            : 'This vault did not answer. Its figures will show when it does.'}
        </p>
      )}
      <dl className={`${s.figures} ${s.positionFigures}`}>
        <Figure
          label="Shares held"
          value={
            vault?.wallet == null
              ? '-'
              : formatUnitsWithSymbol(vault.wallet.shares, vault.shareDecimals, vault.symbol)
          }
          testId="account-vault-shares"
        />
        <Figure
          label="Share value"
          value={
            vault == null
              ? '-'
              : formatSharePrice(
                  vault.assetsPerShare,
                  vault.assetDecimals,
                  vault.assetSymbol,
                  entry.kind === 'usd-prime' ? USD_PRIME_SHARE_PRICE_DECIMALS : undefined
                )
          }
          testId="account-vault-share-value"
        />
        <Figure
          label="Your position"
          value={position}
          detail={
            lines.length > 0 ? (
              <span style={{ display: 'flex', flexDirection: 'column' }}>
                {lines.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </span>
            ) : null
          }
          testId="account-vault-position"
        />
      </dl>
    </div>
  );
}
