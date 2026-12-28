import type { Site } from '@/lib/api/site';
import type { T } from './translate';

/**
 * What the site wrote itself, in the language of the visitor. Specialties and
 * questions stay: they are saved with profiles and bookings, so they are
 * translated only where they are shown.
 */
export function translateSite(site: Site, t: T): Site {
  const text = (value?: string) => value && t(value);
  return {
    ...site,
    headline: t(site.headline),
    intro: t(site.intro),
    fields: site.fields.map((field) => ({ ...field, name: t(field.name), text: text(field.text), disclaimer: text(field.disclaimer) })),
    fieldNames: Object.fromEntries(Object.entries(site.fieldNames ?? {}).map(([id, name]) => [id, t(name)])),
    sections: site.sections.map((section) => ({ ...section, title: text(section.title), text: text(section.text), button: text(section.button) })),
    menu: site.menu.map((item) => ({ ...item, name: t(item.name) })),
    footer: site.footer.map((item) => ({ ...item, name: t(item.name) })),
  };
}
