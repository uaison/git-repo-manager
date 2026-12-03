import { createApp } from 'vue'
import App from './App.vue'
import './styles/theme.css'
import { initTheme } from './theme.js'
import i18n from './i18n/index.js'

initTheme()

// 初始化语言：优先使用主进程存储的设置，否则使用系统语言
async function initLanguage () {
  try {
    if (!window.electronAPI || !window.electronAPI.getLanguage) {
      console.warn('[lang] electronAPI.getLanguage not available, falling back to system')
      i18n.init(null)
      return
    }
    const savedLocale = await window.electronAPI.getLanguage()
    console.log('[lang] got savedLocale from main:', JSON.stringify(savedLocale), 'typeof:', typeof savedLocale)
    i18n.init(savedLocale)
  } catch (e) {
    console.warn('[lang] getLanguage threw:', e && e.message, '→ falling back to system')
    i18n.init(null)
  }
}

await initLanguage()

const app = createApp(App)

// 全局 $t 函数，方便模板中使用
app.config.globalProperties.$t = i18n.t
app.config.globalProperties.$i18n = i18n

app.mount('#app')
