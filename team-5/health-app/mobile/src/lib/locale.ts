export type Language = 'en' | 'zh';
export type LanguagePreference = 'system' | Language;
/** English-only product boundary; legacy saved preferences cannot change UI copy. */
export function resolveLanguage(tags: readonly string[], preference: LanguagePreference = 'system') {
 void tags; void preference;
 return {language:'en' as Language,locale:'en-CA'};
}
