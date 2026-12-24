'use client';

import { useEffect, useState } from 'react';
import { Languages } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { authApi } from '@/lib/api';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { LANGUAGE_COOKIE, ownName, splitPath } from '@/lib/i18n/choose';
import { useIsFixedLanguage, useT } from '@/lib/i18n/use-t';
import { cn } from '@/lib/utils/cn';

const chosenHere = () =>
  document.cookie
    .split('; ')
    .find((item) => item.startsWith(`${LANGUAGE_COOKIE}=`))
    ?.split('=')[1];

/** Remembers the choice in this browser and loads the page again in that language. */
function openIn(language: string) {
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=31536000; samesite=lax${window.location.protocol === 'https:' ? '; secure' : ''}`;
  // Without cookies nothing would change, however often the page loads.
  if (chosenHere() !== language) return;
  const { pathname, search, hash } = window.location;
  const { path } = splitPath(pathname);
  if (path === pathname) window.location.reload();
  else window.location.assign(path + search + hash);
}

/** Only there when the site has more than one language. */
export function LanguageSwitch({ className }: { className?: string }) {
  const t = useT();
  const { user } = useAuth();
  const languages = useSiteSettings()?.languages ?? [];
  // Servers and browsers may name languages differently.
  const [isReady, setIsReady] = useState(false);
  useEffect(() => setIsReady(true), []);
  const isFixed = useIsFixedLanguage();
  if (languages.length < 2 || isFixed) return null;

  const change = async (language: string) => {
    // The choice counts here in any case; the account only takes it to other devices.
    if (user) await authApi.updateProfile({ locale: language }).catch(() => undefined);
    openIn(language);
  };

  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <Languages className="h-4 w-4" aria-hidden="true" />
      <select
        aria-label={t('Language')}
        value={t.language}
        onChange={(event) => change(event.target.value)}
        className="h-10 rounded-md border border-input bg-background px-2 text-sm"
      >
        {languages.map((language) => (
          <option key={language} value={language} lang={language}>
            {isReady ? ownName(language) : language}
          </option>
        ))}
      </select>
    </span>
  );
}

/** On a device where nothing was chosen yet, the choice kept with the account counts. */
export function AccountLanguage() {
  const { language } = useT();
  const locale = useAuth().user?.locale;
  const languages = useSiteSettings()?.languages;
  useEffect(() => {
    if (locale && locale !== language && languages?.includes(locale) && !chosenHere()) openIn(locale);
  }, [locale, language, languages]);
  return null;
}
