<template>
  <div :key="locale" class="repo-list">
    <header class="top-bar">
      <div class="brand">
        <img src="../assets/logo.png" alt="logo" class="brand-img" />
        <span class="title">{{ t('repoList.brandTitle') }}</span>
      </div>
      <div class="user-info">
        <span class="username">@{{ username }}</span>
        <button class="btn-logout" @click="logout">{{ t('common.logout') }}</button>
        <div class="header-tools">
          <button class="theme-toggle" :title="themeTitle" @click="onToggleTheme">
            <span>{{ themeIcon }}</span>
          </button>
          <div class="lang-switch">
            <button class="lang-btn" @click="langOpen = !langOpen" :title="t('common.language')">
              🌐
            </button>
            <div v-if="langOpen" class="lang-menu">
              <div :class="['lang-item', { active: locale === 'zh' }]" @click="setLanguage('zh')">{{ t('common.languageZh') }}</div>
              <div :class="['lang-item', { active: locale === 'en' }]" @click="setLanguage('en')">{{ t('common.languageEn') }}</div>
            </div>
          </div>
        </div>
      </div>
    </header>

    <div class="tabs">
      <button :class="['tab', activeTab === 'mine' ? 'active' : '']" @click="switchTab('mine')">{{ t('repoList.remoteRepos') }}<span v-if="tabCounts.mine !== null" class="tab-count">{{ tabCounts.mine }}</span></button>
      <button :class="['tab', activeTab === 'local' ? 'active' : '']" @click="switchTab('local')">{{ t('repoList.localRepos') }}<span v-if="tabCounts.local !== null" class="tab-count">{{ tabCounts.local }}</span></button>
      <button :class="['tab', activeTab === 'starred' ? 'active' : '']" @click="switchTab('starred')">{{ t('repoList.starredRepos') }}<span v-if="tabCounts.starred !== null" class="tab-count">{{ tabCounts.starred }}</span></button>
      <button :class="['tab', activeTab === 'popular' ? 'active' : '']" @click="switchTab('popular')">{{ t('repoList.popularRepos') }}<span v-if="tabCounts.popular !== null" class="tab-count">{{ tabCounts.popular }}</span></button>
      <div class="spacer"></div>
      <button
        class="btn-search btn-refresh"
        :disabled="loading"
        :title="activeTab === 'local' ? t('repoList.refreshTipLocal') : t('repoList.refreshTipRemote')"
        @click="refreshList"
      >{{ loading ? t('repoList.refreshing') : t('repoList.refresh') }}</button>
      <button class="btn-search" @click="openSearch">{{ t('repoList.search') }}</button>
    </div>

    <div v-if="searchKeyword" class="search-result-bar">
      <span>{{ searchMode === 'github'
        ? t('repoList.searchGithubResult', { kw: searchKeyword, count: searchTotal })
        : t('repoList.searchResult', { kw: searchKeyword, count: repos.length }) }}</span>
      <button class="btn-clear-search" @click="clearSearch">{{ t('repoList.backToList') }}</button>
    </div>

    <div class="content">
      <div v-if="loading" class="loading">{{ t('common.loading') }}</div>
      <div v-else-if="error" class="error">{{ error }}</div>
      <div v-else-if="repos.length === 0" class="empty">{{ t('repoList.noData') }}</div>
      <div v-else class="repo-grid">
        <div
          v-for="repo in repos"
          :key="repo.id"
          class="repo-card"
          @click="$emit('open-repo', repo)"
        >
          <!-- 本地仓库移除入口（GitHub 全站搜索结果里不显示） -->
          <button
            v-if="repo._isLocal || (activeTab === 'local' && searchMode !== 'github')"
            class="btn-delete"
            :title="t('repoList.removeTip')"
            @click.stop="removeLocal(repo)"
          >{{ t('repoList.remove') }}</button>
          <div class="repo-header">
            <span class="owner">{{ repo.owner?.login || repo.full_name?.split('/')[0] }}</span>
            <span class="sep">/</span>
            <span class="repo-name">{{ repo.name }}</span>
            <span
              v-if="repo.private === true || repo.private === false"
              class="vis-badge"
              :class="repo.private ? 'is-private' : 'is-public'"
            >{{ repo.private ? t('common.privacy') : t('common.public') }}</span>
          </div>
          <div class="repo-desc">{{ (repo._isLocal && !repo._descEnriched) ? '' : (repo.description || t('repoList.noDesc')) }}</div>
          <div class="repo-meta">
            <!-- 本地仓库：展示文件数 / 目录数 / 待提交改动 -->
            <template v-if="repo._isLocal">
              <span class="meta">📄 {{ localStats[repo.id] ? localStats[repo.id].files : '…' }} {{ t('repoList.files') }}</span>
              <span class="meta">📁 {{ localStats[repo.id] ? localStats[repo.id].dirs : '…' }} {{ t('repoList.dirs') }}</span>
              <span
                v-if="localStats[repo.id] && localStats[repo.id].pending"
                class="pending-badge"
              >{{ t('repoList.pendingCommit', { count: localStats[repo.id].pending }) }}</span>
            </template>
            <template v-else>
              <span v-if="repo.language" class="lang">
                <span class="lang-dot" :style="{ background: langColor(repo.language) }"></span>
                {{ repo.language }}
              </span>
              <span class="meta">⭐ {{ formatCount(repo.stargazers_count) }}</span>
              <span class="meta">🍴 {{ formatCount(repo.forks_count) }}</span>
              <span v-if="repo.pushed_at || repo.updated_at" class="meta">{{ t('repoList.updatedAt', { time: formatDate(repo.pushed_at || repo.updated_at) }) }}</span>
            </template>
          </div>
          <div v-if="repo._localPath" class="local-badge" :title="repo._localPath">📁 {{ t('repoList.localRepoBadge') }}</div>
        </div>
      </div>
    </div>

    <div class="bottom-bar">
      <span class="copyright">{{ t('repoList.footerCopyright') }}</span>
      <span v-if="appVersion" class="version-tag">{{ t('repoList.footerDesktop', { version: appVersion }) }}</span>
      <span v-if="updateStatus" class="update-status" :class="'is-' + updateStatus.state">{{ updateStatus.text }}</span>
      <span class="bar-divider">|</span>
      <span v-if="displayTotal">{{ t('repoList.totalRepos', { count: displayTotal }) }}</span>
      <span v-if="lastRefresh && !searchKeyword" class="refresh-at">{{ t('repoList.updatedAt', { time: formatClock(lastRefresh) }) }}</span>
      <div v-if="pageCount > 1 && searchMode !== 'list'" class="pager">
        <button class="pager-btn" :disabled="page <= 1 || loading" @click="goPage(page - 1)">{{ t('repoList.prevPage') }}</button>
        <span class="pager-info">{{ page }} / {{ pageCount }}</span>
        <button class="pager-btn" :disabled="page >= pageCount || loading" @click="goPage(page + 1)">{{ t('repoList.nextPage') }}</button>
      </div>
      <span class="spacer"></span>
      <button v-if="activeTab !== 'local'" class="btn-import" @click="openCreate">{{ t('repoList.createRepo') }}</button>
      <button class="btn-import" @click="openManage">{{ t('repoList.manage') }}</button>
      <button v-if="activeTab === 'local'" class="btn-import" @click="importLocal">{{ t('repoList.importLocal') }}</button>
    </div>

    <!-- 搜索仓库 -->
    <div v-if="showSearch" class="modal-mask" @click.self="showSearch = false">
      <div class="modal search-modal">
        <h3>{{ t('repoList.searchModalTitle', { tab: activeTabLabel }) }}</h3>
        <p class="modal-desc">{{ searchScope === 'github' ? t('repoList.searchModalDescGithub') : t('repoList.searchModalDesc', { tab: activeTabLabel }) }}</p>
        <div class="search-scope">
          <button
            type="button"
            :class="['scope-item', { active: searchScope === 'list' }]"
            @click="searchScope = 'list'"
          >{{ t('repoList.searchScopeList') }}</button>
          <button
            type="button"
            :class="['scope-item', { active: searchScope === 'github' }]"
            @click="searchScope = 'github'"
          >{{ t('repoList.searchScopeGithub') }}</button>
        </div>
        <input
          ref="searchInput"
          v-model="searchQ"
          :placeholder="t('repoList.searchPlaceholder')"
          @keyup.enter="doSearch"
        />
        <div class="modal-actions">
          <button class="btn-secondary" @click="showSearch = false">{{ t('common.cancel') }}</button>
          <button class="btn-primary" :disabled="!searchQ.trim()" @click="doSearch">{{ t('repoList.search') }}</button>
        </div>
      </div>
    </div>

    <!-- 新建仓库 -->
    <div v-if="showCreate" class="modal-mask" @click.self="showCreate = false">
      <div class="modal">
        <h3>{{ t('repoList.createModalTitle') }}</h3>
        <p class="modal-desc">{{ t('repoList.createModalDesc') }}</p>
        <label>{{ t('repoList.repoName') }}</label>
        <input v-model="createForm.name" :placeholder="t('repoList.repoNamePlaceholder')" />
        <label>{{ t('repoList.descOptional') }}</label>
        <input v-model="createForm.description" :placeholder="t('repoList.descPlaceholder')" />
        <label class="check-row">
          <input v-model="createForm.isPrivate" type="checkbox" />
          <span>{{ t('repoList.privateRepo') }}</span>
        </label>
        <label class="check-row">
          <input v-model="createForm.autoInit" type="checkbox" />
          <span>{{ t('repoList.initReadme') }}</span>
        </label>
        <label>{{ t('repoList.gitignoreTemplate') }}</label>
        <select v-model="createForm.gitignore">
          <option value="">{{ t('repoList.noGitignore') }}</option>
          <option value="Node">Node.js</option>
          <option value="Python">Python</option>
          <option value="Java">Java</option>
          <option value="Go">Go</option>
          <option value="Rust">Rust</option>
          <option value="C++">C++</option>
          <option value="VisualStudio">Visual Studio</option>
          <option value="macOS">macOS</option>
          <option value="Linux">Linux</option>
          <option value="Windows">Windows</option>
        </select>
        <label>{{ t('repoList.openSourceLicense') }}</label>
        <select v-model="createForm.license">
          <option value="">{{ t('repoList.noLicense') }}</option>
          <option value="mit">MIT</option>
          <option value="apache-2.0">Apache License 2.0</option>
          <option value="gpl-3.0">GNU GPL v3.0</option>
          <option value="bsd-3-clause">BSD 3-Clause</option>
          <option value="mpl-2.0">Mozilla Public License 2.0</option>
          <option value="unlicense">{{ t('repoList.publicDomain') }}</option>
        </select>
        <label class="check-row">
          <input v-model="createForm.cloneLocal" type="checkbox" />
          <span>{{ t('repoList.cloneToLocal') }}</span>
        </label>
        <div v-if="createForm.cloneLocal" class="dir-row">
          <input :value="createForm.dir || t('repoList.pleaseSelectDir')" readonly />
          <button class="btn-browse" @click="chooseCreateDir">{{ t('repoList.browse') }}</button>
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" @click="showCreate = false">{{ t('common.cancel') }}</button>
          <button
            class="btn-primary"
            :disabled="creating || !createForm.name.trim() || (createForm.cloneLocal && !createForm.dir)"
            @click="submitCreate"
          >{{ creating ? t('repoList.creating') : t('common.create') }}</button>
        </div>
      </div>
    </div>

    <!-- 管理仓库 -->
    <div v-if="showManage" class="modal-mask" @click.self="showManage = false">
      <div class="modal manage-modal">
        <h3>{{ t('repoList.manageModalTitle') }}</h3>
        <p class="modal-desc">{{ t('repoList.manageModalDesc', { count: repos.length }) }}</p>
        <div class="manage-list">
          <div v-if="!repos.length" class="manage-empty">{{ t('repoList.noRepos') }}</div>
          <div v-for="r in repos" :key="r.id || r.full_name" class="manage-row">
            <div class="manage-name">
              <b>{{ r.name }}</b>
              <span class="manage-sub">{{ r._isLocal ? (r._localPath || t('repoList.localPlaceholder')) : r.full_name }}</span>
            </div>
            <div class="manage-actions">
              <button v-if="r._isLocal && r._localPath" class="mini-btn" @click="openLocalDir(r)">{{ t('repoList.openDir') }}</button>
              <button v-if="r.owner?.login && !r._isLocal" class="mini-btn" @click="openOnGithub(r)">GitHub</button>
              <button v-if="r._isLocal" class="mini-btn danger" @click="removeLocal(r)">{{ t('repoList.deleteLocal') }}</button>
              <button v-else class="mini-btn danger" @click="deleteRemoteRepo(r)">{{ t('repoList.deleteRemote') }}</button>
            </div>
          </div>
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" @click="showManage = false">{{ t('common.close') }}</button>
        </div>
      </div>
    </div>
    <!-- 删除远程仓库二次确认 -->
    <div v-if="showDelete" class="modal-mask" @click.self="showDelete = false">
      <div class="modal">
        <h3>{{ t('repoList.deleteModalTitle') }}</h3>
        <p class="modal-desc" v-html="t('repoList.deleteModalDesc', { name: deleteTarget?.full_name, repoName: deleteTarget?.name })"></p>
        <input v-model="deleteInput" :placeholder="deleteTarget?.name" />
        <div class="modal-actions">
          <button class="btn-secondary" @click="showDelete = false">{{ t('common.cancel') }}</button>
          <button
            class="btn-danger"
            :disabled="deleting || deleteInput.trim() !== deleteTarget?.name"
            @click="confirmDeleteRemote"
          >{{ deleting ? t('repoList.deleting') : t('repoList.confirmDelete') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
// 模块级缓存：组件卸载（进入仓库详情）后重新挂载时仍可复用，避免来回切换重复请求
const repoListCache = { mine: null, starred: null, local: null, popular: null, tab: 'mine', lastRefresh: 0 }
</script>

<script setup>
import { ref, reactive, onMounted, onBeforeUnmount, computed, watch, nextTick } from 'vue'
import i18n from '../i18n/index.js'
import { themeMode, cycleThemeMode } from '../theme.js'
import { getUserReposPage, getStarredReposPage, getUserRepoTotal, getStarredRepoTotal, getPopularRepos, searchRepositoriesPage, createRepo, deleteRepo, getRepo } from '../api/github.js'

const t = (key, params) => i18n.t(key, params)
const locale = ref(i18n.currentLocale)
i18n.onLocaleChange((lang) => { locale.value = lang })

const langOpen = ref(false)
function setLanguage (lang) {
  locale.value = lang
  i18n.setLocale(lang)
  window.electronAPI.setLanguage(lang).catch(() => {})
  langOpen.value = false
}
const themeIcon = computed(() => ({ system: '🖥️', light: '☀️', dark: '🌙' }[themeMode.value]))
const themeLabel = computed(() => ({ system: t('theme.system'), light: t('theme.light'), dark: t('theme.dark') }[themeMode.value]))
const themeTitle = computed(() => t('theme.current', { label: themeLabel.value }))
function onToggleTheme () { cycleThemeMode() }

// 点击下拉框外部关闭
function onDocClick (e) {
  if (langOpen.value && !e.target.closest('.lang-switch')) {
    langOpen.value = false
  }
}

const props = defineProps({ username: String, updateStatus: Object })
const emit = defineEmits(['open-repo', 'logout'])

const activeTab = ref(repoListCache.tab)
const repos = ref([])
const localStats = ref({})   // { repoId: { files, dirs, pending } }
const loading = ref(false)
const error = ref('')
const showSearch = ref(false)
const searchQ = ref('')
const searchKeyword = ref('')
const searchScope = ref('github')   // 搜索弹窗内选择的范围：list（当前列表）| github（GitHub 全站）
const searchMode = ref('')          // 实际生效的搜索方式：''（未搜索）| list | github
const searchTotal = ref(0)          // GitHub 全站搜索的总结果数
const searchInput = ref(null)
const lastRefresh = ref(repoListCache.lastRefresh)
const appVersion = ref('')

// 分页：每页 30 条，tab 上展示各列表总数
const PAGE_SIZE = 30
const PAGE_LIMIT = 20          // 搜索当前 tab 时最多回溯的页数，防止极端账号请求过多
const page = ref(1)
const total = ref(0)
const tabCounts = reactive({ mine: null, starred: null, local: null, popular: null })
const pageCount = computed(() => Math.max(1, Math.ceil((total.value || repos.value.length) / PAGE_SIZE)))
const displayTotal = computed(() => {
  if (searchMode.value === 'github') return searchTotal.value
  if (searchMode.value === 'list') return repos.value.length
  return total.value || repos.value.length
})
const tabLabels = computed(() => ({
  mine: t('repoList.remoteRepos'),
  local: t('repoList.localRepos'),
  starred: t('repoList.starredRepos'),
  popular: t('repoList.popularRepos'),
}))
const activeTabLabel = computed(() => tabLabels.value[activeTab.value] || '')

const langColors = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Vue: '#41b883', HTML: '#e34c26',
  CSS: '#563d7c', Python: '#3572A5', Java: '#b07219', Go: '#00ADD8', Rust: '#dea584',
  C: '#555555', 'C++': '#f34b7d', Shell: '#89e051', Ruby: '#701516', PHP: '#4F5D95'
}
function langColor (l) { return langColors[l] || '#8b949e' }

function formatCount (n) {
  if (!n) return 0
  return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : n
}
function formatDate (iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const diff = Date.now() - d.getTime()   // 毫秒
  if (diff < 0) return t('common.justNow')
  const sec = Math.floor(diff / 1000)
  if (sec < 15) return t('common.justNow')
  if (sec < 60) return t('common.secondsAgo', { sec })
  const min = Math.floor(sec / 60)
  if (min < 60) return t('common.minutesAgo', { min })
  const hour = Math.floor(min / 60)
  if (hour < 24) return t('common.hoursAgo', { hour })
  const day = Math.floor(hour / 24)
  if (day < 7) return t('common.daysAgo', { day })
  if (day < 30) return t('common.weeksAgo', { week: Math.floor(day / 7) })
  if (day < 365) return t('common.monthsAgo', { month: Math.floor(day / 30) })
  return d.toLocaleDateString()
}

function formatClock (ts) {
  const d = new Date(ts)
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

// 每个标签页缓存一份分页结果，切换 / 返回列表时直接复用，避免重复请求
const tabCache = repoListCache

function cacheOf (tab) {
  const entry = tabCache[tab]
  return entry && entry.pages ? entry : null
}

function writePage (tab, p, items, tot) {
  const old = cacheOf(tab)
  const entry = { pages: old ? old.pages : {}, page: p, total: tot }
  entry.pages[p] = items
  tabCache[tab] = entry
  tabCounts[tab] = tot
}

// 命中缓存：恢复当前标签页所在页码
function applyCached (tab) {
  const entry = cacheOf(tab)
  if (!entry || !entry.pages[entry.page]) return false
  page.value = entry.page
  total.value = entry.total
  tabCounts[tab] = entry.total
  repos.value = entry.pages[entry.page]
  return true
}

// 从 git remote URL 解析 owner/repo（支持 HTTPS 和 SSH）
function parseOwnerRepo (url) {
  if (!url) return null
  // HTTPS: https://github.com/owner/repo.git 或 https://github.com/owner/repo
  let m = url.match(/github\.com[\/:]([^\/]+)\/([^\/\.]+?)(?:\.git)?$/)
  if (m) return { owner: m[1], repo: m[2] }
  // SSH: git@github.com:owner/repo.git
  m = url.match(/@github\.com[:\/]([^\/]+)\/([^\/\.]+?)(?:\.git)?$/)
  if (m) return { owner: m[1], repo: m[2] }
  return null
}

// 后台为本地仓库列表填充远程仓库的真实 description（不阻塞 UI）
async function enrichLocalWithRemoteDesc (items) {
  for (const repo of items) {
    if (!repo._isLocal || !repo._localPath || repo._descEnriched) continue
    try {
      const res = await window.electronAPI.gitRemote(repo._localPath)
      if (!res?.ok) continue
      const parsed = parseOwnerRepo(res.url)
      if (!parsed) continue
      const info = await getRepo(parsed.owner, parsed.repo)
      if (info?.description) {
        repo.description = info.description
        repo._descEnriched = true
      }
    } catch { /* 忽略单条失败：无远程或非 GitHub */ }
  }
}

async function loadRepos (force = false) {
  const tab = activeTab.value
  if (force) tabCache[tab] = null
  if (!force && applyCached(tab)) {
    loading.value = false
    error.value = ''
    if (tab === 'local') await loadLocalStats()
    return
  }
  await fetchPage(1)
}

// 按页拉取当前标签页数据
async function fetchPage (p) {
  const tab = activeTab.value
  loading.value = true
  error.value = ''
  try {
    let items = []
    let tot = 0

    if (tab === 'local') {
      const cfg = await window.electronAPI.getConfig()
      const all = cfg.repositories || []
      tot = all.length
      p = Math.min(Math.max(1, p), Math.max(1, Math.ceil(tot / PAGE_SIZE)))
      items = all.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE)
      // 清除旧本地仓库硬编码的 "本地仓库" 描述，让 enrich 覆盖或显示 "暂无描述"
      for (const r of items) {
        if (r._isLocal && (!r.description || r.description === t('repoList.localRepoDesc') || r.description === 'Local repository')) {
          r.description = ''
        }
      }
      // 后台尝试从远程仓库获取真实 description，失败则保持空串（模板 fallback 到 noDesc）
      enrichLocalWithRemoteDesc(items)
    } else if (tab === 'popular') {
      // 热门仓库取榜单前 60 条后本地分页
      const all = await getPopularRepos(60)
      tot = all.length
      p = Math.min(Math.max(1, p), Math.max(1, Math.ceil(tot / PAGE_SIZE)))
      items = all.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE)
    } else {
      const entry = cacheOf(tab)
      if (!entry || !entry.total) {
        const count = tab === 'mine' ? await getUserRepoTotal() : await getStarredRepoTotal()
        if (entry) entry.total = count
        else tabCache[tab] = { pages: {}, page: 1, total: count }
        tabCounts[tab] = count
      }
      tot = cacheOf(tab)?.total || 0
      const res = tab === 'mine'
        ? await getUserReposPage(p, PAGE_SIZE)
        : await getStarredReposPage(p, PAGE_SIZE)
      items = res.items
      if (!tot) tot = items.length
      p = Math.min(Math.max(1, p), Math.max(1, Math.ceil(tot / PAGE_SIZE)))
    }

    writePage(tab, p, items, tot)
    tabCache.lastRefresh = Date.now()
    lastRefresh.value = tabCache.lastRefresh
    // 切换后已离开该 tab：丢弃过期响应，避免覆盖当前 tab 的列表
    if (tab !== activeTab.value) return
    page.value = p
    total.value = tot
    repos.value = items
    if (tab === 'local') await loadLocalStats()
  } catch (e) {
    if (tab === activeTab.value) error.value = formatErr(e)
  } finally {
    if (tab === activeTab.value) loading.value = false
  }
}

async function goPage (p) {
  if (loading.value || p < 1 || p > pageCount.value || p === page.value) return
  if (searchMode.value === 'github') {
    await fetchSearchPage(p)
    return
  }
  const entry = cacheOf(activeTab.value)
  if (entry && entry.pages[p]) {
    page.value = p
    entry.page = p
    total.value = entry.total
    repos.value = entry.pages[p]
    if (activeTab.value === 'local') await loadLocalStats()
    return
  }
  await fetchPage(p)
}

// 预加载各 tab 总数量，未访问过的 tab 也能展示计数
async function loadTabCounts () {
  window.electronAPI.getConfig()
    .then(cfg => { tabCounts.local = (cfg.repositories || []).length })
    .catch(() => {})
  // 当前 tab 的计数由列表加载流程写入，避免同一请求重复发送
  if (activeTab.value !== 'mine') {
    getUserRepoTotal().then(n => { tabCounts.mine = n }).catch(() => {})
  }
  if (activeTab.value !== 'starred') {
    getStarredRepoTotal().then(n => { tabCounts.starred = n }).catch(() => {})
  }
  if (activeTab.value === 'popular' || cacheOf('popular')) {
    if (cacheOf('popular')) tabCounts.popular = cacheOf('popular').total
    return
  }
  getPopularRepos(60).then(list => {
    if (!cacheOf('popular')) {
      tabCache.popular = { pages: { 1: list.slice(0, PAGE_SIZE) }, page: 1, total: list.length }
    }
    tabCounts.popular = list.length
  }).catch(() => {})
}

// 本地仓库统计：文件数 / 目录数 / 待提交改动数
async function loadLocalStats (cfg) {
  const pendingMap = cfg?.pendingChanges || (await window.electronAPI.getConfig()).pendingChanges || {}
  const stats = {}
  for (const r of repos.value) {
    if (!r._localPath) continue
    try {
      const list = await window.electronAPI.listDir(r._localPath, true)
      let pending = (pendingMap[r.id] || []).length
      // 优先用 git 真实工作区改动数
      try {
        const gs = await window.electronAPI.gitStatus(r._localPath)
        if (gs && gs.ok) pending = gs.files.length
      } catch { /* 无 git 时用应用内记录 */ }
      stats[r.id] = {
        files: list.filter(f => !f.isDir).length,
        dirs: list.filter(f => f.isDir).length,
        pending
      }
    } catch {
      stats[r.id] = { files: 0, dirs: 0, pending: (pendingMap[r.id] || []).length }
    }
  }
  localStats.value = stats
}

// 清理 Electron IPC 加的冗余前缀，只保留真正的错误内容
function formatErr (e) {
  let msg = e?.message || String(e)
  // Electron 会包装成 "Error invoking remote method 'api:request': <真正错误>"
  msg = msg.replace(/^Error invoking remote method '[^']+':\s*/, '')
  return msg || t('common.unknown')
}

function switchTab (tab) {
  if (tab === activeTab.value) return
  activeTab.value = tab
  showSearch.value = false
  resetSearchState()
  // 命中缓存时直接复用，不再发起请求
  loadRepos()
}

function resetSearchState () {
  searchKeyword.value = ''
  searchMode.value = ''
  searchTotal.value = 0
}

// 搜索：可选择「当前列表」本地过滤，或「GitHub 全站」远程搜索
async function doSearch () {
  const kw = searchQ.value.trim()
  if (!kw) return
  searchKeyword.value = kw
  showSearch.value = false
  loading.value = true
  error.value = ''

  if (searchScope.value === 'github') {
    searchMode.value = 'github'
    searchTotal.value = 0
    page.value = 1
    total.value = 0
    repos.value = []
    await fetchSearchPage(1)
    return
  }

  try {
    searchMode.value = 'list'
    searchTotal.value = 0
    const tab = activeTab.value
    let pool = []
    if (tab === 'local') {
      const cfg = await window.electronAPI.getConfig()
      pool = cfg.repositories || []
    } else if (tab === 'popular') {
      pool = await getPopularRepos(60)
    } else {
      pool = await fetchAllRemoteRepos(tab)
    }
    const q = kw.toLowerCase()
    repos.value = pool.filter(r => matchesKeyword(r, q))
    page.value = 1
    total.value = repos.value.length
  } catch (e) {
    error.value = formatErr(e)
  } finally {
    loading.value = false
  }
}

// GitHub 全站搜索分页拉取（GitHub 最多只允许翻到前 1000 条结果）
async function fetchSearchPage (p) {
  loading.value = true
  error.value = ''
  try {
    const res = await searchRepositoriesPage(searchKeyword.value, p, PAGE_SIZE)
    // GitHub 搜索最多只返回前 1000 条，按页数裁掉越界部分，避免请求被拒绝
    const maxPages = Math.max(1, Math.floor(1000 / PAGE_SIZE))
    const lastPage = Math.min(Math.max(1, Math.ceil(res.total / PAGE_SIZE)), maxPages)
    page.value = Math.min(Math.max(1, p), lastPage)
    total.value = lastPage * PAGE_SIZE
    searchTotal.value = res.total
    repos.value = res.items
  } catch (e) {
    error.value = formatErr(e)
  } finally {
    loading.value = false
  }
}

function matchesKeyword (repo, q) {
  const fields = [repo.name, repo.full_name, repo.description, repo.language]
  if (Array.isArray(repo.topics)) fields.push(...repo.topics)
  return fields.filter(Boolean).some(v => String(v).toLowerCase().includes(q))
}

// 回溯当前 tab 的全部远程仓库，保证搜索结果完整
async function fetchAllRemoteRepos (tab) {
  const out = []
  const seen = new Set()
  for (let p = 1; p <= PAGE_LIMIT; p++) {
    const res = tab === 'mine'
      ? await getUserReposPage(p, 100)
      : await getStarredReposPage(p, 100)
    for (const r of res.items) {
      const key = r.id || r.full_name
      if (seen.has(key)) continue
      seen.add(key)
      out.push(r)
    }
    if (!res.hasMore || res.items.length === 0) break
  }
  return out
}

function openSearch () {
  // 本地仓库默认过滤当前列表，其余标签默认搜索 GitHub 全站
  searchScope.value = activeTab.value === 'local' ? 'list' : 'github'
  showSearch.value = true
  nextTick(() => searchInput.value?.focus())
}

async function clearSearch () {
  resetSearchState()
  searchQ.value = ''
  loading.value = false
  error.value = ''
  if (applyCached(activeTab.value)) {
    if (activeTab.value === 'local') await loadLocalStats()
    return
  }
  await loadRepos()
}

// 手动刷新列表：重新拉取当前标签页数据
async function refreshList () {
  resetSearchState()
  await loadRepos(true)
}

async function importLocal () {
  const dir = await window.electronAPI.selectDir()
  if (!dir) return
  const name = dir.split(/[\\/]/).pop()
  const local = {
    id: 'local_' + Date.now(),
    name,
    full_name: 'local/' + name,
    owner: { login: 'local' },
    description: '',
    _localPath: dir,
    _isLocal: true
  }
  const cfg = await window.electronAPI.getConfig()
  const list = cfg.repositories || []
  list.push(local)
  await window.electronAPI.setConfig('repositories', list)
  tabCache.local = null
  tabCounts.local = list.length
  // 重新分页加载本地列表，并立即统计文件/目录数
  await loadRepos(true)
}

async function removeLocal (repo) {
  const ok = window.confirm(t('repoList.removeConfirm', { name: repo.name }))
  if (!ok) return
  const cfg = await window.electronAPI.getConfig()
  const list = (cfg.repositories || []).filter(r => r.id !== repo.id)
  await window.electronAPI.setConfig('repositories', list)
  tabCache.local = null
  tabCounts.local = list.length
  if (activeTab.value === 'local') await loadRepos(true)
}

// ===== 新建 / 管理仓库 =====
const showCreate = ref(false)
const showManage = ref(false)
const creating = ref(false)
const showDelete = ref(false)
const deleteTarget = ref(null)
const deleteInput = ref('')
const deleting = ref(false)
const createForm = reactive({
  name: '',
  description: '',
  isPrivate: false,
  autoInit: false,
  gitignore: '',
  license: '',
  cloneLocal: true,
  dir: ''
})

function openCreate () {
  createForm.name = ''
  createForm.description = ''
  createForm.isPrivate = false
  createForm.autoInit = false
  createForm.gitignore = ''
  createForm.license = ''
  createForm.cloneLocal = true
  createForm.dir = ''
  showCreate.value = true
}

async function chooseCreateDir () {
  const dir = await window.electronAPI.selectDir()
  if (dir) createForm.dir = dir
}

async function addLocalEntry (repo, dir) {
  try {
    const cfg = await window.electronAPI.getConfig()
    const list = cfg.repositories || []
    if (list.some(r => r._localPath === dir)) return
    list.push({
      id: 'local_' + Date.now(),
      name: repo.name,
      full_name: repo.full_name,
      owner: repo.owner || { login: props.username },
      description: repo.description || t('repoList.newRepoDesc'),
      _localPath: dir,
      _isLocal: true
    })
    await window.electronAPI.setConfig('repositories', list)
    tabCache.local = null
    tabCounts.local = list.length
  } catch { /* 记账失败不影响创建结果 */ }
}

async function submitCreate () {
  const name = createForm.name.trim()
  if (!name) return
  creating.value = true
  try {
    const repo = await createRepo({
      name,
      description: createForm.description.trim(),
      private: createForm.isPrivate,
      auto_init: createForm.autoInit,
      ...(createForm.gitignore ? { gitignore_template: createForm.gitignore } : {}),
      ...(createForm.license ? { license_template: createForm.license } : {})
    })
    let tip = t('repoList.createSuccess', { name: repo.full_name })
    if (createForm.cloneLocal && createForm.dir) {
      const target = createForm.dir.replace(/[\\/]+$/, '') + '\\' + repo.name
      const res = await window.electronAPI.gitClone({ remoteUrl: repo.clone_url, targetDir: target })
      if (res.ok) {
        await addLocalEntry(repo, target)
        tip += '\n' + t('repoList.clonedToLocal', { dir: target })
      } else {
        tip += '\n' + t('repoList.cloneFailed', { msg: res.message || t('common.unknown') })
      }
    }
    showCreate.value = false
    tabCache.mine = null
    await loadRepos(true)
    alert(tip)
  } catch (e) {
    alert(t('repoList.createFailed', { msg: formatErr(e) }))
  } finally {
    creating.value = false
  }
}

function openManage () {
  showManage.value = true
}

function openLocalDir (r) {
  if (r._localPath) window.electronAPI.openPath(r._localPath)
}

function openOnGithub (r) {
  const login = r.owner?.login
  if (login) window.electronAPI.openExternal(`https://github.com/${login}/${r.name}`)
}

async function deleteRemoteRepo (r) {
  if (!r.owner?.login) return
  deleteTarget.value = r
  deleteInput.value = ''
  showDelete.value = true
}

async function confirmDeleteRemote () {
  const r = deleteTarget.value
  if (!r) return
  if (deleteInput.value.trim() !== r.name) return
  deleting.value = true
  try {
    await deleteRepo(r.owner.login, r.name)
    tabCache[activeTab.value] = null
    showDelete.value = false
    await loadRepos(true)
  } catch (e) {
    alert(t('repoList.deleteFailed', { msg: formatErr(e) }))
  } finally {
    deleting.value = false
  }
}

function logout () {
  emit('logout')
}

onMounted(async () => {
  document.addEventListener('click', onDocClick)
  // 恢复上次停留的标签页（从仓库详情返回时保持一致）
  try {
    const cfg = await window.electronAPI.getConfig()
    if (['mine', 'starred', 'local', 'popular'].includes(cfg.listTab)) activeTab.value = cfg.listTab
  } catch { /* 忽略 */ }
  try { appVersion.value = await window.electronAPI.getVersion() } catch {}
  loadTabCounts()
  await loadRepos()
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
})

// 记住当前标签页
watch(activeTab, (tab) => {
  repoListCache.tab = tab
  window.electronAPI.setConfig('listTab', tab).catch(() => {})
})
</script>

<style scoped>
.repo-list { display: flex; flex-direction: column; height: 100vh; background: var(--bg); color: var(--text); }
.top-bar {
  display: flex; align-items: center; padding: 12px 20px 12px 20px;
  background: var(--header-bg); color: var(--header-text);
}
.brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; }
.brand-img { width: 24px; height: 24px; border-radius: 6px; }
.title { margin-left: 4px; }
.user-info { margin-left: auto; display: flex; align-items: center; gap: 12px; }
.username { font-size: 13px; opacity: .85; }
.btn-logout {
  background: transparent; border: 1px solid var(--header-btn-border); color: var(--header-text); padding: 4px 12px;
  border-radius: 6px; cursor: pointer; font-size: 12px;
}
.btn-logout:hover { background: var(--header-btn-bg); }

/* top-bar 内联 header-tools */
.header-tools {
  display: inline-flex; gap: 8px; align-items: center; margin-left: 8px;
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
  z-index: 10;
}
.lang-item {
  padding: 8px 12px; font-size: 13px; cursor: pointer;
  color: var(--text);
}
.lang-item:hover { background: var(--bg-hover); }
.lang-item.active { color: var(--accent); font-weight: 600; }

.tabs {
  display: flex; align-items: center; padding: 0 20px; background: var(--bg-elevated);
  border-bottom: 1px solid var(--border); height: 44px;
}
.tab {
  padding: 8px 16px; background: transparent; border: none; cursor: pointer;
  font-size: 13px; color: var(--text-secondary); border-bottom: 2px solid transparent;
}
.tab:hover { color: var(--text); }
.tab.active { color: var(--text); border-bottom-color: #fd8c73; font-weight: 600; }
.tab-count {
  margin-left: 6px; padding: 0 7px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--bg);
  font-size: 11px; line-height: 17px; color: var(--text-secondary);
}
.tab.active .tab-count { border-color: #fd8c73; color: var(--text); }
.spacer { flex: 1; }
.btn-search {
  padding: 6px 14px; border: 1px solid var(--border); background: var(--bg-elevated); border-radius: 6px;
  cursor: pointer; font-size: 12px; color: var(--text);
}
.btn-search:hover { background: var(--bg-hover); }
.btn-search:disabled { opacity: .6; cursor: not-allowed; }
.btn-refresh { margin-right: 8px; }

.search-result-bar {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 20px; background: var(--accent-soft); border-bottom: 1px solid var(--border);
  font-size: 13px; color: var(--text-secondary);
}
.btn-clear-search {
  margin-left: auto; padding: 4px 12px; font-size: 12px; cursor: pointer;
  border: 1px solid var(--border); border-radius: 999px;
  background: var(--bg-elevated); color: var(--text);
}
.btn-clear-search:hover { border-color: var(--accent); color: var(--accent); }
.search-modal { width: 480px; max-width: 92vw; }
.search-scope { display: flex; gap: 8px; margin-bottom: 14px; }
.scope-item {
  padding: 6px 14px; font-size: 12px; cursor: pointer;
  border: 1px solid var(--border); border-radius: 999px;
  background: var(--bg); color: var(--text-secondary);
}
.scope-item:hover { background: var(--bg-hover); color: var(--text); }
.scope-item.active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); font-weight: 600; }

.content { flex: 1; overflow: auto; padding: 16px 20px; }
.loading, .error, .empty { text-align: center; padding: 60px; color: var(--text-muted); }
.error { color: var(--danger); }

.repo-grid {
  display: grid; gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
}
.repo-card {
  position: relative;
  background: var(--bg-elevated); border: 1px solid var(--border); border-radius: 8px;
  padding: 16px; cursor: pointer; transition: transform .15s, box-shadow .15s;
}
.btn-delete {
  position: absolute; top: 10px; right: 10px;
  padding: 3px 12px; border: 1px solid var(--border); border-radius: 999px;
  background: var(--bg); color: var(--text-secondary);
  cursor: pointer; font-size: 12px; line-height: 1.6;
  opacity: 0; transition: opacity .15s, background .15s, border-color .15s, color .15s;
}
.repo-card:hover .btn-delete { opacity: 1; }
.btn-delete:hover { background: var(--danger); border-color: var(--danger); color: var(--on-accent); }
.repo-card:hover { transform: translateY(-2px); box-shadow: 0 4px 16px var(--shadow); border-color: var(--accent); }
.repo-header { font-size: 14px; }
.owner, .sep { color: var(--text-muted); }
.repo-name { font-weight: 600; color: var(--accent); }
.vis-badge {
  margin-left: 8px; padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 600;
  white-space: nowrap; vertical-align: middle;
}
.vis-badge.is-public { background: var(--bg); border: 1px solid var(--border); color: var(--text-secondary); }
.vis-badge.is-private { background: var(--warn-bg); border: 1px solid var(--warn-border); color: var(--warn-text); }
.repo-desc { color: var(--text-secondary); font-size: 13px; margin: 8px 0 10px; line-height: 1.5; min-height: 40px; }
.repo-meta { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: var(--text-secondary); }
.lang { display: flex; align-items: center; gap: 4px; }
.lang-dot { width: 10px; height: 10px; border-radius: 50%; }
.local-badge {
  position: absolute; bottom: 8px; right: 8px;
  padding: 2px 8px; background: var(--accent-soft); border-radius: 999px;
  font-size: 11px; color: var(--accent); white-space: nowrap;
}
.pending-badge {
  padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600;
  background: var(--warn-bg); border: 1px solid var(--warn-border); color: var(--warn-text);
}

.bottom-bar {
  display: flex; align-items: center; padding: 8px 20px; height: 36px;
  background: var(--bg-elevated); border-top: 1px solid var(--border); font-size: 12px; color: var(--text-secondary);
}
.copyright { color: var(--text-muted); }
.version-tag {
  margin-left: 6px; padding: 1px 7px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--bg); color: var(--text-muted); font-size: 11px;
}
.update-status {
  margin-left: 6px; font-size: 11px; color: var(--text-muted); white-space: nowrap;
}
.update-status.is-available { color: var(--accent, #2563eb); font-weight: 500; }
.update-status.is-error { color: var(--danger, #dc2626); }
.bar-divider { margin: 0 10px; color: var(--border-strong); }
.btn-import {
  padding: 4px 12px; border: 1px solid var(--border); background: var(--bg-elevated); border-radius: 6px;
  cursor: pointer; font-size: 12px; margin-left: 8px; color: var(--text);
}
.btn-import:hover { background: var(--bg-hover); }

/* 弹窗：新建 / 管理仓库 */
.modal-mask {
  position: fixed; inset: 0; z-index: 100; padding: 24px;
  background: var(--overlay);
  display: flex; align-items: center; justify-content: center;
}
.modal {
  width: 460px; max-width: 92vw; max-height: 86vh; overflow: auto;
  padding: 22px 24px; border-radius: 12px;
  background: var(--bg-elevated); border: 1px solid var(--border);
  box-shadow: 0 12px 40px var(--shadow);
}
.modal h3 { margin: 0 0 10px; font-size: 18px; color: var(--text-strong); }
.modal-desc { margin: 0 0 14px; font-size: 13px; line-height: 1.6; color: var(--text-secondary); }
.modal label { display: block; margin: 12px 0 6px; font-size: 13px; font-weight: 500; color: var(--text-secondary); }
.modal input:not([type="checkbox"]) {
  width: 100%; box-sizing: border-box; padding: 9px 12px;
  border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg); color: var(--text); font-size: 13px; outline: none;
}
.modal input:not([type="checkbox"]):focus { border-color: var(--accent); }
.modal select {
  width: 100%; box-sizing: border-box; padding: 9px 12px;
  border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg); color: var(--text); font-size: 13px; outline: none;
}
.modal select:focus { border-color: var(--accent); }
.check-row {
  display: flex !important; align-items: center; gap: 8px;
  margin: 12px 0 0 !important; font-weight: 400 !important; cursor: pointer;
}
.check-row input[type="checkbox"] {
  width: 15px; height: 15px; padding: 0; margin: 0;
  accent-color: var(--accent); flex: 0 0 auto;
}
.dir-row { display: flex; gap: 8px; margin-top: 10px; }
.dir-row input { flex: 1; }
.btn-browse {
  flex: 0 0 auto; padding: 9px 14px; font-size: 13px; cursor: pointer;
  border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg-inset); color: var(--text);
}
.btn-browse:hover { background: var(--bg-hover); }
.modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
.btn-secondary {
  padding: 9px 16px; font-size: 13px; cursor: pointer;
  border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg); color: var(--text);
}
.btn-secondary:hover { background: var(--bg-hover); }
.btn-primary {
  padding: 9px 18px; font-size: 13px; font-weight: 600; cursor: pointer;
  border: 1px solid var(--accent); border-radius: 6px;
  background: var(--accent); color: var(--on-accent);
}
.btn-primary:hover:not(:disabled) { background: var(--accent-hover); }
.btn-primary:disabled { opacity: .5; cursor: not-allowed; }
.btn-danger {
  padding: 9px 18px; font-size: 13px; font-weight: 600; cursor: pointer;
  border: 1px solid var(--danger); border-radius: 6px;
  background: var(--danger); color: var(--on-accent);
}
.btn-danger:hover:not(:disabled) { background: var(--danger-hover); }
.btn-danger:disabled { opacity: .45; cursor: not-allowed; }
.refresh-at { font-size: 12px; color: var(--text-muted); }
.pager { display: flex; align-items: center; gap: 8px; margin-left: 14px; }
.pager-btn {
  padding: 3px 10px; font-size: 12px; cursor: pointer;
  border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg-elevated); color: var(--text);
}
.pager-btn:hover:not(:disabled) { background: var(--bg-hover); }
.pager-btn:disabled { opacity: .45; cursor: not-allowed; }
.pager-info { font-size: 12px; color: var(--text-secondary); }

.manage-modal { width: 620px; }
.manage-list { max-height: 52vh; overflow: auto; border: 1px solid var(--border); border-radius: 8px; }
.manage-empty { padding: 24px; text-align: center; font-size: 13px; color: var(--text-muted); }
.manage-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 14px; border-bottom: 1px solid var(--border);
}
.manage-row:last-child { border-bottom: none; }
.manage-name { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.manage-name b { font-size: 13px; color: var(--text-strong); }
.manage-sub {
  font-size: 12px; color: var(--text-muted);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.manage-actions { display: flex; gap: 6px; flex: 0 0 auto; }
.mini-btn {
  padding: 5px 10px; font-size: 12px; cursor: pointer;
  border: 1px solid var(--border); border-radius: 5px;
  background: var(--bg); color: var(--text-secondary);
}
.mini-btn:hover { background: var(--bg-hover); color: var(--text-strong); }
.mini-btn.danger { color: var(--danger); border-color: var(--danger); }
.mini-btn.danger:hover { background: var(--danger); color: var(--on-accent); }
</style>
