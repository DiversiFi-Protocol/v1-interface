import { BigNumber } from 'bignumber.js';

type BigNumberish = BigNumber | string | number;

export const MustBigNumber = (amount?: BigNumberish | null): BigNumber =>
  new BigNumber(amount || 0);
