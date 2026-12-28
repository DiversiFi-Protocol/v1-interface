import { TERMS_LINKS } from '@/design/termsLinks';

import { cn } from '@/lib/tw';

import { legalStyles } from './legalStyles';

/** The address the USD Prime schedule names as the place the documents are published. */
export default function TermsIndexPage() {
  return (
    <main className="min-h-[calc(100vh-var(--banner-height,0px))]">
      <article className="p-8 pt-20">
        {/* The list's short lines would stand at the left of the documents' centered column. */}
        <div className={cn(legalStyles, 'lg:w-fit')}>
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
