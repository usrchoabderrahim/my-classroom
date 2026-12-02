import { useSyncExternalStore } from 'react';
import { store } from './store.ts';

/** Re-renders the component whenever the room changes. */
export function useStore() {
  useSyncExternalStore(store.subscribe, store.snapshot);
  return store;
}
