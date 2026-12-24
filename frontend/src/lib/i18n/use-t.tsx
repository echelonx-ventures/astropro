'use client';

import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { createT, SOURCE_LANGUAGE, type Dictionary, type T } from './translate';

const LanguageContext = createContext<T>(createT(SOURCE_LANGUAGE, {}));

export function LanguageProvider({ language, dictionary, children }: { language: string; dictionary: Dictionary; children: ReactNode }) {
  const t = useMemo(() => createT(language, dictionary), [language, dictionary]);
  return <LanguageContext.Provider value={t}>{children}</LanguageContext.Provider>;
}

const FixedContext = createContext(false);
/** Whether this part of the site ignores the choice of the visitor. */
export const useIsFixedLanguage = () => useContext(FixedContext);

/** The texts of the code as they are, for the pages that manage the site. */
export function SourceLanguage({ children }: { children: ReactNode }) {
  // Screen readers, dates and amounts go by the page.
  useLayoutEffect(() => {
    const page = document.documentElement;
    const { lang, dir } = page;
    Object.assign(page, { lang: SOURCE_LANGUAGE, dir: 'ltr' });
    return () => void Object.assign(page, { lang, dir });
  }, []);
  return (
    <FixedContext.Provider value={true}>
      <LanguageProvider language={SOURCE_LANGUAGE} dictionary={NOTHING}>
        {children}
      </LanguageProvider>
    </FixedContext.Provider>
  );
}
const NOTHING: Dictionary = {};

/** Translates a text into the language of this visitor. */
export const useT = () => useContext(LanguageContext);
