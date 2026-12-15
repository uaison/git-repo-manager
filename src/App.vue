<template>
  <div class="app">
    <!-- 登录页 -->
    <LoginView
      v-if="!username"
      :notice="authNotice"
      @success="onLoginSuccess"
      @set-language="setLanguage"
    />

    <!-- 仓库详情 -->
    <RepoDetailView
      v-else-if="currentRepo"
      :repo="currentRepo"
      @back="currentRepo = null"
    />

    <!-- 仓库列表 -->
    <RepoListView
      v-else
      :username="username"
      :update-status="footerUpdateStatus"
      @open-repo="openRepo"
      @logout="handleLogout"
    />

    <!-- header-tools 已移入 RepoDetailView 的 top-actions，不再 fixed 定位 -->

    <!-- 检查中弹窗 -->
    <div v-if="showCheckingModal" class="modal-mask">
      <div class="modal">
        <div class="spinner"></div>
        <h3>{{ t('updater.checkingTitle') }}</h3>
        <p class="modal-desc">{{ t('updater.checkingDesc') }}</p>
      </div>
    </div>

    <!-- 更新可用弹窗 -->
    <div v-if="showUpdateModal" class="modal-mask" @click.self="showUpdateModal = false">
      <div class="modal update-modal">
        <h3>{{ t('updater.updateAvailableTitle') }}</h3>
        <p class="update-version">{{ t('updater.versionLabel', { version: updateVersion }) }}</p>
        <div v-if="updateNotes" class="update-notes" v-html="updateNotes"></div>
        <p v-else class="modal-desc">{{ t('updater.updateAvailableDesc') }}</p>
        <div v-if="downloadProgress !== null" class="progress-bar">
          <div class="progress-fill" :style="{ width: downloadProgress + '%' }"></div>
          <span class="progress-text">{{ downloadProgress.toFixed(0) }}%</span>
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" @click="skipUpdate" v-if="!isManualUpdate">{{ t('updater.skipThisVersion') }}</button>
          <button class="btn-secondary" @click="showUpdateModal = false">{{ t('common.later') }}</button>
          <button
            v-if="!isDownloading && !isDownloaded"
            class="btn-primary"
            :disabled="!updateVersion"
            @click="doDownloadUpdate"
          >{{ t('updater.downloadBtn') }}</button>
          <button v-else-if="isDownloading" class="btn-primary" disabled>{{ t('updater.downloading') }}</button>
          <button v-else-if="isDownloaded" class="btn-primary" @click="doInstallUpdate">{{ t('updater.installNow') }}</button>
        </div>
      </div>
    </div>

    <!-- 已是最新版本弹窗 -->
    <div v-if="showNoUpdate" class="modal-mask" @click.self="showNoUpdate = false">
      <div class="modal">
        <h3>{{ t('updater.noUpdateTitle') }}</h3>
        <p class="modal-desc">{{ t('updater.currentVersion', { version: appVersion }) }}</p>
        <div class="modal-actions">
          <button class="btn-primary" @click="showNoUpdate = false">{{ t('common.ok') }}</button>
        </div>
      </div>
    </div>

    <!-- 下载错误弹窗 -->
    <div v-if="showErrorModal" class="modal-mask" @click.self="showErrorModal = false">
      <div class="modal">
        <h3>{{ t('updater.errorTitle') }}</h3>
        <p class="modal-desc">{{ errorMessage }}</p>
        <p class="modal-desc">{{ t('updater.errorHint') }}</p>
        <div class="modal-actions">
          <button class="btn-secondary" @click="openDownloadPage">{{ t('updater.openDownloadPage') }}</button>
          <button class="btn-secondary" @click="retryUpdateCheck">{{ t('updater.retry') }}</button>
          <button class="btn-primary" @click="showErrorModal = false">{{ t('common.close') }}</button>
        </div>
      </div>
    </div>

    <!-- 更新后欢迎弹窗 -->
    <div v-if="showWelcomeModal" class="modal-mask" @click.self="closeWelcome">
      <div class="modal update-modal">
        <h3>{{ t('welcome.title', { version: welcomeVersion }) }}</h3>
        <p class="modal-desc">{{ t('welcome.subtitle') }}</p>
        <div class="update-notes markdown-body" v-html="welcomeNotes || t('welcome.noNotes')"></div>
        <div class="modal-actions">
          <button class="btn-secondary" @click="openReleasesPage" v-if="welcomeVersion">{{ t('welcome.viewOnline') }}</button>
          <button class="btn-primary" @click="closeWelcome">{{ t('welcome.getStarted') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, provide, nextTick } from 'vue'
import { setToken, onAuthExpired } from './api/github.js'
import { themeMode, cycleThemeMode, setThemeMode } from './theme.js'
import i18n from './i18n/index.js'
import { marked } from 'marked'
import LoginView from './views/LoginView.vue'
import RepoListView from './views/RepoListView.vue'
import RepoDetailView from './views/RepoDetailView.vue'

// ========== 国际化 ==========
const t = (key, params) => i18n.t(key, params)
const locale = ref(i18n.currentLocale)
i18n.onLocaleChange((lang) => { locale.value = lang })

function setLanguage (lang) {
  locale.value = lang
  i18n.setLocale(lang)
  window.electronAPI.setLanguage(lang).catch(() => {})
  langOpen.value = false
}

provide('i18n', i18n)
provide('locale', locale)

// ========== 主题 ==========
const currentRepo = ref(null)
const username = ref('')
const authNotice = ref('')
const langOpen = ref(false)

let offAuthExpired = null
let offMenuAction = null
let offLangChange = null
let offUpdateStatus = null
let offUpdateProgress = null

// 点击下拉框外部关闭
function onDocClick (e) {
  if (langOpen.value && !e.target.closest('.lang-switch')) {
    langOpen.value = false
  }
}

const themeIcon = computed(() => ({ system: '🖥️', light: '☀️', dark: '🌙' }[themeMode.value]))
const themeLabel = computed(() => ({ system: t('theme.system'), light: t('theme.light'), dark: t('theme.dark') }[themeMode.value]))
const themeTitle = computed(() => t('theme.current', { label: themeLabel.value }))

function onToggleTheme () {
  cycleThemeMode()
}

function openRepo (repo) {
  currentRepo.value = repo
}

async function handleLogout () {
  await window.electronAPI.setConfig('token', '')
  await window.electronAPI.setConfig('username', '')
  username.value = ''
  currentRepo.value = null
  setToken('')
}

async function handleAuthExpired () {
  if (!username.value) return
  currentRepo.value = null
  username.value = ''
  setToken('')
  authNotice.value = t('login.authExpired')
  try {
    await window.electronAPI.setConfig('token', '')
    await window.electronAPI.setConfig('username', '')
  } catch { /* ignore */ }
}

function onLoginSuccess (user) {
  authNotice.value = ''
  username.value = user.login
}

// ========== 更新相关状态 ==========
const showCheckingModal = ref(false)
const showUpdateModal = ref(false)
const showNoUpdate = ref(false)
const showErrorModal = ref(false)
const updateVersion = ref('')
const updateNotes = ref('')
const downloadProgress = ref(null)
const isDownloading = ref(false)
const isDownloaded = ref(false)
const isManualUpdate = ref(false)
const appVersion = ref('1.0.1')
const errorMessage = ref('')
// 底部栏显示的更新检查状态（自动检查也展示，但不弹手动弹窗）
const footerUpdateStatus = ref(null)

// ========== 更新后欢迎弹窗 ==========
const showWelcomeModal = ref(false)
const welcomeVersion = ref('')
const welcomeNotes = ref('')

// 本地内嵌的更新日志 fallback（GitHub API 不可达时使用）
const LOCAL_RELEASE_NOTES = {
  zh: `
### 🎉 新功能
- **原生启动画面**：420×320 无边框透明窗口，品牌色渐变背景
- **启动欢迎弹窗**：自动展示本次更新内容
- **自动更新**：electron-updater + GitHub Releases，差分下载 + 一键安装
- **完整中英双语 i18n**：界面所有文案均支持动态切换
- **三种登录方式**：PAT / OAuth Device Flow / OAuth 网页授权
- **凭据加密存储**：Windows DPAPI / macOS Keychain

### 🐛 修复
- 修复更新弹窗/欢迎弹窗完全不显示的问题（App.vue 缺少 modal 样式）
- 修复 DevTools 在生产打包版本中被禁用的问题
- 修复本地仓库 description 显示为硬编码的问题
- 修复主题/语言按钮不靠右、下拉菜单撑高布局的问题
- 修复 Contributors 贡献次数与文案语义错配的问题

### ⚡ 改进
- Splash 窗口至少显示 1.5s，避免闪屏
- 产品名/配置目录自动迁移（兼容早期版本升级）
- HTTP 请求超时 30s + 友好中文错误提示
- NSIS 安装包支持桌面快捷方式创建
`,
  en: `
### ✨ New Features
- **Native Splash Screen**: 420×320 frameless transparent window with brand gradient
- **Welcome Modal on Launch**: Auto-displays release notes after update
- **Auto-Updater**: electron-updater + GitHub Releases, differential download + one-click install
- **Full ZH/EN i18n**: All UI text dynamically switchable, including Electron menu
- **Three Login Methods**: PAT paste / OAuth Device Flow / OAuth Web Auth
- **Encrypted Credentials**: Windows DPAPI / macOS Keychain, auto-upgrade

### 🐛 Fixes
- Fixed updater/welcome modals never showing (missing modal CSS in App.vue)
- Fixed DevTools disabled in production builds (devTools: true)
- Fixed local repo description showing hardcoded placeholder
- Fixed theme/lang buttons not right-aligned, dropdown expanding layout
- Fixed Contributors count vs. label semantic mismatch

### ⚡ Improvements
- Splash shown at least 1.5s to avoid flash
- Auto-migrate legacy product/config directories
- 30s HTTP timeout with friendly Chinese error messages
- NSIS installer creates desktop shortcut
`
}

// 获取 GitHub Releases 对应版本的 release notes（失败时 fallback 到本地）
async function fetchReleaseNotes (ver) {
  try {
    const resp = await fetch(`https://api.github.com/repos/uaison/git-repo-manager/releases/tags/v${ver}`, {
      headers: { Accept: 'application/vnd.github.v3+json' }
    })
    if (resp.ok) {
      const release = await resp.json()
      // 根据当前语言选 body 中的 zh/en 部分
      const body = release.body || ''
      if (locale.value === 'zh') {
        // 找 ## 中文 或 ## Chinese 开头的段落
        const zhMatch = body.match(/(?:^|\n)(?:#{1,4}\s*(?:中文|Chinese|简体中文)[^\n]*\n)([\s\S]*?)(?=\n#{1,4}\s|$)/i)
        if (zhMatch && zhMatch[1].trim()) return zhMatch[1].trim()
      } else {
        // 找 ## English / ## 英文 段落
        const enMatch = body.match(/(?:^|\n)(?:#{1,4}\s*(?:English|英文|EN)[^\n]*\n)([\s\S]*?)(?=\n#{1,4}\s|$)/i)
        if (enMatch && enMatch[1].trim()) return enMatch[1].trim()
      }
      // 没有双语分节但有 body
      if (body.trim()) return body.trim()
    }
  } catch (e) {
    console.warn('[welcome] fetch GitHub release failed, using local fallback:', e.message)
  }
  // GitHub API 不可达 → fallback 到本地内嵌文案
  return (locale.value === 'zh' ? LOCAL_RELEASE_NOTES.zh : LOCAL_RELEASE_NOTES.en).trim()
}

async function checkAndShowWelcome () {
  try {
    const cur = await window.electronAPI.getVersion()
    const lastSeen = await window.electronAPI.getLastSeenVersion()
    console.log('[welcome] current:', cur, 'lastSeen:', lastSeen)
    // 只在版本号不同时弹（版本升级后首次启动）
    if (cur && cur !== lastSeen) {
      welcomeVersion.value = cur
      const md = await fetchReleaseNotes(cur)
      welcomeNotes.value = marked.parse(md || (locale.value === 'zh' ? LOCAL_RELEASE_NOTES.zh : LOCAL_RELEASE_NOTES.en).trim())
      console.log('[welcome] showing modal, notes length:', welcomeNotes.value.length)
      showWelcomeModal.value = true
    } else {
      console.log('[welcome] skip (same version or no version)')
    }
  } catch (e) {
    console.warn('[welcome] check failed:', e)
  }
}

function closeWelcome () {
  showWelcomeModal.value = false
  if (welcomeVersion.value) {
    window.electronAPI.setLastSeenVersion(welcomeVersion.value).catch(() => {})
  }
}

function openReleasesPage () {
  const v = welcomeVersion.value
  const hash = v ? 'v' + String(v).replace(/\./g, '-') : ''
  window.electronAPI.openReleaseNotes && window.electronAPI.openReleaseNotes(hash).catch(() => {})
}

function doDownloadUpdate () {
  window.electronAPI.downloadUpdate()
  isDownloading.value = true
}

function doInstallUpdate () {
  window.electronAPI.installUpdate()
}

function skipUpdate () {
  if (updateVersion.value) {
    window.electronAPI.setConfig('skipUpdateVersion', updateVersion.value).catch(() => {})
  }
  showUpdateModal.value = false
}

function openDownloadPage () {
  window.electronAPI.openExternal('https://github.com/uaison/git-repo-manager/releases/latest').catch(() => {})
}

function retryUpdateCheck () {
  showErrorModal.value = false
  showCheckingModal.value = true
  isManualUpdate.value = true
  footerUpdateStatus.value = { state: 'checking', text: t('updater.footerChecking') }
  window.electronAPI.checkUpdate().catch(() => {})
}

function resetAllUpdateModals () {
  showCheckingModal.value = false
  showUpdateModal.value = false
  showNoUpdate.value = false
  showErrorModal.value = false
}

onMounted(async () => {
  document.addEventListener('click', onDocClick)

  // ============ 全局拦截 v-html 渲染的 markdown 外链 ============
  // RepoDetailView 的 README、release body、commit body 等都是 v-html 注入的，
  // 其中的 <a href="https://..."> 需要走系统浏览器，而不是在应用内打开
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a')
    if (!a) return
    const href = a.getAttribute('href') || ''
    // 只拦截 http/https 外链，不拦截 #hash 或 javascript: 等
    if (/^https?:\/\//i.test(href)) {
      e.preventDefault()
      window.electronAPI.openExternal(href).catch(() => {})
    }
  }, false)

  // 检查更新后欢迎弹窗
  checkAndShowWelcome()

  offAuthExpired = onAuthExpired(handleAuthExpired)

  offMenuAction = window.electronAPI.onMenuAction((action, payload) => {
    if (action === 'back') {
      currentRepo.value = null
    } else if (action === 'theme') {
      if (payload === 'cycle') cycleThemeMode()
      else setThemeMode(payload)
    } else if (action === 'check-update') {
      // 主进程菜单触发检查更新时, 先显示"检查中"弹窗
      showCheckingModal.value = true
      isManualUpdate.value = true
    }
  })

  offLangChange = window.electronAPI.onLanguageChange((lang) => {
    locale.value = lang
    i18n.setLocale(lang)
  })

  offUpdateStatus = window.electronAPI.onUpdateStatus((data) => {
    console.log('[updater] received:', data)
    const manual = !!data.manualCheck
    switch (data.status) {
      case 'checking':
        footerUpdateStatus.value = { state: 'checking', text: t('updater.footerChecking') }
        // 只有手动检查才显示 loading 弹窗；自动检查仅在底部栏显示状态
        if (manual) {
          showCheckingModal.value = true
          console.log('[updater] showing checking modal (manual)')
        }
        break
      case 'available':
        showCheckingModal.value = false
        footerUpdateStatus.value = { state: 'available', text: t('updater.footerAvailable', { version: data.version }) }
        updateVersion.value = data.version
        updateNotes.value = typeof data.releaseNotes === 'string'
          ? data.releaseNotes
          : (data.releaseNotes?.map ? data.releaseNotes.map(n => n.note).join('\n') : '')
        isManualUpdate.value = manual
        isDownloading.value = false
        isDownloaded.value = false
        downloadProgress.value = null
        showUpdateModal.value = true
        showNoUpdate.value = false
        break
      case 'not-available':
        showCheckingModal.value = false
        footerUpdateStatus.value = { state: 'latest', text: t('updater.footerLatest', { version: data.version || appVersion.value }) }
        if (manual) {
          appVersion.value = data.version || appVersion.value
          // 如果 updater 未启用（开发模式），显示 message；否则显示 no-update 弹窗
          if (data.message) {
            errorMessage.value = data.message
            showErrorModal.value = true
          } else {
            showNoUpdate.value = true
          }
        }
        break
      case 'downloaded':
        isDownloading.value = false
        isDownloaded.value = true
        footerUpdateStatus.value = { state: 'downloaded', text: t('updater.footerDownloaded') }
        break
      case 'error':
        showCheckingModal.value = false
        footerUpdateStatus.value = { state: 'error', text: t('updater.footerError') }
        // 只有手动检查才显示错误弹窗；自动检查仅在底部栏显示状态
        if (manual && data.message) {
          errorMessage.value = data.message
          showErrorModal.value = true
        }
        break
    }
  })

  offUpdateProgress = window.electronAPI.onUpdateProgress((progress) => {
    downloadProgress.value = progress.percent || 0
    isDownloading.value = true
    footerUpdateStatus.value = { state: 'downloading', text: t('updater.footerDownloading', { percent: Math.round(downloadProgress.value) }) }
    if (downloadProgress.value >= 100) {
      isDownloading.value = false
      isDownloaded.value = true
      footerUpdateStatus.value = { state: 'downloaded', text: t('updater.footerDownloaded') }
    }
  })

  try {
    appVersion.value = await window.electronAPI.getVersion()
  } catch {}

  const cfg = await window.electronAPI.getConfig()
  if (cfg.token && cfg.username) {
    setToken(cfg.token)
    username.value = cfg.username
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  if (offAuthExpired) offAuthExpired()
  if (offMenuAction) offMenuAction()
  if (offLangChange) offLangChange()
  if (offUpdateStatus) offUpdateStatus()
  if (offUpdateProgress) offUpdateProgress()
})
</script>

<style scoped>
.app { width: 100%; height: 100%; }

/* ============ Modal 样式（App.vue 自己的弹窗：检查更新 / 欢迎弹窗等） ============ */
.modal-mask {
  position: fixed; inset: 0; z-index: 10000; padding: 24px;
  background: rgba(0, 0, 0, 0.45);
  display: flex; align-items: center; justify-content: center;
}
.modal {
  width: 460px; max-width: 92vw; max-height: 86vh; overflow: auto;
  padding: 22px 24px; border-radius: 12px;
  background: var(--bg-elevated); border: 1px solid var(--border);
  box-shadow: 0 12px 40px var(--shadow);
  color: var(--text);
}
.modal h3 { margin: 0 0 10px; font-size: 18px; color: var(--text-strong); }
.modal-desc { margin: 0 0 14px; font-size: 13px; line-height: 1.6; color: var(--text-secondary); }
.modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
.btn-secondary {
  padding: 9px 16px; font-size: 13px; cursor: pointer;
  border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg); color: var(--text);
}
.btn-secondary:hover { background: var(--bg-hover); }
.btn-primary {
  padding: 9px 18px; font-size: 13px; font-weight: 600; cursor: pointer;
  border: none; border-radius: 6px;
  background: var(--accent); color: #fff;
}
.btn-primary:hover { filter: brightness(1.08); }
.btn-primary:disabled { opacity: .5; cursor: not-allowed; }

/* header 工具按钮组 */
.header-tools {
  position: fixed; top: 9px; right: 12px; z-index: 999;
  display: inline-flex; gap: 8px; align-items: center;
}
.theme-toggle {
  width: 32px; height: 32px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%;
  background: var(--header-btn-bg); color: var(--header-text);
  border: 1px solid var(--header-btn-border);
  font-size: 15px; cursor: pointer; transition: all .15s;
  opacity: .85; flex-shrink: 0;
}
.theme-toggle:hover { opacity: 1; border-color: var(--accent); transform: scale(1.06); }

.lang-switch { position: relative; }
.lang-btn {
  height: 32px; padding: 0 10px;
  display: flex; align-items: center; gap: 4px;
  border-radius: 6px;
  background: var(--header-btn-bg); color: var(--header-text);
  border: 1px solid var(--header-btn-border);
  font-size: 12px; cursor: pointer; transition: all .15s;
  opacity: .85; white-space: nowrap;
}
.lang-btn:hover { opacity: 1; border-color: var(--accent); }
.lang-menu {
  position: absolute; top: 36px; right: 0;
  min-width: 140px;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 6px;
  box-shadow: 0 4px 16px var(--shadow);
  overflow: hidden;
}
.lang-item {
  padding: 8px 12px; font-size: 13px; cursor: pointer;
  color: var(--text);
}
.lang-item:hover { background: var(--bg-hover); }
.lang-item.active { color: var(--accent); font-weight: 600; }

/* 更新弹窗 */
.update-modal { width: 480px; max-width: 92vw; }
.update-version {
  font-size: 16px; font-weight: 600; color: var(--accent); margin: 8px 0 12px;
}
.update-notes {
  max-height: 240px; overflow-y: auto; font-size: 13px;
  padding: 12px; background: var(--bg-inset); border-radius: 6px;
  color: var(--text-secondary); line-height: 1.6; margin-bottom: 12px;
}
.update-notes :deep(a) { color: var(--accent); }
.update-notes :deep(pre) { background: var(--code-bg); padding: 8px; border-radius: 4px; overflow-x: auto; }
.update-notes :deep(code) { background: var(--code-bg); padding: 2px 4px; border-radius: 3px; }
/* 完整 markdown 样式 */
.update-notes :deep(h1), .update-notes :deep(h2), .update-notes :deep(h3),
.update-notes :deep(h4), .update-notes :deep(h5), .update-notes :deep(h6) {
  margin: 14px 0 6px; font-weight: 600; color: var(--text); line-height: 1.3;
}
.update-notes :deep(h1) { font-size: 17px; }
.update-notes :deep(h2) { font-size: 16px; }
.update-notes :deep(h3) { font-size: 15px; }
.update-notes :deep(h4) { font-size: 14px; }
.update-notes :deep(p) { margin: 6px 0; }
.update-notes :deep(ul), .update-notes :deep(ol) { padding-left: 20px; margin: 6px 0; }
.update-notes :deep(ul) { list-style: disc; }
.update-notes :deep(ol) { list-style: decimal; }
.update-notes :deep(li) { margin: 2px 0; color: var(--text-secondary); }
.update-notes :deep(strong), .update-notes :deep(b) { font-weight: 700; color: var(--text); }
.update-notes :deep(em), .update-notes :deep(i) { font-style: italic; }
.update-notes :deep(blockquote) {
  border-left: 3px solid var(--border); padding: 4px 12px;
  color: var(--text-muted); margin: 8px 0; background: var(--bg-inset);
}
.update-notes :deep(hr) { border: none; border-top: 1px solid var(--border); margin: 12px 0; }
.update-notes :deep(table) {
  border-collapse: collapse; margin: 8px 0; font-size: 12.5px;
}
.update-notes :deep(th), .update-notes :deep(td) {
  border: 1px solid var(--border); padding: 4px 10px; text-align: left;
}
.update-notes :deep(th) { background: var(--bg-inset); }
.update-notes :deep(img) { max-width: 100%; border-radius: 4px; }

/* release-notes.html 独立窗口里也用同样 markdown 类名，但不在 scoped 里 */

.progress-bar {
  position: relative; height: 22px;
  background: var(--bg-inset); border-radius: 11px; overflow: hidden;
  margin: 12px 0;
}
.progress-fill {
  height: 100%;
  background: var(--accent);
  transition: width .3s;
}
.progress-text {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  display: flex; align-items: center; justify-content: center;
  font-size: 12px; font-weight: 600; color: var(--text);
}

/* spinner */
.spinner {
  width: 40px; height: 40px; margin: 0 auto 16px;
  border: 3px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin .8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
</style>
