const { app, BrowserWindow, ipcMain, dialog, shell, Menu, safeStorage } = require('electron')
const path = require('path')
const fs = require('fs')
const http = require('http')
const https = require('https')
const AdmZip = require('adm-zip')
const { execFile } = require('child_process')
const os = require('os')

const Store = require('electron-store')
let autoUpdater = null

// ========== 文件日志（打包后也能看到真实执行路径） ==========
// 用时间戳命名避免 electron-store 写 config 时的 fs 锁竞争
let LOG_FILE = ''
const _ts = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19)
try {
  const p = path.join(app.getPath('userData'), `debug-${_ts}.log`)
  fs.writeFileSync(p, '=== APP START ===\n', { flag: 'w' })
  LOG_FILE = p
} catch (e1) {
  try {
    LOG_FILE = path.join(os.tmpdir(), `grm-debug-${_ts}.log`)
    fs.writeFileSync(LOG_FILE, '=== APP START ===\n', { flag: 'w' })
  } catch (e2) {
    LOG_FILE = ''
  }
}
function fileLog (...args) {
  if (!LOG_FILE) return
  try {
    const line = `[${new Date().toISOString()}] ${args.join(' ')}\n`
    fs.appendFileSync(LOG_FILE, line)
  } catch {}
}
fileLog('isPackaged:', app.isPackaged)
fileLog('app.getVersion():', app.getVersion())
fileLog('userData:', app.getPath('userData'))
fileLog('LOG_FILE:', LOG_FILE)

// 仅打包的生产版本启用 electron-updater（开发模式跳过）
if (app.isPackaged) {
  try {
    autoUpdater = require('electron-updater').autoUpdater
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
  } catch (e) {
    console.warn('[updater] electron-updater not available:', e.message)
  }
}

const CONFIG_DEFAULTS = {
  token: '',
  username: '',
  repositories: [],
  cloneBaseDir: '',
  oauthClientId: '',
  themeMode: 'system',
  listTab: 'mine',
  pendingChanges: {},
  language: '',
  skipUpdateVersion: '',
  updateMirrorUrl: ''
}

// ============ 多语言翻译 ============
const I18N = {
  zh: {
    menu: {
      file: '文件', backToList: '返回仓库列表', openConfigDir: '打开配置文件目录', quit: '退出',
      edit: '编辑', undo: '撤销', redo: '重做', cut: '剪切', copy: '复制', paste: '粘贴', selectAll: '全选',
      view: '视图', reload: '重新加载', forceReload: '强制重新加载', devTools: '开发者工具',
      zoomIn: '放大', zoomOut: '缩小', resetZoom: '实际大小', toggleFullscreen: '全屏切换',
      theme: '主题', followSystem: '跟随系统', light: '亮色', dark: '暗色', cycleNext: '切换下一个主题',
      help: '帮助', userGuide: '使用指南（登录 / 操作 / FAQ）', authMethods: '三种登录方式说明',
      registerOAuth: '注册 OAuth App（设备码 / 网页授权）', generatePat: '生成访问令牌 (PAT)',
      manageTokens: '管理访问令牌', openGithub: '打开 GitHub 官网', about: '关于 Git Repo Manager',
      language: '语言', checkUpdate: '检查更新...',
      updates: '检查更新', checkUpdateNow: '检查更新...', downloadUpdate: '下载最新版本',
      currentVersion: '当前版本：',
      installUpdate: '立即安装', downloadingProgress: '下载更新中… {percent}%',
      checkingLabel: '正在检查更新…', updateDownloaded: '更新已下载完成 — 立即安装',
      versionInfo: '版本 {version}', releaseNotes: '查看更新日志',
    },
    updater: {
      updateAvailable: '发现新版本 {version}', noUpdate: '当前已是最新版本 v{version}',
      downloadComplete: '更新下载完成！是否立即安装？', downloadFailed: '更新下载失败: {msg}',
      installNow: '立即安装', later: '稍后', skip: '跳过此版本', downloading: '正在下载更新...',
      checking: '正在检查更新...', updateAvailableTitle: '更新可用', noUpdateTitle: '已是最新版本',
      releaseNotes: '更新内容',
    },
  },
  en: {
    menu: {
      file: 'File', backToList: 'Back to Repo List', openConfigDir: 'Open Config Directory', quit: 'Quit',
      edit: 'Edit', undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select All',
      view: 'View', reload: 'Reload', forceReload: 'Force Reload', devTools: 'Developer Tools',
      zoomIn: 'Zoom In', zoomOut: 'Zoom Out', resetZoom: 'Actual Size', toggleFullscreen: 'Toggle Fullscreen',
      theme: 'Theme', followSystem: 'Follow System', light: 'Light', dark: 'Dark', cycleNext: 'Cycle Next Theme',
      help: 'Help', userGuide: 'User Guide (Login / Usage / FAQ)', authMethods: 'Three Login Methods Explained',
      registerOAuth: 'Register OAuth App (Device Code / Web Auth)', generatePat: 'Generate PAT',
      manageTokens: 'Manage Access Tokens', openGithub: 'Open GitHub Website', about: 'About Git Repo Manager',
      language: 'Language', checkUpdate: 'Check for Updates...',
      updates: 'Check for Updates', checkUpdateNow: 'Check for Updates...', downloadUpdate: 'Download Latest Version',
      currentVersion: 'Current Version: ',
      installUpdate: 'Install Now', downloadingProgress: 'Downloading update… {percent}%',
      checkingLabel: 'Checking for updates…', updateDownloaded: 'Update ready — Install Now',
      versionInfo: 'Version {version}', releaseNotes: 'View Release Notes',
    },
    updater: {
      updateAvailable: 'Version {version} available', noUpdate: 'You are on the latest version v{version}',
      downloadComplete: 'Update download complete! Install now?', downloadFailed: 'Update download failed: {msg}',
      installNow: 'Install Now', later: 'Later', skip: 'Skip this version', downloading: 'Downloading update...',
      checking: 'Checking for updates...', updateAvailableTitle: 'Update Available', noUpdateTitle: 'Up to Date',
      releaseNotes: 'Release Notes',
    },
  }
}

function t (key, params) {
  const locale = currentLanguage || (store && store.get('language')) || getDefaultLanguage()
  const obj = I18N[locale] || I18N.en
  let val = key.split('.').reduce((o, k) => (o && o[k] !== undefined) ? o[k] : undefined, obj)
  if (val === undefined) val = key.split('.').reduce((o, k) => (o && o[k] !== undefined) ? o[k] : undefined, I18N.en)
  if (val === undefined) return key
  if (params) val = val.replace(/\{(\w+)\}/g, (m, k) => params[k] !== undefined ? params[k] : m)
  return val
}

function getDefaultLanguage () {
  try {
    const lang = (app.getLocale && app.getLocale()) || ''
    if (lang.startsWith('zh')) return 'zh'
  } catch {}
  return 'en'
}

let currentLanguage = ''

function updateLanguage (lang) {
  if (lang === 'zh' || lang === 'en') {
    currentLanguage = lang
    store.set('language', lang)
  } else {
    currentLanguage = getDefaultLanguage()
  }
}

// 初始化语言（在 store 创建后调用）
function initLanguage () {
  const saved = store.get('language')
  fileLog('[lang] store.get("language") =', JSON.stringify(saved), '(type:', typeof saved, ')')
  if (saved === 'zh' || saved === 'en') {
    currentLanguage = saved
  } else {
    currentLanguage = getDefaultLanguage()
    fileLog('[lang] default fallback from app.getLocale() =', app.getLocale && app.getLocale())
    store.set('language', currentLanguage)
  }
  fileLog('[lang] final currentLanguage =', currentLanguage)
}

// 配置文件写入失败时（权限/杀软占用等）降级为内存存储，避免主进程崩溃
// 降级时先从文件读取已有值，避免丢失用户设置
function createMemoryStore (defaults) {
  let mem = { ...defaults }
  // 尝试从已存在的 config.json 加载已有值
  try {
    const targetFile = path.join(app.getPath('userData'), 'github-desktop-config.json')
    if (fs.existsSync(targetFile)) {
      const raw = fs.readFileSync(targetFile, 'utf8')
      const parsed = JSON.parse(raw)
      mem = { ...mem, ...parsed }
      fileLog('[config] memory store loaded existing config from file')
    }
  } catch (e) {
    fileLog('[config] memory store load from file failed:', e.message)
  }
  return {
    get store () { return { ...mem } },
    get (key, def) { return key in mem ? mem[key] : def },
    set (key, value) { mem[key] = value; try { persistMemoryStore(mem) } catch {} },
    delete (key) { delete mem[key]; try { persistMemoryStore(mem) } catch {} }
  }
}
// memory store 的 set/delete 每次尝试写回磁盘（可能被 EPERM 拒绝，静默）
function persistMemoryStore (mem) {
  const targetFile = path.join(app.getPath('userData'), 'github-desktop-config.json')
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  fs.writeFileSync(targetFile, JSON.stringify(mem, null, '\t'), 'utf8')
}

// 旧版本（产品名 GitHub Desktop）的配置目录迁移，避免升级后需要重新登录
function migrateLegacyConfig () {
  try {
    const fileName = 'github-desktop-config.json'
    const targetDir = app.getPath('userData')
    const targetFile = path.join(targetDir, fileName)
    if (fs.existsSync(targetFile)) return
    const appData = app.getPath('appData')
    const candidates = [
      path.join(appData, 'GitHub Desktop', fileName),
      path.join(appData, 'github-desktop', fileName)
    ]
    const found = candidates.find(p => { try { return fs.existsSync(p) } catch { return false } })
    if (!found) return
    fs.mkdirSync(targetDir, { recursive: true })
    fs.copyFileSync(found, targetFile)
    console.log('[config] 已从旧目录迁移配置:', found)
  } catch (e) {
    console.warn('[config] 配置迁移失败:', e.message)
  }
}

// 产品改名迁移：把旧产品名的 userData 目录整体搬到新目录，避免升级后重新登录。
// Electron 的 userData 默认取 package.json 的 name 字段（曾为 gitnest），
// 也兼容早期以产品名命名的目录（GitNest）。
function migrateProductRename () {
  const oldNames = ['gitnest', 'GitNest']
  try {
    const appData = app.getPath('appData')
    const newDir = app.getPath('userData')
    for (const name of oldNames) {
      const oldDir = path.join(appData, name)
      if (!fs.existsSync(oldDir)) continue
      if (path.resolve(oldDir) === path.resolve(newDir)) continue
      // 新目录已存在且非空：保留更新的数据，不覆盖
      if (fs.existsSync(newDir) && fs.readdirSync(newDir).length > 0) return
      if (fs.existsSync(newDir)) fs.rmSync(newDir, { recursive: true, force: true })
      fs.renameSync(oldDir, newDir)
      console.log('[config] 已迁移产品目录:', oldDir, '->', newDir)
      return
    }
  } catch (e) {
    console.warn('[config] 产品目录迁移失败:', e.message)
  }
}
migrateProductRename()
migrateLegacyConfig()

let store
try {
  store = new Store({
    name: 'github-desktop-config',
    defaults: CONFIG_DEFAULTS
  })
  fileLog('[config] electron-store created OK, file:', store.path)
  // 自检：读回 language 看是否是 ''（可能 defaults 覆盖了文件值）
  fileLog('[config] store.get("language") right after init =', JSON.stringify(store.get('language', '<default>')))
} catch (e) {
  fileLog('[config] electron-store threw:', e.message)
  console.error('[config] 配置文件不可写，已降级为内存存储:', e.message)
  store = createMemoryStore(CONFIG_DEFAULTS)
  fileLog('[config] memory store ready, language:', JSON.stringify(store.get('language', '<default>')))
}

let mainWindow
const isDev = process.env.NODE_ENV === 'development'

// ============ 本地仓库：调用系统 git 做状态检测（仅本地，不联网） ============
function runGit (cwd, args) {
  return new Promise((resolve, reject) => {
    execFile('git', ['-C', cwd, ...args], { windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message || '').trim()))
      else resolve(stdout)
    })
  })
}

// ============ 凭据加密：Windows DPAPI / macOS Keychain / Linux libsecret ============
const TOKEN_ENC_PREFIX = 'enc:v1:'

function encryptToken (plain) {
  const value = String(plain || '')
  if (!value) return ''
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return TOKEN_ENC_PREFIX + safeStorage.encryptString(value).toString('base64')
    }
  } catch (e) {
    console.warn('[config] 系统加密不可用，降级为明文存储:', e.message)
  }
  return value
}

function decryptToken (stored) {
  const value = String(stored || '')
  if (!value || !value.startsWith(TOKEN_ENC_PREFIX)) return value
  try {
    return safeStorage.decryptString(Buffer.from(value.slice(TOKEN_ENC_PREFIX.length), 'base64'))
  } catch (e) {
    console.warn('[config] Token 解密失败，已忽略:', e.message)
    return ''
  }
}

function getToken () {
  return decryptToken(store.get('token')).trim()
}

// 旧配置（含从旧版本迁移来的）可能是明文 Token，启动时补齐加密
// 注意：safeStorage 必须在 app ready 之后调用，因此放到 whenReady 内执行
function ensureTokenEncrypted () {
  const raw = store.get('token')
  if (!raw || String(raw).startsWith(TOKEN_ENC_PREFIX)) return
  if (!safeStorage.isEncryptionAvailable()) return
  store.set('token', encryptToken(raw))
  console.log('[config] 已将明文 Token 加密存储')
}

// 为 HTTPS 远程注入 GitHub Token 鉴权；SSH 远程保持原样（走本地密钥）
function withTokenRemote (remoteUrl) {
  const token = getToken()
  if (!remoteUrl || !token) return remoteUrl || ''
  if (remoteUrl.startsWith('git@') || remoteUrl.startsWith('ssh://') || remoteUrl.includes('@')) return remoteUrl
  return remoteUrl.replace(/^https:\/\//, 'https://x-access-token:' + encodeURIComponent(token) + '@')
}

// 检查本地分支相对远程跟踪分支的 ahead / behind
async function checkAheadBehind (dir, branch) {
  try {
    await runGit(dir, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`])
  } catch {
    return { ahead: null, behind: null, tracked: false }
  }
  try {
    const out = (await runGit(dir, ['rev-list', '--left-right', '--count', `origin/${branch}...HEAD`])).trim()
    const parts = out.split(/\s+/)
    if (parts.length === 2) {
      return { behind: parseInt(parts[0], 10) || 0, ahead: parseInt(parts[1], 10) || 0, tracked: true }
    }
  } catch { /* ignore */ }
  return { ahead: 0, behind: 0, tracked: true }
}

// 推送标签：--force-with-lease 安全覆盖同名 tag（tag 是同一 commit 的别名，强推安全）
async function pushTags (dir, target) {
  // 先 fetch 远程 tag 列表，避免推一个已存在但指向不同 commit 的 tag 时 Git 报错
  try { await runGit(dir, ['fetch', target, '--tags']) } catch { /* ignore */ }
  const out = await runGit(dir, ['push', target, '--tags', '--force-with-lease'])
  return out
}

ipcMain.handle('git:status', async (_e, dir) => {
  try {
    const raw = await runGit(dir, ['status', '--porcelain=v1', '-z', '--untracked-files=all'])
    const parts = raw.split('\0')
    const files = []
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]
      if (!p || p.length < 4) continue
      const x = p[0]          // index status (暂存区)
      const y = p[1]          // worktree status (工作区)
      let filePath = p.slice(3).replace(/\\/g, '/')

      // 重命名/复制 → porcelain 格式是 "R  oldPath\0newPath\0"
      if ((x === 'R' || x === 'C') && y === ' ') {
        const nextPath = parts[i + 1]
        if (nextPath !== undefined) {
          filePath = nextPath.replace(/\\/g, '/')
          i++ // 跳过原路径
        }
      }

      // 解析状态
      const untracked = (x === '?' && y === '?')
      const staged = (x !== ' ' && x !== '?')   // 暂存区有变动
      const unstaged = (y !== ' ' && y !== '?') // 工作区有未暂存变动

      // 综合状态标签：S=staged staged, M=staged+unstaged, U=untracked, W=unstaged only
      let statusLabel
      if (untracked) statusLabel = 'U'
      else if (staged && unstaged) statusLabel = 'M'  // mixed
      else if (staged) statusLabel = 'S'  // staged only
      else statusLabel = 'W'  // worktree only

      files.push({
        path: filePath,
        indexStatus: x,
        worktreeStatus: y,
        staged,
        unstaged,
        untracked,
        status: statusLabel   // 兼容旧字段
      })
    }
    const branch = (await runGit(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim()
    let remoteUrl = ''
    try { remoteUrl = (await runGit(dir, ['remote', 'get-url', 'origin'])).trim() } catch { /* 无 origin */ }
    // ahead / behind（相对 origin/<branch>）
    let ahead = null, behind = null
    try {
      const ab = (await runGit(dir, ['rev-list', '--left-right', '--count', `origin/${branch}...HEAD`])).trim()
      const parts = ab.split(/\s+/)
      if (parts.length === 2) { behind = parseInt(parts[0]) || 0; ahead = parseInt(parts[1]) || 0 }
    } catch { /* 无远端跟踪分支 */ }
    // 本地分支列表
    let branches = []
    try {
      const br = (await runGit(dir, ['for-each-ref', '--format=%(refname:short)%09%(HEAD)%09%(upstream:short)', 'refs/heads'])).trim()
      branches = br.split(/\r?\n/).filter(Boolean).map(line => {
        const [name, head, upstream] = line.split('\t')
        return { name, current: head === '*', upstream: upstream || '' }
      })
    } catch { /* ignore */ }
    return { ok: true, files, branch, remoteUrl, ahead, behind, branches }
  } catch (e) {
    return { ok: false, message: e.message, files: [], branch: '', remoteUrl: '', ahead: null, behind: null, branches: [] }
  }
})

// 暂存一个文件：git add -- <path>
ipcMain.handle('git:add', async (_e, { dir, filePath }) => {
  try {
    await runGit(dir, ['add', '--', filePath])
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
})

// 从暂存区移除：git reset HEAD -- <path>
ipcMain.handle('git:resetPath', async (_e, { dir, filePath }) => {
  try {
    await runGit(dir, ['reset', 'HEAD', '--', filePath])
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
})

// 获取 HEAD 版本的文件内容：git show HEAD:path
ipcMain.handle('git:showHEAD', async (_e, { dir, filePath }) => {
  try {
    const raw = await runGit(dir, ['show', 'HEAD:' + filePath])
    return { ok: true, content: raw }
  } catch (e) {
    return { ok: false, message: e.message, content: '' }
  }
})

// 暂存区 diff：git diff --cached
ipcMain.handle('git:diffStaged', async (_e, { dir, filePath }) => {
  try {
    const args = ['diff', '--cached', '--no-color', '-U3', '--', filePath]
    const raw = await runGit(dir, args)
    return { ok: true, diff: raw }
  } catch (e) {
    return { ok: false, message: e.message, diff: '' }
  }
})

// 工作区 diff（已跟踪文件的未暂存改动）
ipcMain.handle('git:diffWorktree', async (_e, { dir, filePath }) => {
  try {
    const args = ['diff', '--no-color', '-U3', '--', filePath]
    const raw = await runGit(dir, args)
    return { ok: true, diff: raw }
  } catch (e) {
    return { ok: false, message: e.message, diff: '' }
  }
})

// 恢复到 HEAD：git checkout HEAD -- <path>（用于 staged 文件撤销）
ipcMain.handle('git:checkoutHEAD', async (_e, { dir, filePath }) => {
  try {
    await runGit(dir, ['checkout', 'HEAD', '--', filePath])
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
})

ipcMain.handle('git:restore', async (_e, { dir, filePath }) => {
  try {
    await runGit(dir, ['checkout', '--', filePath])
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
})

ipcMain.handle('git:diff', async (_e, { dir, filePath }) => {
  try {
    // 指定文件：git diff --no-color -- <path>
    const args = ['diff', '--no-color', '-U3', '--', filePath]
    const raw = await runGit(dir, args)
    return { ok: true, diff: raw }
  } catch (e) {
    return { ok: false, message: e.message, diff: '' }
  }
})

// 获取 untracked 文件的内容（用于 diff 展示：整个文件都是新增）
ipcMain.handle('git:readUntrackedFile', async (_e, { dir, filePath }) => {
  try {
    const fs = require('fs')
    const fullPath = require('path').join(dir, filePath)
    if (!fs.existsSync(fullPath)) return { ok: false, message: '文件不存在', content: '' }
    const buf = fs.readFileSync(fullPath)
    return { ok: true, content: buf.toString('utf-8') }
  } catch (e) {
    return { ok: false, message: e.message, content: '' }
  }
})

// 获取最近一个 commit 信息（推送面板展示 base commit）
ipcMain.handle('git:headInfo', async (_e, dir) => {
  try {
    const sha = (await runGit(dir, ['rev-parse', 'HEAD'])).trim()
    const log = await runGit(dir, ['log', '-1', '--pretty=format:%s|%an|%ad', '--date=iso'])
    const [msg, author, date] = log.split('|')
    return { ok: true, sha, message: msg, author, date }
  } catch (e) {
    return { ok: false, message: e.message }
  }
})

// 检查目录是否是 git 仓库（比 git status 更轻量）
ipcMain.handle('git:isRepo', async (_e, dir) => {
  try {
    await runGit(dir, ['rev-parse', '--is-inside-work-tree'])
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
})

// 本地分支列表
ipcMain.handle('git:branches', async (_e, dir) => {
  try {
    const br = (await runGit(dir, ['for-each-ref', '--format=%(refname:short)%09%(HEAD)%09%(upstream:short)', 'refs/heads'])).trim()
    const list = br.split(/\r?\n/).filter(Boolean).map(line => {
      const [name, head, upstream] = line.split('\t')
      return { name, current: head === '*', upstream: upstream || '' }
    })
    return { ok: true, branches: list }
  } catch (e) { return { ok: false, message: e.message, branches: [] } }
})

// 切换分支：git switch（回退 checkout）
ipcMain.handle('git:switchBranch', async (_e, { dir, name }) => {
  try {
    await runGit(dir, ['switch', name])
    return { ok: true }
  } catch (e) {
    try { await runGit(dir, ['checkout', name]); return { ok: true } }
    catch (e2) { return { ok: false, message: e2.message || e.message } }
  }
})

// 创建并切换分支：git checkout -b <name> [from]
ipcMain.handle('git:createBranch', async (_e, { dir, name, from }) => {
  try {
    const args = from ? ['checkout', '-b', name, from] : ['checkout', '-b', name]
    await runGit(dir, args)
    return { ok: true }
  } catch (e) { return { ok: false, message: e.message } }
})

// 删除分支：git branch -d/-D <name>
ipcMain.handle('git:deleteBranch', async (_e, { dir, name, force }) => {
  try {
    await runGit(dir, ['branch', force ? '-D' : '-d', name])
    return { ok: true }
  } catch (e) { return { ok: false, message: e.message } }
})

// 提交：git commit -F <临时信息文件>
ipcMain.handle('git:commit', async (_e, { dir, message }) => {
  try {
    if (!message || !message.trim()) return { ok: false, message: '提交信息不能为空' }
    const tmp = path.join(os.tmpdir(), 'ghd-commit-' + Date.now() + '.txt')
    fs.writeFileSync(tmp, message, 'utf-8')
    try {
      const out = await runGit(dir, ['commit', '-F', tmp])
      let sha = ''
      try { sha = (await runGit(dir, ['rev-parse', 'HEAD'])).trim() } catch {}
      return { ok: true, sha, output: out }
    } finally {
      try { fs.unlinkSync(tmp) } catch {}
    }
  } catch (e) {
    const msg = String(e.message || '')
    if (msg.includes('nothing to commit') || msg.includes('no changes added')) {
      return { ok: false, message: '没有可提交的改动（请先暂存文件）', nothingToCommit: true }
    }
    if (msg.includes('Aborting commit') || msg.includes('did not match')) {
      return { ok: false, message: '提交失败：' + msg }
    }
    return { ok: false, message: msg }
  }
})

// 推送：三重防护
//   ① 推送前 fetch + 预检查 ahead/behind
//   ② 遇到 non-fast-forward 自动 fetch + rebase 重试一次
//   ③ 推送 tag 走独立的 pushTags，避免和主分支同时竞争
ipcMain.handle('git:push', async (_e, { dir, branch, pushTags: withTags = false } = {}) => {
  let remoteUrl = ''
  try { remoteUrl = (await runGit(dir, ['remote', 'get-url', 'origin'])).trim() } catch {}
  const target = withTokenRemote(remoteUrl) || 'origin'
  const b = branch || (await runGit(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim()

  // ── 防护①：fetch + 预检查 ahead/behind ──
  let status = ''
  try {
    await runGit(dir, ['fetch', target])
    status = 'pre-fetch-ok'
  } catch (e) {
    // fetch 失败多半是网络问题；直接 push 也许还能行，不强退
    status = 'pre-fetch-failed'
  }
  const ab = await checkAheadBehind(dir, b)
  if (ab.tracked && ab.behind > 0 && ab.ahead === 0) {
    return {
      ok: false,
      message: `远程领先 ${ab.behind} 个提交，请先拉取后再推送（本地没有新提交）`,
      ahead: ab.ahead, behind: ab.behind
    }
  }
  if (ab.tracked && ab.behind > 0 && ab.ahead > 0) {
    return {
      ok: false,
      message: `已分叉：本地领先 ${ab.ahead}、远程领先 ${ab.behind}，请先拉取合并或 rebase`,
      ahead: ab.ahead, behind: ab.behind
    }
  }

  const refspec = `${b}:refs/heads/${b}`

  // ── 主分支 push ──
  let out, retried = false
  try {
    out = await runGit(dir, ['push', target, refspec])
  } catch (e) {
    const msg = String(e.message || '')
    // ── 防护②：遇到 non-fast-forward → 自动 rebase 重试一次 ──
    if (/non-fast-forward|rejected/i.test(msg) && !retried) {
      retried = true
      try { await runGit(dir, ['fetch', target]) } catch { /* fetch 失败没关系，rebase 会报 */ }
      try { await runGit(dir, ['pull', '--rebase', target, b]) } catch (rebaseErr) {
        // rebase 有冲突：恢复现场再返回，不自动 abort
        let rebaseMsg = String(rebaseErr.message || '')
        if (/conflict/i.test(rebaseMsg)) rebaseMsg = 'rebase 时出现冲突，请在本地解决后手动 `git rebase --continue`'
        if (/cannot rebase/i.test(rebaseMsg)) rebaseMsg = 'rebase 失败：' + rebaseMsg
        return { ok: false, message: rebaseMsg, autoFixed: false, ahead: ab.ahead, behind: ab.behind }
      }
      try {
        out = await runGit(dir, ['push', target, refspec])
      } catch (pushErr2) {
        return { ok: false, message: String(pushErr2.message || ''), autoFixed: false, ahead: ab.ahead, behind: ab.behind }
      }
    } else {
      // 非 fast-forward 之外的错误：直接返回
      let errMsg = msg
      if (/authentication failed|could not read Username/i.test(msg)) errMsg = '推送认证失败：请检查 GitHub Token 权限'
      else if (/src refspec|did not match/i.test(msg)) errMsg = '推送失败：本地分支或引用不存在'
      return { ok: false, message: errMsg, autoFixed: false }
    }
  }

  // ── 防护③：附带推送 tag ──
  let tagOut = ''
  if (withTags) {
    try {
      tagOut = await pushTags(dir, target)
    } catch (tagErr) {
      // tag push 失败不影响主分支成功，但应该把错误返回给 UI
      return {
        ok: false,
        output: out,
        message: `主分支已推送成功，但推送 tag 失败：${String(tagErr.message || '')}`
      }
    }
  }

  return { ok: true, output: (out || '') + (tagOut ? '\n' + tagOut : ''), autoFixed: retried, ahead: 0, behind: 0 }
})

// 拉取：git pull <鉴权远程> <branch>
ipcMain.handle('git:pull', async (_e, { dir, branch, rebase } = {}) => {
  try {
    let remoteUrl = ''
    try { remoteUrl = (await runGit(dir, ['remote', 'get-url', 'origin'])).trim() } catch {}
    const target = withTokenRemote(remoteUrl) || 'origin'
    const args = ['pull']
    if (rebase) args.push('--rebase')
    args.push(target)
    if (branch) args.push(branch)
    const out = await runGit(dir, args)
    return { ok: true, output: out }
  } catch (e) {
    let msg = String(e.message || '')
    if (/conflict/i.test(msg)) msg = '拉取合并时存在冲突，请在本地解决后再提交'
    return { ok: false, message: msg }
  }
})

// 待推送提交清单：origin/<branch>..HEAD；无上游分支时退回最近提交
ipcMain.handle('git:unpushed', async (_e, { dir, branch } = {}) => {
  try {
    const fmt = '%H\x1f%an\x1f%aI\x1f%s\x1e'
    let hasUpstream = false
    try {
      await runGit(dir, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`])
      hasUpstream = true
    } catch { hasUpstream = false }

    const args = ['log']
    if (hasUpstream) args.push(`origin/${branch}..HEAD`)
    args.push('-n', '50', '--format=' + fmt)

    const out = await runGit(dir, args)
    const items = out.split('\x1e').map(s => s.trim()).filter(Boolean).map(line => {
      const [sha, author, date, subject] = line.split('\x1f')
      return { sha: sha || '', author: author || '', date: date || '', subject: subject || '' }
    })
    return { ok: true, hasUpstream, items }
  } catch (e) {
    return { ok: false, message: String(e.message || ''), hasUpstream: false, items: [] }
  }
})

// 克隆远程仓库到本地（origin 地址不写入 token）
ipcMain.handle('git:clone', async (_e, { remoteUrl, targetDir } = {}) => {
  try {
    if (!remoteUrl || !targetDir) return { ok: false, message: '缺少远程地址或目标目录' }
    if (fs.existsSync(path.join(targetDir, '.git'))) {
      return { ok: false, message: '目标目录已存在 Git 仓库' }
    }
    const parent = path.dirname(targetDir)
    fs.mkdirSync(parent, { recursive: true })
    const cloneUrl = withTokenRemote(remoteUrl) || remoteUrl
    await runGit(parent, ['clone', cloneUrl, targetDir])
    // 把 origin 还原为不含 token 的地址
    try { await runGit(targetDir, ['remote', 'set-url', 'origin', remoteUrl]) } catch {}
    return { ok: true, dir: targetDir }
  } catch (e) {
    return { ok: false, message: String(e.message || '克隆失败') }
  }
})

// 把已下载解压的目录初始化为 Git 仓库并关联远程分支（不覆盖工作区文件）
ipcMain.handle('git:initRemote', async (_e, { dir, remoteUrl, branch } = {}) => {
  try {
    if (!dir || !remoteUrl) return { ok: false, message: '缺少目录或远程地址' }
    const br = branch || 'main'

    if (!fs.existsSync(path.join(dir, '.git'))) {
      await runGit(dir, ['init'])
    }

    // origin 只保存不带 token 的地址
    let existing = ''
    try { existing = (await runGit(dir, ['remote', 'get-url', 'origin'])).trim() } catch {}
    if (existing) {
      if (existing !== remoteUrl) await runGit(dir, ['remote', 'set-url', 'origin', remoteUrl])
    } else {
      await runGit(dir, ['remote', 'add', 'origin', remoteUrl])
    }

    // 用带鉴权的地址抓取，落到远程跟踪分支
    const fetchUrl = withTokenRemote(remoteUrl) || remoteUrl
    await runGit(dir, ['fetch', fetchUrl, `+${br}:refs/remotes/origin/${br}`])

    // 建立本地分支并切换 HEAD，再用混合 reset 让索引对齐（不动已解压的文件）
    try { await runGit(dir, ['update-ref', `refs/heads/${br}`, `refs/remotes/origin/${br}`]) } catch {}
    await runGit(dir, ['symbolic-ref', 'HEAD', `refs/heads/${br}`])
    await runGit(dir, ['reset', '--mixed'])
    try { await runGit(dir, ['branch', '--set-upstream-to', `origin/${br}`, br]) } catch {}

    return { ok: true, branch: br }
  } catch (e) {
    return { ok: false, message: String(e.message || 'Git 初始化失败') }
  }
})

// 抓取：git fetch <鉴权远程>
ipcMain.handle('git:fetch', async (_e, dir) => {
  try {
    let remoteUrl = ''
    try { remoteUrl = (await runGit(dir, ['remote', 'get-url', 'origin'])).trim() } catch {}
    const target = withTokenRemote(remoteUrl) || 'origin'
    const out = await runGit(dir, ['fetch', target])
    return { ok: true, output: out }
  } catch (e) { return { ok: false, message: String(e.message || '') } }
})

// 获取远程 origin URL
ipcMain.handle('git:remote', async (_e, dir) => {
  try {
    const url = (await runGit(dir, ['remote', 'get-url', 'origin'])).trim()
    return { ok: true, url }
  } catch (e) { return { ok: false, url: '', message: String(e.message || '') } }
})

// 获取最近 N 条提交（git log），返回 [{ sha, parents, author, email, date, subject, message }]
ipcMain.handle('git:log', async (_e, { dir, count = 30, ref = 'HEAD', file } = {}) => {
  try {
    // \x1f 字段分隔，\x1e 条目分隔
    const fmt = '%H\x1f%P\x1f%an\x1f%ae\x1f%aI\x1f%s\x1f%b\x1e'
    const args = ['log', ref, '-n', String(count), '--format=' + fmt]
    // 单文件历史：跟随重命名
    if (file) {
      args.push('--follow', '--', file)
    }
    const out = await runGit(dir, args)
    const items = out.split('\x1e').map(s => s.trim()).filter(Boolean).map(line => {
      const parts = line.split('\x1f')
      const [sha, parentsStr, author, email, date, subject] = parts
      // message 可能包含 \x1f 分隔符（如果正文有），合并剩余字段
      const message = parts.slice(6).join('\x1f').trim()
      const parents = (parentsStr || '').split(' ').filter(Boolean)
      return {
        sha: sha || '',
        parents,
        author: author || '',
        email: email || '',
        date: date || '',
        subject: subject || '',
        message
      }
    })
    return { ok: true, items }
  } catch (e) { return { ok: false, message: String(e.message || ''), items: [] } }
})

// ============ 多语言应用菜单 ============
function buildAppMenu () {
  const send = (action, payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('menu:action', action, payload)
    }
  }

  const template = [
    {
      label: t('menu.file'),
      submenu: [
        { label: t('menu.backToList'), accelerator: 'CmdOrCtrl+B', click: () => send('back') },
        { type: 'separator' },
        { label: t('menu.openConfigDir'), click: () => shell.openPath(app.getPath('userData')) },
        { type: 'separator' },
        { label: t('menu.quit'), role: 'quit' }
      ]
    },
    {
      label: t('menu.edit'),
      submenu: [
        { label: t('menu.undo'), role: 'undo' },
        { label: t('menu.redo'), role: 'redo' },
        { type: 'separator' },
        { label: t('menu.cut'), role: 'cut' },
        { label: t('menu.copy'), role: 'copy' },
        { label: t('menu.paste'), role: 'paste' },
        { label: t('menu.selectAll'), role: 'selectAll' }
      ]
    },
    {
      label: t('menu.view'),
      submenu: [
        { label: t('menu.reload'), role: 'reload' },
        { label: t('menu.forceReload'), role: 'forceReload' },
        { label: t('menu.devTools'), role: 'toggleDevTools' },
        { type: 'separator' },
        { label: t('menu.zoomIn'), role: 'zoomIn' },
        { label: t('menu.zoomOut'), role: 'zoomOut' },
        { label: t('menu.resetZoom'), role: 'resetZoom' },
        { type: 'separator' },
        { label: t('menu.toggleFullscreen'), role: 'togglefullscreen' }
      ]
    },
    {
      label: t('menu.theme'),
      submenu: [
        { label: t('menu.followSystem'), click: () => send('theme', 'system') },
        { label: t('menu.light'), click: () => send('theme', 'light') },
        { label: t('menu.dark'), click: () => send('theme', 'dark') },
        { type: 'separator' },
        { label: t('menu.cycleNext'), accelerator: 'CmdOrCtrl+Shift+T', click: () => send('theme', 'cycle') }
      ]
    },
    {
      label: t('menu.language'),
      submenu: [
        { label: '简体中文', type: 'radio', checked: currentLanguage === 'zh', click: () => setAppLanguage('zh') },
        { label: 'English', type: 'radio', checked: currentLanguage === 'en', click: () => setAppLanguage('en') }
      ]
    },
    {
      label: t('menu.help'),
      submenu: [
        {
          label: t('menu.userGuide'),
          accelerator: 'F1',
          click: () => openHelp()
        },
        {
          label: t('menu.authMethods'),
          click: () => openHelp('auth')
        },
        { type: 'separator' },
        {
          label: t('menu.registerOAuth'),
          click: () => shell.openExternal('https://github.com/settings/developers')
        },
        {
          label: t('menu.generatePat'),
          click: () => shell.openExternal('https://github.com/settings/tokens/new')
        },
        {
          label: t('menu.manageTokens'),
          click: () => shell.openExternal('https://github.com/settings/tokens')
        },
        { type: 'separator' },
        {
          label: t('menu.openGithub'),
          click: () => shell.openExternal('https://github.com')
        },
        { type: 'separator' },
        {
          label: t('menu.updates'),
          id: 'menu-updates-root',
          submenu: [
            {
              label: t('menu.checkUpdateNow'),
              id: 'menu-check-update',
              click: () => onUpdaterMenuClick('check')
            },
            {
              label: t('menu.releaseNotes'),
              accelerator: 'CmdOrCtrl+Shift+R',
              click: () => openReleaseNotes('')
            },
            {
              label: t('menu.downloadUpdate'),
              enabled: false,
              id: 'menu-download-update',
              click: () => onUpdaterMenuClick('download')
            },
            {
              label: t('menu.installUpdate'),
              enabled: false,
              visible: false,
              id: 'menu-install-update',
              click: () => onUpdaterMenuClick('install')
            },
            { type: 'separator' },
            {
              label: t('menu.currentVersion') + ' ' + (app.getVersion ? app.getVersion() : '1.0.2'),
              id: 'menu-version-label',
              enabled: false
            }
          ]
        },
        { type: 'separator' },
        {
          label: t('menu.about'),
          click: () => openHelp('about')
        }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  // 用缓存的更新状态恢复菜单（菜单重建后 getMenuItemById 返回的是新对象）
  updateUpdaterMenu()
}

// ============ 更新菜单状态同步 ============
// 状态缓存（buildAppMenu 重建菜单后用它恢复）
let updaterMenuState = { status: 'idle', version: null, percent: 0 }

/**
 * 根据 autoUpdater 当前状态动态启用/禁用/重写帮助菜单中的子菜单项。
 * 状态流转: idle → checking → available → downloading → downloaded → idle
 */
function updateUpdaterMenu (statePatch) {
  if (statePatch) updaterMenuState = { ...updaterMenuState, ...statePatch }

  const menu = Menu.getApplicationMenu()
  if (!menu) return

  const mCheck = menu.getMenuItemById('menu-check-update')
  const mDownload = menu.getMenuItemById('menu-download-update')
  const mInstall = menu.getMenuItemById('menu-install-update')
  const mVersion = menu.getMenuItemById('menu-version-label')

  const { status, version, percent } = updaterMenuState
  const vInfo = version ? t('menu.versionInfo', { version }) : null

  // 先把所有可选菜单项设回默认
  if (mCheck) { mCheck.enabled = true; mCheck.label = t('menu.checkUpdateNow') }
  if (mDownload) { mDownload.visible = true; mDownload.enabled = false; mDownload.label = t('menu.downloadUpdate') }
  if (mInstall) { mInstall.visible = false; mInstall.enabled = false; mInstall.label = t('menu.installUpdate') }
  if (mVersion) { mVersion.label = t('menu.currentVersion') + ' ' + (app.getVersion ? app.getVersion() : '1.0.1') }

  switch (status) {
    case 'checking':
      if (mCheck) { mCheck.enabled = false; mCheck.label = t('menu.checkingLabel') }
      break

    case 'available':
      if (mDownload) {
        mDownload.enabled = true
        mDownload.label = vInfo
          ? t('menu.downloadUpdate') + ' (' + vInfo + ')'
          : t('menu.downloadUpdate')
      }
      if (mVersion && vInfo) mVersion.label = vInfo
      break

    case 'downloading':
      if (mCheck) mCheck.enabled = false
      if (mDownload) {
        mDownload.enabled = false
        mDownload.label = t('menu.downloadingProgress', { percent: Math.round(percent || 0) })
      }
      if (mVersion && vInfo) mVersion.label = vInfo
      break

    case 'downloaded':
      if (mCheck) mCheck.enabled = false
      if (mDownload) { mDownload.visible = false }
      if (mInstall) {
        mInstall.visible = true
        mInstall.enabled = true
        mInstall.label = t('menu.updateDownloaded')
      }
      if (mVersion && vInfo) mVersion.label = vInfo
      break

    case 'error':
    case 'not-available':
    case 'idle':
    default:
      // 默认已设置好，无需额外处理
      break
  }
}

/**
 * 更新菜单项统一入口
 */
function onUpdaterMenuClick (action) {
  switch (action) {
    case 'check':
      fileLog('[updater] menu check clicked')
      checkForUpdates(true)
      break
    case 'download':
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('updater:manual-download')
      }
      updaterPhase = 'downloading'
      autoUpdater.downloadUpdate().catch(() => {})
      break
    case 'install':
      autoUpdater.quitAndInstall()
      break
  }
}

function setAppLanguage (lang) {
  updateLanguage(lang)
  buildAppMenu()
  // 通知渲染进程
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('lang:changed', lang)
  }
}

// ============ 自动更新 ============
const UPDATE_CHECK_TIMEOUT = 10000
const UPDATE_RETRY_DELAY = 1500
let updaterChecking = false
// idle | checking | downloading | done（用于过滤超时后旧更新源的迟到事件）
let updaterPhase = 'idle'

function sendUpdaterStatus (payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', payload)
  }
}

// 更新源列表：GitHub 官方源为主，可选镜像源（config.updateMirrorUrl 或环境变量 GRM_UPDATE_MIRROR，
// 逗号/换行分隔的 generic 源基础 URL，需托管 latest.yml 与安装包）
function getUpdateSources () {
  const sources = [{ provider: 'github', owner: 'uaison', repo: 'git-repo-manager', private: false }]
  try {
    const raw = [process.env.GRM_UPDATE_MIRROR || '', store.get('updateMirrorUrl') || ''].join(',')
    for (const item of raw.split(/[,\n]/).map(s => s.trim()).filter(Boolean)) {
      const url = item.replace(/\/+$/, '') + '/'
      if (sources.some(s => s.url === url)) continue
      sources.push({ provider: 'generic', url })
    }
  } catch {}
  return sources
}

function withTimeout (promise, ms, timeoutMsg) {
  let timer = null
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMsg)), ms)
  })
  // 防止超时后原 promise 迟到 reject 触发 unhandledRejection
  promise.catch(() => {})
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function checkForUpdates (manual = false) {
  if (!autoUpdater) {
    if (manual) {
      // 非生产环境或未启用 updater
      sendUpdaterStatus({
        status: 'not-available',
        manualCheck: true,
        version: app.getVersion(),
        message: currentLanguage === 'zh'
          ? '更新检查仅在打包后的正式版本中可用'
          : 'Update checking is only available in packaged releases'
      })
    }
    return
  }
  if (updaterChecking) {
    fileLog('[updater] check already in progress, ignore')
    return
  }
  updaterChecking = true
  updaterPhase = 'checking'
  autoUpdater.manualCheck = manual
  updateUpdaterMenu({ status: 'checking', percent: 0 })
  sendUpdaterStatus({ status: 'checking', manualCheck: manual })

  const sources = getUpdateSources()
  const rounds = 2 // 首轮 + 全部失败后延迟重试 1 次
  let lastError = null
  let succeeded = false
  try {
    for (let round = 0; round < rounds && !succeeded; round++) {
      if (round > 0) await new Promise(resolve => setTimeout(resolve, UPDATE_RETRY_DELAY))
      for (const src of sources) {
        const label = src.provider === 'github' ? 'github' : src.url
        try {
          autoUpdater.setFeedURL(src)
          fileLog(`[updater] checking source (round ${round + 1}):`, label)
          await withTimeout(autoUpdater.checkForUpdates(), UPDATE_CHECK_TIMEOUT, 'update check timeout')
          succeeded = true
          break
        } catch (err) {
          lastError = err
          fileLog('[updater] source failed:', label, String((err && err.message) || err))
        }
      }
    }
  } finally {
    updaterChecking = false
    updaterPhase = 'idle'
  }

  if (!succeeded) {
    const message = String((lastError && lastError.message) || lastError || 'Update check failed')
    updateUpdaterMenu({ status: 'error', percent: 0 })
    sendUpdaterStatus({ status: 'error', message, manualCheck: manual })
  }
}

// 手动下载更新
ipcMain.handle('updater:download', async () => {
  if (!autoUpdater) return { ok: false, message: 'updater not available' }
  try {
    updaterPhase = 'downloading'
    await autoUpdater.downloadUpdate()
    updaterPhase = 'done'
    return { ok: true }
  } catch (e) {
    updaterPhase = 'idle'
    return { ok: false, message: String(e.message || e) }
  }
})

// 安装更新
ipcMain.handle('updater:install', async () => {
  if (!autoUpdater) return { ok: false, message: 'updater not available' }
  try {
    autoUpdater.quitAndInstall()
    return { ok: true }
  } catch (e) {
    return { ok: false, message: String(e.message || e) }
  }
})

// 获取当前版本
ipcMain.handle('app:getVersion', async () => app.getVersion())

// 设置语言
ipcMain.handle('app:setLanguage', async (_e, lang) => {
  setAppLanguage(lang)
  return currentLanguage
})

// 获取语言
ipcMain.handle('app:getLanguage', async () => {
  fileLog('[IPC] renderer asked getLanguage, currentLanguage=', currentLanguage)
  return currentLanguage
})

// 更新后欢迎弹窗：获取上次显示过的版本号
ipcMain.handle('app:getLastSeenVersion', async () => {
  try { return store.get('lastSeenVersion', null) } catch { return null }
})

// 更新后欢迎弹窗：标记当前版本已显示
ipcMain.handle('app:setLastSeenVersion', async (_e, ver) => {
  try { store.set('lastSeenVersion', ver) } catch {}
  return true
})

// 检查更新（手动触发）
ipcMain.handle('updater:check', async () => {
  checkForUpdates(true)
  return true
})

// 暴露 electron-updater 事件到渲染进程
function setupUpdaterEvents () {
  if (!autoUpdater) return

  autoUpdater.on('checking-for-update', () => {
    // 每次检查（含多源切换）只在 checkForUpdates 入口通知一次 checking，避免状态闪烁
    fileLog('[updater] checking-for-update event')
  })

  autoUpdater.on('update-available', (info) => {
    if (!updaterChecking) return
    // 检查是否跳过此版本
    const skipVersion = store.get('skipUpdateVersion')
    if (skipVersion === info.version && !autoUpdater.manualCheck) {
      // 跳过该版本时不弹窗，但把底部栏状态从“检查中”复位
      updateUpdaterMenu({ status: 'not-available', version: null, percent: 0 })
      sendUpdaterStatus({
        status: 'not-available',
        manualCheck: false,
        version: app.getVersion()
      })
      return
    }

    updateUpdaterMenu({ status: 'available', version: info.version, percent: 0 })
    sendUpdaterStatus({
      status: 'available',
      version: info.version,
      releaseNotes: info.releaseNotes,
      manualCheck: !!autoUpdater.manualCheck
    })
  })

  autoUpdater.on('update-not-available', (info) => {
    if (!updaterChecking) return
    updateUpdaterMenu({ status: 'not-available', version: null, percent: 0 })
    // 自动检查也通知 renderer（仅用于底部栏状态展示，不弹弹窗）
    sendUpdaterStatus({
      status: 'not-available',
      manualCheck: !!autoUpdater.manualCheck,
      version: info.version
    })
  })

  autoUpdater.on('download-progress', (progress) => {
    updateUpdaterMenu({ status: 'downloading', percent: progress.percent || 0 })
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updater:progress', progress)
    }
  })

  autoUpdater.on('update-downloaded', (info) => {
    updaterPhase = 'done'
    updateUpdaterMenu({ status: 'downloaded', percent: 100 })
    sendUpdaterStatus({
      status: 'downloaded',
      version: info.version,
      manualCheck: !!autoUpdater.manualCheck
    })
  })

  autoUpdater.on('error', (err) => {
    const msg = String((err && err.message) || err)
    // 多源检查期间由 checkForUpdates 循环统一处理（可能切换备用源）
    if (updaterChecking || updaterPhase === 'checking') {
      fileLog('[updater] check attempt error:', msg)
      return
    }
    // 只转发下载阶段的错误；忽略超时源迟到的错误事件
    if (updaterPhase !== 'downloading') {
      fileLog('[updater] ignore stale error:', msg)
      return
    }
    updaterPhase = 'idle'
    updateUpdaterMenu({ status: 'error', percent: 0 })
    sendUpdaterStatus({
      status: 'error',
      message: msg,
      manualCheck: !!autoUpdater.manualCheck
    })
  })
}

// ============ 帮助窗口 ============
let helpWindow = null
function openHelp (hash = '') {
  if (helpWindow && !helpWindow.isDestroyed()) {
    helpWindow.focus()
    if (hash) helpWindow.webContents.executeJavaScript(`location.hash = '${hash}'`)
    return
  }
  helpWindow = new BrowserWindow({
    width: 980,
    height: 820,
    minWidth: 720,
    minHeight: 520,
    title: currentLanguage === 'en' ? 'Git Repo Manager User Guide' : 'Git Repo Manager 使用指南',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  })
  // 根据当前语言加载对应帮助文件
  const helpFile = (currentLanguage === 'en' && fs.existsSync(path.join(__dirname, 'help.en.html')))
    ? 'help.en.html'
    : 'help.html'
  helpWindow.loadFile(path.join(__dirname, helpFile), hash ? { hash } : undefined)
  // 帮助页内的外部链接用系统浏览器打开，不在应用内导航
  helpWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  helpWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault()
      if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    }
  })
  helpWindow.on('closed', () => { helpWindow = null })
}
ipcMain.handle('app:openHelp', (_e, hash) => { openHelp(hash || '') })

// ============ 本地更新日志窗口 ============
let releaseNotesWindow = null
function openReleaseNotes (versionHash) {
  if (releaseNotesWindow && !releaseNotesWindow.isDestroyed()) {
    releaseNotesWindow.focus()
    if (versionHash) {
      releaseNotesWindow.webContents.executeJavaScript(
        `location.hash = '${versionHash}'; setTimeout(() => { var el = document.getElementById('${versionHash}'); if (el) el.scrollIntoView({behavior:'smooth'}); }, 50);`
      ).catch(() => {})
    }
    return
  }
  releaseNotesWindow = new BrowserWindow({
    width: 900,
    height: 760,
    minWidth: 640,
    minHeight: 480,
    title: currentLanguage === 'en' ? 'Release Notes · Git Repo Manager' : '更新日志 · Git Repo Manager',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  })
  // 根据当前语言加载对应文件
  const fileName = currentLanguage === 'en' ? 'release-notes.en.html' : 'release-notes.zh.html'
  const rnPath = isDev
    ? path.join(__dirname, fileName)
    : path.join(app.getAppPath(), 'electron', fileName)
  const loadOpts = versionHash ? { hash: versionHash } : undefined
  releaseNotesWindow.loadFile(rnPath, loadOpts)
  releaseNotesWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  releaseNotesWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault()
      if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    }
  })
  releaseNotesWindow.on('closed', () => { releaseNotesWindow = null })
}
ipcMain.handle('app:openReleaseNotes', (_e, versionHash) => { openReleaseNotes(versionHash || '') })

function createWindow () {
  // ========== 启动画面（原生 Splash BrowserWindow） ==========
  const splash = new BrowserWindow({
    width: 420,
    height: 320,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    show: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  const splashPath = isDev
    ? path.join(__dirname, 'splash.html')
    : path.join(app.getAppPath(), 'electron', 'splash.html')
  splash.loadFile(splashPath)
  splash.center()

  // ========== 主窗口 ==========
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,          // 启动时不立即显示
    backgroundColor: '#f6f8fa',
    titleBarStyle: 'hiddenInset',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      devTools: true
    }
  })

  // 主窗口内容加载完成：先让 splash 至少显示 1.5s，再切换到主界面
  const splashShownAt = Date.now()
  let mainReady = false
  function maybeShowMain () {
    if (!mainReady) return
    const elapsed = Date.now() - splashShownAt
    const minSplashMs = 1500  // splash 至少显示 1.5s
    const wait = Math.max(0, minSplashMs - elapsed)
    setTimeout(() => {
      if (splash && !splash.isDestroyed()) splash.close()
      mainWindow.show()
    }, wait)
  }

  mainWindow.once('ready-to-show', () => {
    mainReady = true
    maybeShowMain()
  })

  // 如果 mainWindow 加载异常也显示主窗口
  mainWindow.webContents.on('did-finish-load', () => {
    mainReady = true
    maybeShowMain()
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    // 用 app.getAppPath() 定位，比 __dirname + .. 更可靠
    mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'))
  }

  // 打包后也支持 Ctrl+Shift+I / F12 打开 DevTools
  mainWindow.webContents.on('did-finish-load', () => {
    fileLog('[main] did-finish-load fired')
    try {
      mainWindow.webContents.on('before-input-event', (event, input) => {
        const { control, shift, key, type } = input
        if (type !== 'keyDown') return
        if (control && shift && (key === 'I' || key === 'i')) {
          fileLog('[DevTools] Ctrl+Shift+I detected, toggling')
          mainWindow.webContents.toggleDevTools()
          event.preventDefault()
        } else if (key === 'F12') {
          fileLog('[DevTools] F12 detected, toggling')
          mainWindow.webContents.toggleDevTools()
          event.preventDefault()
        }
      })
      fileLog('[DevTools] before-input-event registered')
    } catch (e) {
      fileLog('[DevTools] before-input-event registration failed:', e.message)
    }
  })

  // 诊断：渲染进程加载错误
  mainWindow.webContents.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL) => {
    console.error(`[Electron] did-fail-load code=${errorCode} desc=${errorDescription} url=${validatedURL}`)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.executeJavaScript(
        `document.body.innerHTML = '<pre style="padding:20px;color:#cf222e">Electron 加载失败:\\n${errorDescription}\\nURL: ${validatedURL}</pre>'`
      ).catch(() => {})
    }
  })
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error(`[Electron] render-process-gone reason=${details.reason} exitCode=${details.exitCode}`)
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

app.whenReady().then(() => {
  // Windows 任务栏使用独立 AppUserModelId，避免被归并到 Electron 默认图标
  if (process.platform === 'win32') app.setAppUserModelId(isDev ? 'io.gitrepo.app.dev' : 'io.gitrepo.app')
  initLanguage()
  ensureTokenEncrypted()
  buildAppMenu()
  createWindow()
  setupUpdaterEvents()

  // 启动后 5 秒自动检查更新（仅打包版本）
  if (autoUpdater && !isDev) {
    setTimeout(() => checkForUpdates(false), 5000)
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

// ============================================================
// GitHub API 请求（通过 Node https 模块，避免 git 协议依赖）
// ============================================================

function apiRequest (token, method, urlPath, body, accept, withHeaders) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.github.com',
      port: 443,
      path: urlPath,
      method: method,
      headers: {
        'User-Agent': 'GitHub-Desktop-Electron',
        'Accept': accept || 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    }
    if (token) options.headers['Authorization'] = `Bearer ${token}`
    if (body) {
      options.headers['Content-Type'] = 'application/json'
      options.headers['Content-Length'] = Buffer.byteLength(typeof body === 'string' ? body : JSON.stringify(body))
    }

    const req = https.request(options, (res) => {
      // 按 Buffer 累积后再统一解码：逐块 toString 会把跨块的多字节 UTF-8 字符（中文/emoji）拆坏成乱码
      const chunks = []
      res.on('data', (chunk) => { chunks.push(chunk) })
      res.on('end', () => {
        const data = Buffer.concat(chunks).toString('utf8')
        const contentType = res.headers['content-type'] || ''
        let parsed
        try {
          parsed = contentType.includes('application/json') ? JSON.parse(data) : data
        } catch (e) {
          parsed = data
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          // 需要分页信息（Link 头）时返回 { data, headers }，默认仍只返回响应体
          resolve(withHeaders ? { data: parsed, headers: res.headers } : parsed)
        } else {
          // 关键：必须 reject 一个真正的 Error 实例，Electron IPC 才能正确序列化错误信息。
          // 普通对象会被序列化成 [object Object]，用户看不到具体报错。
          const errMsg = parsed?.message || (typeof parsed === 'string' ? parsed : JSON.stringify(parsed))
          const err = new Error(`GitHub API ${res.statusCode} ${method} ${urlPath}\n${errMsg}`)
          err.status = res.statusCode
          err.path = urlPath
          err.response = parsed
          // 中文友好提示
          if (res.statusCode === 401) {
            err.friendlyMessage = '身份验证失败 (401)。请检查 Token 是否过期或已失效，需要重新登录。'
          } else if (res.statusCode === 403) {
            const remaining = res.headers['x-ratelimit-remaining']
            if (remaining === '0') {
              const reset = new Date(Number(res.headers['x-ratelimit-reset']) * 1000)
              err.friendlyMessage = `API 限流 (403)。配额将在 ${reset.toLocaleTimeString()} 重置。`
            } else {
              err.friendlyMessage = '权限不足 (403)。请检查 Token 的权限范围是否包含该仓库。'
            }
          } else if (res.statusCode === 404) {
            err.friendlyMessage = '资源不存在 (404)。可能是私有仓库未授权，或路径错误。'
          } else if (res.statusCode === 422) {
            err.friendlyMessage = `请求参数错误 (422): ${errMsg}`
          }
          reject(err)
        }
      })
    })
    req.on('error', (e) => {
      // 网络层错误：DNS、连接拒绝、超时等
      const err = new Error(`网络错误: ${e.code || e.message}\n${e.message}`)
      err.code = e.code
      err.friendlyMessage = `网络连接失败 (${e.code || 'UNKNOWN'})。请检查是否能访问 api.github.com。`
      reject(err)
    })
    req.setTimeout(30000, () => {
      req.destroy()
      const err = new Error('请求超时 (30s)')
      err.code = 'ETIMEDOUT'
      err.friendlyMessage = '请求超时。请检查网络连接或代理设置。'
      reject(err)
    })
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body))
    req.end()
  })
}

// 下载二进制文件（用于拉取仓库 zip）
function downloadBinary (token, fullUrl) {
  return new Promise((resolve, reject) => {
    const url = new URL(fullUrl)
    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method: 'GET',
      headers: {
        'User-Agent': 'GitHub-Desktop-Electron',
        'Accept': 'application/vnd.github+json'
      }
    }
    if (token && url.hostname === 'codeload.github.com') {
      options.headers['Authorization'] = `Bearer ${token}`
    } else if (token) {
      options.headers['Authorization'] = `Bearer ${token}`
    }

    const req = https.request(options, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        // 跟随重定向
        downloadBinary(token, res.headers.location).then(resolve).catch(reject)
        return
      }
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => resolve(Buffer.concat(chunks)))
      } else {
        let msg = ''
        res.on('data', (c) => msg += c)
        res.on('end', () => reject({ status: res.statusCode, message: msg }))
      }
    })
    req.on('error', reject)
    req.end()
  })
}

// 下载任意 URL 的二进制内容；跨域重定向时去掉 Authorization，
// 避免把 GitHub 凭据发给对象存储导致签名校验失败。
function fetchBinary (fullUrl, headers = {}, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) { reject(new Error('重定向次数过多')); return }
    const url = new URL(fullUrl)
    const req = https.request({
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: 'GET',
      headers: { 'User-Agent': 'GitHub-Desktop-Electron', ...headers }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        const next = new URL(res.headers.location, url).toString()
        const nextHeaders = { ...headers }
        if (new URL(next).hostname !== url.hostname) delete nextHeaders.Authorization
        fetchBinary(next, nextHeaders, redirects + 1).then(resolve).catch(reject)
        return
      }
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => resolve(Buffer.concat(chunks)))
      } else {
        let msg = ''
        res.on('data', (chunk) => { msg += chunk })
        res.on('end', () => reject(new Error(`HTTP ${res.statusCode} ${msg.slice(0, 200)}`)))
      }
    })
    req.on('error', reject)
    req.end()
  })
}

// ============================================================
// IPC: 配置管理
// ============================================================

ipcMain.handle('config:get', () => ({ ...store.store, token: getToken() }))

ipcMain.handle('config:set', (_e, key, value) => {
  store.set(key, key === 'token' ? encryptToken(value) : value)
  return { ...store.store, token: getToken() }
})

ipcMain.handle('config:delete', (_e, key) => {
  store.delete(key)
  return store.store
})

// ============================================================
// IPC: GitHub API 统一入口
// ============================================================

ipcMain.handle('api:request', async (_e, { token, method, path, body, accept, withHeaders }) => {
  // renderer 侧很多调用（比如 RepoDetailView）传了空 token，这里兜底从 store 拿
  const actualToken = token || getToken() || ''
  try {
    return await apiRequest(actualToken, method, path, body, accept, withHeaders)
  } catch (err) {
    // 把结构化错误压平成单个 Error.message 字符串，
    // Electron IPC 才能正确序列化传给渲染进程。
    const parts = []
    if (err.friendlyMessage) parts.push(err.friendlyMessage)
    if (err.message) parts.push(err.message)
    if (err.status) parts.push(`HTTP ${err.status}`)
    if (err.path) parts.push(`Path: ${err.path}`)
    const wrapped = new Error(parts.filter(Boolean).join('\n\n') || 'Unknown error')
    wrapped.status = err.status
    throw wrapped
  }
})

// ============================================================
// IPC: 通用 HTTPS 请求（支持任意 host，用于 OAuth Device Flow）
// ============================================================

ipcMain.handle('https:request', async (_e, { host, method, path, body, headers }) => {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: host,
      port: 443,
      path: path,
      method: method || 'GET',
      headers: {
        'User-Agent': 'GitHub-Desktop-Electron',
        'Accept': 'application/json',
        ...(headers || {})
      }
    }
    if (body) {
      if (typeof body === 'object') {
        options.headers['Content-Type'] = 'application/x-www-form-urlencoded'
        const params = new URLSearchParams(body).toString()
        options.headers['Content-Length'] = Buffer.byteLength(params)
        body = params
      } else {
        options.headers['Content-Length'] = Buffer.byteLength(body)
      }
    }
    const req = https.request(options, (res) => {
      const chunks = []
      res.on('data', (chunk) => { chunks.push(chunk) })
      res.on('end', () => {
        const data = Buffer.concat(chunks).toString('utf8')
        let parsed
        try { parsed = JSON.parse(data) } catch { parsed = data }
        resolve({ status: res.statusCode, data: parsed })
      })
    })
    req.on('error', reject)
    if (body) req.write(body)
    req.end()
  })
})

// ============================================================
// IPC: 仓库操作（拉取 / 提交推送）
// ============================================================

// 选择本地目录
ipcMain.handle('dialog:selectDir', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory']
  })
  return result.canceled ? null : result.filePaths[0]
})

// 选择保存文件路径
ipcMain.handle('dialog:saveFile', async (_e, defaultPath) => {
  const result = await dialog.showSaveDialog(mainWindow, { defaultPath })
  return result.canceled ? null : result.filePath
})

// 下载发布附件：先让用户选择保存位置，再拉取二进制写入
ipcMain.handle('release:downloadAsset', async (_e, { token, asset } = {}) => {
  if (!asset || (!asset.url && !asset.browser_download_url)) {
    return { success: false, message: '缺少附件信息' }
  }
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: asset.name || 'download'
  })
  if (result.canceled || !result.filePath) return { success: false, canceled: true }
  try {
    const headers = { Accept: 'application/octet-stream' }
    const realToken = token || getToken() || ''
    if (realToken) headers.Authorization = `Bearer ${realToken}`
    // asset.url 是 api.github.com 的资产端点，需要 Accept: application/octet-stream
    const buffer = await fetchBinary(asset.url || asset.browser_download_url, headers)
    fs.writeFileSync(result.filePath, buffer)
    return { success: true, filePath: result.filePath }
  } catch (err) {
    return { success: false, message: err.message || JSON.stringify(err) }
  }
})

// 选择待上传的发布附件（支持多选）
ipcMain.handle('dialog:selectFiles', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections']
  })
  if (result.canceled) return []
  return result.filePaths.map((p) => {
    let size = 0
    try { size = fs.statSync(p).size } catch { /* 文件不可读时置 0 */ }
    return { path: p, name: path.basename(p), size }
  })
})

// 单个附件流式上传到 uploads.github.com（带进度回调）
function uploadReleaseAssetStream (token, uploadUrl, filePath, onProgress) {
  return new Promise((resolve, reject) => {
    let size = 0
    try {
      size = fs.statSync(filePath).size
    } catch {
      reject(new Error(`文件不存在或不可读: ${filePath}`))
      return
    }
    const target = new URL(`${uploadUrl}?name=${encodeURIComponent(path.basename(filePath))}`)
    const req = https.request({
      method: 'PUT',
      hostname: target.hostname,
      path: target.pathname + target.search,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/octet-stream',
        'Content-Length': size,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'GitHub-Desktop-Electron'
      },
      timeout: 600000
    }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try { resolve(JSON.parse(text)) } catch { resolve({}) }
          return
        }
        let msg = text
        try { msg = JSON.parse(text).message || text } catch { /* 非 JSON 响应保留原文 */ }
        reject(new Error(`HTTP ${res.statusCode} ${String(msg).slice(0, 200)}`))
      })
    })
    req.on('error', reject)
    req.on('timeout', () => { req.destroy(new Error('上传超时（10 分钟无响应）')) })

    const stream = fs.createReadStream(filePath)
    let sent = 0
    let lastTick = 0
    stream.on('data', (chunk) => {
      sent += chunk.length
      const now = Date.now()
      // 节流：最多每 500ms 上报一次，避免 IPC 洪泛
      if (onProgress && (now - lastTick > 500 || sent === size)) {
        lastTick = now
        onProgress(sent, size)
      }
    })
    stream.on('error', reject)
    stream.pipe(req)
  })
}

// 上传发布附件（串行 + 失败重试 3 次 + 实时进度）
ipcMain.handle('release:uploadAssets', async (event, { owner, repo, releaseId, files, jobId } = {}) => {
  const token = getToken() || ''
  if (!token) return { success: false, message: '未登录', uploaded: 0, failed: [] }
  const list = (files || []).filter(f => f && f.path)
  if (!list.length) return { success: true, uploaded: 0, failed: [] }

  const send = (payload) => {
    if (!event.sender.isDestroyed()) event.sender.send('release:uploadProgress', { jobId, ...payload })
  }

  let uploadUrl = ''
  try {
    const release = await apiRequest(token, 'GET', `/repos/${owner}/${repo}/releases/${releaseId}`)
    uploadUrl = String(release.upload_url || '').replace('{?name,label}', '')
    if (!uploadUrl) throw new Error('该 Release 未返回上传地址')
  } catch (err) {
    return { success: false, message: err.message || String(err), uploaded: 0, failed: list.map(f => f.name) }
  }

  let uploaded = 0
  const failed = []
  for (let i = 0; i < list.length; i++) {
    const file = list[i]
    const name = file.name || path.basename(file.path)
    const meta = { fileName: name, index: i + 1, total: list.length }
    let lastErr = null
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        send({ ...meta, status: 'uploading', attempt, sent: 0, size: file.size || 0, percent: 0 })
        await uploadReleaseAssetStream(token, uploadUrl, file.path, (sent, size) => {
          send({ ...meta, status: 'uploading', attempt, sent, size, percent: size ? Math.round(sent / size * 100) : 0 })
        })
        lastErr = null
        break
      } catch (err) {
        lastErr = err
        if (attempt < 3) await new Promise(r => setTimeout(r, attempt * 5000))
      }
    }
    if (lastErr) {
      failed.push(name)
      send({ ...meta, status: 'error', message: lastErr.message })
    } else {
      uploaded++
      send({ ...meta, status: 'done', percent: 100 })
    }
  }
  return { success: failed.length === 0, uploaded, failed }
})

// 拉取仓库：下载 zip 并解压到本地目录
ipcMain.handle('repo:pull', async (_e, { token, owner, repo, branch, targetDir }) => {
  try {
    const zipUrl = `https://codeload.github.com/${owner}/${repo}/zip/refs/heads/${branch}`
    const buffer = await downloadBinary(token, zipUrl)

    // 确保目标目录存在
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true })
    }

    // 解压
    const zip = new AdmZip(buffer)
    zip.extractAllTo(targetDir, true)

    // codeload 下载的 zip 解压后会带一个 "{repo}-{branch}" 的顶层目录，扁平化处理
    const entries = zip.getEntries()
    let topDirName = null
    for (const entry of entries) {
      if (entry.entryName && entry.entryName.includes('/')) {
        topDirName = entry.entryName.split('/')[0]
        break
      }
    }
    if (topDirName) {
      const topDir = path.join(targetDir, topDirName)
      if (fs.existsSync(topDir)) {
        const items = fs.readdirSync(topDir)
        for (const item of items) {
          fs.renameSync(path.join(topDir, item), path.join(targetDir, item))
        }
        fs.rmSync(topDir, { recursive: true, force: true })
      }
    }

    return { success: true, targetDir }
  } catch (err) {
    return { success: false, message: err.message || JSON.stringify(err) }
  }
})

// 读取本地文件内容（二进制 → base64）
ipcMain.handle('fs:readFileBase64', async (_e, filePath) => {
  if (!fs.existsSync(filePath)) return null
  return fs.readFileSync(filePath).toString('base64')
})

ipcMain.handle('fs:readFileText', async (_e, filePath) => {
  if (!fs.existsSync(filePath)) return null
  const buf = fs.readFileSync(filePath)
  // 尝试 UTF-8，失败用 latin1
  try {
    return buf.toString('utf-8')
  } catch {
    return buf.toString('latin1')
  }
})

// 列出本地目录文件
ipcMain.handle('fs:listDir', async (_e, dirPath, recursive = false) => {
  if (!fs.existsSync(dirPath)) return []

  function walk (currentDir, prefix = '') {
    const results = []
    const entries = fs.readdirSync(currentDir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.git') || entry.name === 'node_modules') continue
      const fullPath = path.join(currentDir, entry.name)
      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name
      results.push({
        name: entry.name,
        path: relPath,
        isDir: entry.isDirectory(),
        size: entry.isFile() ? fs.statSync(fullPath).size : 0
      })
      if (recursive && entry.isDirectory()) {
        results.push(...walk(fullPath, relPath))
      }
    }
    return results
  }

  return walk(dirPath)
})

// 确保目录存在
ipcMain.handle('fs:ensureDir', async (_e, dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true })
  }
  return true
})

// 写入本地文件
ipcMain.handle('fs:writeFile', async (_e, filePath, content, encoding = 'utf-8') => {
  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(filePath, content, encoding)
  return true
})

// 删除本地文件
ipcMain.handle('fs:deleteFile', async (_e, filePath) => {
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { recursive: true, force: true })
  }
  return true
})

// 打开外部链接
ipcMain.handle('shell:openExternal', (_e, url) => shell.openExternal(url))

// 打开本地文件夹
ipcMain.handle('shell:openPath', (_e, target) => shell.openPath(target))

// ============================================================
// IPC: OAuth Web 授权临时回调服务器（localhost:8765）
// ============================================================

let _oauthServer = null

ipcMain.handle('oauth:startCallbackServer', async () => {
  // 清理旧 server
  if (_oauthServer) { try { _oauthServer.close() } catch {} _oauthServer = null }

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1')
      const code = url.searchParams.get('code')
      const state = url.searchParams.get('state')

      // 给浏览器友好的反馈页面
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!DOCTYPE html><html><body style="font-family:system-ui;padding:40px;text-align:center;background:#f6f8fa">
        <h2>✅ Git Repo Manager 授权成功</h2>
        <p>请返回应用窗口，登录会自动继续...</p>
        <script>window.close()</script></body></html>`)

      if (code) {
        store.set('_oauthCode', code)
        store.set('_oauthState', state || '')
        // 通知 renderer（通过 mainWindow.webContents 的方式）
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('oauth:callback-received', { code, state })
        }
      }

      // 收到一次回调就可以关
      setTimeout(() => {
        try { server.close() } catch {}
        _oauthServer = null
      }, 300)
    })

    server.listen(8765, '127.0.0.1', () => {
      _oauthServer = server
      resolve({ success: true, url: 'http://127.0.0.1:8765/callback' })
    })

    server.on('error', (err) => {
      reject({ success: false, message: err.message })
    })
  })
})

ipcMain.handle('oauth:stopCallbackServer', async () => {
  if (_oauthServer) {
    try { _oauthServer.close() } catch {}
    _oauthServer = null
  }
  return true
})
