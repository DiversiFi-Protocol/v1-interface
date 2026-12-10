import { Link } from 'react-router-dom';

import { PageRoutes } from '@/constants/routes';

/** Any address the app has no page for, in the app shell. */
export default function NotFound() {
  return (
    <main className="shell-page" data-testid="not-found">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: '36em' }}>
        <p className="mono dim small">404</p>
        <h1 className="h3">Page not found</h1>
        <p className="small dim pretty">This address is not a page of the app on this network.</p>
        <Link to={PageRoutes.Home} className="small">
          go to the start →
        </Link>
      </div>
    </main>
  );
}
