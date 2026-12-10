import type { ParsedAmountInput } from '@/lib/vaults/amounts';

import s from './vaults.module.css';

/** How an amount field's text was read, or why it is not an amount. */
export default function AmountReading({ parsed }: { parsed: ParsedAmountInput }) {
  if (parsed.problem != null) return <p className={s.smallCrit}>{parsed.problem}</p>;
  if (parsed.reading != null) return <p className={s.small}>{parsed.reading}</p>;
  return null;
}
