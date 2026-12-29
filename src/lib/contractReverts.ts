import {
  BaseError,
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  ExecutionRevertedError,
  isHex,
} from 'viem';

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

/**
 * Whether the contract ran and refused the call. viem also builds a `ContractFunctionRevertedError` out of a node's
 * own internal error (-32603), so that class counts only with revert data or the node's words for a revert.
 */
const isContractRefusal = (error: BaseError) => {
  if (error.walk((inner) => inner instanceof ExecutionRevertedError) != null) return true;
  const revert = error.walk((inner) => inner instanceof ContractFunctionRevertedError);
  return (
    revert instanceof ContractFunctionRevertedError &&
    ((isHex(revert.raw) && revert.raw !== '0x') ||
      ExecutionRevertedError.nodeMessage.test(revert.reason ?? ''))
  );
};

/**
 * Whether a contract read was sent and no answer to it came back, so asking again may help. viem wraps only the
 * failures of a call it could encode in `ContractFunctionExecutionError`, so an argument too large for its type, which
 * is never sent, is not one of these.
 */
export const isUnansweredRead = (error: unknown) =>
  error instanceof ContractFunctionExecutionError && !isContractRefusal(error);
