/** Finds mistakes. How the code looks is not its business. */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: { node: true, jest: true, es2022: true },
  ignorePatterns: ['dist', 'coverage', 'node_modules', '.eslintrc.js'],
  rules: {
    // TypeScript checks this itself.
    'no-undef': 'off',
    // The answers of outside services have no types, and the older modules use any a lot.
    '@typescript-eslint/no-explicit-any': 'off',
    // Some packages are only loaded where they are used.
    '@typescript-eslint/no-require-imports': 'off',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
  },
};
