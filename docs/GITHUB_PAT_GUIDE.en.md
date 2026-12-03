# GitHub Personal Access Token (PAT) Generation Guide

> **This document is intended for users of the [Git Repo Manager](https://github.com/uaison/git-repo-manager) desktop application**
> 
> Git Repo Manager performs all remote repository read/write operations through the GitHub REST API (local commits/pushes go through the system `git`).
> To do this, you need a **Personal Access Token (PAT)** for authentication.

---

## 1. Choosing a PAT Type

GitHub offers two types of PATs. We recommend using a **Fine-grained Token**, as it is more secure:

| Feature | Fine-grained Token (Recommended) | Classic Token |
|---------|----------------------------------|---------------|
| Permission scope | Can be scoped down to individual repositories | All or nothing |
| Permission granularity | Can individually toggle Contents / Issues / Pull Requests, etc. | Can only select broad bundles like repo / admin |
| Modifiable after creation | ❌ Can add or remove repositories and permissions anytime | ✅ Can only be deleted and recreated |
| Expiration reminder | ✅ Yes | ✅ Yes |
| Security risk | Low (least-privilege principle) | High (if leaked, everything is compromised) |

**Conclusion: Strongly recommended to use Fine-grained Token.**

---

## 2. Steps to Generate a Fine-grained Token

### 1. Open GitHub Settings

Direct URL: [https://github.com/settings/tokens?type=beta](https://github.com/settings/tokens?type=beta)

Or navigate manually: **Top-right avatar** → **Settings** → Scroll to bottom of the left sidebar → **Developer settings** → **Personal access tokens** → **Fine-grained tokens**

### 2. Click "Generate new token"

### 3. Fill in Basic Information

| Field | Suggestion |
|-------|------------|
| **Token name** | `Git Repo Manager` (use any name you can recognize) |
| **Expiration** | We recommend `90 days` or a custom value; `No expiration` is available but **carries security risks** |
| **Resource owner** | Select your own username (personal account) or your organization |

### 4. Choose Repository Scope

| Option | When to Use |
|--------|-------------|
| **Only select repositories** | ✅ **Recommended**, check only the repositories you want to manage |
| **All repositories** | Choose carefully — this grants excessive permissions |

> 💡 If you only need Git Repo Manager to work with a handful of repositories, pick the first option and then click through to select which ones.

### 5. Choose Permissions (Critical Step)

Scroll down to the **Permissions** section, then configure each permission under **Repository permissions**:

```
Repository permissions 👇

Contents:              Read and Write   ← ⭐ Required! Read/write repository files and commit code
Metadata:              Read-only       ← ⭐ Required! Read repository info (defaults to Read-only)
Pull requests:         Read and Write   ← Optional: if you want to create / manage PRs via the API
Issues:                Read and Write   ← Optional: if you want to manage Issues
Commit statuses:       Read-only       ← Optional: view CI status
Webhooks:              No access       ← Leave disabled
Administration:        No access       ← Leave disabled
Packages:              No access       ← Leave disabled
Pages:                 No access       ← Leave disabled
Actions:               No access       ← Leave disabled
...keep everything else at No access
```

> ⚠️ **Minimum required = Contents (Read and Write) + Metadata (Read)**
> 
> If you only use Git Repo Manager to browse and edit code, these two permissions are sufficient.

### 6. Generate the Token

Click the large green **Generate token** button at the bottom of the page.

### 7. Copy and Save Immediately ⚠️

The token is displayed only **this once!** It will never be visible again after you refresh the page.

Format example:
```
github_pat_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```
(The above is a placeholder. Do not paste someone else's real token here.)

> 📋 Copy to clipboard right away → open Git Repo Manager → paste into the Token input field on the login page → press Enter to log in

---

## 3. Generating a Classic Token (Legacy Method — Not Recommended)

If certain older projects only accept Classic Tokens, follow these steps:

1. Visit [https://github.com/settings/tokens](https://github.com/settings/tokens)
2. Click **Generate new token (classic)**
3. Enter a Note like `Git Repo Manager`, then choose an Expiration
4. Select permissions (the simplest approach):

```
✅ repo          Full control of private repositories    ← select at least this one
   ☐ repo:status
   ☐ repo_deployment
   ☐ repo:public_repo
   ☐ repo:invite
   ☐ repo_administration
   
(leave all others unchecked)
```

5. Click **Generate token** → copy and save

---

## 4. What to Do If Your Token Is Leaked

1. Immediately go to [https://github.com/settings/tokens](https://github.com/settings/tokens)
2. Find the leaked token and click **Delete** on the right
3. Generate a new token following this guide
4. Open Git Repo Manager → click **Sign Out** in the top right → log back in with the new token

> 🔒 Best practices:
> - Keep your token stored locally only, encrypted using system credentials (Windows DPAPI) at rest — never in plaintext
> - Do not embed your token in code or share it in chat groups
> - If you suspect a token has been compromised, delete and regenerate it immediately

---

## 5. How to Use Git Repo Manager

### First Launch

1. Double-click **Git Repo Manager 1.0.0.exe** (portable) or **Git Repo Manager Setup 1.0.0.exe** (installer)
2. You will see the login page
3. Paste the token you just copied
4. Click **Sign in and Verify**
5. You will be redirected to the repository list → start using it!

### Subsequent Launches

Your token is already saved locally in encrypted form (`%APPDATA%\git-repo-manager\`). The app will log you in automatically next time — no need to enter it again.

### Changing Token / Signing Out

1. Click **Sign Out** in the top right of the repository list page
2. Restart the app → back to the login page → paste the new token

---

## 6. Frequently Asked Questions

### Q: After pasting the token, I see "Bad credentials" or a 401 error

A: Possible causes:
- The token was copied incompletely (missing the beginning or end)
- You accidentally copied surrounding quotes `""` or markdown formatting

Solution: Go back to [Settings → Tokens](https://github.com/settings/tokens), generate a new one, and **paste it character by character manually**.

### Q: I can't see one of my repositories with a Fine-grained Token?

A: Check the following:
- Did you select the correct Resource owner? (e.g., for an organization-owned repository, you must select the organization as the owner)
- Did you include that repository in Repository access?
- In permissions, **Contents must be set to Read and Write**

### Q: What should I do when my token expires?

A: Git Repo Manager will return 401 on the next API request. You need to:
1. Go to Settings → Tokens and delete the old one (if it's still there)
2. Generate a new one
3. Sign out of the app → paste the new token

### Q: Why not just use my account password directly?

A: GitHub **has completely disabled password authentication** since 2021. All API requests (including `git clone/push`) must now use a PAT or SSH key.

---

## 7. Minimum Permissions Reference Table

Below is the list of **minimum required permissions** for each Git Repo Manager feature. Select only what you need:

| Feature | Required Permission |
|---------|---------------------|
| 🔐 Login & verification | Metadata (Read) |
| 📂 Browse repository contents | Contents (Read) |
| 📄 Edit + single-file commit | Contents (Write) |
| ⬇ Pull (download as zip) | Contents (Read) |
| 🚀 Multi-file push (Git DB) | Contents (Write) |
| 🔍 Search public repositories | No additional permissions needed (public search uses anonymous rate-limiting) |
| 🐛 Issue management | Issues (Write) |
| 🔀 PR management | Pull requests (Write) |

> **In short: Contents (Read and Write) + Metadata (Read)** = covers all core features of Git Repo Manager.

---

*Last updated: 2026-11-18 · Compatible with Git Repo Manager v1.0.0*
