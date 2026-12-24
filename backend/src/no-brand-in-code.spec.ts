import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const filesWith = (pattern: RegExp) => {
  const roots = [__dirname, join(__dirname, '../../frontend/src')];
  return roots.flatMap((root) =>
    (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => /\.(ts|tsx|hbs)$/.test(file) && !/\.(spec|test)\.tsx?$/.test(file))
      .filter((file) => pattern.test(readFileSync(join(root, file), 'utf8'))),
  );
};

/** Names of a site come from its tenant. A name in the code would show at every tenant. */
it('has no name of a site in the code', () => {
  expect(filesWith(/Consultancy Platform(?! (API|Worker))/)).toEqual([]);
});

/** Each tenant has its own fields. */
it('names fields only in the starter data', () => {
  expect(filesWith(/['"`](LEGAL|ASTROLOGY|MEDICAL|EDUCATION)['"`]/)).toEqual(['modules/platform-settings/starter-data.ts']);
});

/** And its own currencies. The list of all that exist, and what a gateway takes, are not choices. */
it('prefers a currency only in the starter data', () => {
  expect(filesWith(/['"`](USD|EUR|GBP|INR)['"`]|_usd\b/i)).toEqual(['modules/platform-settings/starter-data.ts']);
});

/** Nor its own languages. English is only what the texts in the code are written in. */
it('prefers a language only in the starter data', () => {
  expect(filesWith(/(locale|language)\w*['"]?\s*(:|=|\|\||\?\?)\s*['"`][a-z]{2}(-[A-Z]{2})?['"`]/)).toEqual([]);
  expect(readFileSync(join(__dirname, '../prisma/schema.prisma'), 'utf8')).not.toMatch(/locale.*@default/);
});
