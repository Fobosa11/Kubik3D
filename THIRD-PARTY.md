# Сторонние компоненты

Кубик3D собирается из следующих open-source библиотек. Полные тексты
лицензий находятся в `node_modules/<пакет>/` и в комплекте Electron
(`LICENSES.chromium.html`).

## three.js

- Версия: 0.187.0
- Сайт: https://threejs.org
- Лицензия: MIT
- Copyright © 2010–2026 three.js authors

## three-mesh-bvh

- Версия: 0.9.1
- https://github.com/gkjohnson/three-mesh-bvh
- Лицензия: MIT
- Copyright © 2019 Garrett Johnson

## three-bvh-csg

- Версия: 0.0.17
- https://github.com/gkjohnson/three-bvh-csg
- Лицензия: MIT
- Copyright © 2021 Garrett Johnson

## manifold-3d

- Версия: 3.5.5
- https://github.com/elalish/manifold
- Лицензия: Apache License 2.0
- Copyright © 2021–2026 Emmett Lalish

## Electron

- Версия: 38.7.2
- https://www.electronjs.org
- Лицензия: MIT
- Copyright © Electron contributors; Chromium — BSD-подобные лицензии,
  полный список находится в `LICENSES.chromium.html` внутри дистрибутива.

## Roboto

- Источник: https://github.com/googlefonts/roboto-2
- Лицензия: Apache License 2.0
- Copyright © Google Inc.
- Текст лицензии: `assets/LICENSE-Roboto.txt`
- Из шрифта сгенерированы контуры глифов для объёмного текста
  (`src/assets/font-data.js`).

## Инструменты сборки

esbuild (MIT), electron-builder (MIT), Playwright (Apache 2.0) —
используются только при сборке и не входят в пользовательский интерфейс.
