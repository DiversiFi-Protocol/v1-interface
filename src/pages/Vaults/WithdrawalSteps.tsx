import type { WithdrawalPicture } from '@/lib/vaults/withdrawalSteps';

import s from './vaults.module.css';

/**
 * The four steps of a slow withdrawal, with where the holder is, who acts at each step and whether it can be
 * cancelled, then the typical and worst-case wait, whether the amount still earns while it waits, and cancelling.
 * `src/lib/vaults/withdrawalSteps.ts` owns the words; ported from v2-interface's `components/WithdrawalSteps.tsx`.
 *
 * Plain version: a row of four boxes showing how the money gets back to you, with the box you are on marked, and
 * below it how long that usually takes.
 */
export default function WithdrawalSteps({ picture }: { picture: WithdrawalPicture }) {
  return (
    <div className={s.panelPlain} data-testid="withdrawal-steps">
      <ol className={s.steps} aria-label="Steps of the withdrawal">
        {picture.steps.map((step, index) => {
          const isHere = picture.here.includes(step.key);
          return (
            <li
              key={step.key}
              className={s.step}
              data-testid="withdrawal-step"
              data-step={step.key}
              data-here={isHere ? 'true' : 'false'}
              aria-current={isHere ? 'step' : undefined}
            >
              <span className={s.stepTitle}>
                <span className={s.stepNumber} aria-hidden>
                  {index + 1}
                </span>
                <span data-testid="withdrawal-step-title">{step.title}</span>
              </span>
              {isHere && (
                <span className={s.here} data-testid="withdrawal-step-here">
                  you are here
                </span>
              )}
              <span className={s.chips}>
                <span className={s.chip} data-testid="withdrawal-step-actor">
                  {step.actor}
                </span>
                <span className={s.chip} data-testid="withdrawal-step-timing">
                  {step.timing}
                </span>
                {step.cancellable === false && (
                  <span className={s.chip} data-testid="withdrawal-step-cancel">
                    Cannot be cancelled
                  </span>
                )}
              </span>
              <span className={s.small}>{step.detail}</span>
            </li>
          );
        })}
      </ol>
      <dl className={s.facts}>
        <div>
          <dt>Typical wait</dt>
          <dd data-testid="withdrawal-wait-typical">{picture.typicalWait}</dd>
        </div>
        <div>
          <dt>Worst case</dt>
          <dd data-testid="withdrawal-wait-worst">{picture.worstWait}</dd>
        </div>
        <div>
          <dt>While it waits</dt>
          <dd data-testid="withdrawal-earning">{picture.earning}</dd>
        </div>
        <div>
          <dt>Cancelling</dt>
          <dd data-testid="withdrawal-cancel">{picture.cancelling}</dd>
        </div>
      </dl>
    </div>
  );
}
