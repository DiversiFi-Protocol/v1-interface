import type { ReactNode } from 'react';

import s from './vaults.module.css';

/** A titled block of a vault page, with the design's rail heading. */
export default function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className={s.section} aria-label={label}>
      <div className="rail">
        <span>{label.toUpperCase()}</span>
      </div>
      {children}
    </section>
  );
}
