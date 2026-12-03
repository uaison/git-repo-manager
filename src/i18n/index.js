import zh from './zh.js'
import en from './en.js'

const languages = { zh, en }
const supportedLocales = ['zh', 'en']

// 状态
let currentLocale = 'zh'
const listeners = new Set()

function getSystemLocale () {
  if (typeof navigator !== 'undefined' && navigator.language) {
    const lang = navigator.language.toLowerCase()
    if (lang.startsWith('zh')) return 'zh'
    if (lang.startsWith('en')) return 'en'
  }
  return 'zh'
}

function initI18n (savedLocale) {
  const locale = savedLocale && supportedLocales.includes(savedLocale)
    ? savedLocale
    : getSystemLocale()
  console.log('[i18n] init called, savedLocale=', JSON.stringify(savedLocale), '→ final locale=', locale, 'navigator.language=', typeof navigator!=='undefined'?navigator.language:'N/A')
  currentLocale = locale
  return locale
}

function getLocale () {
  return currentLocale
}

function setLocale (locale) {
  if (supportedLocales.includes(locale) && locale !== currentLocale) {
    currentLocale = locale
    listeners.forEach(fn => fn(locale))
  }
}

function onLocaleChange (fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// 嵌套 key 查找: 'repoList.noData' -> languages[currentLocale].repoList.noData
function getNestedValue (obj, keyPath) {
  return keyPath.split('.').reduce((o, k) => (o && o[k] !== undefined) ? o[k] : undefined, obj)
}

// 简单模板替换: {count}, {name}
function formatStr (str, params) {
  if (typeof str !== 'string' || !params) return str
  return str.replace(/\{(\w+)\}/g, (m, k) => params[k] !== undefined ? params[k] : m)
}

// 翻译函数 t(key, params?)
function t (key, params) {
  const localeObj = languages[currentLocale]
  let value = getNestedValue(localeObj, key)
  if (value === undefined) {
    // 尝试回退到中文
    if (currentLocale !== 'zh') {
      value = getNestedValue(languages.zh, key)
    }
  }
  if (value === undefined) return key
  return params ? formatStr(value, params) : value
}

const i18n = {
  get currentLocale () { return currentLocale },
  init: initI18n,
  getLocale,
  setLocale,
  onLocaleChange,
  t,
  supportedLocales,
}

export default i18n
export { t, getLocale, setLocale, onLocaleChange, supportedLocales }
