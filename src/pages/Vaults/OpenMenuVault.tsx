import { Navigate } from 'react-router-dom';

import { vaultPagePath } from '@/constants/routes';
import { MENU_VAULT } from '@/constants/vaults';

/**
 * `/vaults`: no page lists every vault, so it opens the vault page the side menu's entry opens (`MENU_VAULT`). It
 * replaces the history entry, so going back skips it. The route exists only where the Vaults section is shown, which
 * is where `MENU_VAULT` is defined.
 */
export default function OpenMenuVault() {
  return MENU_VAULT ? <Navigate to={vaultPagePath(MENU_VAULT.address)} replace /> : null;
}
