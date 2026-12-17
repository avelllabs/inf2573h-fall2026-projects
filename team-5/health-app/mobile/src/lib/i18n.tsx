import React, { createContext, useContext } from 'react';
import type { Language, LanguagePreference } from './locale';

type I18n = { language: Language; locale: string; preference: LanguagePreference; setPreference: (value: LanguagePreference) => Promise<void>; t: (en: string, zh: string) => string };
/** Historical content stays compatible; the shipping interface is English. */
const english: I18n = { language: 'en', locale: 'en-CA', preference: 'en', setPreference: async () => {}, t: en => en };
const Context = createContext<I18n>(english);
export const useI18n = () => useContext(Context);
export function I18nProvider({ children }: { children: React.ReactNode }) {
  return <Context.Provider value={english}>{children}</Context.Provider>;
}
