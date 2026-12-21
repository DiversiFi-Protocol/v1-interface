import { useMemo } from 'react';

import { formatUnits } from 'viem';

import { RESERVE_MANAGER_ADDRESS } from '@/constants/contracts';
import { DECIMAL_SCALE, INDEX_TOKEN } from '@/constants/tokens';

import { useFundLabelsFromChain } from '@/hooks/Funds/useFundLabels';
import { useReserveDraws } from '@/hooks/ReserveManager/useReserveDraws';
import type { ReserveFigures } from '@/hooks/ReserveManager/useReserveFigures';

import { formatFiatParts, formatNumber, MustBigNumber } from '@/lib/numbers';

import InfoTip from '../InfoTip';
import AddressLink from './AddressLink';
import { drawerParts, joinList } from './fundDrawText';
import s from './reserves.module.css';

const fiat = (value: string) => formatNumber({ value, type: 'fiat' });

const percent = (fraction: number | undefined) =>
  fraction == null
    ? '-'
    : formatNumber({
        value: fraction,
        type: 'percent',
        options: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      });

/** Who the part of the total that is not coins in the reserve is lent to. Nothing until it all reads. */
function useDrawSentence() {
  const draws = useReserveDraws();
  const { labelOf } = useFundLabelsFromChain();
  return useMemo(() => {
    const { availableReservesScaled, allDrawnScaled, drawers } = draws;
    if (availableReservesScaled == null || allDrawnScaled == null) return undefined;
    const held = `${fiat(availableReservesScaled)} in coins`;
    const { parts, names, owing } =
      drawers == null
        ? { parts: [], names: [], owing: 0 }
        : drawerParts({ drawers, labelOf: (fund) => labelOf(fund.savingsVault) });
    // Every fund that may borrow is named, one that owes nothing at $0.00.
    if (!MustBigNumber(allDrawnScaled).gt(0)) {
      return parts.length === 0 ? undefined : `${held}, and nothing lent out.`;
    }
    if (parts.length === 0) return `${held}, and ${fiat(allDrawnScaled)} lent out.`;
    if (parts.length === 1 && owing === 1) {
      return `${held}, and ${fiat(allDrawnScaled)} lent to ${names[0]}.`;
    }
    return `${held}, and ${fiat(allDrawnScaled)} lent out (${joinList(parts)}).`;
  }, [draws, labelOf]);
}

function Stat({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <div className={s.stat} data-testid={`reserve-stat-${name}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Total reserves, with what is lent out, and the figures read beside it. */
export default function ReserveHeadline({ figures }: { figures: ReserveFigures }) {
  const { rows, totalScaled, supply, surplusScaled, composition } = figures;
  const drawSentence = useDrawSentence();

  const total = totalScaled == null ? undefined : formatUnits(totalScaled, DECIMAL_SCALE);
  const parts = formatFiatParts(total);

  const collateralization =
    total == null || supply == null || supply === 0n
      ? undefined
      : MustBigNumber(total).div(formatUnits(supply, INDEX_TOKEN.decimals)).toNumber();

  // One unreadable reserve makes the largest gap unknowable: it could be the largest.
  const drifts = (rows ?? []).map(({ share, targetShare }) =>
    share == null || targetShare == null ? undefined : Math.abs(share - targetShare)
  );
  const maxDrift =
    composition === 'unavailable' || drifts.length === 0 || drifts.some((drift) => drift == null)
      ? undefined
      : Math.max(...(drifts as number[]));

  return (
    <div className={s.headline}>
      <div className={s.total}>
        <div className={s.labelRow}>
          <span className={s.label}>total reserves</span>
          <InfoTip label="about the total" testId="reserve-total-info">
            Every basket coin counts as $1 here, so if one trades below $1, {INDEX_TOKEN.symbol} is
            backed by less than shown.
          </InfoTip>
        </div>
        <p className={s.totalFigure} data-testid="reserve-total">
          {parts == null ? (
            '-'
          ) : (
            <>
              {parts.whole}
              <span>.{parts.cents}</span>
            </>
          )}
        </p>
        {drawSentence != null && (
          <p className={s.note} data-testid="reserves-draw-breakdown">
            {drawSentence}
          </p>
        )}
        <p className={s.contract}>
          reserve manager{' '}
          <AddressLink address={RESERVE_MANAGER_ADDRESS} label="reserve manager address" />
        </p>
      </div>
      <dl className={s.stats}>
        <Stat
          name="collateralization"
          label="collateralization"
          value={percent(collateralization)}
        />
        <Stat name="assets" label="reserve assets" value={rows == null ? '-' : `${rows.length}`} />
        <Stat name="max-drift" label="max drift" value={percent(maxDrift)} />
        {surplusScaled != null && (
          <Stat
            name="surplus"
            label="surplus"
            value={fiat(formatUnits(surplusScaled, DECIMAL_SCALE))}
          />
        )}
      </dl>
    </div>
  );
}
