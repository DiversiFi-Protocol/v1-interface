/**
 * The published security reviews of DiversiFi's contracts, newest first, each with what it covered.
 *
 * Shown on the DFiUSD page beside the collateralization and in every savings fund's key facts, and
 * worded from `covers`, so a review of other code is never shown as one of the contracts this app
 * runs on. The one review published so far (Nethermind NM-0609, August 2025) covered the v1
 * `ReserveManager` and `IndexToken`: 754 lines, with the migration path and `equalizeToTarget` that
 * the v2 contracts removed. It did not cover `ReserveManagerV2`, the savings vault or the portfolio
 * manager. A review of those is added here, with its own `covers`, when one is published.
 *
 * Plain version: the list of outside code reviews, and which code each one actually checked, so the
 * app never says "audited" about code nobody outside has reviewed.
 */
export type Audit = {
  auditor: string;
  /** The month the report is dated, as the report writes it. */
  date: string;
  /** What the report reviewed, in a few plain words. */
  scope: string;
  /** The report, served from `public/`. */
  href: string;
  /** Which of the contracts this app runs on the review covered. */
  covers: { dfiusd: boolean; savingsFunds: boolean };
};

export const AUDITS: readonly Audit[] = [
  {
    auditor: 'Nethermind',
    date: 'August 2025',
    scope: "the first version of DFiUSD's reserve manager and token",
    href: '/docs/diversifi-audit.pdf',
    covers: { dfiusd: false, savingsFunds: false },
  },
];
