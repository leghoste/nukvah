# Third-party notices

Game data in `web/src/data` and parts of the damage formulas are derived from
[Genshin Optimizer](https://github.com/frzyc/genshin-optimizer), used under the MIT License:

```
MIT License

Copyright (c) 2020-present, frzyc

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Snap.Metadata

Characters, weapons and artifact sets Genshin Optimizer does not have yet (`tools/import-snap.py`; now Anastasya,
Danica, Silverdawn, Torrents of Spring, Blazing Lionfang, Epochal Advent and Empyrean Sojourn) are read from
[Snap.Metadata](https://github.com/DGP-Studio/Snap.Metadata), used under the MIT License, Copyright (c) 2022 DGP Studio
(the same terms as Genshin Optimizer's above). Their icons (`tools/build-assets-snap.py`) are game assets © HoYoverse
fetched by file name from Enka.Network's copy of the game UI.

## Game images

Character, weapon, artifact and talent icons in `web/public/img` are game assets © HoYoverse (miHoYo / COGNOSPHERE),
taken from the asset folders of the Genshin Optimizer repository and resized by `tools/build-assets.py`. Enemy portraits in `web/public/img/e` and `el` are the game's
archive icons (UI_MonsterIcon_*) fetched by name from the Project Amber asset CDN and resized by `tools/enemies/build_icons.py`. The status icons in
`web/public/img/ui` (element auras, buff marks) are the game's own files fetched by name from the Project Amber asset CDN; `Alchemy.webp` there is the game's Alchemy menu
icon, taken from the Genshin Impact Fandom wiki (File:Icon Alchemy Small.png). The element
and stat glyphs in `web/src/app/iconPaths.ts` come from Genshin Optimizer's `svgicons` (MIT, see above). This is a
fan-made site, not affiliated with or endorsed by HoYoverse; the interface styling is original work inspired by the game.

## Enemy data

Enemy names, descriptions and stats in `web/src/data/enemyGallery*.json` and `enemies.json` are game data © HoYoverse,
read from Project Amber (gi.yatta.moe) and checked against gcsim and the game files. RES by state, shield gauges,
ability tags and RES notes come from the [Genshin Impact Fandom wiki](https://genshin-impact.fandom.com), text under
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); each enemy records its wiki page (`wiki`).

## gcsim

The site runs [gcsim](https://github.com/genshinsim/gcsim) in the browser as WebAssembly (`web/public/gcsim/main.wasm.gz`
and `web/gcsim/worker.js`), built from commit
[`cc504297b85e86172a4744a94ef55522bed2644f`](https://github.com/genshinsim/gcsim/tree/cc504297b85e86172a4744a94ef55522bed2644f)
with our changes in `tools/gcsim-patches` (Mitya, Valeriy, Vesna, Lohen, Anastasya and Danica, whom gcsim does not have yet; Vodyanitsa, Linnea, Kachina
and Nefer from the open gcsim pull requests [#3274](https://github.com/genshinsim/gcsim/pull/3274) by Charlie-Zheng,
[#2596](https://github.com/genshinsim/gcsim/pull/2596) by comfsim, [#2697](https://github.com/genshinsim/gcsim/pull/2697)
by danieldlc01 and [#3285](https://github.com/genshinsim/gcsim/pull/3285) by Matoba004, with our fixes; AGPL-3.0 like gcsim) by
`tools/build-gcsim.sh`. Its corresponding source is that commit plus those patches. gcsim's own notice:

```
gcsim
Copyright (c) 2021 The gcsim contributors

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU Affero General Public License as published by the Free
Software Foundation, either version 3 of the License, or (at your option) any
later version.

gcsim is licensed under the AGPLv3 effective 2026-09-19. Released versions up
to and including v2.47.2 were licensed under the MIT License; see LICENSE-MIT.
Code originally contributed under the MIT License remains available under those
terms, and its MIT notice is retained per that license's requirements.
```

The full text of the GNU Affero General Public License v3 is in this repository's `LICENSE`; gcsim's `LICENSE-MIT`
(for its earlier MIT-licensed code) is in the gcsim repository at the same commit.


## Other Fandom wiki data

Local Legends (`web/src/data/localLegends.json`), release versions and dates (`releases.json`) and character roles
(`roles.json`) come from the [Genshin Impact Fandom wiki](https://genshin-impact.fandom.com), text under
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); the build scripts in `tools/enemies`, `tools/releases`
and `tools/roles` record the pages read. Glossary articles link the wiki pages they rest on.

## Fonts

The interface uses [Golos Text](https://fonts.google.com/specimen/Golos+Text) and
[Philosopher](https://fonts.google.com/specimen/Philosopher), served by Google Fonts under the
[SIL Open Font License 1.1](https://openfontlicense.org/).

## QR codes

The QR code in the "Transfer data" window is drawn by [uqr](https://github.com/unjs/uqr), a port of
[Project Nayuki's QR Code generator](https://www.nayuki.io/page/qr-code-generator-library), used under the MIT License
(Copyright (c) Project Nayuki; Copyright (c) 2023 Anthony Fu; full text as for Genshin Optimizer above).
