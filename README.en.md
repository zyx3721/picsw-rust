<div align="center">

<h1>PicBed Switcher Desktop</h1>

<p><b>Markdown image URL migration, on your desktop</b> — GitHub · Gitee · Tencent COS · Aliyun OSS · Qiniu · Baidu BOS · Huawei OBS · Upyun · MinIO · EasyImage</p>

<p><a href="README.md">简体中文</a> · <b>English</b></p>

Swapping image hosts means editing every Markdown document link by hand — one URL at a time.  
PicBed Switcher Desktop puts that batch-conversion power into a desktop app: a Rust + Tauri 2 core, a Vue 3 workspace and SQLite.  
One installer is all it takes — no login, no deployment, no open ports, fully usable offline.  
Your documents, conversion history and image-host credentials stay on your own disk; credentials are stored with AES-256-GCM encryption.

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?labelColor=1f2937" alt="MIT License"></a>
  <a href="https://tauri.app/"><img src="https://img.shields.io/badge/Tauri-2-24C8D8?logo=tauri&logoColor=white&labelColor=1f2937" alt="Tauri 2"></a>
  <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/Rust-1.80%2B-DEA584?logo=rust&logoColor=white&labelColor=1f2937" alt="Rust 1.80+"></a>
  <a href="https://vuejs.org/"><img src="https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white&labelColor=1f2937" alt="Vue 3"></a>
  <a href="https://www.sqlite.org/"><img src="https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white&labelColor=1f2937" alt="SQLite"></a>
</p>

<p>
  <b><a href="#preview">Preview</a></b> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#tech-stack">Tech stack</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#build--install">Build &amp; install</a> ·
  <a href="#supported-image-hosts">Hosts</a> ·
  <a href="#data-and-security">Security</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#repository-layout">Layout</a> ·
  <a href="#documentation">Docs</a>
</p>

</div>

---

## Preview

### Workspace

| Desktop workspace (Convert / Local upload / Configs / Records) |
| :----------------------------------------------------------: |
|             ![home](.github/images/picsw-en.png)             |

## What It Does

- **Multi-host support** — GitHub, Gitee, Tencent Cloud COS, Aliyun OSS, Qiniu Kodo, Baidu BOS, Huawei OBS, Upyun, MinIO and EasyImage, plus self-hosted services with generic upload APIs.
- **Document conversion**
  - Upload Markdown documents to detect image URLs and their hosts, pick a target host, and batch-convert in one click to generate new documents for download.
  - A new "Choose Folder" entry imports `.md` files from the current folder only or recursively from subfolders, with no limit on the number of documents.
  - Importing the same path again is skipped; documents with the same filename in different subfolders are kept and show their relative paths; queue items can be removed one by one or cleared with one click (icon-only button with centered tooltip), and the queue cannot be edited while a task is running.
  - The queue toolbar provides a status filter dropdown and fixed-width filename search box for Pending / Success / Partially done / Failed filtering, with real-time search matching, highlighting and positioning; switch matches with the arrow buttons or keyboard arrow keys, and clearing the search returns the queue to the top.
  - With no status selected, the clear button clears the whole queue; with a status selected, it deletes only documents in that status, and both the tooltip and confirmation dialog reflect the filtered scope.
  - After conversion you can preview or download documents individually, or use "Download All Results" to export them with their relative folder structure.
  - Documents imported from a folder have an "Open File Location" button that reveals the original file in the system file manager.
  - "Replace All" below it writes the converted results back to documents imported from a folder; files added by file picker, drag-and-drop or paste have no source path and are skipped with a notice.
  - Backing up originals as `.bak` is optional and off by default.
  - A single image failure does not abort the document: failed images keep their original URLs and are listed in the document card, and the document is marked "partially done"; only a document whose images all fail is marked failed.
  - A document with no images is marked "skipped", not failed, and is counted separately in the task progress statistics.
  - Images already in the target host account (same repository and branch, same bucket and region, same MinIO endpoint and bucket, or same EasyImage host) are checked for accessibility and skipped instead of re-uploaded, shown in a separate info-colored category.
  - Inaccessible URLs are reported as problem images; custom domains and Upyun are not skipped.
- **Local upload**
  - Detects local image references (relative paths, absolute paths, `<img>` tags), uploads them to the target host and replaces them with remote URLs automatically.
  - The document list and local image sources can both be cleared at once with icon-only buttons and centered tooltips; the image / matched / missing counters are clickable filters, with unmatched references listed separately.
  - The document list supports real-time filename search and status filtering (Pending / Success / Partially done / Failed) with highlighted matches and automatic positioning; switch matches with the arrow buttons or keyboard arrow keys, and clearing the search returns the queue to the top; the clear button is icon-only with a centered tooltip and deletes only the selected status when a filter is active.
  - Duplicate document filenames and duplicate image files are skipped, identical image content is uploaded only once per task, the document card notes the duplicate count after the unique reference count, and the list header sums the document count, total local references and duplicates.
  - "Choose Folder" asks whether to search subfolders recursively and records the original and relative paths for documents imported from a folder; files added by picker or drag-and-drop do not record a path.
  - Folder-imported document cards show the relative path and an "Open File Location" button; uploaded or dragged documents keep no such button.
  - "Download All Results" and "Replace All" sit side by side on the right; "Replace All" writes upload results back to folder-imported originals with the same confirmation dialog as batch conversion, including optional `.bak` backups.
  - Image "Choose Directory" uses the system folder picker and an in-app confirmation instead of the browser's native folder-upload prompt.
  - A failed image does not abort the document, with problematic images and errors shown in the document card.
  - Completed uploads keep their status, match counts and downloadable results after a restart, while the local image files themselves are not persisted.
- **Task queue**
  - Batch conversion, local upload and image download all run as persisted tasks consumed by a background worker, with document-level concurrency (3) inside each task; GitHub/Gitee uploads to the same repository branch are serialized.
  - Queued tasks resume automatically after an app restart; interrupted tasks can be resumed from the progress dialog (only unfinished work is retried) or cancelled, including while running; interrupted dialogs have no Close button and require Resume or Cancel.
  - Progress is visible at any time, including per-document image progress bars for all three task types; switching tabs keeps each workspace's documents, images and results intact.
  - The task progress window shows three image counters (processed / deduplicated / total), each with a centered tooltip; batch conversion, local upload and image download share this format.
  - Task progress dialog and bottom-right task list titles/details update live when switching between Chinese and English; the dialog is 680px wide so the four stat cards stay on one row, and task list titles use a 14px font size.
  - Task windows can be minimized with the bottom-left button into a bubble that stays in the bottom-right corner; when there are no tasks, clicking it shows an empty state. The badge shows the number of active tasks, and clicking a task restores its window; finished tasks stay in the list for review and can be cleared in one action, which also removes the finished task records from the database.
  - The task window list and task windows restored from that list are stored in SQLite `workspace_states` / `workspace_state_chunks`, so finished task records survive an app restart; running and interrupted tasks follow the existing task restore flow.
  - Queue state for batch conversion, local upload and image download plus the task window list is stored in SQLite `workspace_states` / `workspace_state_chunks` in 4MB chunks, free of WebView local-storage and single SQLite value limits with no business-level queue size cap; legacy localStorage data is migrated automatically on first launch and then cleared.
  - Finished tasks drop their stored payload when they end; startup, clearing finished tasks and deleting history records clean up and reclaim free database pages, and the WAL log is capped at 16MB and truncated when the app exits.
- **Filename formatting** — Object paths support `{y}`, `{m}`, `{d}`, `{doc}`, `{hash}`, `{random}`, `{rand:N}`, `{timestamp}` and more, for date folders, document folders, content hashes or custom templates.
- **Host configuration** — Add, edit, copy, delete and test host configurations, with a default host; copying fills the form with the saved values and names it "original - Copy", and saving creates a new config; secrets are stored encrypted and masked in the UI.
- **Conversion history** — Records source/target hosts, status and image counts for every conversion, with success / partially done / failed / skipped status filters, batch deletion, search and time-range filters, one-click filter clearing, plus per-image replacement details.
  - Table columns adapt to the current language and content with single-line headers and status badges; long filenames truncate with an ellipsis and show a full-name tooltip, and timestamps use `YYYY/MM/DD HH:mm:ss` consistently.
  - The Refresh button reloads the list and reports the current total.
- **Image download**
  - Upload a Markdown containing remote images: all URLs are detected, labeled by host type, and can be batch-downloaded to a directory of your choice.
  - "Choose Folder" imports Markdown documents from the current folder or recursively from subfolders; folder-imported documents keep their relative paths.
  - The document list has a status filter dropdown and fixed-width filename search box for Pending / Success / Partially done / Failed filtering, live match highlighting, and arrow-key / button navigation; with a status selected, the clear button deletes only documents in that status, otherwise it clears all.
  - Documents can be cleared at once; the image / success / failed / skipped counters are clickable filters, and the download dialog shows per-document image progress.
  - The document card shows the remote image total and notes the duplicate count, and the list header sums the document count, total remote images and duplicates.
  - When a file with the same name already exists, the download is skipped instead of overwriting or adding a numeric suffix, and the skipped count is reported.
  - Documents and image lists survive a restart; if a download is interrupted, restarting restores the queue, directory and completed results so you can resume or cancel.
  - Documents that already processed all images keep their state on resume or cancel instead of running again; without an active download task the directory resets to empty after a restart.
  - Analyze documents re-detects every document and reports the document and remote-image counts, including duplicates.
- **Cloud sync**
  - Connect a private GitHub Gist and back up all image-host configurations encrypted with your sync password; changes auto-upload after 3 seconds, manual sync is available anytime, and Gist revisions can be browsed, previewed and restored in one click.
  - After an app restart the remembered password unlocks automatically and syncs the cloud once; on another device, connect and unlock with the same password to align.
  - Only ciphertext ever reaches the cloud (zero-knowledge).
  - The status row shows how the last synced version compares with the latest cloud version, and automatic sync failures are flagged with the reason on hover.
  - If the token expires or is revoked, the app flags the authorization as invalid; you can re-validate the stored token first and reconnect from any tab only when needed, keeping your data and sync password intact.
- **About page**
  - Card-based view of the app version with project, issue-feedback and release-notes entries, plus one-click access to the repository.
  - Includes a built-in update checker that runs silently on every launch (can be turned off in-page); a new version shows a bottom-right prompt that opens the About page.
  - In-app updates show real-time download progress and SHA-256 verification, then install automatically by platform: Windows installer silent install and portable self-replacement, Linux deb/rpm privileged install and portable replacement, macOS dmg mount-and-replace of the `.app` bundle and portable replacement.
  - If any step fails, retry or open the downloaded package for a manual install.
  - A "When closing the window" row chooses the close behavior (ask each time / minimize to tray / quit), and the remember-my-choice checkbox in the close dialog writes to that same setting.
  - Minimizing to tray keeps tasks running in the background; an open task window is first tucked into the bottom-right bubble, so restoring the app does not pop it up again. Quitting interrupts running tasks, which are shown as interrupted after a restart.
- **Light & dark theme** — Toggle between light and dark themes with the top-right button; the icon follows the current theme and the preference is remembered across launches. The light theme keeps the classic look, while the dark theme covers every tab, dialog, table and tooltip.
- **Chinese & English UI** — Switch between 中文 and English from the top-right button; the preference is remembered. UI copy, picbed type and config field names, operation messages, task status, task progress window and task list titles, the window title and dialogs all switch live with the selected language; user-facing backend errors are translated through fixed phrase mappings, while external service text stays as-is.
- **Single instance** — Launching the app again while it is already running silently exits the second instance — no window, no focus stealing.
- **GitHub acceleration** — Optionally download GitHub images through gh-proxy-style mirrors for better batch success rates.

**It is not** an image host itself, nor an image-compression or CDN tool: PicBed Switcher Desktop handles "batch migration and replacement of image URLs in documents" — it never proxies image traffic, caches images, or modifies originals.

The same host-swap scenario, side by side:

| Scenario | By hand | With PicBed Switcher Desktop |
| --- | --- | --- |
| Switching hosts | Edit every link in every document | Pick a target host, batch-convert once |
| Changing repo / domain | Find-and-replace is error-prone | Hosts and URLs are detected automatically |
| Local images | Upload manually, then edit links | Local upload replaces them with remote URLs |
| Progress | Half-done and lost track | Persisted queue keeps running across restarts |
| History | Nothing to look back at | Every replacement detail is recorded |
| Host credentials | Scattered across scripts | Stored AES-256-GCM encrypted in the local database |

## How It Works

```text
  ┌────────────────────────────────────────┐
│  Tauri window (system WebView)            │
│  Vue 3 workspace: convert · upload ·      │
│  configs · records                        │
└────────────────┬───────────────────────┘
                 │  Tauri IPC (invoke, no open ports)
                 ▼
┌────────────────────────────────────────┐
│  Rust core                               │
│  conversion engine · uploaders ·         │
│  AES-GCM encryption                      │
│  task queue (tokio mpsc + SQLite)        │
└────────────────┬───────────────────────┘
                 ▼
   SQLite (picbed.db in the data folder next to the executable)
```

- **Who does what** — The Vue workspace handles picking documents, choosing hosts and showing progress and results; document parsing, URL detection, image upload and replacement, and task scheduling all happen in the Rust core.
- **Where data lives** — SQLite is the source of truth for host configurations, conversion tasks and history; host secrets are stored AES-256-GCM encrypted with the same key derivation as the web edition.
- **Task queue** — Tasks are first persisted to SQLite, then fed into an in-memory queue consumed by a background worker, converting documents within a task concurrently (3 at a time; GitHub/Gitee writes to the same repository branch are serialized); on startup, tasks still queued are re-enqueued automatically.
- **Network exposure** — Frontend and backend talk over Tauri IPC, so the app never listens on any TCP port; outbound HTTPS happens only when talking to image-host APIs.

## Tech Stack

| Layer | Choice |
| --- | --- |
| App framework | [Tauri 2](https://tauri.app/) (Rust core + system WebView) |
| Backend language | Rust 1.80+ (tokio async runtime) |
| Database | SQLite ([rusqlite](https://github.com/rusqlite/rusqlite), WAL mode) |
| Image upload | [reqwest](https://github.com/seanmonstar/reqwest) + self-implemented S3 SigV4 signing |
| Encryption | AES-256-GCM ([RustCrypto](https://github.com/RustCrypto)) |
| Frontend | Vue 3 + TypeScript |
| Build tool | [Vite](https://vite.dev/) |
| Icons | Lucide |
| Installers | NSIS (Windows), dmg (macOS), deb & rpm (Linux) |

## Quick Start

Local development requires **Rust 1.80+** and **Node.js 22+**; Windows ships with WebView2, while Linux needs WebKitGTK installed first.

```bash
git clone https://github.com/zyx3721/picsw-rust.git
cd picsw-rust
npm install
npm run tauri dev
```

The first run compiles the Rust core (a few minutes), then opens the app window; both frontend and Rust changes hot-reload.

On Linux, install system dependencies first:

```bash
sudo apt-get install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Checks and tests:

```bash
npm run type-check           # Frontend type check
cd src-tauri && cargo test   # Rust unit tests
```

## Build & Install

### Option 1: Download a Release installer (recommended)

Head to the [GitHub Releases](https://github.com/zyx3721/picsw-rust/releases) page and grab the installer for your OS and CPU architecture:

| Your machine | Download |
| --- | --- |
| Windows x86_64 | `PicBed Switcher_<version>_x64-setup.exe` |
| Windows ARM64 | `PicBed Switcher_<version>_arm64-setup.exe` |
| macOS Intel | `PicBed Switcher_<version>_x64.dmg` |
| macOS Apple silicon | `PicBed Switcher_<version>_aarch64.dmg` |
| Ubuntu / Debian desktop amd64 | `PicBed Switcher_<version>_amd64.deb` |
| Ubuntu / Debian desktop arm64 | `PicBed Switcher_<version>_arm64.deb` |
| Fedora / RHEL desktop amd64 | `picbed-switcher_<version>_amd64.rpm` |
| Fedora / RHEL desktop arm64 | `picbed-switcher_<version>_arm64.rpm` |
| Windows portable amd64 | `picbed-switcher_<version>_windows_amd64.zip` |
| Windows portable arm64 | `picbed-switcher_<version>_windows_arm64.zip` |
| macOS portable Intel | `picbed-switcher_<version>_macos_amd64.tar.gz` |
| macOS portable Apple silicon | `picbed-switcher_<version>_macos_arm64.tar.gz` |
| Linux portable amd64 | `picbed-switcher_<version>_linux_amd64.tar.gz` |
| Linux portable arm64 | `picbed-switcher_<version>_linux_arm64.tar.gz` |

Windows installers support `/S` silent installation; every installer is built by CI on its native architecture, and pushing a `v*` tag creates a Release with all artifacts attached.

### Option 2: Build from source

```bash
npm run tauri build
```

Artifacts land in `src-tauri/target/release/bundle/`: NSIS installers on Windows, dmg on macOS, deb and rpm on Linux (local rpm bundling requires `rpmbuild`).

## Supported Image Hosts

| Host | Required configuration |
| --- | --- |
| GitHub | Personal Access Token, repository |
| Gitee | Private Token, repository |
| Tencent Cloud COS | SecretId, SecretKey, bucket |
| Aliyun OSS | AccessKeyId, AccessKeySecret, bucket |
| Qiniu | AccessKey, SecretKey, bucket |
| Baidu BOS | AccessKeyId, SecretAccessKey, bucket, region |
| Huawei OBS | AccessKeyId, SecretAccessKey, bucket, region |
| Upyun | Service, operator, password, acceleration domain |
| MinIO | Endpoint, AccessKey, SecretKey, bucket (optional region, SSL, public domain) |
| EasyImage | API URL, Token |
| Other hosts | Any upload API with API URL + Token |

All hosts except EasyImage support a custom "filename format":

- Available variables: `{y}`, `{m}`, `{d}`, `{hash}`, `{origin}`, `{name}`, `{filename}`, `{doc}`, `{ext}`, `{random}`, `{rand:N}`, `{timestamp}`.
- `{doc}` preserves spaces in the document name, including consecutive spaces; other unsafe characters are replaced with `-`.
- Combine them for date folders, document folders, content hashes or custom templates.
- See the [User Guide](docs/manual.md) (Chinese) for the full reference and examples.

## Data & Security

```text
Open the app and go — no login
        +
Image-host tokens/keys stored AES-256-GCM encrypted, masked in the UI
        +
Frontend and backend talk over Tauri IPC — no TCP ports listened on
        +
Everything stays in the data folder next to the executable, ready to back up
```

- **All data is local**
  - Configurations, queue state, tasks and history live in the `data` folder next to the executable (`<app folder>\data\picbed.db` on Windows, identical for installer and portable builds); no business data is ever uploaded.
  - When upgrading from an older version, existing data in `%APPDATA%\com.picsw.desktop` is migrated into `data` on first launch and the old folder is removed.
- **Encrypted secrets** — Image-host tokens/secret keys are stored encrypted and masked when displayed.
- **Zero-knowledge cloud sync**
  - Cloud sync covers image-host configurations only: they are encrypted with a key derived from your sync password (AES-256-GCM) before reaching a private GitHub Gist, so the cloud only ever holds ciphertext.
  - The sync password is remembered in the local secret store (OS keychain first, falling back to a machine-bound encrypted file) and can be locked out with one click in the sync panel; the GitHub token lives in the OS keychain (falling back to a machine-bound encrypted file when unavailable).
  - Connecting supports device authorization flow (see the [GitHub OAuth App & Device Flow Guide](docs/github-oauth-device-flow.md) — keep Token expiration disabled in the OAuth App, otherwise access tokens expire after 8 hours) or a personal access token.
- **Regular backups** — Close the app and back up `picbed.db` (plus its `-wal` / `-shm` files) from the `data` folder next to the executable.
- **Regular backups** — Close the app and back up `picbed.db` (plus its `-wal` / `-shm` files) from the `data` folder next to the executable.

## FAQ

**What if a conversion fails?**

Check in order: host configuration, token/secret validity, network connectivity, and host API rate limits; the error summary in the record details gives the specific cause.

**How do I back up data?**

Close the app and back up `picbed.db` (and its `-wal` / `-shm` files) from the `data` folder next to the executable; to migrate, restore the backup into the same relative location on the new machine.

**Which local image references are supported?**

Relative paths (`./images/a.png`, `images/a.png`), Windows absolute paths and `<img src="...">` tags; `http://` / `https://` remote URLs are kept as-is — use batch conversion to rewrite remote URLs.

**Is data shared with the web edition?**

Host configurations use the same encryption as the web edition, but storage differs (PostgreSQL there, SQLite here); there is no direct migration tool yet — simply re-add your host configurations in the desktop app.

**macOS reports the app as damaged and can't be opened — what should I do?**

This is macOS Gatekeeper blocking an unsigned app, not actual corruption (the app is not yet signed and notarized with an Apple Developer certificate). Run the following command in Terminal to remove the quarantine attribute, then open the app normally:

```bash
sudo xattr -rd com.apple.quarantine "/Applications/PicBed Switcher.app"
```

This is especially common on Apple silicon Macs; the portable tar.gz archives usually do not trigger this prompt. Versions installed through the in-app "Check for Updates" flow automatically remove the quarantine attribute and apply ad-hoc signing, so the command does not need to be run again after an update; the first installation still requires it once.

## Repository Layout

```text
picsw-rust/
├── src-tauri/                Rust backend & Tauri configuration
│   ├── src/
│   │   ├── lib.rs            App entry & command registration
│   │   ├── main.rs           Executable entry
│   │   ├── commands/         Tauri command layer (configs / convert / files / updates)
│   │   ├── engine.rs         Conversion engine (remote & local upload)
│   │   ├── uploader/         Image-host uploaders (S3 SigV4 / REST / USS)
│   │   ├── task_queue.rs     Task-queue worker & local task files
│   │   ├── markdown.rs       Image extraction / host detection / URL replacement
│   │   ├── crypto.rs         AES-256-GCM config encryption
│   │   ├── db.rs             SQLite connection & schema
│   │   ├── paths.rs          Runtime folder resolution (portable data/webview on Windows, legacy migration)
│   │   ├── models.rs         Data models
│   │   ├── types_def.rs      Image-host metadata
│   ├── icons/                App icons and installer images (source image: app-icon.png)
│   ├── tauri.conf.json       Tauri bundling & window configuration
│   └── Cargo.toml
├── src/                      Vue 3 frontend
│   ├── components/           Workspace panels & dialogs
│   ├── composables/          State orchestration (incl. useTheme for light/dark theme)
│   │   └── workspace/        Convert / local upload / configs modules (request.ts is the IPC layer; queueSearch.ts handles queue search)
│   ├── i18n/                 Chinese/English dictionaries, error mapping, and the t() function
│   ├── App.vue               Root component
│   ├── main.ts               Frontend entry
│   └── style.css             Global styles
├── public/                   Static assets (favicon)
├── .env.example              Cloud-sync client_id config sample (copy to .env)
├── .github/                  GitHub Actions workflows & preview images
├── LICENSE
├── README.md                 简体中文
└── README.en.md              English (this file)
```

## Documentation

| Start here | Then read on |
| --- | --- |
| [Quick start](#quick-start) | Get a dev environment running |
| [Build & install](#build--install) | Download installers or build from source |
| [User Guide](docs/manual.md) | Detailed usage & filename format (Chinese) |
| [GitHub OAuth App & Device Flow Guide](docs/github-oauth-device-flow.md) | Device-flow setup for cloud sync |
| [中文 README](README.md) | 同样的内容，中文版 |

## Release Notes

| Version | Date | Changelog |
| --- | --- | --- |
| v1.0.0 | 2026-09-29 | [verchanglog/v1.0.0.md](verchanglog/v1.0.0.md) |
| v1.1.0 | 2026-09-30 | [verchanglog/v1.1.0.md](verchanglog/v1.1.0.md) |
| v1.1.1 | 2026-09-30 | [verchanglog/v1.1.1.md](verchanglog/v1.1.1.md) |
| v1.2.0 | 2026-09-30 | [verchanglog/v1.2.0.md](verchanglog/v1.2.0.md) |
| v1.2.1 | 2026-10-05 | [verchanglog/v1.2.1.md](verchanglog/v1.2.1.md) |
| v1.2.2 | 2026-10-20 | [verchanglog/v1.2.2.md](verchanglog/v1.2.2.md) |
| v1.2.3 | 2026-10-20 | [verchanglog/v1.2.3.md](verchanglog/v1.2.3.md) |
| v1.2.4 | 2026-10-25 | [verchanglog/v1.2.4.md](verchanglog/v1.2.4.md) |
| v1.2.5 | 2026-11-16 | [verchanglog/v1.2.5.md](verchanglog/v1.2.5.md) |
| v1.2.6 | 2026-11-16 | [verchanglog/v1.2.6.md](verchanglog/v1.2.6.md) |
| v1.2.7 | 2026-11-16 | [verchanglog/v1.2.7.md](verchanglog/v1.2.7.md) |
| v1.3.0 | 2026-11-16 | [verchanglog/v1.3.0.md](verchanglog/v1.3.0.md) |
| v1.4.0 | 2026-11-17 | [verchanglog/v1.4.0.md](verchanglog/v1.4.0.md) |
| v2.0.0 | 2026-11-18 | [verchanglog/v2.0.0.md](verchanglog/v2.0.0.md) |
| v2.0.1 | 2026-11-18 | [verchanglog/v2.0.1.md](verchanglog/v2.0.1.md) |
| v2.0.2 | 2026-11-19 | [verchanglog/v2.0.2.md](verchanglog/v2.0.2.md) |
| v2.0.3 | 2026-12-15 | [verchanglog/v2.0.3.md](verchanglog/v2.0.3.md) |
| v2.0.4 | 2026-12-16 | [verchanglog/v2.0.4.md](verchanglog/v2.0.4.md) |
| v2.0.5 | 2026-12-16 | [verchanglog/v2.0.5.md](verchanglog/v2.0.5.md) |
| v2.1.0 | 2026-12-17 | [verchanglog/v2.1.0.md](verchanglog/v2.1.0.md) |
| v2.1.1 | 2026-12-17 | [verchanglog/v2.1.1.md](verchanglog/v2.1.1.md) |
| v2.1.2 | 2026-12-17 | [verchanglog/v2.1.2.md](verchanglog/v2.1.2.md) |
| v2.1.3 | 2026-12-17 | [verchanglog/v2.1.3.md](verchanglog/v2.1.3.md) |
| v2.2.0 | 2026-12-18 | [verchanglog/v2.2.0.md](verchanglog/v2.2.0.md) |
| v2.3.0 | 2026-12-18 | [verchanglog/v2.3.0.md](verchanglog/v2.3.0.md) |
| v2.4.0 | 2026-12-18 | [verchanglog/v2.4.0.md](verchanglog/v2.4.0.md) |
| v2.5.0 | 2026-12-18 | [verchanglog/v2.5.0.md](verchanglog/v2.5.0.md) |

Build artifacts and release notes for each version are available on the [GitHub Releases](https://github.com/zyx3721/picsw-rust/releases) page.

## Acknowledgements

Thanks to the following open-source projects and communities:

- [Tauri](https://tauri.app/) — Cross-platform desktop app framework
- [rusqlite](https://github.com/rusqlite/rusqlite) — SQLite bindings for Rust
- [reqwest](https://github.com/seanmonstar/reqwest) — HTTP client for Rust
- [RustCrypto](https://github.com/RustCrypto) — AES-GCM and other crypto implementations
- [Vue](https://vuejs.org/) — Progressive JavaScript framework
- [Vite](https://vite.dev/) — Fast frontend build tool
- [Lucide](https://lucide.dev/) — Consistent open-source icon library
- [picbed-switcher](https://github.com/zyx3721/picbed-switcher) — The web edition this project originates from

Thanks also to everyone who contributed code, suggestions and bug reports.

## License

This project is released under the [MIT License](LICENSE). You are free to use, copy, modify, merge, publish, distribute, sublicense and sell it, provided the copyright and permission notices are included in all copies or substantial portions.

## Contact

- **Email**: 416685476@qq.com
- **GitHub Issues**: [zyx3721/picsw-rust/issues](https://github.com/zyx3721/picsw-rust/issues)
- **Project Home**: [github.com/zyx3721/picsw-rust](https://github.com/zyx3721/picsw-rust)

---

**⭐ If this project helps you, please consider giving it a star!**
