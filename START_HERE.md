# Start here

This is the Streamdex source package. It contains only code, build files and
documentation — **no TMDB API key, addon links, cookies, cache, library,
watch history or personal settings are included**.

## What you need

- Windows 10 or 11 (x64)
- Node.js 20 or newer
- PowerShell

## 1. Unzip and open PowerShell

```powershell
Set-Location C:\path\to\Streamdex-source-0.2.0
```

## 2. Install the JavaScript dependencies

```powershell
npm install
```

This installs Electron, electron-builder and koffi.

## 3. Add mpv

The source zip deliberately leaves out the 121 MB mpv binary. Streamdex needs
these files in the `mpv\` folder:

- `mpv\mpv.exe`
- `mpv\mpv.com`
- `mpv\d3dcompiler_43.dll`
- `mpv\mpv\fonts.conf`
- `mpv\curl-ca-bundle.crt`

Copy the `mpv` folder from your existing Streamdex installation, or download a
Windows mpv build from <https://mpv.io/installation/> and arrange the files as
above. Keep `curl-ca-bundle.crt` next to `mpv.exe`; without it, some debrid and
addon HTTPS hosts fail certificate verification in mpv even though the same URL
opens in a browser.

If you use the packaged installer or portable exe, mpv is already included —
you can skip this step.

## 4. Run from source

```powershell
npm start
```

On first run, Streamdex opens Settings. Add your own TMDB key under
**Settings → Account**. You can also set it with the `TMDB_KEY` environment
variable. Add your own Stremio addons under **Settings → Addons**.

## 5. Build the installer and standalone exe

```powershell
npm run dist
```

Outputs in `dist\`:

- `Streamdex-Setup-0.2.0.exe` — per-user installer
- `Streamdex-0.2.0-portable.exe` — standalone exe, no installation
- `win-unpacked\Streamdex.exe` — unpacked build for testing

Individual targets:

```powershell
npm run dist:nsis
npm run dist:portable
npm run pack
```

The builds are unsigned, so Windows SmartScreen may warn on first launch.

## Where your data lives

Your personal data is never written into this source folder. It lives in:

```text
%APPDATA%\streamdex\
```

That includes `config.json` (TMDB key and addon links), `library.json`,
`assistant.json`, `window.json` and saved player volume. Back it up separately.
The uninstaller does **not** delete it.

## Defaults relevant on Windows

- **Settings → Playback → Troubleshooting → D3D11 flip-model workaround for
  embedded video** is on by default; it fixes black video flashes on some
  D3D11 drivers.
- **Disable GPU acceleration for Streamdex’s UI** is on by default; it keeps
  the interface stable when it loses focus. mpv still uses its own GPU path
  for video.

Changing the UI setting requires a restart. The flip setting applies the next
time the player opens. If playback is silent, choose the output you actually
hear under **Settings → Playback → Audio output**; Streamdex follows the Windows
default device otherwise.

## More documentation

- `README.md` — features and usage
- `BUILDING.md` — full PowerShell build, signing and troubleshooting notes
- `LICENSE` — MIT
- `THIRD_PARTY_NOTICES.md` and `licenses\` — mpv/GPL and other notices
