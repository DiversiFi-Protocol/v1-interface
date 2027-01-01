import { useSyncExternalStore } from 'react';

import { jurisdictionStanding, subscribeToJurisdiction } from '@/lib/transacting/jurisdiction';

export const useJurisdictionStanding = () =>
  useSyncExternalStore(subscribeToJurisdiction, jurisdictionStanding);
