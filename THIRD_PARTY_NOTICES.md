# Third-party notices

Streamdex itself is MIT licensed. It uses and redistributes the following
components.

## Electron

MIT License. Copyright (c) Electron contributors and GitHub Inc.
https://github.com/electron/electron/blob/main/LICENSE

## koffi

MIT License. Copyright (c) Koffi contributors.
https://github.com/Koromix/koffi

## mpv (bundled Windows player)

The Windows build ships the unmodified `mpv.exe` binary from the mpv project.
mpv is free software licensed under the GNU General Public License, version 2
or later (GPL-2.0-or-later).

- Project: https://mpv.io
- Source: https://github.com/mpv-player/mpv
- Builds: https://mpv.io/installation/
- License text: `licenses/GPL-2.0.txt`
- Upstream copyright notices: `licenses/mpv-Copyright.txt`

If you redistribute the packaged Streamdex build, you are distributing mpv as
well and must comply with mpv's GPL. The mpv source corresponding to the
bundled binary is available from the mpv project links above. Keep these
notices and the `licenses` folder with any redistribution.

## CA certificates (`curl-ca-bundle.crt`)

Streamdex ships a CA certificate bundle next to `mpv.exe` so HTTPS streams from
debrid and addon hosts verify correctly. The bundle is generated from the
Mozilla CA certificate store and distributed under the Mozilla Public License
2.0 (MPL-2.0).

- Bundle: https://curl.se/ca/cacert.pem
- Mozilla CA store: https://wiki.mozilla.org/CA
- License text: `licenses/MPL-2.0.txt`

## TMDB

This product uses the TMDB API but is not endorsed or certified by TMDB.
https://www.themoviedb.org
