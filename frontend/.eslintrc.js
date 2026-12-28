/** Finds mistakes. `next build` runs it too, so an error here stops a release. */
module.exports = {
  root: true,
  extends: ['next/core-web-vitals', 'next/typescript'],
  ignorePatterns: ['.next', 'next-env.d.ts', '*.config.js', '.eslintrc.js'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
    // t.rich() gives the links in a text their keys itself.
    'react/jsx-key': 'off',
    // Names for props that are the same as an existing type.
    '@typescript-eslint/no-empty-object-type': ['error', { allowInterfaces: 'with-single-extends' }],
  },
};
