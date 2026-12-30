import { TermsRoutes } from '@/constants/routes';

import { legalStyles } from './legalStyles';

const USDC_ADDRESS = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const VAULT_ADDRESS = '0xDF1114D093e5998EA4141ff755f8eF237aC4A48c';
const DEPOSIT_SCREENER_ADDRESS = '0xF808f463aa0F7c0C13A2eccA6AC8E1448C62f1e8';
const WITHDRAWAL_SCREENER_ADDRESS = '0xE6a2aF45d10cD7a24F128F065bDD290125D7a781';
const IMPLEMENTATION_ADDRESS = '0xCECF66f0936a21C14ae701D96323cc2d8b1bF206';
const TIMELOCK_ADDRESS = '0x50f81a4a7Ad3189FE773d3966B5567cB5D725d33';
const ADMIN_SAFE_ADDRESS = '0xF456485775AeD3f3A4Bbc86d2d461028c2AB3281';
const OPERATOR_SAFE_ADDRESS = '0x8a8Ad0c732A33eeB9Ac4c2f9638e5856c857154B';
const TREASURY_ADDRESS = '0xFE5d848B4969692499899f024a1Fb55816eA6Ef5';

export default function USDPrimeTermsPage() {
  return (
    <main>
      <article className="p-8 pt-20">
        <div className={legalStyles}>
          <h1>USD Prime Vault Terms and Conditions</h1>
          <h1>DiversiFi</h1>
          <h3>Last updated: December 30, 2026</h3>

          <p>
            <strong>
              You can lose everything you deposit. You may be unable to withdraw indefinitely.
            </strong>{' '}
            USD Prime lends USDC to borrowers who may not repay. People decide when to process
            withdrawals and when to recognize losses. A request to leave does not protect you from a
            loss before settlement. Neither the name “USD Prime” nor a displayed balance means that
            you hold insured dollars or can redeem at a fixed price.
          </p>

          <h3>
            1. <span className="underline">Parties, scope and acceptance</span>
          </h3>

          <p>
            These USD Prime Vault Terms and Conditions, including the schedule below, supplement the{' '}
            <a href={TermsRoutes.GeneralTerms}>General Terms of Service</a> (the “General Terms”)
            solely for the USD Prime Vault (“Vault”). The General Terms define “Company”, “we”, “us”
            and “you” and control in the event of a conflict. The Company providing the USD Prime
            services is identified in the schedule. The services are our interface, screening,
            administration and operational services for the specified Vault. The Vault consists of
            software, not a separate contracting party.
          </p>

          <p>
            By accessing and/or using the USD Prime services, you are agreeing to the General Terms
            and these product terms. If you do not agree, do not use the services. Access to the App
            is not approval to invest. Receipt of shares, a wallet connection or an independent
            blockchain transfer alone does not demonstrate acceptance of a particular version of the
            terms and schedule.
          </p>

          <p>
            Neither holding DFiUSD nor being a Mint User qualifies you to invest in the Vault. The
            DFiUSD Terms and Conditions and the DFiUSD Mint User Agreement do not govern USD Prime.
            These terms do not amend any loan agreement, make a holder a party to one, or grant a
            holder a right to direct collections or enforce a loan.
          </p>

          <h3>
            2. <span className="underline">Who may use the services</span>
          </h3>

          <p>
            In addition to the requirements of Sections 5 and 6 of the General Terms, you must meet
            the schedule’s eligibility requirements when you apply to invest and whenever you
            initiate a new investment. You represent that you have legal capacity, may lawfully use
            the services and can bear a total loss and an indefinite wait. You act for your own
            account, through an authorized representative where we have approved that arrangement in
            writing. You have authority over the wallets and assets you use and will provide
            accurate, current information about identity, control, ownership and sources of funds
            when required.
          </p>

          <p>
            Before granting or continuing direct deposit access and before approving each screened
            deposit, we require a message signed with the depositing wallet stating that you accept
            the current General Terms and these product terms, including the schedule, and meet
            their eligibility requirements. You sign once per wallet for each version of the terms.
            We keep a dated record of the signed message, the wallet address and the exact versions
            accepted. We rely on your statement of eligibility. The signature does not prove your
            identity or eligibility. In an individual case, we may require proof of eligibility,
            identity, wallet control or a representative’s authority. A screening contract can take
            funds before approval and charge a fee on rejection, even for a request made outside the
            App.
          </p>

          <p>
            Neither you nor anyone you represent may be subject to sanctions that prohibit the
            activity, act for a prohibited person or use the services from a prohibited location. Do
            not launder money, evade sanctions or screening, disguise your location or ownership,
            manipulate pricing, interfere with operations, exploit errors or access assets without
            authority. Do not market or transfer shares in breach of applicable restrictions or help
            others bypass them. If you cease to qualify, stop initiating new investments and contact
            us about lawful handling of your existing position.
          </p>

          <p>
            We may require further checks, decline screened requests or restrict access for legal,
            security, eligibility or operational reasons, subject to applicable law. A successful
            transaction or approved wallet does not certify legal eligibility. Share transfers
            between unfrozen wallets do not require inclusion on the Vault’s direct access list.
            Receiving shares does not assure access to redemption or other services. Removal from
            the direct access list can change your withdrawal route without cancelling a pending
            deposit.
          </p>

          <h3>
            3. <span className="underline">What you own and what can go wrong</span>
          </h3>

          <p>
            A settled deposit buys transferable Vault shares (DFiPRIMEUSD), not a bank account, a
            fixed amount of USDC or a particular borrower’s debt. You have no guarantee from us of
            principal, interest, liquidity, insurance coverage or recovery. No deposit insurance or
            government protection is provided by us. USDC may lose its dollar value, become
            nontransferable or be frozen by its issuer. You may have no right to redeem USDC
            directly with its issuer.
          </p>

          <p>
            The pool can lend heavily to a small number of real-world borrowers under separate
            agreements. Do not assume loans have collateral, guarantees or priority over other
            creditors. Borrowers can default, become insolvent or dispute payment. Collection may be
            expensive, delayed, unsuccessful or legally barred across borders. A withdrawal request
            does not itself require any borrower to pay. The Vault operator can record and cancel
            repayment demands. Loan agreements may limit how much can be called and when.
          </p>

          <p>
            Assets may also be placed with a third-party lending venue such as Aave v3. Venue
            failures, unavailable cash, incorrect balance reports, changes to protocol rules or
            replacement of the venue can cause delay or permanent loss. Replacing a venue can write
            off amounts the old venue does not return. Wallets, contracts, networks, service
            providers and administrative keys can fail or be compromised. Software defects, network
            congestion, malicious transactions and changes in law can make losses irreversible. Do
            not assume the software has received an independent external audit.
          </p>

          <p>
            The administrator can replace the Vault’s software without changing the Vault’s address.{' '}
            <strong>The minimum delay can be zero. Changes can take effect immediately.</strong> A
            later increase in the delay does not postpone previously scheduled changes. You may not
            have time to withdraw. New software can change any rule the Vault applies, including
            fees and their limits, queue order, freezes and how payouts are made, can change the
            balances and requests the Vault records, and can itself contain defects.
          </p>

          <h3>
            4. <span className="underline">Requests, settlement and claims</span>
          </h3>

          <p>
            <strong>Requesting is not settling. Settling is not claiming.</strong>
          </p>

          <ul>
            <li>
              <strong>Request.</strong> The applicable contract takes your USDC for a deposit or
              your shares for a redemption when the request succeeds. Check the network, contract,
              asset, amount, fee limit, approvals and addresses before signing. Minimums apply and
              small balances may be too small to redeem on their own. Sending USDC directly to the
              Vault address does not create a deposit request or issue shares.
            </li>
            <li>
              <strong>Screening.</strong> Listed callers and owners may use the core Vault directly,
              subject to authorization. Other users must first submit to the appropriate screening
              contract. The operator approves or rejects requests in queue order, subject to freezes
              and cancellations. Approval puts the net request in the relevant core queue; it does
              not reserve an earlier place or guarantee settlement.
            </li>
            <li>
              <strong>Cancellation.</strong> Subject to freezes, only the owner may cancel a queued
              screened request before screening, even if a delegate submitted it. Once approval
              forwards it, the owner cannot cancel it. For direct requests, the owner or its
              authorized Vault delegate may cancel while queued before settlement. A spending
              allowance alone does not authorize cancellation. Successful cancellation returns the
              submitted assets or shares to the owner without a request fee. If either contract
              cannot send USDC back during deposit cancellation, the cancellation fails, the request
              stays queued and no refund credit is created. A cancellation transaction can arrive
              too late.
            </li>
            <li>
              <strong>Settlement.</strong> Only the Vault operator settles the separate core queues.
              It chooses timing and batch size, not a preferred order within a queue. Each batch
              uses one settlement price, not the displayed price when you requested. Queued deposits
              do not participate in pool results before settlement; queued redemption shares
              continue to gain or lose value until settled. If the next payable redemption cannot be
              funded in full, it and subsequent requests in that queue must wait. An unreadable
              venue balance can halt settlement. There is no assured completion date or emergency
              exit.
            </li>
            <li>
              <strong>Claim.</strong> Settlement allocates shares or reserves a net USDC payout for
              the designated controller, the address entitled to claim. A separate claim at the core
              Vault is necessary to receive it. The controller or its authorized Vault delegate
              chooses the receiving address. Settled deposit shares participate in pool results even
              before collection. Settled redemption proceeds no longer share in pool returns. A
              returned core request goes to the controller, which can differ from the original
              owner. For screened requests the controller must be the owner at submission to the
              screener. A recorded balance does not establish insurance, legal segregation or
              priority over creditors.
            </li>
            <li>
              <strong>Automatic USDC returns.</strong> If an automatic refund fails during screening
              or settlement, claim the credit from the contract that tried to pay it. If the deposit
              screener cannot send a refund after rejecting or returning a request, the owner uses{' '}
              <code>claimRefund</code> on that screener. If the core Vault cannot return a deposit
              during settlement, the controller uses <code>claimReturnedAssets</code> on the core
              Vault, even if the deposit originally came through screening.
            </li>
          </ul>

          <h3>
            5. <span className="underline">Price, losses and fees</span>
          </h3>

          <p>
            The share price uses accounted pool USDC, venue value and the amount the Vault counts
            for each borrower, less the performance fee earned and not yet paid, adjusted for share
            supply and rounding. What a borrower owes, what counts in the price and what is actually
            collectible can all differ. Unpaid interest may enter the price before collection. Late
            amounts and penalties may not be reflected in it. A quoted price or yield is an
            estimate, not a promise or a cash balance.
          </p>

          <p>
            The administrator can reduce a loan’s counted value, forgive debt or close a borrower
            position. These are distinct actions; reducing the counted value need not release the
            debt. A loss can be recognized after a delay, and earlier settlements are not
            automatically repriced. For example, if you request redemption today and a loan is
            written down before your batch settles, all else equal, you receive the lower settlement
            value, less fees, if the redemption settles.
          </p>

          <p>
            <strong>No right to later recoveries on redeemed shares.</strong> To the fullest extent
            permitted by law, once your redemption settles, you forfeit any right based on those
            redeemed shares to funds later recovered by the Vault, including amounts previously
            written down in whole or in part. A recovery credited to the pool after settlement does
            not increase your settled payout or entitle you to a separate payment, even if you have
            not yet claimed the payout. This rule does not apply to shares you retain or shares
            still awaiting redemption settlement, or reduce your right to the settled amount or any
            nonwaivable remedy. In plain terms, if you exit at a lower price after a write-down and
            the borrower pays later, you get no extra payment for the shares you redeemed.
          </p>

          <p>
            Repayment first replaces loan value already counted in the price. Only the excess is a
            gain. The Vault cannot accept further repayments on a closed borrower position.
            Collections outside the Vault are not automatically credited to the pool. New deposits
            can settle into a pool that has already suffered severe losses.
          </p>

          <p>
            <strong>Fees can apply even if you receive no shares or USDC.</strong> Check the current
            schedule and contract settings before each request.
          </p>

          <ul>
            <li>
              Screening normally costs a flat fee whether approved or rejected, in USDC on deposits
              and shares rounded up on withdrawals. Rejection returns only the remainder; the charge
              can consume the entire request if its value falls or fees rise within the authorized
              limit. The screener returns the request whole if its fee exceeds the request limit, or
              on approval if the amount left fails its minimum check. A fee already spent on
              screening is not refunded if the core Vault later returns the request.
            </li>
            <li>
              Core deposit and redemption fees can include a flat amount and a percentage rounded
              up, deducted at settlement. The core returns the request instead of completing it if
              its fee exceeds the remaining limit or consumes the gross amount. A deposit may also
              be returned if the resulting shares are zero or too large to record. Use an explicit
              USDC fee limit: some direct calls default to the entire deposit or effectively no
              redemption fee ceiling.
            </li>
            <li>
              A performance fee can dilute holders through new shares on gains above a reference
              price called the high-water mark. The administrator can reset that mark after losses,
              so fees may apply during recovery before you break even. Unpaid interest can affect
              that price. Conversions and partial claims can round against you. The request fee
              limit does not protect against price changes, share dilution, rounding or network
              charges, including on failed transactions.
            </li>
          </ul>

          <p>
            <strong>The smallest deposit may be too small to redeem on its own.</strong> At the
            planned fees in the schedule and a settlement price of 1 USDC per share, a direct
            deposit of 100 USDC or a screened deposit of 101 USDC buys 99 shares. The core minimum
            is 100 shares. A screened withdrawal must meet that minimum after the screening fee.
            Prices and settings can change.
          </p>

          <h3>
            6. <span className="underline">Discretion, conflicts and freezes</span>
          </h3>

          <p>
            You rely on people exercising substantial powers. The operator can stop new deposit
            requests without cancelling pending ones, delay settlements, manage the access list,
            decide borrower draws, lower credit limits and move pool cash to or from the venue. The
            operator’s role is distinct from that of a delegate you authorize for your wallet. The
            administrator can change borrowers, fees, minimums, recipients, venue and privileged
            roles, and replace the Vault’s software, through the configured time delay. That delay
            is not a right to vote, receive personal notice or exit before a change. The
            administrator can appoint a new administrator or replace a borrower’s authorized drawing
            key. Proposed loan terms require acceptance by the designated key, but the operator can
            lower a credit limit without that acceptance. Fees, borrower relationships and
            discretion over timing or valuations can create competing interests, including
            incentives to grow deposits or defer recognition of losses. Mandatory duties and
            disclosure obligations remain in force.
          </p>

          <p>
            The operator can freeze addresses, including to comply with law, address suspected
            financial crime or respond to a report of compromised keys. A freeze may block
            transfers, requests, cancellations and claims indefinitely, including a settled payout
            to a frozen controller. Anyone can set an affected pending request aside. After
            unfreezing, anyone can return it to the back of its queue; this does not happen
            automatically. Frozen redemption shares remain exposed to losses. Freezing does not
            itself transfer ownership or give us a general seizure or reversal power. An issuer or
            public authority may impose separate restrictions.
          </p>

          <h3>
            7. <span className="underline">Your decisions, security and information</span>
          </h3>

          <p>
            You decide whether to participate and are responsible for your own tax, reporting and
            professional advice. We do not undertake to provide personalized investment, legal or
            tax advice or act as your agent or fiduciary merely through these terms. No label in
            these terms removes a duty or regulatory status imposed by law.
          </p>

          <p>
            Protect your keys and check every permission. A delegate, allowance holder or different
            controller may be able to move assets or direct proceeds to another address. Notify us
            promptly of suspected compromise; we cannot promise to stop or reverse a transaction,
            replace lost keys or recover mistaken transfers. Blockchain activity is public, can be
            linked to your identity and may be permanent. Do not put private documents or secrets
            on-chain. We handle off-chain personal information as described in the applicable
            privacy notice and may disclose information as law requires.
          </p>

          <h3>
            8. <span className="underline">Application of the General Terms</span>
          </h3>

          <p>
            <strong>
              Read Sections 8, 9 and 10 of the General Terms carefully. They limit what you can
              recover and include binding arbitration and a class action waiver.
            </strong>{' '}
            The General Terms govern disclaimers, limitations of liability, indemnification,
            disputes, governing law and changes to these terms and the schedule. You knowingly
            accept the risks described above, including total loss and indefinite illiquidity. We do
            not promise to make up a pool shortfall.
          </p>

          <p>
            The General Terms provide for a limit of $100 on the Company Entities’ total liability
            for damages finally awarded, to the extent permitted by law. The cap limits damages; it
            does not authorize retention of assets or cancel a valid Vault claim.
          </p>

          <p>
            Section 9 of the General Terms requires an initial effort to resolve disputes, allowing
            30 days for a response. It provides for individual arbitration under the BVI IAC
            Arbitration Rules by three arbitrators and sets out the exceptions and the 30-day
            opt-out procedure. Section 10 provides for the laws and courts of the British Virgin
            Islands.
          </p>

          <p>
            Section 10 of the General Terms governs amendments, suspension and termination. You may
            stop using the services at any time. Suspension, termination or discontinuing use does
            not unwind a transaction, automatically cancel a request, guarantee liquidity or
            extinguish an existing entitlement. Contract settings and the Vault’s software may
            change under the powers already described without amending these terms.
          </p>

          <p>
            If you decline revised terms, do not initiate new investments. For assistance with
            existing positions, refunds or claims, including as a transferee, use the position
            support contact in the schedule. Evidence required for new investment is not a condition
            of a valid existing claim. Applicable law, required checks and freezes may still limit
            or prevent payment. Never send a private key or recovery phrase.
          </p>

          <p>
            The actual smart contracts determine whether and how a blockchain transaction executes;
            this does not make a software error lawful or override mandatory remedies. Nothing
            waives mandatory consumer, investor or other statutory rights, restricts lawful
            reporting to authorities or prevents you from seeking remedies that cannot be waived.
          </p>

          <h3>Schedule</h3>

          <p>
            <strong>Settings verified on December 22, 2026 against the deployed contracts.</strong>
          </p>

          <ul className="text-left">
            <li>
              Provider: Diversifi Stables, Inc. (Panama): registered name Diversifi Stables Inc., a
              corporation (sociedad anónima) registered in the Public Registry of Panama, Commercial
              Section, Folio No. 155771076, since August 4, 2025, with its registered office at
              Office 317, PH The Century Tower, Vía Ricardo J. Alfaro, Betania, Panama City,
              Republic of Panama. Its President is its legal representative. It provides the
              services and is the lender. Bravo Labs operates the Vault as its service provider.
            </li>
            <li>
              Legal notices and position support: Office 317, PH The Century Tower, Vía Ricardo J.
              Alfaro, Betania, Panama City, Republic of Panama;{' '}
              <a href="mailto:legal@bravolabs.xyz">legal@bravolabs.xyz</a> for notices and
              complaints; <a href="mailto:support@bravolabs.xyz">support@bravolabs.xyz</a> for
              position support. Section 9 of the General Terms governs arbitration opt-outs.
            </li>
            <li>
              Version, effective date and permanent copy: The General Terms, these product terms and
              this schedule, version of December 2026, effective when published at
              app.diversifi.tech/terms. Earlier versions are available from the legal notices
              contact.
            </li>
            <li>
              Covered network, USDC, Vault, screening contracts and official interface: Ethereum
              mainnet. USDC <code>{USDC_ADDRESS}</code>. Vault and its shares (DFiPRIMEUSD){' '}
              <code>{VAULT_ADDRESS}</code>. Deposit screener <code>{DEPOSIT_SCREENER_ADDRESS}</code>
              . Withdrawal screener <code>{WITHDRAWAL_SCREENER_ADDRESS}</code>. Official interface
              app.diversifi.tech.
            </li>
            <li>
              Vault software and administrator: Implementation <code>{IMPLEMENTATION_ADDRESS}</code>
              . Administrator: the timelock <code>{TIMELOCK_ADDRESS}</code>, whose only proposer and
              executor is the 2-of-3 Safe <code>{ADMIN_SAFE_ADDRESS}</code>. Operator: the 1-of-2
              Safe <code>{OPERATOR_SAFE_ADDRESS}</code>. Minimum delay: 0 seconds. Pending changes
              appear as scheduled calls on the timelock. Verified on December 22, 2026 at Ethereum
              block 26,690,929; check each on etherscan.io at these addresses.
            </li>
            <li>
              Eligible users: any accredited investor from outside of the Prohibited Jurisdictions,
              excluding Prohibited Persons under the General Terms. No additional restricted persons
              or territories. Section 2 governs transfers and permitted representatives. No market
              is approved by silence.
            </li>
            <li>
              Fees, recipients, fee valuation method, minimums, material conflicts and current
              parameter source: Core deposit fee 1 USDC plus 0%. Core redemption fee 1 USDC plus
              0.5% of gross proceeds. Screening fee 1 USDC per request on each screener. Performance
              fee 5% of gains above the high-water mark, paid in new shares. All fees go to{' '}
              <code>{TREASURY_ADDRESS}</code>, the DiversiFi Protocol Treasury, which collects for
              its own account. Current values: <code>feeConfig()</code> on the Vault and{' '}
              <code>screeningFee()</code> on each screener. One borrower, Genesis Block, is listed;
              it has a development partnership with DiversiFi, and Genesis Block or its team holds
              DiversiFi tokens.
            </li>
            <li>
              Privacy notice: the <a href={TermsRoutes.PrivacyNotice}>DiversiFi Privacy Notice</a>,
              published beside these terms at app.diversifi.tech/terms.
            </li>
          </ul>

          <p>
            <strong>Fees and minimums on the verification date, not a quote.</strong> The core
            deposit minimum is 100 USDC and the redemption minimum is 100 shares. The core charges 1
            USDC plus 0% on deposits and 1 USDC plus 0.5% of gross redemption proceeds. Screening
            costs an additional 1 USDC per request, paid in USDC on deposit or in shares rounded up
            on withdrawal. The performance fee is 5% of gains above the resettable high-water mark,
            paid in new shares.
          </p>
        </div>
      </article>
    </main>
  );
}
