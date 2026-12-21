import type { ReactNode } from 'react';

import s from './vaults.module.css';

/** A token's word in a line of text, with its logo before it. The word names the token, so the logo has no label. */
export default function TokenName({ logo, children }: { logo: string; children: ReactNode }) {
  return (
    <span className={s.tokenName}>
      <img src={logo} alt="" />
      {children}
    </span>
  );
}
