import { TermsRoutes } from '@/constants/routes';

import { legalStyles } from './legalStyles';

export default function PrivacyNoticePage() {
  return (
    <main>
      <article className="p-8 pt-20">
        <div className={legalStyles}>
          <h1>Privacy Notice</h1>
          <h1>DiversiFi</h1>
          <h3>Last updated: December 2026</h3>

          <p>
            This Privacy Notice explains how Diversifi Stables, Inc. (the “Company”, “we” or “us”),
            a corporation registered in the Public Registry of Panama with its registered office at
            Office 317, PH The Century Tower, Vía Ricardo J. Alfaro, Betania, Panama City, Republic
            of Panama, handles information about you when you use app.diversifi.tech (the “App”) and
            the other Services described in the{' '}
            <a href={TermsRoutes.GeneralTerms}>General Terms and Conditions</a> (the “General
            Terms”). Capitalized terms not defined here have the meaning given in the General Terms.
            It is the applicable privacy notice that the{' '}
            <a href={TermsRoutes.USDPrimeTerms}>USD Prime Vault Terms and Conditions</a> refer to.
          </p>

          <h3>
            1. <span className="underline">Public blockchain information</span>
          </h3>

          <p>
            The App reads and displays information that is already public on blockchains, such as
            wallet addresses, balances, transactions, vault positions and requests. When you sign a
            transaction, it is broadcast to a public blockchain, where it is visible to anyone, can
            be linked to you and may be permanent. We cannot delete, change or hide information on a
            public blockchain. Do not put private documents or secrets on-chain.
          </p>

          <h3>
            2. <span className="underline">What we collect when you use the App</span>
          </h3>

          <ul>
            <li>
              <strong>Wallet address and activity.</strong> When you connect a wallet, the App uses
              its address to read your balances, positions and points. The address is sent to the
              blockchain data provider the App uses to read the chain, and to DiversiFi’s points
              indexer, which keeps the points ledger.
            </li>
            <li>
              <strong>Acceptance of the terms.</strong> When you accept the terms by signing a
              message with your wallet, we store your wallet address, the signed message, the
              version of the terms and the time.
            </li>
            <li>
              <strong>Connection information.</strong> Our hosting provider, Cloudflare, receives
              your IP address and request details when your browser loads the App. We use the
              country and region derived from the IP address to show a notice to visitors from
              Prohibited Jurisdictions and to block their transactions, and we and our providers
              keep the logs needed to secure and operate the App.
            </li>
            <li>
              <strong>Settings stored in your browser.</strong> The App keeps its display settings,
              the address and type of the wallet you connected and which wallet addresses accepted
              the current terms in your browser’s local storage. It does not use advertising
              cookies, and we do not run third-party analytics in the App.
            </li>
            <li>
              <strong>Wallet connection.</strong> If you connect through WalletConnect, that service
              relays the connection between the App and your wallet under its own privacy practices.
            </li>
            <li>
              <strong>Email updates.</strong> If you ask for updates, your email address is passed
              to DiversiFi’s Substack page, and Substack handles it under its own privacy practices.
              Nobody is subscribed until you confirm there.
            </li>
          </ul>

          <h3>
            3. <span className="underline">Information we collect for USD Prime</span>
          </h3>

          <p>
            Because USD Prime is open only to eligible professional or institutional users, we or
            our service providers may collect information outside the App before granting or
            continuing access, as the USD Prime Vault Terms and Conditions describe. This can
            include your name, the name and authority of any entity or representative you act for,
            identity and ownership documents, the wallets you control, evidence of eligibility,
            sources of funds, sanctions and other screening results, the dated record of the terms
            versions you accepted, and your communications with us about your position, refunds or
            claims.
          </p>

          <h3>
            4. <span className="underline">Why we use information</span>
          </h3>

          <p>
            We use information to provide and secure the App and the Services, to operate USD Prime
            screening, settlement and claims, to decide whether you may use a product, to comply
            with law and sanctions, to prevent fraud and abuse, to answer your questions and
            complaints, to keep records of the terms you accepted, and to enforce the General Terms.
            We do not sell personal information.
          </p>

          <h3>
            5. <span className="underline">Who receives information</span>
          </h3>

          <p>
            We share information with Bravo Labs, which operates the USD Prime Vault as our service
            provider; with hosting, blockchain data, screening, identity-verification and
            communications providers who act for us; with professional advisers; with authorities
            and counterparties where law requires or permits; and with a successor if the business
            is reorganized or sold. Information on public blockchains is visible to everyone.
            Providers we use may process information in countries other than yours.
          </p>

          <h3>
            6. <span className="underline">How long we keep information</span>
          </h3>

          <p>
            We keep off-chain information for as long as we need it for the purposes above,
            including for as long as you hold a USD Prime position and for the period the law
            requires us to keep records of eligibility, screening and acceptance. We then delete it
            or make it anonymous.
          </p>

          <h3>
            7. <span className="underline">Your choices and rights</span>
          </h3>

          <p>
            Depending on where you live, you may have the right to ask us for access to the
            off-chain personal information we hold about you, and to ask us to correct, delete,
            restrict or move it, or to object to its use. We will act on a request as the law
            allows, and we may ask you to prove who you are first. Some information, including
            records we must keep and anything on a public blockchain, cannot be deleted. You may
            also complain to the data protection authority where you live. Nothing in this notice
            limits rights that cannot be waived.
          </p>

          <h3>
            8. <span className="underline">Security and children</span>
          </h3>

          <p>
            We use reasonable technical and organizational measures to protect off-chain
            information, but no system is perfectly secure. Never send us a private key or recovery
            phrase. The Services are not for people under 18, and we do not knowingly collect
            information from them.
          </p>

          <h3>
            9. <span className="underline">Changes and contact</span>
          </h3>

          <p>
            We may update this notice by publishing a new version at app.diversifi.tech with a new
            date at the top. Earlier versions are available from the contact below. For privacy
            questions or requests, write to{' '}
            <a href="mailto:legal@bravolabs.xyz">legal@bravolabs.xyz</a>, or to the Company at
            Office 317, PH The Century Tower, Vía Ricardo J. Alfaro, Betania, Panama City, Republic
            of Panama.
          </p>
        </div>
      </article>
    </main>
  );
}
