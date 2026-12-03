<template>
  <div class="login-page">
    <div class="login-card">
      <div class="logo">
        <img src="../assets/logo.png" alt="logo" class="logo-img" />
      </div>
      <h1>{{ t('common.appName') }}</h1>
      <p class="subtitle">{{ t('login.subtitle') }}</p>

      <!-- 登录失效提示 -->
      <div v-if="notice" class="auth-notice">
        <span class="notice-icon">⚠️</span>
        <span>{{ notice }}</span>
      </div>

      <!-- 登录方式 Tab 切换 -->
      <div class="auth-tabs">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          :class="['tab', activeTab === tab.key ? 'active' : '']"
          @click="activeTab = tab.key"
        >
          <span class="tab-icon">{{ tab.icon }}</span>
          {{ tab.label }}
        </button>
        <button class="gear" :title="t('login.oauthSettings')" @click="showSettings = true">⚙️</button>
      </div>

      <div class="guide-row">
        <a class="link" @click.prevent="openHelpDoc('auth')">{{ t('login.guideLink') }}</a>
      </div>

      <!-- PAT Token 登录 -->
      <div v-if="activeTab === 'pat'" class="form">
        <label>{{ t('login.token') }}</label>
        <input
          v-model="token"
          type="password"
          :placeholder="t('login.tokenPlaceholder')"
          spellcheck="false"
        />
        <div class="tip-row">
          <a @click.prevent="openExternal('https://github.com/settings/tokens?type=beta')" class="link">
            {{ t('login.generateFineGrained') }}
          </a>
          <a @click.prevent="openExternal('https://github.com/settings/tokens/new')" class="link muted">
            {{ t('login.classicToken') }}
          </a>
        </div>

        <button class="btn-primary" :disabled="!token.trim() || loading" @click="loginWithToken">
          <span v-if="loading">{{ t('login.verifying') }}</span>
          <span v-else>{{ t('login.loginAndVerify') }}</span>
        </button>
      </div>

      <!-- OAuth Device Flow -->
      <div v-if="activeTab === 'device'" class="form">
        <div v-if="!deviceStarted" class="step-ready">
          <p class="step-desc" v-html="deviceDescHtml"></p>

          <div v-if="!oauthClientId" class="warn-box">
            {{ t('login.noOauthClientId') }}
          </div>

          <button class="btn-primary" :disabled="!oauthClientId || deviceLoading" @click="startDeviceFlow">
            <span v-if="deviceLoading">{{ t('login.requestDeviceCode') }}</span>
            <span v-else>{{ t('login.startDeviceLogin') }}</span>
          </button>
        </div>

        <div v-else class="step-device">
          <div class="device-code-box">
            <p class="label">{{ t('login.visitBrowser') }}</p>
            <button class="btn-uri" @click="openExternal(deviceVerUri)">
              {{ deviceVerUri }}
              <span class="copy">↗</span>
            </button>

            <p class="label" style="margin-top:16px">{{ t('login.thenEnterCode') }}</p>
            <div class="code-display" @click="copyCode">
              <span class="code-text">{{ deviceUserCode }}</span>
              <span class="code-copy">{{ t('login.clickCopy') }}</span>
            </div>
          </div>

          <div class="polling-status">
            <div class="spinner"></div>
            <span>{{ pollStatus }}</span>
            <span class="countdown" v-if="deviceExpiresAt">{{ t('login.remainingSeconds', { count: deviceCountdown }) }}</span>
          </div>

          <div class="btns-row">
            <button class="btn-secondary" @click="cancelDeviceFlow">{{ t('common.cancel') }}</button>
          </div>
        </div>
      </div>

      <!-- Web OAuth（localhost 回跳） -->
      <div v-if="activeTab === 'web'" class="form">
        <div v-if="!webStarted" class="step-ready">
          <p class="step-desc" v-html="webDescHtml"></p>

          <div v-if="!oauthClientId" class="warn-box">
            {{ t('login.noWebOauthClientId') }}
          </div>

          <button class="btn-primary" :disabled="!oauthClientId" @click="startWebOAuth">
            {{ t('login.openBrowserAuth') }}
          </button>
        </div>

        <div v-else class="step-web">
          <p class="step-desc">
            <span style="white-space: pre-line">{{ t('login.browserShouldOpen') }}</span><code>{{ localCallbackUrl }}</code>
          </p>
          <div class="polling-status">
            <div class="spinner"></div>
            <span>{{ webStatus }}</span>
          </div>
          <div class="btns-row">
            <button class="btn-secondary" @click="cancelWebOAuth">{{ t('common.cancel') }}</button>
          </div>
        </div>
      </div>

      <p v-if="error" class="error">{{ error }}</p>
      <p v-if="successMsg" class="success">{{ successMsg }}</p>
    </div>

    <!-- 设置弹窗 -->
    <div v-if="showSettings" class="modal-mask" @click.self="showSettings = false">
      <div class="modal">
        <h3>{{ t('login.oauthModalTitle') }}</h3>
        <p class="modal-desc">
          {{ oauthModalLines[0] }}<br>
          <a @click.prevent="openExternal('https://github.com/settings/developers')" class="link">
            {{ oauthModalLines[1] || '' }}
          </a>
        </p>

        <label>{{ t('login.oauthClientId') }}</label>
        <input v-model="oauthClientId" placeholder="Iv1.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" spellcheck="false" />

        <p class="modal-tip" style="white-space: pre-line">{{ t('login.registerTip') }}</p>

        <div class="modal-actions">
          <button class="btn-secondary" @click="showSettings = false">{{ t('common.close') }}</button>
          <button class="btn-primary" @click="saveOAuthSettings">{{ t('common.save') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, computed, provide, inject, watch } from 'vue'
import { setToken, getAuthUser } from '../api/github.js'
import i18n from '../i18n/index.js'

const t = (key, params) => {
  // 访问 locale 触发 Vue 依赖收集，保证语言切换时模板重渲染
  void locale.value
  return i18n.t(key, params)
}
const locale = ref(i18n.currentLocale)
i18n.onLocaleChange((lang) => { locale.value = lang })

const props = defineProps({
  notice: { type: String, default: '' }
})
const emit = defineEmits(['success'])

const tabs = computed(() => [
  { key: 'pat', label: t('login.tabToken'), icon: '🔑' },
  { key: 'device', label: t('login.tabDevice'), icon: '📱' },
  { key: 'web', label: t('login.tabWeb'), icon: '🌐' }
])

// 带 <strong> 强调最后一行：deviceDesc / webDesc 翻译包用 \n 分行，最后一行需加粗
const deviceDescHtml = computed(() => {
  void locale.value
  const parts = i18n.t('login.deviceDesc').split('\n')
  if (parts.length === 1) return parts[0]
  const last = parts.pop()
  return [...parts, `<strong>${last}</strong>`].join('<br>')
})

const webDescHtml = computed(() => {
  void locale.value
  const parts = i18n.t('login.webDesc').split('\n')
  if (parts.length === 1) return parts[0]
  const last = parts.pop()
  return [...parts, `<strong>${last}</strong>`].join('<br>')
})

// oauthModalDesc 拆成两部分：正文 + 链接文字（保留原 <a> 结构和 openExternal 行为）
const oauthModalLines = computed(() => {
  void locale.value
  return i18n.t('login.oauthModalDesc').split('\n')
})

const activeTab = ref('pat')
const error = ref('')
const successMsg = ref('')

// ========== PAT ==========
const token = ref('')
const loading = ref(false)

async function loginWithToken () {
  if (!token.value.trim()) return
  loading.value = true; error.value = ''
  try {
    setToken(token.value.trim())
    const user = await getAuthUser()
    await window.electronAPI.setConfig('token', token.value.trim())
    await window.electronAPI.setConfig('username', user.login)
    emit('success', user)
  } catch (e) {
    error.value = e.isAuthError
      ? t('login.tokenInvalid')
      : (e.message || t('login.tokenInvalidOrNetwork'))
  } finally { loading.value = false }
}

// ========== OAuth Client ID 配置 ==========
const showSettings = ref(false)
const oauthClientId = ref('')

onMounted(async () => {
  const cfg = await window.electronAPI.getConfig()
  if (cfg.oauthClientId) oauthClientId.value = cfg.oauthClientId
})

async function saveOAuthSettings () {
  await window.electronAPI.setConfig('oauthClientId', oauthClientId.value.trim())
  successMsg.value = t('login.saved')
  setTimeout(() => { successMsg.value = '' }, 2500)
  showSettings.value = false
}

// ========== Device Flow ==========
const deviceStarted = ref(false)
const deviceLoading = ref(false)
const deviceCode = ref('')
const deviceUserCode = ref('')
const deviceVerUri = ref('')
const deviceVerUriComplete = ref('')
const deviceExpiresIn = ref(900)
const deviceInterval = ref(5)
const deviceExpiresAt = ref(0)
const pollTimer = ref(null)
const pollStatus = ref(t('login.waitingBrowserAuth'))
const deviceCountdown = ref(0)
let countdownTimer = null

const deviceScope = 'repo' // 读写仓库权限

async function startDeviceFlow () {
  if (!oauthClientId.value) { error.value = t('login.pleaseConfigOAuth'); return }
  deviceLoading.value = true; error.value = ''
  try {
    const resp = await window.electronAPI.httpsRequest({
      host: 'github.com',
      method: 'POST',
      path: '/login/device/code',
      body: { client_id: oauthClientId.value, scope: deviceScope }
    })
    if (resp.status >= 400) { throw new Error(resp.data.error_description || JSON.stringify(resp.data)) }

    deviceCode.value = resp.data.device_code
    deviceUserCode.value = resp.data.user_code
    deviceVerUri.value = resp.data.verification_uri
    deviceVerUriComplete.value = resp.data.verification_uri_complete || resp.data.verification_uri
    deviceExpiresIn.value = resp.data.expires_in || 900
    deviceInterval.value = resp.data.interval || 5
    deviceExpiresAt.value = Date.now() + deviceExpiresIn.value * 1000

    deviceStarted.value = true
    pollStatus.value = t('login.waitingBrowserAuth')
    startCountdown()
    startPolling()
  } catch (e) {
    error.value = t('login.deviceFlowFailed', { msg: e.message || JSON.stringify(e) })
  } finally { deviceLoading.value = false }
}

function copyCode () {
  navigator.clipboard?.writeText(deviceUserCode.value)
  pollStatus.value = t('login.codeCopied')
  setTimeout(() => { pollStatus.value = t('login.waitingBrowserAuth') }, 1500)
}

function startCountdown () {
  if (countdownTimer) clearInterval(countdownTimer)
  countdownTimer = setInterval(() => {
    const left = Math.max(0, Math.floor((deviceExpiresAt.value - Date.now()) / 1000))
    deviceCountdown.value = left
    if (left === 0) { cancelDeviceFlow(); error.value = t('login.deviceCodeExpired') }
  }, 1000)
}

function startPolling () {
  const interval = deviceInterval.value * 1000
  pollTimer.value = setTimeout(async function poll () {
    try {
      const resp = await window.electronAPI.httpsRequest({
        host: 'github.com',
        method: 'POST',
        path: '/login/oauth/access_token',
        body: {
          client_id: oauthClientId.value,
          device_code: deviceCode.value,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
        }
      })
      const d = resp.data
      if (d.access_token) {
        // 成功！
        clearTimeout(pollTimer.value)
        if (countdownTimer) clearInterval(countdownTimer)
        pollStatus.value = t('login.authorizing')
        setToken(d.access_token)
        const user = await getAuthUser()
        await window.electronAPI.setConfig('token', d.access_token)
        await window.electronAPI.setConfig('username', user.login)
        emit('success', user)
        return
      }
      if (d.error === 'authorization_pending') {
        pollStatus.value = t('login.waitingBrowserAuth')
      } else if (d.error === 'slow_down') {
        pollStatus.value = t('login.slowDown')
        pollTimer.value = setTimeout(poll, interval + 5000)
        return
      } else if (d.error === 'access_denied') {
        cancelDeviceFlow()
        error.value = t('login.authDenied')
        return
      } else if (d.error === 'expired_token') {
        cancelDeviceFlow()
        error.value = t('login.deviceCodeExpiredSimple')
        return
      } else {
        pollStatus.value = t('login.unknownStatus', { err: d.error })
      }
      pollTimer.value = setTimeout(poll, interval)
    } catch (e) {
      pollTimer.value = setTimeout(poll, interval)
    }
  }, interval)
}

function cancelDeviceFlow () {
  if (pollTimer.value) clearTimeout(pollTimer.value)
  if (countdownTimer) clearInterval(countdownTimer)
  deviceStarted.value = false
}

// ========== Web OAuth (localhost callback) ==========
const webStarted = ref(false)
const webStatus = ref('')
const localCallbackUrl = ref('http://127.0.0.1:8765/callback')

async function startWebOAuth () {
  if (!oauthClientId.value) { error.value = t('login.pleaseConfigOAuth'); return }
  error.value = ''

  // 先启动本地回调服务器
  try {
    const { success, url } = await window.electronAPI.oauthStartCallback()
    if (!success) { error.value = t('login.callbackServerFailed'); return }
    localCallbackUrl.value = url
  } catch (e) {
    error.value = t('login.portOccupied', { msg: e.message || e.data?.message || '' })
    return
  }

  const authorizeUrl = `https://github.com/login/oauth/authorize?client_id=${oauthClientId.value}&redirect_uri=${encodeURIComponent(localCallbackUrl.value)}&scope=${encodeURIComponent(deviceScope)}&response_type=code`

  webStarted.value = true
  webStatus.value = t('login.waitingCallback')
  openExternal(authorizeUrl)

  // 轮询主进程 config 中是否收到了 code
  pollWebCallback()
}

let webPollTimer = null
function pollWebCallback () {
  webPollTimer = setInterval(async () => {
    try {
      const cfg = await window.electronAPI.getConfig()
      if (cfg._oauthCode) {
        clearInterval(webPollTimer)
        await window.electronAPI.setConfig('_oauthCode', '')
        // 换 access token
        const resp = await window.electronAPI.httpsRequest({
          host: 'github.com',
          method: 'POST',
          path: '/login/oauth/access_token',
          body: {
            client_id: oauthClientId.value,
            code: cfg._oauthCode
          }
        })
        if (resp.data.access_token) {
          setToken(resp.data.access_token)
          const user = await getAuthUser()
          await window.electronAPI.setConfig('token', resp.data.access_token)
          await window.electronAPI.setConfig('username', user.login)
          emit('success', user)
        } else {
          error.value = t('login.exchangeTokenFailed', { data: JSON.stringify(resp.data) })
        }
      }
    } catch (e) { /* ignore */ }
  }, 1500)
}

function cancelWebOAuth () {
  if (webPollTimer) clearInterval(webPollTimer)
  window.electronAPI.oauthStopCallback().catch(() => {})
  webStarted.value = false
}

function openExternal (url) {
  window.electronAPI.openExternal(url)
}

// 打开内置使用指南（登录方式章节）
function openHelpDoc (hash) {
  window.electronAPI.openHelp(hash)
}

onUnmounted(() => {
  if (pollTimer.value) clearTimeout(pollTimer.value)
  if (webPollTimer) clearInterval(webPollTimer)
  if (countdownTimer) clearInterval(countdownTimer)
})
</script>

<style scoped>
.login-page {
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg);
}
.login-card {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 32px 40px;
  width: 480px;
  box-shadow: 0 12px 48px var(--shadow);
  color: var(--text);
}
.logo { text-align: center; margin-bottom: 12px; color: var(--text-strong); }
.logo-img { width: 64px; height: 64px; border-radius: 14px; vertical-align: middle; }
h1 { text-align: center; font-size: 22px; margin-bottom: 4px; color: var(--text); }
.subtitle { text-align: center; color: var(--text-muted); font-size: 13px; margin-bottom: 20px; }

.auth-notice {
  display: flex; align-items: center; gap: 10px;
  background: var(--warn-bg); border: 1px solid var(--warn-border); color: var(--warn-text);
  padding: 10px 14px; border-radius: 8px; font-size: 13px; margin-bottom: 18px;
}
.auth-notice .notice-icon { font-size: 16px; }

.auth-tabs {
  display: flex; gap: 4px; background: var(--bg-inset); padding: 4px; border-radius: 8px; margin-bottom: 10px;
  align-items: center;
}
.guide-row { text-align: right; margin-bottom: 14px; font-size: 12px; }
.tab {
  flex: 1; padding: 8px 10px; background: transparent; border: none; border-radius: 6px;
  font-size: 12px; cursor: pointer; color: var(--text-secondary); font-weight: 500;
  display: flex; align-items: center; justify-content: center; gap: 4px;
  transition: background .15s;
}
.tab:hover { background: var(--bg-hover); }
.tab.active { background: var(--bg-elevated); color: var(--accent); box-shadow: 0 1px 3px var(--shadow); font-weight: 600; }
.tab-icon { font-size: 14px; }
.gear {
  padding: 8px 10px; background: transparent; border: none; cursor: pointer;
  font-size: 14px; color: var(--text-secondary); border-radius: 6px;
}
.gear:hover { background: var(--bg-hover); }

.form label { display: block; font-weight: 600; margin-bottom: 6px; font-size: 13px; color: var(--text); }
.form input {
  width: 100%; padding: 10px 12px; border: 1px solid var(--border); border-radius: 6px;
  font-size: 14px; outline: none; transition: border-color .2s;
  font-family: Consolas, Monaco, monospace;
  background: var(--bg-elevated); color: var(--text);
}
.form input::placeholder { color: var(--text-muted); }
.form input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.tip-row { display: flex; justify-content: space-between; margin-top: 8px; }
.link { color: var(--accent); text-decoration: none; font-size: 12px; cursor: pointer; }
.link:hover { text-decoration: underline; }
.link.muted { color: var(--text-secondary); }

.btn-primary {
  width: 100%; padding: 10px; background: var(--success); color: var(--on-accent); border: none;
  border-radius: 6px; font-size: 14px; font-weight: 600; cursor: pointer;
  transition: background .2s; margin-top: 16px;
}
.btn-primary:hover:not(:disabled) { background: var(--success-hover); }
.btn-primary:disabled { background: var(--success); opacity: .55; cursor: not-allowed; }

.btn-secondary {
  padding: 8px 16px; background: transparent; border: 1px solid var(--border);
  border-radius: 6px; cursor: pointer; font-size: 13px; color: var(--text-secondary);
}
.btn-secondary:hover { background: var(--bg-hover); }

.btns-row { display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px; }

.error { color: var(--danger); margin-top: 12px; font-size: 13px; text-align: center; }
.success { color: var(--success); margin-top: 12px; font-size: 13px; text-align: center; }

.step-desc { font-size: 13px; color: var(--text-secondary); line-height: 1.7; margin-bottom: 12px; }
.warn-box {
  padding: 10px 12px; background: var(--warn-bg); border: 1px solid var(--warn-border); color: var(--warn-text);
  border-radius: 6px; font-size: 12px; margin-bottom: 12px;
}

.device-code-box {
  background: var(--bg-inset); border-radius: 8px; padding: 20px; text-align: center;
}
.label { font-size: 12px; color: var(--text-muted); margin-bottom: 4px; }
.btn-uri {
  background: var(--accent); color: var(--on-accent); border: none; padding: 10px 18px;
  border-radius: 6px; font-size: 15px; font-weight: 600; cursor: pointer;
  display: inline-flex; align-items: center; gap: 8px;
}
.btn-uri:hover { background: var(--accent-hover); }
.btn-uri .copy { font-size: 14px; opacity: .8; }

.code-display {
  background: var(--code-bg); color: var(--success); padding: 14px 20px; border-radius: 6px;
  border: 1px solid var(--border);
  font-family: Consolas, 'Cascadia Code', monospace; font-size: 22px; font-weight: 700;
  letter-spacing: 4px; cursor: pointer; user-select: all;
  display: flex; justify-content: center; align-items: center; gap: 16px;
}
.code-copy { font-size: 11px; color: var(--text-muted); letter-spacing: normal; font-weight: normal; }

.polling-status {
  display: flex; align-items: center; gap: 10px; margin-top: 16px;
  font-size: 13px; color: var(--text-secondary); justify-content: center;
}
.countdown { color: var(--text-muted); font-family: Consolas, monospace; }

.spinner {
  width: 14px; height: 14px; border: 2px solid var(--border); border-top-color: var(--accent);
  border-radius: 50%; animation: spin .8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg) } }

/* Modal */
.modal-mask {
  position: fixed; inset: 0; background: var(--overlay);
  display: flex; align-items: center; justify-content: center; z-index: 999;
}
.modal {
  background: var(--bg-elevated); color: var(--text);
  border: 1px solid var(--border);
  border-radius: 10px; padding: 24px; width: 460px;
  box-shadow: 0 16px 48px var(--shadow);
}
.modal h3 { margin-bottom: 6px; }
.modal-desc { color: var(--text-secondary); font-size: 13px; margin-bottom: 12px; line-height: 1.6; }
.modal-desc a { color: var(--accent); cursor: pointer; }
.modal-tip {
  background: var(--bg-inset); padding: 10px 12px; border-radius: 6px;
  font-size: 12px; color: var(--text-secondary); margin-top: 10px; line-height: 1.7;
}
.modal-tip code {
  background: var(--bg-elevated); border: 1px solid var(--border); padding: 1px 6px; border-radius: 3px;
  font-family: Consolas, monospace; font-size: 11px; color: var(--text);
}
.modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
</style>
