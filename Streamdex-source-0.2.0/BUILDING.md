# Building, running and packaging Streamdex

Streamdex is a Windows-focused Electron app. The embedded player uses the
bundled mpv build, `koffi` for the native window calls, and your own TMDB key
and Stremio addons.

## Requirements

- Windows 10 or 11, x64
- Node.js 20 or newer (Node 22 is fine)
- npm (installed with Node)
- PowerShell 5.1 or PowerShell 7

## Get the source

Clone the repository, or copy the project folder, then open PowerShell:

```powershell
Set-Location C:\path\to\streamdex
```

## Install dependencies

```powershell
npm install
```

`npm install` installs Electron, electron-builder and `koffi`.

## Run from source

```powershell
npm start
```

On first launch, open **Settings → Account**, paste your TMDB API key and save
it. The key is verified with TMDB and stored only in
`%APPDATA%\streamdex\config.json`. You can also set it with the `TMDB_KEY`
environment variable.

The player needs `mpv\mpv.exe` in the project folder. The repository/working
copy already includes a Windows mpv build; if yours is missing, download a
Windows build from <https://mpv.io/installation/> and place these files in
`mpv\`:

- `mpv.exe`
- `mpv.com`
- `d3dcompiler_43.dll`
- `fonts.conf`
- `curl-ca-bundle.crt` (the Mozilla CA bundle from <https://curl.se/ca/cacert.pem>; without it, some debrid/addon HTTPS hosts fail TLS verification even though they open in a browser)

## Build the installer and the standalone portable exe

```powershell
npm run dist
```

This creates both Windows x64 targets in `dist\`:

| File | What it is |
| --- | --- |
| `dist\Streamdex-Setup-0.2.0.exe` | NSIS installer. Per-user, lets you choose the folder, creates desktop/Start-menu shortcuts. |
| `dist\Streamdex-0.2.0-portable.exe` | Standalone exe. No installation; extracts its files to a temporary folder when launched. |
| `dist\win-unpacked\Streamdex.exe` | Unpacked build for quick testing. |

Build one target at a time if you prefer:

```powershell
npm run dist:nsis
npm run dist:portable
```

Or build only the unpacked app:

```powershell
npm run pack
.\dist\win-unpacked\Streamdex.exe
```

The installer and portable exe are unsigned by default, so Windows SmartScreen
may warn on first run. If you have a code-signing certificate, set:

```powershell
$env:CSC_LINK = "C:\path\to\certificate.pfx"
$env:CSC_KEY_PASSWORD = "your-password"
npm run dist
```

## Regenerate the app icon

The multi-size icon is generated from code:

```powershell
npm run icon
```

This writes `build\icon.ico` and `build\icon.png`.

## What is bundled

- `main.js`, `preload.js`, `renderer\`, `services\`, `shared\`
- production `node_modules` (`koffi` is unpacked from the asar)
- `mpv\mpv.exe`, `mpv.com`, `d3dcompiler_43.dll`, `fonts.conf`
- `LICENSE`, `THIRD_PARTY_NOTICES.md` and `licenses\`

User data, API keys, addon links and your library are **not** bundled. They
live in `%APPDATA%\streamdex` and stay there when the installer is uninstalled
(delete that folder manually if you want a completely clean reset).

## Clean build

```powershell
Remove-Item -Recurse -Force .\dist, .\node_modules -ErrorAction SilentlyContinue
npm ci
npm run dist
```

`npm ci` uses the committed `package-lock.json`. If `electron-builder` needs to
download NSIS/WinCodeSign again, it will do so on the first build.

## Open source

Streamdex is released under the MIT License; see `LICENSE`.

Bundled mpv is GPL-2.0-or-later. See `THIRD_PARTY_NOTICES.md` and `licenses\`
before redistributing a packaged build. The app is not endorsed or certified by
TMDB.

## One-click build (Windows)

Put `mpv.exe` in the `mpv` folder, close Streamdex, then double-click `build.bat`. The installer and portable exe appear in `dist`.
