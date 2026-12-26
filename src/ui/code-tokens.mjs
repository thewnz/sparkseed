import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';

const grammars = new Map([
  ['python', () => import('shiki/langs/python.mjs')],
  ['javascript', () => import('shiki/langs/javascript.mjs')],
  ['typescript', () => import('shiki/langs/typescript.mjs')],
  ['json', () => import('shiki/langs/json.mjs')],
  ['bash', () => import('shiki/langs/bash.mjs')],
]);
const aliases = new Map(Object.entries({ py: 'python', js: 'javascript', ts: 'typescript', shell: 'bash', sh: 'bash' }));
let core;
export async function tokenize(code, language) {
  const key = language.toLowerCase();
  const lang = aliases.get(key) || key;
  if (!grammars.has(lang) || code.length > 24000) return null;
  core ??= createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    themes: [import('shiki/themes/github-dark.mjs')],
    langs: [],
  });
  const highlighter = await core;
  if (!highlighter.getLoadedLanguages().includes(lang)) await highlighter.loadLanguage(grammars.get(lang)());
  return highlighter.codeToTokens(code, { lang, theme: 'github-dark' }).tokens;
}
