/**
 * Centralized Three-Language Dictionary Loader (si.json, en.json, ta.json)
 */

const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.join(__dirname, '..', 'locales');
const SUPPORTED_LANGS = ['si', 'en', 'ta'];

const DICTIONARIES = {};
for (const lang of SUPPORTED_LANGS) {
  const filePath = path.join(LOCALES_DIR, `${lang}.json`);
  DICTIONARIES[lang] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function normalizeLang(lang) {
  const l = String(lang || 'si').toLowerCase().trim();
  if (l === 'lang_en' || l === 'en') return 'en';
  if (l === 'lang_ta' || l === 'ta') return 'ta';
  return 'si';
}

function resolveKey(obj, keyPath) {
  const parts = String(keyPath || '').split('.');
  let cur = obj;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object' || !(part in cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

function t(lang, keyPath, vars = {}) {
  const code = normalizeLang(lang);
  let val = resolveKey(DICTIONARIES[code], keyPath);
  if (val === undefined) {
    val = resolveKey(DICTIONARIES.en, keyPath);
  }
  if (typeof val !== 'string') return val ?? keyPath;
  return val.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

function getDictionary(lang) {
  return DICTIONARIES[normalizeLang(lang)];
}

function getAllDictionaries() {
  return DICTIONARIES;
}

module.exports = {
  SUPPORTED_LANGS,
  normalizeLang,
  t,
  getDictionary,
  getAllDictionaries
};
