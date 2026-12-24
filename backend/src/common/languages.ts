/** Languages that a site can offer. Which ones it does is a setting. */
export const LANGUAGES = (
  'en af am ar as az be bg bn bs ca cs cy da de el es et eu fa fi fil fr ga gl gu ha he hi hr hu hy id ig is it ja ka kk km kn ko ky lo lt lv mai mk ml mn mr ms my nb ne nl ' +
  'or pa pl ps pt pt-BR ro ru sa sd si sk sl so sq sr sv sw ta te tg th tk tr uk ur uz vi yo zh zh-TW zu'
).split(' ');

const NAMES = new Intl.DisplayNames(['en'], { type: 'language' });
export const languageName = (code: string) => (LANGUAGES.includes(code) ? NAMES.of(code)! : code);
