import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { type Hex, isAddressEqual } from 'viem';
import { useAccount } from 'wagmi';

import { TERMS_ADDRESS, termsMessage } from '@/lib/terms/termsMessage';
import { saveAcceptance, SignatureRefusedError } from '@/lib/terms/termsService';
import { rememberAcceptance, termsStandingOf } from '@/lib/terms/termsStanding';
import {
  closeTermsRequest,
  getTermsRequest,
  openTermsRequest,
  subscribeToTermsRequest,
  type TermsRequest,
} from '@/lib/transacting/termsRequest';
import { isWalletRejection } from '@/lib/vaults/steps';

import s from './TermsWindow.module.css';

const signingProblem = (error: unknown) =>
  isWalletRejection(error)
    ? 'You declined the request in your wallet, so nothing was signed.'
    : 'Your wallet did not sign the message. Try again.';

const savingProblem = (error: unknown) =>
  error instanceof SignatureRefusedError
    ? 'The signature could not be verified. Try again once your wallet has every signature it needs.'
    : 'The signature could not be saved. Try again in a moment.';

function WindowText({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <>
      <Dialog.Title className={s.title}>{title}</Dialog.Title>
      <Dialog.Description className={s.description}>{description}</Dialog.Description>
      {children}
    </>
  );
}

const NotNow = () => (
  <Dialog.Close className={`btn btn-secondary ${s.button}`}>Not now</Dialog.Close>
);

function SignTheTerms({ account, signTerms }: TermsRequest) {
  const [progress, setProgress] = useState<'signing' | 'saving'>();
  const [problem, setProblem] = useState<string>();
  // Kept when saving it failed, so the next press saves it and the wallet is not asked again.
  const unsavedSignature = useRef<Hex | undefined>(undefined);

  /*
   * Goes on after the window is closed: a signature that arrives late is saved all the same, and the account is not
   * asked for it again.
   */
  const accept = async () => {
    setProblem(undefined);
    if (unsavedSignature.current == null) {
      setProgress('signing');
      try {
        unsavedSignature.current = await signTerms();
      } catch (error) {
        setProgress(undefined);
        setProblem(signingProblem(error));
        return;
      }
    }
    setProgress('saving');
    try {
      await saveAcceptance(account, unsavedSignature.current);
    } catch (error) {
      if (error instanceof SignatureRefusedError) unsavedSignature.current = undefined;
      setProgress(undefined);
      setProblem(savingProblem(error));
      return;
    }
    rememberAcceptance(account);
    closeTermsRequest(account);
    toast.success('Terms accepted');
  };

  const [beforeAddress, afterAddress] = termsMessage(account).split(TERMS_ADDRESS);
  return (
    <>
      <WindowText
        title="Accept the terms to continue"
        description="Sign one free message with your wallet. It sends no transaction."
      >
        <p className={s.message} data-testid="terms-message">
          {beforeAddress}
          <a href={TERMS_ADDRESS} target="_blank" rel="noopener noreferrer">
            {TERMS_ADDRESS}
          </a>
          {afterAddress}
        </p>
      </WindowText>
      {problem != null && (
        <p role="alert" className={s.problem}>
          {problem}
        </p>
      )}
      <div className={s.buttons}>
        <button
          type="button"
          className={`btn btn-primary ${s.button}`}
          disabled={progress != null}
          onClick={() => void accept()}
        >
          {progress === 'signing'
            ? 'Check your wallet'
            : progress === 'saving'
              ? 'Saving…'
              : 'Sign message'}
        </button>
        <NotNow />
      </div>
    </>
  );
}

function ReloadForNewTerms() {
  return (
    <>
      <WindowText
        title="The terms have changed"
        description="Reload the page to read and accept the new version."
      />
      <div className={s.buttons}>
        <button
          type="button"
          className={`btn btn-primary ${s.button}`}
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
        <NotNow />
      </div>
    </>
  );
}

function AskAgain({ request }: { request: TermsRequest }) {
  const [isAsking, setIsAsking] = useState(false);
  const askAgain = async () => {
    setIsAsking(true);
    const standing = await termsStandingOf(request.account);
    setIsAsking(false);
    // Closed while the answer was on its way: it stays closed.
    if (getTermsRequest() !== request) return;
    if (standing === 'accepted') closeTermsRequest(request.account);
    else openTermsRequest({ ...request, standing });
  };
  return (
    <>
      <WindowText
        title="Can’t confirm the terms right now"
        description="Your transaction was not sent. Try again in a moment."
      />
      <div className={s.buttons}>
        <button
          type="button"
          className={`btn btn-primary ${s.button}`}
          disabled={isAsking}
          onClick={() => void askAgain()}
        >
          {isAsking ? 'Checking…' : 'Try again'}
        </button>
        <NotNow />
      </div>
    </>
  );
}

/**
 * The window an account meets when the terms keep it from transacting (`useTransactingWallet`): it shows the exact
 * message the account signs, or says why there is nothing to sign now. One per page, in the app's frame. After a
 * signature the person presses their own button again, so no transaction starts by itself.
 */
export default function TermsWindow() {
  const request = useSyncExternalStore(subscribeToTermsRequest, getTermsRequest);
  const { address } = useAccount();

  // Another account, or none, has nothing to sign here.
  useEffect(() => {
    if (request == null || (address != null && isAddressEqual(address, request.account))) return;
    closeTermsRequest(request.account);
  }, [request, address]);

  if (request == null) return null;
  return (
    <Dialog.Root open onOpenChange={() => closeTermsRequest(request.account)}>
      <Dialog.Overlay className={s.overlay}>
        <Dialog.Content
          className={s.window}
          data-testid="terms-window"
          // A press beside the window, as on the way back from a wallet, leaves it open.
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          {request.standing === 'not-accepted' && <SignTheTerms {...request} />}
          {request.standing === 'newer-version' && <ReloadForNewTerms />}
          {request.standing === 'unconfirmed' && <AskAgain request={request} />}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  );
}
