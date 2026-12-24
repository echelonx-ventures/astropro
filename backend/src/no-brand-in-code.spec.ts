import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

/** Names of a site come from its tenant. A name in the code would show at every tenant. */
it('has no name of a site in the code', () => {
  const roots = [__dirname, join(__dirname, '../../frontend/src')];
  const found = roots.flatMap((root) =>
    (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => /\.(ts|tsx|hbs)$/.test(file) && !/\.(spec|test)\.tsx?$/.test(file))
      .filter((file) => /Consultancy Platform(?! (API|Worker))/.test(readFileSync(join(root, file), 'utf8'))),
  );
  expect(found).toEqual([]);
});
