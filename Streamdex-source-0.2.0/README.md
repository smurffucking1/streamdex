# Streamdex

A fast, Netflix-style desktop browser for movies, TV and anime, powered by the TMDB API. It organises your library and plays streams from your own Stremio addons in an embedded mpv player, with a season/episode browser beside the video. On platforms where mpv cannot be embedded, it falls back to an external fullscreen mpv window.

New to the source package? Start with [START_HERE.md](START_HERE.md) for the short setup path, or [BUILDING.md](BUILDING.md) for the full build notes.

## Setup

1. Get a free TMDB key at https://www.themoviedb.org/settings/api (v3 key or v4 read token).
2. `npm install`, then `npm start`.
3. On first run you land in **Settings**. Paste the key; it is checked against TMDB before it is saved. You can also set the `TMDB_KEY` environment variable.
4. To play things: install [mpv](https://mpv.io), then add your addons under **Settings → Addons** (see below). The packaged build already bundles a Windows mpv; for source runs, keep `mpv\mpv.exe` in the project folder.

## Build, installer and portable exe

From PowerShell:

```powershell
Set-Location C:\path\to\streamdex
npm install
npm start          # run from source
npm run dist       # installer + standalone portable exe
```

`npm run dist` writes to `dist\`:

- `Streamdex-Setup-0.2.0.exe` — per-user NSIS installer
- `Streamdex-0.2.0-portable.exe` — standalone exe, no installation
- `win-unpacked\Streamdex.exe` — unpacked build for testing

Individual targets: `npm run dist:nsis`, `npm run dist:portable`, `npm run pack`.

See [BUILDING.md](BUILDING.md) for requirements, mpv setup, code signing, clean builds and troubleshooting.

## Movies & TV and Anime

The library switch in the rail (or the top bar layout) and **M** toggle between two completely separate libraries. Each has its own Home, Saved, Recents, Continue watching, filters, progress and ratings, and the accent colour changes so you can tell which one you are in. Anime means animation that was originally Japanese; Movies & TV never shows it, and Anime shows nothing else. Settings (region, services, sizes, addons, player) are shared.

An older single library is split automatically on first launch. The original is kept as `library.v1.backup.json` in the app's data folder. Titles saved before genre data existed are sorted once their details have been fetched.

## Addons and playback

- **Settings → Addons:** paste the manifest link you would give Stremio (`https://…` or `stremio://…`). Each addon is set to *Movies & TV*, *Anime* or *Both*, so anime addons never answer for regular titles. Links often contain API keys, so they stay in the main process; the interface only shows the host.
- **Watch now** opens the stream list, scrolled into view with the first result focused, so the button always does something visible even in a windowed app. Pick a provider/stream there, or turn off **Settings → Playback → Choose a stream before playing** to start the first playable result automatically. If nothing playable is found, the panel says why. For a show it preselects the next unwatched episode; the stream list and episode picker remain available, and mpv's native **Other streams** menu can swap sources. Only direct `http(s)` streams (what debrid addons return) can be played; torrent-only streams are listed as unavailable and **Open in Stremio** remains as a fallback.
- **Embedded player (Windows):** the video is a native mpv surface inside the Streamdex window, and it takes the whole window. The app's old top bar and always-on sidebar are gone. Hover the right edge (or press **E**) to slide out the seasons/episodes drawer; the video shrinks to make room and the native mpv surface follows. The drawer shows the current season/episode and episode progress. The player keeps mpv's own overlay controls for play/pause, seek, volume, subtitles, audio, speed, next episode, back and fullscreen, with mouse input while embedded. Press **B** to return to Streamdex, **Esc** to close the drawer or leave fullscreen.
- **Addon links and keys:** each addon has **Replace link** and **Test** buttons. Debrid and addon API keys usually live inside the manifest link; replacing the link updates the key without displaying the old URL in the interface. Query-string keys are preserved when Streamdex builds manifest/stream/subtitle URLs.
- **Tracking:** mpv's progress is read over its IPC socket. Quitting part-way saves your position and the next play resumes from it. Reaching about 90% (or the end) marks the episode or movie as watched and moves the show between Watching and Watched. Auto-next and the credits card work exactly as before; the episode browser updates as episodes finish.
- **Anime IDs:** anime addons use Kitsu ids, so Streamdex downloads a community TMDB→Kitsu mapping (Fribb's `anime-lists`) on first use and refreshes it weekly. For each episode it tries the mapped season, then absolute numbering, then the IMDb id. If the match is wrong, the Streams panel has a *Wrong or missing match?* box for a Kitsu id and an episode offset, remembered per show.
- **Settings → Player:** path to the mpv executable (found automatically if it's on your PATH or in the usual install folders) and the subtitle language to load from your addons. Streamdex still uses mpv for decoding; on Windows the video is embedded into the app window.

## Player

On Windows the video is a native mpv surface hosted inside the Streamdex window and fills the window. The episode list is a drawer on the right, opened by hovering the edge button or pressing **E**; the video shrinks while it is open so the native surface stays visible and clickable. The picture keeps mpv's own overlay for play/pause, seek, volume, subtitles, audio, speed, next episode, back and fullscreen; the app forwards pointer and keyboard input into that overlay. The app does not add a duplicate transport bar. Choosing an episode resolves its stream through the same addon path as the stream picker and swaps it into the running player, so switching episodes does not reopen a window or restart the app. Fullscreen hides the app chrome and keeps the native mpv surface and its controls. If a stream fails or mpv closes unexpectedly, the player shows a **Playback stopped** card with **Back to Streamdex**; **B** always leaves the player, even when mpv is no longer running, so a dead stream cannot leave a black screen behind.

## Assistant

The Assistant view (STREAMDEX menu → **Assistant**) is a friend-style matchmaker, not a neutral “because you watched” row.

- Pick a mood with the quick replies: **Cozy**, **Tense**, **Funny**, **Weird**, **Something new** or **Surprise me**. A second mood can be blended in with **Watch together**.
- Each round returns three deliberately different picks: **The safe bet**, **The wildcard** and **The deep cut**.
- Every pick has a one-sentence pitch, a **Why you** line, a **Skip if** warning, a spoiler-free **Convince me** expansion, a **Like** signal and **Not feeling it** feedback. A Like feeds the same memory as a high rating; neither blacklists a title.
- The assistant has **Movies & series / Movies / Series** and **Language** filters above the moods. The language filter keeps only titles whose original language matches (English, Chinese, Japanese, Korean, Spanish, French, German, Hindi, Thai, Turkish, Portuguese, Italian, Russian or Arabic). Both filters can be set as defaults in **Settings → Assistant**.
- The assistant remembers ratings, progress, abandoned starts, rewatches, likes and its own reactions. It references that memory naturally in the opener and the "Why you" lines.
- Discovery checks **TMDB** (trending, new releases, recommendations, ratings), **Wikipedia** (daily page views for the work’s article) and **AniList** (anime score, popularity and trending rank). The graph is labelled honestly as **Wikipedia interest**; it is not a synthetic “hype score”.
- Trend labels include *quietly building momentum*, *suddenly everywhere*, *already peaked*, *cooling off* and *steady background hum*. A confidence score rises when the sources agree and drops when the data is thin; low-confidence picks say so.
- **Share shortlist** copies the round to the clipboard. The assistant’s memory can be cleared in **Settings → Assistant** without touching your library.
- New and mainstream titles are eligible, not just niche picks: the candidate pool includes TMDB trending and recent releases as well as recommendations and acclaimed deep cuts.

## Using it

- **Logo menu:** hover (or click) STREAMDEX and the menu slides out: Home, Recents, Saved, Settings.
- **Home:** the filter button beside the search box opens a panel: type (movies / TV), sort by (popularity, rating, release date, votes, revenue, title) and order, language, genre, runtime, year range, minimum rating and votes, and *Hide titles I've watched*. Search covers titles (results stay in relevance order; the other filters still apply).
- **Settings:** poster size (grid tile size) and preview size (width of the details window), both remembered.
- **Title details:** synopsis, cast, links to IMDb/TMDB, and three actions:
  - **Watch now** opens the stream picker for the movie or next episode; choose a provider/stream there. Turn off **Choose a stream before playing** for one-click playback.
  - **My list** and **Mark watched**. Marking watched removes it from Watching.
  - **Open in Stremio** hands the IMDb id to the Stremio app (or Stremio Web) as a fallback.
  - **Trailer** button, **Where to watch** (JustWatch data via TMDB, for your region) and **More like this**.
  - **Seasons:** shows with more than one season get a season picker. Mark individual episodes, seasons (or everything up to one) as watched, and rate each finished season; the show moves to Watching on the first one and to Watched when the last aired season is done.
  - **Rating:** titles in Watched show 10 stars. Click your current rating again to clear it.
- **Actors and studios:** the *Search for* control in the filter panel switches between *Titles*, *Actors & crew* and *Studios*. Pick a person or a studio (e.g. Marvel Studios) from the results and Home becomes their filmography or catalogue, with the same filters and sorting. The *Cast* row and *Studios* chips in a title's details open the same views; *Clear* (or the Home menu item) goes back. Filmographies skip talk-show appearances and credits without a poster, include directing/creator credits, and ignore the runtime and "my services" filters. They follow the library switch, so a voice actor's anime shows under Anime.
- **Recents:** the last 40 titles you opened.
- **Saved:** switch between My list, Watching and Watched, and sort by recently added, your rating, title or year.
- Everything is stored locally. Streamdex is frameless: there is no native title bar or menu bar, and its own minimise, maximise/restore and close buttons sit in the top right.

This product uses the TMDB API but is not endorsed or certified by TMDB.

## More

- **Home** starts with a *Continue watching* row (your Watching list, with the next episode). Shows get a *New season* badge when a tracked show airs one.
- **Quick actions:** hover a poster for My list / Watched buttons.
- **Saved** uses the same filter panel (genre, language, year, rating).
- **Settings → Browsing:** *Titles loaded at a time* (20–100) is how many titles every load adds, even with *Hide watched* on, plus an option to load more automatically when you scroll to the bottom.
- **Settings → Player → Troubleshooting:** turn Streamdex's player controls off, force a hardware-decoding mode, or save an mpv log (`mpv.log` next to `library.json`) when chasing playback glitches. The embedded-video D3D11 flip-model workaround is on by default (it fixes the black flash some drivers show when the player loses focus); turn it off if it makes your video stay black. **Disable GPU acceleration for Streamdex’s UI** is also on by default on Windows and keeps the interface stable when it loses focus; mpv still uses its own GPU path for video. Restart after changing the UI setting.
- **No sound / wrong speakers:** use **Settings → Playback → Audio output** to pick the device mpv should use. Streamdex lists the endpoints mpv reports (WASAPI on Windows) and otherwise follows the Windows default. Playback is explicitly unmuted at start, and a saved device that is no longer connected is ignored so playback falls back to the default instead of failing. A silent stream is usually the default output device, the Windows volume mixer entry for `mpv.exe`, or a stream without an audio track.
- **Fullscreen and alt-tab:** frameless fullscreen is remembered and restored. If Windows drops the window out of fullscreen while you alt-tab, Streamdex re-applies it when the window is focused again. The embedded video also re-measures itself on focus, restore and fullscreen changes so it cannot get stuck as a tiny surface in the corner.
- **Black player screen:** a failed or expired stream now shows a **Playback stopped** card instead of an empty black window. Use **Back to Streamdex**, **B**, or **Esc** on that card. If the picture is black but the player overlay is still visible, try another stream (or **Settings → Playback → Hardware decoding → Off**) and reopen the player.
- **Stream fails with a certificate/TLS error:** mpv uses its own CA bundle. Streamdex ships `curl-ca-bundle.crt` next to `mpv.exe` and passes it to mpv, so debrid hosts using newer roots (for example Google Trust Services) work even when mpv's built-in store is older. If you provide your own mpv, keep that file beside `mpv.exe`.
- **Settings:** region and streaming services (filter Home to *only my services*), hide-watched default, library export/import (backup JSON, IMDb ratings CSV, Letterboxd CSV) and the keyboard shortcuts (`/` search, `F` filters, `M` switch library, arrow keys between posters). In the player: `N` next, `E` episodes, `C` subtitles, `F` fullscreen, `B` back. Settings is arranged as tabs (Account, Appearance, Browsing, Addons, Playback, Assistant, Data, About); **Appearance** moves navigation between a vertical rail and a top bar, switches the surface between OLED black and a soft gradient, can reduce motion, and remembers the window position/size/fullscreen state by default. **Browsing** chooses the start page, whether the last page is restored, the launch library and the default search scope. **Playback** has the starting volume and a *choose a stream first* mode (on by default). **Addons** can be reordered: higher addons answer first. Addon links can be replaced and tested in place, and the assistant memory can be cleared under **Settings → Assistant**. Clicking outside the title preview closes it.

## License

Streamdex is open source under the [MIT License](LICENSE).

Bundled mpv is GPL-2.0-or-later; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and `licenses/`.

## Recent changes
- Episode tracking: late events from the previous file no longer count against the next episode; episodes are marked watched during playback (past 90% for 5s); clips under 2.5 minutes are never marked; the title page continues from the same episode as the poster button.
- Stream names and details are shown in full, with a tooltip and keyboard focus.
- Search: faster as-you-type, Enter / Down arrow from the search box, result count, removable filter chips.
- UI pass: card year/type/stream count, Continue watching panel, stream sorting and addon headers, jump buttons on title pages, `?` shortcuts help.
- Smaller pause button, episode summaries in the player drawer, aligned cards, single app instance, longer mpv detection timeout.
- Default audio language for Movies & TV and Anime (Settings); episode summaries in a fixed card, with playback only from its button.
- Window buttons and a drag strip in the windowed player.
- Skip intro button, remembered stream choice per show, automatic fallback on failed streams, new-episode badges, Trending and Airing lists (TMDB data).
- Category filters, release calendar, pick-for-tonight, recap, watch order, viewing stats and subtitle style.

## One-click build (Windows)

Put `mpv.exe` in the `mpv` folder, close Streamdex, then double-click `build.bat`. The installer and portable exe appear in `dist`.
