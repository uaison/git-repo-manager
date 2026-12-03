#!/usr/bin/env node
/*
 * Git Repo Manager — 一条龙发版
 *
 * 用法: npm run release -- 1.0.3
 *
 * 内部调用已有的 npm scripts:
 *   build:obf → build:win → build:msix → build:legal
 * （legal site 用于 GitHub Pages 托管隐私政策 + EULA）
 *
 * 做的事:
 *   1. 校验新版本号
 *   2. 改 package.json version
 *   3. 更新 release-notes.zh.html / en.html 日期 (或插骨架)
 *   4. 调 build:win + build:msix + build:legal
 *   5. 验证产物齐全
 *   6. 从 release-notes 自动提取 NEW/FIX/IMPROVE
 *   7. 生成 GitHub Release notes (中英双语 Markdown)
 *   8. 生成 Partner Center 提交说明 (含 GitHub Pages 的隐私政策 URL)
 *   9. git add + commit + annotated tag
 *  10. git push + gh release create 上传全部产物
 *
 * 产出 (release/):
 *   Git Repo Manager X.Y.Z.exe              (portable)
 *   Git Repo Manager Setup X.Y.Z.exe        (NSIS)
 *   Git Repo Manager Setup X.Y.Z.exe.blockmap  (electron-updater)
 *   Git Repo Manager X.Y.Z.msix            ← Partner Center
 *   latest.yml                              (electron-updater)
 *   release-notes-github-vX.Y.Z.md          (GitHub Release 用)
 *   partner-center-submission-vX.Y.Z.md     ← 直接粘贴 Partner Center
 */

const fs = require('fs')
const path = require('path')
const cp = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const REL = path.join(ROOT, 'release')
function run(cmd) { cp.execSync(cmd, { cwd: ROOT, stdio: 'inherit', shell: 'powershell.exe' }) }
function runSilent(cmd) { return cp.execSync(cmd, { cwd: ROOT, encoding: 'utf8', shell: 'powershell.exe', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
function step(n, total, msg) { console.log(`\n${'═'.repeat(60)}\n  Step ${n}/${total} — ${msg}\n${'═'.repeat(60)}`) }

// ── 参数 ──
const newVer = process.argv[2]
if (!newVer) { console.error('用法: npm run release -- 1.0.3'); process.exit(1) }
if (!/^\d+\.\d+\.\d+$/.test(newVer)) { console.error(`${newVer} 不是合法 semver (x.y.z)`); process.exit(1) }

// ── Step 1: 校验版本 ──
step(1, 10, '校验版本号')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const oldVer = pkg.version
if (newVer.split('.').map(Number).reduce((d, n, i) => d || (n - oldVer.split('.').map(Number)[i]), 0) <= 0) {
  console.error(`新版本 ${newVer} 必须大于当前 ${oldVer}`); process.exit(1)
}
console.log(`  ${oldVer} → ${newVer}  ✓`)

// ── Step 2: 改 package.json ──
step(2, 10, '更新 package.json')
pkg.version = newVer
fs.writeFileSync(path.join(ROOT, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
console.log(`  version = ${newVer}  ✓`)

// ── Step 3: 从 git log 自动生成 release-notes ──
step(3, 10, '从 git log 自动生成 release-notes')
const today = new Date().toISOString().slice(0, 10)

// 唯一分隔符（ASCII，避免 PowerShell utf8 编码问题）
const SEP = '<<<COMMIT>>>'

// 3a. 从 git log 提取 oldVer → HEAD 之间所有 commit
let rawLog = ''
try {
  const tagPattern = `v${oldVer}`
  rawLog = runSilent(`git log ${tagPattern}..HEAD --pretty=format:"${SEP}%n%s%n%b%n"`)
  if (!rawLog.trim()) throw new Error('empty')
  console.log(`  git log v${oldVer}..HEAD → 有 commit  ✓`)
} catch {
  rawLog = runSilent(`git log --pretty=format:"${SEP}%n%s%n%b%n" -n 50`)
  console.log(`  （旧版本 tag 不存在，用最近 50 条 commit）`)
}

// 3b. 解析 + 分类 commit（支持 commit body 里 ## Highlights / ## Fixes 等子标题）
const commits = parseGitLog(rawLog, SEP)
const total = commits.new.length + commits.fix.length + commits.improve.length + commits.breaking.length
console.log(`  解析到 ${total} 条条目 → NEW:${commits.new.length} FIX:${commits.fix.length} IMPROVE:${commits.improve.length} BREAK:${commits.breaking.length}`)

// 3c. 自动翻译中文 commit message → 英文
function autoTranslate(text) {
  // 简单字典 + 保留英文技术词 + 正则替换
  if (!/[\u4e00-\u9fa5]/.test(text)) return text  // 已经是英文
  const dict = {
    '添加': 'Add', '新增': 'Add', '实现': 'Implement', '修复': 'Fix', '修正': 'Fix',
    '优化': 'Optimize', '改进': 'Improve', '重构': 'Refactor', '删除': 'Remove',
    '移除': 'Remove', '更新': 'Update', '升级': 'Upgrade', '修复': 'Fix',
    '问题': 'issue', '错误': 'error', '弹窗': 'modal', '菜单': 'menu',
    '快捷键': 'shortcut', '主题': 'theme', '语言': 'language', '日志': 'log',
    '更新': 'update', '自动': 'auto', '检查': 'check', '发布': 'release',
    '仓库': 'repository', '项目': 'project', '详情': 'detail', '列表': 'list',
    '下载': 'download', '安装': 'install', '便携版': 'portable', '安装包': 'installer',
    '安全': 'security', '加密': 'encrypt', '密码': 'password', '凭据': 'credential',
    '登录': 'login', '退出': 'logout', '界面': 'UI', '样式': 'style',
    '显示': 'display', '隐藏': 'hide', '支持': 'support', '不支持': 'not support',
    '构建': 'build', '打包': 'package', '混淆': 'obfuscate', '测试': 'test'
  }
  let out = text
  for (const [cn, en] of Object.entries(dict)) {
    out = out.split(cn).join(en)
  }
  return out
}

// 3d. 生成 zh / en 两份 release-notes
const sectionZH = { new: '新功能', fix: '修复', improve: '改进', breaking: '破坏性变更' }
const sectionEN = { new: 'New', fix: 'Fixed', improve: 'Improved', breaking: 'Breaking Changes' }
const badgeMap = { new: 'badge-new', fix: 'badge-fix', improve: 'badge-improve', breaking: 'badge-breaking' }
const labelMap = { new: 'NEW', fix: 'FIX', improve: 'IMPROVE', breaking: 'BREAK' }

function buildHTMLSection(commits, lang) {
  // 按分类分组
  const groups = ['breaking', 'new', 'fix', 'improve']
  let html = ''
  for (const cat of groups) {
    const list = commits[cat]
    if (!list || list.length === 0) continue
    const title = lang === 'zh' ? sectionZH[cat] : sectionEN[cat]
    html += `  <h3>${title}</h3>\n  <ul>\n`
    for (const c of list) {
      const msg = lang === 'zh' ? c.rawMsg : (c.isCN ? autoTranslate(c.rawMsg) : c.rawMsg)
      html += `    <li><span class="badge ${badgeMap[cat]}">${labelMap[cat]}</span>${msg.trim()}</li>\n`
    }
    html += `  </ul>\n`
  }
  return html
}

const verSectionZH = buildHTMLSection(commits, 'zh') || `  <h3>备注</h3>\n  <ul><li><span class="badge badge-improve">IMPROVE</span>本次发布包含多项内部重构与稳定性优化</li></ul>\n`
const verSectionEN = buildHTMLSection(commits, 'en') || `  <h3>Notes</h3>\n  <ul><li><span class="badge badge-improve">IMPROVE</span>This release includes several internal refactors and stability improvements</li></ul>\n`

// 3e. 写入两份 html
for (const [lang, sectionHTML] of [['zh', verSectionZH], ['en', verSectionEN]]) {
  const fp = path.join(ROOT, `electron/release-notes.${lang}.html`)
  if (!fs.existsSync(fp)) { console.warn(`  ${fp} 不存在`); continue }
  let html = fs.readFileSync(fp, 'utf8')
  const anchor = `<!-- ============ v${newVer} ============ -->`
  const newBlock = `  ${anchor}\n  <h2 id="v${newVer.replace(/\./g, '-')}" class="ver-section">\n    <span class="version-header">\n      <span class="version-tag">v${newVer}</span>\n      <span class="version-date">${today}</span>\n    </span>\n  </h2>\n${sectionHTML}`

  if (html.includes(anchor)) {
    // 已存在 → 替换
    const next = html.indexOf('<!-- ============ v', html.indexOf(anchor) + anchor.length)
    const nextIdx = next > 0 ? next : html.indexOf('<div class="footer-note"', html.indexOf(anchor))
    const startIdx = html.indexOf(anchor)
    html = html.slice(0, startIdx) + newBlock + '\n\n' + html.slice(nextIdx)
  } else {
    // 不存在 → 插到最前
    const firstAnchor = html.indexOf('<!-- ============ v')
    const footerNote = html.indexOf('<div class="footer-note"')
    const insertAt = firstAnchor > 0 ? firstAnchor : (footerNote > 0 ? footerNote : html.length)
    html = html.slice(0, insertAt) + newBlock + '\n\n  ' + html.slice(insertAt)
  }
  fs.writeFileSync(fp, html)
  console.log(`  release-notes.${lang}.html → v${newVer}  (${commits.breaking.length + commits.new.length + commits.fix.length + commits.improve.length} items)  ✓`)
}

// ── Step 4: 清理旧产物 + 构建 ──
step(4, 10, '清理 release + 构建全部产物')

// 4a. 杀可能锁住 win-unpacked 的进程
try { runSilent('Get-Process -Name "Git Repo Manager" -ErrorAction SilentlyContinue | Stop-Process -Force') } catch {}
try { runSilent('Get-Process -Name "electron" -ErrorAction SilentlyContinue | Stop-Process -Force') } catch {}

// 4b. 彻底清空 release 目录（保留 .gitkeep 或目录本身）
if (fs.existsSync(REL)) {
  // 先删子目录（win-unpacked, __appx-x64, *.tmp 等）
  try { runSilent(`Remove-Item -Recurse -Force "${REL}\\*" -ErrorAction SilentlyContinue`) } catch {}
  // 检查是否清干净（可能有残留被进程锁住）
  const remaining = runSilent(`Get-ChildItem "${REL}" -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object | Select-Object -ExpandProperty Count`)
  console.log(`  release 目录已清空（残留 ${remaining || 0} 项）`)
} else {
  fs.mkdirSync(REL, { recursive: true })
  console.log(`  release 目录不存在，已创建`)
}

// 4c. 构建
try {
  console.log('  ▶ npm run build:win  (Vite obf + NSIS + Portable)')
  runSilent('npm run build:win')
  console.log('    ✓ build:win OK')
  console.log('  ▶ npm run build:msix  (MSIX)')
  runSilent('npm run build:msix')
  console.log('    ✓ build:msix OK')
  console.log('  ▶ npm run build:legal  (PRIVACY.md + EULA.md → GitHub Pages HTML)')
  runSilent('npm run build:legal')
  console.log('    ✓ build:legal OK  → deploy/git-repo-manager/privacy.html + eula.html')
} catch (e) { console.error('\n✗ 构建失败:', e.message); process.exit(1) }

// ── Step 5: 验证产物 ──
step(5, 10, '验证产物')
const expected = [
  `Git Repo Manager Setup ${newVer}.exe`,
  `Git Repo Manager Setup ${newVer}.exe.blockmap`,
  `Git Repo Manager ${newVer}.exe`,
  `Git Repo Manager ${newVer}.msix`,
  'latest.yml'
]
const missing = expected.filter(f => !fs.existsSync(path.join(REL, f)))
if (missing.length) { console.error(`✗ 缺: ${missing.join(', ')}`); process.exit(1) }
console.log(`  ${expected.length} 个产物全部齐全  ✓`)

// ── Step 6: 提取 release-notes + 生成 GitHub Release notes ──
step(6, 10, '生成 GitHub Release notes')
const zhLines = parseNotes(path.join(ROOT, 'electron/release-notes.zh.html'), newVer)
const enLines = parseNotes(path.join(ROOT, 'electron/release-notes.en.html'), newVer)
const ghNotes = `## 中文

**Git Repo Manager v${newVer}** — ${today}

${zhLines.length ? zhLines.map(l => '- ' + l).join('\n') : '_无内容 — 请手动填写 release-notes.zh.html_'}

## English

**Git Repo Manager v${newVer}** — ${today}

${enLines.length ? enLines.map(l => '- ' + l).join('\n') : '_No content — fill release-notes.en.html_'}

---

## 下载地址 Download

| 平台 | 文件 |
|------|------|
| Windows 安装包 (NSIS) | [Git Repo Manager Setup ${newVer}.exe]() |
| Windows 便携版 | [Git Repo Manager ${newVer}.exe]() |
| Microsoft Store (MSIX) | [Git Repo Manager ${newVer}.msix]() |

## 隐私 / Privacy

- 隐私政策 / Privacy: https://uaison.github.io/git-repo-manager/privacy.html
- 许可协议 / EULA: https://uaison.github.io/git-repo-manager/eula.html`

const ghPath = path.join(REL, `release-notes-github-v${newVer}.md`)
fs.writeFileSync(ghPath, ghNotes)
console.log(`  → ${ghPath}  ✓`)

function parseNotes(html, ver) {
  const idx = html.indexOf(`id="v${ver.replace(/\./g, '-')}"`)
  if (idx < 0) return []
  const nextIdx = Math.min(...['<!-- ============ v', '<div class="footer-note"'].map(t => html.indexOf(t, idx + 1)).filter(i => i > 0))
  const re = /<li><span class="badge badge-(new|fix|improve|breaking)">[A-Z]+<\/span>([^<]+)<\/li>/g
  const out = []; let m
  while ((m = re.exec(html.slice(idx, nextIdx))) !== null) {
    const label = { new: '🆕', fix: '🔧', improve: '✨', breaking: '⚠️' }[m[1]] || ''
    out.push(`${label} ${m[2].trim()}`)
  }
  return out
}

// ── 从 git log 文本解析 + 分类 commit ──
// 支持两种模式:
//   1. 单条 commit + body 里的 ## Highlights / ## Fixes / ## Improved 子标题（大版本合并 commit）
//   2. 多条独立 commit，每条按 subject 关键词粗分类
function parseGitLog(raw, sep) {
  const commits = { new: [], fix: [], improve: [], breaking: [] }
  const blocks = raw.split(sep)

  // 子标题 → 分类映射（中文 + 英文）
  const sectionMap = {
    'highlights': 'new', '新功能': 'new', 'new': 'new', 'features': 'new',
    'fixes': 'fix', '修复': 'fix', 'fixed': 'fix', 'bug fixes': 'fix',
    'improved': 'improve', '改进': 'improve', 'improvements': 'improve', 'optimized': 'improve', 'performance': 'improve',
    'breaking changes': 'breaking', '破坏性变更': 'breaking', 'breaking': 'breaking'
  }

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim())
    // 跳过开头空行直到 subject
    let i = 0
    while (i < lines.length && !lines[i]) i++
    if (i >= lines.length) continue
    const subject = lines[i++]
    if (!subject) continue

    // 收集 body（剩余所有非空行）
    const bodyLines = lines.slice(i).filter(Boolean).join('\n')

    // 检查 body 里有没有 ## 子标题
    const hasSections = /^##\s+/m.test(bodyLines)

    if (hasSections) {
      // 模式 1：解析 ## 子标题下的 - 列表项
      const sections = bodyLines.split(/^##\s+/m).slice(1) // 去掉第一个空
      for (const section of sections) {
        const secLines = section.split('\n').filter(Boolean)
        const secTitle = secLines[0].toLowerCase().trim().replace(/[^a-z\u4e00-\u9fa5\s]/g, '')
        // 找第一个匹配的分类
        let cat = 'improve'
        for (const [key, c] of Object.entries(sectionMap)) {
          if (secTitle.includes(key)) { cat = c; break }
        }
        // 提取该 section 下的 - 列表项
        for (const line of secLines.slice(1)) {
          const m = line.match(/^\s*[-*]\s+(.+)/)
          if (m && m[1].trim()) {
            const item = m[1].trim()
            // 如果 body 行本身有 BREAKING / 破坏性关键词，升级为 breaking
            if (/BREAKING|破坏性/.test(item) && cat !== 'breaking') cat = 'breaking'
            commits[cat].push({ rawMsg: item, isCN: /[\u4e00-\u9fa5]/.test(item) })
          }
        }
      }
      // 如果解析完 sections 还是空（只有标题没 - 项），fallback 到 subject 粗分类
      const allEmpty = commits.new.length + commits.fix.length + commits.improve.length + commits.breaking.length === 0
      if (allEmpty) {
        const { cat, cleanMsg } = classifySubject(subject)
        commits[cat].push({ rawMsg: cleanMsg, isCN: /[\u4e00-\u9fa5]/.test(cleanMsg) })
      }
    } else {
      // 模式 2：独立 commit，按 subject 分类
      const { cat, cleanMsg } = classifySubject(subject)
      commits[cat].push({ rawMsg: cleanMsg, isCN: /[\u4e00-\u9fa5]/.test(cleanMsg) })
    }
  }
  return commits
}

// 单条 subject 分类 + 清理前缀
function classifySubject(subject) {
  let cat = 'improve'
  const full = subject.toLowerCase()
  if (/(^|\s)(breaking|feat|feature|新增|添加|实现|feat\(|feat:)/.test(full)) cat = 'breaking'.includes('breaking') && /BREAKING|破坏性/.test(subject) ? 'breaking' : 'new'
  if (/(^|\s)(fix|bug|bugfix|hotfix|修复|修正|fix\(|fix:)/.test(full)) cat = 'fix'
  if (/BREAKING|破坏性变更/.test(subject)) cat = 'breaking'
  let cleanMsg = subject
  const m = subject.match(/^(?:feat|fix|refactor|perf|style|docs|chore|build|ci|test|revert|breaking|feature|new|bugfix|hotfix|release)(?:\([^)]*\))?:\s*(.*)/i)
  if (m) cleanMsg = m[1] || subject
  return { cat, cleanMsg }
}

// ── Step 7: 生成 Partner Center 提交说明 ──
step(7, 10, '生成 Partner Center 提交说明')
const legalBase = 'https://uaison.github.io/git-repo-manager'
const pcMd = `# Partner Center Submission — Git Repo Manager v${newVer}

**Date**: ${today}
**Version**: ${newVer}
**MSIX**: release/Git Repo Manager ${newVer}.msix (x64, un-signed — Microsoft re-signs)

---

## 1. Properties

| Field | Value |
|---|---|
| Category | Developer tools → Development tools |
| Age rating | Everyone |
| Automatic updates | Yes |

---

## 2. Store Listing — zh-CN

### 更新说明 (What's new in this version)

${zhLines.length ? zhLines.map(l => '- ' + l).join('\n') : '_请先编辑 release-notes.zh.html 填写更新内容再重跑_\n_(或直接从 release-notes.zh.html 复制粘贴)_'}

### 产品描述 Product Description

Git Repo Manager 是一款轻量快速的 GitHub 仓库管理桌面应用（Electron + Vue3），一站式完成远程仓库浏览、Git 本地操作、Release 下载、贡献者统计等日常工作流。

- 🔐 三种登录方式：PAT 粘贴、OAuth Device Flow、OAuth 网页授权
- 💾 凭据加密存储（Windows DPAPI / macOS Keychain）
- 📦 Git 全流程：clone / pull / push / fetch / branch / tag / log / commit
- 🎨 主题切换：亮色 / 暗色 / 跟随系统
- 🌐 中英双语界面动态切换
- 🔄 自动更新 + 离线可查更新日志

### 系统要求 System Requirements
- Windows 10 (1903+) / Windows 11，64 位
- 约 200 MB 磁盘空间

---

## 3. Store Listing — en-US

### What's new

${enLines.length ? enLines.map(l => '- ' + l).join('\n') : '_Fill release-notes.en.html first_\n_(Or copy from release-notes.en.html directly)_'}

### Description

Git Repo Manager is a lightweight yet powerful desktop app (Electron + Vue3) for browsing and managing GitHub repositories. Remote exploration, local Git operations, release downloads, contributor analytics — all in one clean, fast interface.

- 🔐 Three auth methods: PAT paste, OAuth Device Flow, OAuth web redirect
- 💾 Secure credential storage (Windows DPAPI / macOS Keychain)
- 📦 Full Git workflow: clone / pull / push / fetch / branch / tag / log / commit
- 🎨 Theme switcher: light / dark / follow system
- 🌐 Live zh/en language switching
- 🔄 Auto-update with offline release notes

### System Requirements
- Windows 10 (1903+) / Windows 11, 64-bit
- ~200 MB disk space

---

## 4. URLs

| Field | URL |
|---|---|
| Privacy policy | ${legalBase}/privacy.html |
| Website | https://github.com/uaison/git-repo-manager |
| Support | support@uaison.com |
| Terms / EULA | ${legalBase}/eula.html |

---

## 5. Certification Notes

- No personal data collected beyond GitHub OAuth token (encrypted in OS keychain)
- No telemetry, no analytics
- First-launch: no network calls unless user clicks "Check for updates" or welcome modal fetches release notes (local fallback)
- Clean uninstall: no leftover files outside %APPDATA%\\git-repo-manager

---

## 6. Quick Upload Checklist

- [x] Git Repo Manager ${newVer}.msix  ← Upload to Partner Center
- [x] Git Repo Manager Setup ${newVer}.exe + .blockmap + latest.yml  ← Upload to GitHub Release
- [x] This MD file  ← Open in VS Code / paste sections

### Step-by-step Partner Center (你来):
  1. Partner Center → Git Repo Manager → New submission
  2. Packages → Upload Git Repo Manager ${newVer}.msix
  3. Properties → Version number: ${newVer}
  4. Store listings → Paste zh-CN "What's new" + en-US "What's new" from above
  5. Compliance → Mark privacy policy / EULA URLs from section 4
  6. Review + Submit for certification
`
const pcPath = path.join(REL, `partner-center-submission-v${newVer}.md`)
fs.writeFileSync(pcPath, pcMd)
console.log(`  → ${pcPath}  ✓`)

// ── Step 8: Git commit ──
step(8, 10, 'Git: add + commit + tag')
run('git add -A')
run(`git commit -m "feat: v${newVer} — release\\n\\n- version: ${oldVer} → ${newVer}\\n- release-notes.zh.html / release-notes.en.html\\n- legal site: PRIVACY.md / EULA.md → GitHub Pages\\n- generate: GitHub Release notes + Partner Center submission"`)
run(`git tag -a v${newVer} -m "Git Repo Manager v${newVer}"`)
console.log(`  commit + tag v${newVer}  ✓`)

// ── Step 9: Push ──
step(9, 10, 'git push origin main + v{ver}')
let pushOk = true
try { run('git push origin main'); } catch { pushOk = false; console.error('  ✗ push main') }
try { run(`git push origin v${newVer}`); } catch { pushOk = false; console.error('  ✗ push tag') }
if (!pushOk) { console.log(`\n  ⚠ 网络不通 — 等恢复后:\n    git push origin main\n    git push origin v${newVer}`) }

// ── Step 10: 创建 GitHub Release ──
step(10, 10, '创建 GitHub Release + 上传产物')
try { runSilent(`gh release view v${newVer} 2>&1`); console.log(`  v${newVer} Release 已存在，跳过`) }
catch {
  const title = `Git Repo Manager v${newVer}`
  const noteF = path.join(REL, `release-notes-github-v${newVer}.md`)
  // 文件路径加引号防空格
  const files = [
    `"release/Git Repo Manager Setup ${newVer}.exe"`,
    `"release/Git Repo Manager Setup ${newVer}.exe.blockmap"`,
    `"release/Git Repo Manager ${newVer}.exe"`,
    `"release/Git Repo Manager ${newVer}.msix"`,
    `"release/latest.yml"`
  ].join(' ')
  try { run(`gh release create v${newVer} --title "${title}" --notes-file "${noteF}" ${files}`); console.log(`  → https://github.com/uaison/git-repo-manager/releases/tag/v${newVer}  ✓`) }
  catch { console.log(`  ✗ gh release create 失败 — tag 可能还没 push 上 GitHub`); console.log(`    push 成功后重跑:\n    gh release create v${newVer} --title "Git Repo Manager v${newVer}" ${files}`) }
}

// ── 汇总 ──
console.log(`\n${'═'.repeat(60)}\n  🎉 v${newVer} 发版完成！\n${'═'.repeat(60)}
  📦 release/ 产物:
     Git Repo Manager ${newVer}.exe
     Git Repo Manager Setup ${newVer}.exe
     Git Repo Manager ${newVer}.msix              ← Partner Center
     Git Repo Manager Setup ${newVer}.exe.blockmap
     latest.yml

  📝 GitHub Release notes:
     ${ghPath}

  📝 Partner Center 提交说明 (直接粘贴):
     ${pcPath}

  🌐 隐私/协议 (GitHub Pages 自动托管):
     https://uaison.github.io/git-repo-manager/privacy.html
     https://uaison.github.io/git-repo-manager/eula.html

  🛒 Partner Center 你自己:
     1. 上传 .msix
     2. 打开 partner-center-submission-v${newVer}.md，粘贴 zh-CN / en-US 更新说明
     3. 填上面的隐私政策 URL
     4. Submit for certification
`)
