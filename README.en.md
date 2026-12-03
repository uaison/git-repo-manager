# Git Repo Manager

> Pure GitHub REST API + local Git desktop repo manager · v1.0.0 · Apache-2.0

## 📌 Background & Purpose

Many intranet / restricted-network environments end up in a "half-open" state: the **Git protocol is blocked** (SSH port 22 and `git://` port 9418 are intercepted), yet **HTTPS access to `api.github.com` works**. In that situation, `git clone` / `git push` from the command line hangs for a long time or fails outright; the official GitHub Desktop, which strongly relies on local Git network protocols, cannot operate either.

Git Repo Manager was designed specifically for this scenario:

- **Use the API whenever possible**: repository browsing, file read/write, and online commits all go through the GitHub REST API (port 443), with no dependency on Git protocol ports.
- **Land what should land**: after downloading a zip, initialize a real Git repository; subsequent commits / pushes / pulls / branch operations go through the system `git`, keeping an authentic traceable history.
- **No silent destruction**: confirm before committing, list pending commits before pushing, choose merge / rebase before pulling.
- **Zero backend**: credentials and configuration are stored only on your local machine, never routed through any self-hosted server.

The goal is not to replicate every Git client feature, but to provide a viable path for everyday collaboration under restricted networks.

## ✨ Features

| Module | Capability |
|--------|------------|
| 🔐 Authentication | Personal Access Token / OAuth Device Flow / Web OAuth (local callback) |
| 📂 Repository list | remote repos, local repos, starred, trending; search, refresh, create, manage (with secondary confirmation for remote deletion) |
| 🌲 File browser | recursive file tree, code preview (theme-aware), single-file history, online edit and commit |
| 📝 Local changes | stage by checkbox, inline diff, commit, push (list pending commits), pull (merge / rebase) |
| 🌿 Branches | switch, create, delete, ahead / behind commit count indicator |
| ⬇ Download & initialize | download branch zip → extract → `git init` → link origin → add to local repo list |
| 🔗 Link remote | bind a local directory to a GitHub repository (supports dropdown selection or manual entry) |

## 🚀 Quick Start

```bash
cd git-repo-manager
npm install            # Requires Node 18+
npm run dev            # Development mode (Vite + Electron)
npm run build          # Build renderer
npm run build:win      # Package Windows (NSIS installer + portable version)
```

Artifacts are located in `release/`:

| File | Purpose |
|------|---------|
| `Git Repo Manager Setup 1.0.0.exe` | Installed version (customizable directory, create shortcut, uninstallable) |
| `Git Repo Manager 1.0.0.exe` | Portable version (single file, no registry writes) |
| `win-unpacked/` | Portable directory — run the exe inside directly |

## 🔑 Three Login Methods

For the full illustrated walkthrough, see **Help → User Guide (F1)** inside the app, or [`electron/help.html`](electron/help.html).

### 1. Personal Access Token (Recommended for getting started)

1. Open [Fine-grained tokens](https://github.com/settings/tokens?type=beta) or [Classic tokens](https://github.com/settings/tokens/new)
2. Fine-grained: under Repository access, select the repositories you need, then **Contents → Read and write**
   Classic: check the entire **repo** category
3. Copy the token after generation (shown only once), and paste it on the login page under "Paste Token" to submit

### 2. OAuth Device Flow (Device code, Client ID only)

1. [Settings → Developer settings → OAuth Apps](https://github.com/settings/developers) → New OAuth App
2. Fill in any Name and Homepage URL; set Callback URL to `https://github.com`
3. **Be sure to check `Enable Device Flow`** (otherwise GitHub returns `device_flow_disabled`)
4. Copy the **Client ID** → save it in the ⚙️ settings on the login page → select "Device Code" → enter the verification code in your browser to authorize

### 3. Web OAuth (Web authorization + local callback)

1. Create a new OAuth App, and set Callback URL exactly to `http://127.0.0.1:8765/callback`
2. Copy the **Client ID** into the ⚙️ settings
3. Select "Web Authorization" → authorize in your browser → the local machine receives the callback on port 8765 to complete login

> If you see a port-in-use error, free port 8765 first. If exchanging the token fails, it usually means a callback address mismatch — switch to the Device Flow method instead.

## 🧭 Usage Tips

- **Local repos · Local changes**: check boxes on the left to stage, view diffs on the right, enter the commit message at the bottom; a confirmation dialog appears before committing.
- **Push**: the dialog lists pending commits and branch mappings. After confirmation, `git push` is executed (HTTPS injects the token automatically, SSH uses local keys).
- **Pull / Update**: choose merge or rebase — the choice is remembered. If there are uncommitted local changes, the app warns about potential risks.
- **Download & Initialize**: one-click conversion of a remote repository into a local repository ready to commit and push, automatically registered under "Local Repos".

## 🏗️ Architecture

```
git-repo-manager/
├── electron/
│   ├── main.js        # Main process: GitHub API, filesystem, git execution, IPC, menu
│   ├── preload.js     # Minimal interface exposed via contextBridge
│   ├── help.html      # Built-in user guide (Help window)
│   └── assets/        # Application icons
├── src/
│   ├── api/github.js  # GitHub REST API wrapper
│   ├── views/         # LoginView / RepoListView / RepoDetailView
│   └── styles/        # Theme variables
├── scripts/           # Post-build processing (writes exe icon)
└── docs/              # Supplementary documentation
```

Tech stack: Electron 33 · Vue 3 Composition API · Vite 5 · Native CSS theme variables · Local Git CLI.

## 🛡️ Network Strategy

- Browsing and online commits: only `api.github.com` (443) needed
- Snapshot downloads: `codeload.github.com` (443)
- Local Git push / pull: HTTPS (with injected token) or SSH (local keys)
- No dependency on ports 22 / 9418; no self-hosted proxy required

## 📄 Documentation

- [Three login methods & app usage guide](electron/help.html) (opened with F1 inside the app)
- [Personal Access Token guide](docs/GITHUB_PAT_GUIDE.md)

## 📝 License

Apache License 2.0 (see [LICENSE](LICENSE); attribution info in [NOTICE](NOTICE))
