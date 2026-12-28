import type { PlaceRefusal } from '@/lib/transacting/refusals';

import s from './PlaceRefusedButton.module.css';

const LABEL: Record<PlaceRefusal['reason'], string> = {
  'unauthorized-jurisdiction': 'Unavailable in your jurisdiction',
  'unchecked-location': 'We could not check your location',
};

/** Stands where a form's sending button would, off and saying why, while nobody may transact from where they are. */
export default function PlaceRefusedButton({
  refusal: { reason },
  isLowercase = false,
  testId,
}: {
  refusal: PlaceRefusal;
  /** For the DFiUSD screen, whose words are all in lower case. */
  isLowercase?: boolean;
  testId?: string;
}) {
  const cased = (words: string) => (isLowercase ? words.toLowerCase() : words);
  return (
    <div className={s.row}>
      <button type="button" className={`btn btn-primary ${s.button}`} disabled data-testid={testId}>
        {cased(LABEL[reason])}
      </button>
      {reason === 'unchecked-location' && (
        <button type="button" className={s.reload} onClick={() => window.location.reload()}>
          {cased('Reload')}
        </button>
      )}
    </div>
  );
}
