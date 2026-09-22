# ThunderLink Code development

Windows x64, Git for Windows, Node 24 and npm are required. From the repository root:

```powershell
npm ci
npm ci --prefix desktop/code --ignore-scripts
npm run code:start
```

The pinned node-pty package includes its Windows x64 N-API prebuild. This package uses those binaries, not an unverified ABI rebuild. Monaco, xterm and all renderer assets are local; no CDN is needed.

```powershell
npm test
npm run code:test:terminal
npm run code:pack
npm run code:dist
```

`code:pack` produces the unpacked Windows application. `code:dist` produces `release/code/ThunderLink-Code.exe`. Close the application before repackaging. The portable executable is an unsigned development preview, not a signed 1.0 release or installer.

The app uses the existing ThunderLink account service. Sign in through the bottom-left account menu. Tokens remain in the main process and are encrypted by Electron safeStorage. Projects, drafts, local coding conversations, window state and settings live under `%APPDATA%/ThunderLink Code`; moving/updating the portable executable preserves them.

Choose project → New project → Add opens a native directory picker. A project uses one source root. Files, Changes and Terminal open the workspace beside the conversation. Git is read-only at this phase. File APIs exclude credential files, Git metadata, links/junctions and paths outside the root. External edits cause a save conflict instead of silent overwrite. Terminal commands run with the Windows user's permissions; the project directory is their starting location, not an operating-system sandbox.

For automated backend fixture tests, `THUNDERLINK_CODE_DATA` may point at a disposable absolute data directory. Never point verification at a user's real source tree. The terminal acceptance check creates and removes its own temporary directory and verifies actual PowerShell processes exit.

Known foundation limits: Windows x64 only; text files up to 1 MiB, 30 tabs and 100 local conversations per project; bounded literal search; only empty directories can be deleted; no cloud sync of local project drafts. Filesystem checks do not defend against a hostile external process racing directory replacements at the OS level. Signing, installer, secure update service and clean-machine certification remain Phase 10 work.
