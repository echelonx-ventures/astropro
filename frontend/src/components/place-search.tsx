'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { astrologyApi, type Place } from '@/lib/api/astrology';
import { useT } from '@/lib/i18n/use-t';

/** Such as "Puri, Odisha, India" */
export function usePlaceName() {
  const t = useT();
  return ({ name, state, country }: Place) => {
    let land = country;
    try {
      land = new Intl.DisplayNames([t.language], { type: 'region' }).of(country) ?? country;
    } catch {
      // The browser does not know this language or country: two letters are enough.
    }
    return [name, state !== name && state, land].filter(Boolean).join(', ');
  };
}

/** A text field that suggests places, so that coordinates and time zone are known. */
export function PlaceSearch({ id, value, onChange, invalid, describedBy }: { id: string; value: Place | null; onChange: (place: Place | null) => void; invalid?: boolean; describedBy?: string }) {
  const t = useT();
  const nameOf = usePlaceName();
  const list = useId();
  const [text, setText] = useState('');
  const [found, setFound] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const request = ++latest.current;
    if (value || text.trim().length < 2) return setFound(null);
    const timer = setTimeout(async () => {
      try {
        const places = await astrologyApi.places(text.trim());
        // An answer to what was typed before may come later.
        if (request !== latest.current) return;
        setFound(places);
        setFailed(false);
        setActive(0);
      } catch {
        if (request === latest.current) setFailed(true);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [text, value]);

  const choose = (place: Place) => {
    onChange(place);
    setText(nameOf(place));
    setIsOpen(false);
  };
  const suggestions = isOpen && !value ? (found ?? []) : [];

  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={suggestions.length > 0}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={suggestions[active] ? `${list}-${active}` : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        autoComplete="off"
        maxLength={100}
        placeholder={t('Town or city')}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setIsOpen(true);
          if (value) onChange(null);
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setIsOpen(false);
          if (!suggestions.length) return;
          if (event.key === 'ArrowDown') setActive((active + 1) % suggestions.length);
          else if (event.key === 'ArrowUp') setActive((active - 1 + suggestions.length) % suggestions.length);
          else if (event.key === 'Enter') choose(suggestions[active]);
          else return;
          event.preventDefault();
        }}
      />
      <ul id={list} role="listbox" aria-label={t('Places')} className={suggestions.length ? 'absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md' : 'hidden'}>
        {suggestions.map((place, index) => (
          <li
            key={`${place.latitude} ${place.longitude}`}
            id={`${list}-${index}`}
            role="option"
            aria-selected={index === active}
            className={`cursor-pointer rounded px-2 py-2 text-sm ${index === active ? 'bg-accent text-accent-foreground' : ''}`}
            onMouseEnter={() => setActive(index)}
            // The field would lose the focus before a click arrives.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(place)}
          >
            {nameOf(place)}
          </li>
        ))}
      </ul>
      <p role="status" className="mt-1 text-xs text-muted-foreground empty:hidden">
        {failed ? t('Places cannot be searched at the moment. Please try again.') : !value && found?.length === 0 ? t('No place found. Try the nearest bigger town.') : ''}
      </p>
    </div>
  );
}
