import { useId } from 'react';

import s from './DfiusdV1Notice.module.css';
import InfoTip from './InfoTip';
import { SUBSTACK, X_PROFILE } from './coinData';

/**
 * The notice at the top of the DFiUSD page that DFiUSD v1 is winding down, with two ways to hear about v2's release:
 * DiversiFi's Substack and its X account.
 *
 * The email form is a plain GET to Substack's own subscribe page in a new tab, which fills its email field from the
 * `email` query parameter: the address reaches Substack in that page's URL, and nobody is subscribed until the person
 * presses Subscribe there.
 */
export default function DfiusdV1Notice() {
  const emailFieldId = useId();

  return (
    <section aria-label="DFiUSD v1 notice" className={s.notice}>
      <div className={s.words}>
        <p className={s.title}>DFiUSD v1 is winding down.</p>
        <p className={s.line}>
          subscribe for updates on the v2 release.
          <InfoTip label="about subscribing" testId="dfiusd-v1-notice-info" textClassName={s.tip}>
            subscribe opens DiversiFi&apos;s Substack in a new tab with your email filled in.
          </InfoTip>
        </p>
      </div>
      <div className={s.ways}>
        <form
          action={`${SUBSTACK}/subscribe`}
          method="get"
          target="_blank"
          rel="noopener"
          className={s.form}
        >
          <label htmlFor={emailFieldId} className="sr-only">
            your email
          </label>
          <input
            id={emailFieldId}
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="your email"
            className={s.email}
          />
          <button type="submit" className="btn btn-primary btn-nav">
            subscribe
          </button>
        </form>
        <a href={X_PROFILE} target="_blank" rel="noopener" className={s.x}>
          follow on X ↗
        </a>
      </div>
    </section>
  );
}
