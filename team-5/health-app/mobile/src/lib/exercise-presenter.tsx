import { createContext, useContext } from 'react';
import { useProfile } from './profile';
import { presenterFromProfile } from './onboarding-profile';

export type Presenter = 'woman' | 'man';
export const PresenterContext = createContext<Presenter | null>(null);

/** Shared by photographic stills and motion figures without a component cycle. */
export function useExercisePresenter(): Presenter {
  const { profile } = useProfile();
  const context = useContext(PresenterContext);
  return context ?? (presenterFromProfile(profile) === 'man' ? 'man' : 'woman');
}
