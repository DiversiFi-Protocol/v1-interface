import { TERMS_LINKS } from '@/design/termsLinks';

import { legalStyles } from './legalStyles';

/** The address the USD Prime schedule names as the place the documents are published. */
export default function TermsIndexPage() {
  return (
    <main className="min-h-screen">
      <article className="p-8 pt-20">
        <div className={legalStyles}>
          <h1>Terms</h1>
          <h1>DiversiFi</h1>
          <ul>
            {TERMS_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </div>
      </article>
    </main>
  );
}
