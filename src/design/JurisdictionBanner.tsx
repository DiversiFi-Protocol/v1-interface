import { useJurisdictionStanding } from '@/hooks/useJurisdictionStanding';

import InfoTip from './InfoTip';
import s from './JurisdictionBanner.module.css';

/** The strip above every page, the terms included, for a visitor the site's Worker lets look but not transact. */
export default function JurisdictionBanner() {
  if (useJurisdictionStanding() !== 'blocked') return null;
  return (
    // Search engines visit from the United States, and their results would quote the strip.
    <div className={s.banner} data-nosnippet data-testid="jurisdiction-banner">
      <p>
        <span role="alert">you are accessing this app from an unauthorized jurisdiction</span>
        {/* Keeps the icon on the line of the last word. */}
        {'\u00a0'}
        <InfoTip
          label="about this banner"
          testId="jurisdiction-banner-info"
          textClassName={s.explanation}
        >
          you can look around. nothing here is offered in your jurisdiction, and no transaction can
          be sent from it.
        </InfoTip>
      </p>
    </div>
  );
}
