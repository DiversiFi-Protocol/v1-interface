import InfoTip from '@/design/InfoTip';

import { useShareValueHistory, useShareValueSteps } from '@/hooks/Vaults/useUsdPrimeOutlook';
import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';

import {
  formatChainMoment,
  formatChangePercent,
  formatSharePrice,
  formatUnitsWithSymbol,
} from '@/lib/vaults/amounts';
import type { ShareValueMove, ShareValueMoveKind } from '@/lib/vaults/shareValueMoves';

import s from './vaults.module.css';

const SHOWN_MOVES = 5;

const MOVE_WORDS: Record<ShareValueMoveKind, string> = {
  loss: 'Loss',
  repayment: 'Paid back after a loss',
  forgiveness: 'Debt forgiven',
};

/**
 * The dates a loss, money back after one, or forgiven debt changed what USD Prime is owed, newest first, with one
 * share's value just before and after each. What happened in one block shares one row, since it shares one step of the
 * share value.
 */
export default function ShareValueMoves({ vault }: { vault: VaultSnapshot }) {
  const history = useShareValueHistory(vault);
  const byBlock = new Map<bigint, ShareValueMove[]>();
  for (const move of [...(history?.moves ?? [])].reverse()) {
    byBlock.set(move.blockNumber, [...(byBlock.get(move.blockNumber) ?? []), move]);
  }
  const rows = [...byBlock].slice(0, SHOWN_MOVES);
  const steps = useShareValueSteps(
    vault.entry.address,
    vault.shareDecimals,
    rows.map(([blockNumber]) => blockNumber)
  ).data;
  const shareValue = (units: bigint) => formatSharePrice(units, vault.assetDecimals, undefined);
  const older = byBlock.size - rows.length;

  return (
    <section
      className={s.investments}
      aria-labelledby="share-value-moves-title"
      data-testid="share-value-moves"
    >
      <div className={`rail ${s.railWithTip}`}>
        <span className={s.formLineFigure}>
          <h2 id="share-value-moves-title">SHARE VALUE CHANGES</h2>
          <InfoTip label="About share value changes" testId="share-value-moves-info">
            <span>
              Losses, money paid back after a loss, and debt let go. Interest is not listed: it adds
              to the share value all the time.
            </span>
          </InfoTip>
        </span>
      </div>
      {rows.length > 0 && (
        <ul className={s.moves}>
          {rows.map(([blockNumber, moves]) => {
            const step = steps?.get(blockNumber);
            const isUnmoved = moves.every(({ kind }) => kind === 'forgiveness');
            return (
              <li key={String(blockNumber)} data-testid="share-value-move">
                <span data-testid="share-value-move-what">
                  {moves
                    .map(
                      ({ kind, assets }) =>
                        `${MOVE_WORDS[kind]}: ${formatUnitsWithSymbol(assets, vault.assetDecimals, vault.assetSymbol)}`
                    )
                    .join('. ')}
                </span>
                <span className={s.moveFigure} data-testid="share-value-move-value">
                  {isUnmoved
                    ? 'No change'
                    : step?.before != null && step.after != null
                      ? `${shareValue(step.before)} to ${shareValue(step.after)}`
                      : step == null
                        ? ''
                        : 'Not recorded'}
                </span>
                <span className={s.small}>
                  {step == null ? '' : formatChainMoment(step.timestamp)}
                </span>
                <span className={`${s.small} ${s.moveFigure}`}>
                  {!isUnmoved &&
                    step?.before != null &&
                    step.after != null &&
                    formatChangePercent(Number(step.after) / Number(step.before))}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {older > 0 && (
        <p className={s.small}>
          {older} older {older === 1 ? 'change is' : 'changes are'} not shown.
        </p>
      )}
      {history === undefined ? (
        <p className={s.note}>Reading the vault’s history…</p>
      ) : history?.complete !== true ? (
        <p className={s.warn} data-testid="share-value-moves-unchecked">
          Could not read all of the vault’s history, so a change may be missing. Trying again.
        </p>
      ) : (
        rows.length === 0 && (
          <p className={s.note} data-testid="share-value-moves-none">
            No loss so far.
          </p>
        )
      )}
    </section>
  );
}
