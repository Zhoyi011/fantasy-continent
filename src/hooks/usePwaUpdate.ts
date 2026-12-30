import { useEffect, useState } from 'react';
import {
  applyPwaUpdateNow,
  dismissPwaUpdateBanner,
  forceRefreshPwaCache,
  getPwaUpdateState,
  pullLatestPwaUpdate,
  subscribePwaUpdateState,
  type PwaUpdateState,
} from '../services/pwaRegister';

export function usePwaUpdate() {
  const [state, setState] = useState<PwaUpdateState>(() => getPwaUpdateState());

  useEffect(() => {
    return subscribePwaUpdateState(setState);
  }, []);

  return {
    ...state,
    pullLatestUpdate: pullLatestPwaUpdate,
    forceRefreshCache: forceRefreshPwaCache,
    applyUpdateNow: applyPwaUpdateNow,
    dismissUpdateBanner: dismissPwaUpdateBanner,
  };
}
