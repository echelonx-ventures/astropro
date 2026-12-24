/** @jest-environment node */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';
import hi from '@/messages/hi.json';
import serverTexts from '@/messages/server-texts.json';

const SRC = join(__dirname, '../..');
const BACKEND = join(SRC, '../../backend/src');
/** Pages for managing a site stay in the language of the code, and the standard legal texts are one per site. */
const NOT_TRANSLATED = /app\/(admin|tenants|terms|privacy|refunds)\/|components\/(admin|tenants)\/|engine-config-panel|components\/charts|SentryErrorBoundary|global-error/;
const TEXT_ATTRIBUTES = new Set(['title', 'label', 'placeholder', 'aria-label', 'alt', 'description', 'hint']);
const TEXT_PROPERTIES = new Set(['title', 'description', 'success', 'confirm', 'label', 'desc']);

const filesIn = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesIn(join(folder, entry.name)) : /\.tsx?$/.test(entry.name) && !/\.(test|spec|db-spec)\./.test(entry.name) ? [join(folder, entry.name)] : [],
  );
const parse = (file: string) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const isText = (node: ts.Node): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral => ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
const hasWords = (text: string) => /\p{L}{2,}/u.test(text);
const isTranslation = (node: ts.Node): node is ts.CallExpression => ts.isCallExpression(node) && /^(t|t\.rich|t\.message|mark)$/.test(node.expression.getText());

/** Texts given to t() and mark(). */
function keysIn(file: ts.SourceFile): string[] {
  const keys: string[] = [];
  const collect = (node: ts.Node): void => {
    const isCompared = ts.isBinaryExpression(node.parent) && /^[!=]==$/.test(node.parent.operatorToken.getText());
    if (isText(node) && !isCompared && /\p{L}/u.test(node.text)) keys.push(node.text);
    if (!ts.isCallExpression(node)) ts.forEachChild(node, collect);
  };
  const visit = (node: ts.Node): void => {
    if (isTranslation(node) && node.arguments[0]) collect(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return keys;
}

/** Texts that a visitor would read in one language only. */
function untranslated(file: ts.SourceFile): string[] {
  const found: string[] = [];
  const report = (node: ts.Node, text: string) =>
    found.push(`${file.fileName.slice(SRC.length + 1)}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${text.trim()}`);
  const shown = (node: ts.Node | undefined): void => {
    if (!node || isTranslation(node)) return;
    if (isText(node) && /^\P{L}*\p{Lu}.*\p{Ll}/u.test(node.text)) report(node, node.text);
    if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(shown);
    if (ts.isBinaryExpression(node)) [node.left, node.right].forEach(shown);
    if (ts.isParenthesizedExpression(node) || ts.isJsxExpression(node)) shown(node.expression);
    if (ts.isTemplateExpression(node) && !node.head.text.startsWith('/') && hasWords(node.head.text + node.templateSpans.map(({ literal }) => literal.text).join(' '))) report(node, node.getText());
  };
  const visit = (node: ts.Node): void => {
    if (isTranslation(node)) return node.arguments.forEach((argument) => ts.forEachChild(argument, visit));
    if (ts.isJsxText(node) && hasWords(node.text.replace(/&\w+;/g, ''))) report(node, node.text);
    if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) shown(node.expression);
    if (ts.isJsxAttribute(node) && TEXT_ATTRIBUTES.has(node.name.getText())) shown(node.initializer);
    if (ts.isConditionalExpression(node) && !/\.message\b/.test(node.getText())) shown(node);
    if (ts.isPropertyAssignment(node) && TEXT_PROPERTIES.has(node.name.getText())) shown(node.initializer);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Calls of t() that do not fill in exactly what the text has. */
function wrongValues(file: ts.SourceFile): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (isTranslation(node) && node.expression.getText() !== 'mark' && node.arguments[0] && isText(node.arguments[0])) {
      const values = node.arguments[node.expression.getText() === 't.rich' ? 2 : 1];
      const given = values && ts.isObjectLiteralExpression(values) ? values.properties.map((property) => property.name!.getText()) : [];
      const wanted = [...new Set([...node.arguments[0].text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))].filter((name) => name !== 'hotkey');
      if (given.sort().join() !== wanted.sort().join()) found.push(`${node.arguments[0].text} <- ${given.join()}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const files = filesIn(SRC).map(parse);
const used = new Set(files.filter(({ fileName }) => !NOT_TRANSLATED.test(fileName) || /(terms|privacy|refunds)\/page/.test(fileName)).flatMap(keysIn));
const translations: Record<string, Record<string, string>> = { hi };

it('has no text in the pages for visitors that cannot be translated', () => {
  expect(files.filter(({ fileName }) => fileName.endsWith('x') && !NOT_TRANSLATED.test(fileName)).flatMap(untranslated)).toEqual([]);
  expect(used.size).toBeGreaterThan(700);
});

it('fills in every value of a text, by its name', () => {
  expect(files.flatMap(wrongValues)).toEqual([]);
});

describe.each(Object.keys(translations))('the texts in %s', (language) => {
  const dictionary = translations[language];

  it('are complete', () => {
    expect([...used, ...serverTexts].filter((key) => !dictionary[key]?.trim())).toEqual([]);
  });

  it('keep what is filled in and what is a link', () => {
    const parts = (text: string) => (text.match(/\{\w+\}|<\/?\d>/g) ?? []).sort();
    for (const [key, text] of Object.entries(dictionary)) expect([key, parts(text)]).toEqual([key, parts(key)]);
  });

  it('are all still used', () => {
    // Texts that a new site starts with are in the code of the API.
    const starter = filesIn(join(BACKEND, 'modules/platform-settings'))
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    const isStarter = (key: string) => key.split('\n').every((line) => starter.includes(line.replace(/'/g, "\\'")) || starter.includes(line));
    expect(Object.keys(dictionary).filter((key) => !used.has(key) && !serverTexts.includes(key) && !isStarter(key))).toEqual([]);
  });
});

it('knows the messages of the API as they are written there', () => {
  // Without quotes and joins, as some are written over several lines.
  const plain = (text: string) => text.replace(/\\(['"])/g, '$1').replace(/['"`]\s*\+\s*(\([^)]*'' : )?['"`]/g, '');
  const code = filesIn(BACKEND)
    .map((file) => plain(readFileSync(file, 'utf8')))
    .join('\n');
  const pieces = (text: string) =>
    text
      .split(/\{\w+\}/)
      .map((piece) => piece.trim())
      .filter((piece) => hasWords(piece));
  expect(serverTexts.filter((text) => !pieces(text).every((piece) => code.includes(piece)))).toEqual([]);
});

it('prefers no language outside of the settings', () => {
  const named = files
    .filter(
      ({ fileName, text }) => !/i18n\/(shipped|choose|translate)/.test(fileName) && /(language|lang|locale)\w* ?(===|!==|\?\?|\|\||=) ?['"][a-z]{2}(-[A-Z]{2})?['"]/.test(text),
    )
    .map(({ fileName }) => fileName);
  expect(named).toEqual([]);
});
