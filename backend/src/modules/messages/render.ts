/** Money and times are written the way the reader is used to, when the message goes out. */
export type Value = string | number | { amount: string; currency: string } | { time: string };
export type Values = Record<string, Value>;

export interface Reader {
  firstName: string;
  language: string;
  timeZone: string;
}

export function formatValue(value: Value, { language, timeZone }: Pick<Reader, 'language' | 'timeZone'>): string {
  if (typeof value === 'number') return new Intl.NumberFormat(language).format(value);
  if (typeof value === 'string') return value;
  if ('time' in value) {
    const show = (zone: string) =>
      new Intl.DateTimeFormat(language, { dateStyle: 'full', timeStyle: 'short', timeZone: zone }).format(new Date(value.time)) + ` (${zone})`;
    try {
      return show(timeZone);
    } catch {
      return show('UTC');
    }
  }
  return new Intl.NumberFormat(language, { style: 'currency', currency: value.currency }).format(Number(value.amount));
}

/** One pass only: a value that looks like {this} stays as somebody typed it. */
export const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? '');

const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** White or nearly black, whichever is easier to read on this colour. */
export function textOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.059 ? '#ffffff' : '#111827';
}

export interface Email {
  language: string;
  site: string;
  color: string;
  subject: string;
  greeting: string;
  text: string;
  button?: { label: string; url: string };
  copy: string;
  footer: string;
}

const paragraphs = (text: string, style: string) =>
  text
    .split(/\n{2,}/)
    .map((part) => `<p style="${style}">${escape(part.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('\n    ');

/** Styles are written on every element: many mail programs ignore style sheets. */
export function emailHtml({ language, site, color, subject, greeting, text, button, copy, footer }: Email): string {
  const direction = /^(ar|fa|he|ur)\b/.test(language) ? 'rtl' : 'ltr';
  const url = button && escape(button.url);
  return `<!DOCTYPE html>
<html lang="${language}" dir="${direction}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(subject)}</title>
</head>
<body style="margin: 0 auto; padding: 20px; max-width: 600px; font-family: -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif; line-height: 1.6; color: #1f2937;">
  <div style="background: ${color}; color: ${textOn(color)}; padding: 20px 24px; border-radius: 12px 12px 0 0; font-size: 18px; font-weight: 600;">${escape(site)}</div>
  <div style="padding: 32px 24px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
    <h1 style="margin: 0 0 20px; font-size: 22px; line-height: 1.3;">${escape(subject)}</h1>
    ${greeting ? paragraphs(greeting, 'margin: 0 0 16px; font-size: 16px;') : ''}
    ${paragraphs(text, 'margin: 0 0 16px; font-size: 16px; overflow-wrap: anywhere;')}
    ${
      button
        ? `<p style="margin: 28px 0;"><a href="${url}" style="display: inline-block; background: ${color}; color: ${textOn(color)}; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">${escape(button.label)}</a></p>
    <p style="margin: 0; font-size: 13px; color: #6b7280;">${escape(copy)}<br><a href="${url}" style="color: #6b7280; word-break: break-all;">${url}</a></p>`
        : ''
    }
  </div>
  ${paragraphs(footer, 'margin: 16px 0 0; text-align: center; font-size: 12px; color: #6b7280;')}
</body>
</html>`;
}
