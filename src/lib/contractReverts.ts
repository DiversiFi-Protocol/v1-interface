import { BaseError, ContractFunctionRevertedError, ContractFunctionZeroDataError } from 'viem';

/**
 * Whether a failed call is the contract saying no, as opposed to the call not getting through.
 *
 * A revert, or an answer with no data at all (a contract that does not have the function, or no
 * contract), is the chain's answer. A transport error, a timeout or a rate limit says nothing
 * about the contract, and is never read as "this vault does not support that".
 */
export const isContractAnswer = (error: unknown) =>
  error instanceof BaseError &&
  error.walk(
    (inner) =>
      inner instanceof ContractFunctionRevertedError ||
      inner instanceof ContractFunctionZeroDataError
  ) != null;
