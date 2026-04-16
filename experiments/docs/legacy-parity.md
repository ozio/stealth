# Legacy Fingerprint Diff

Last updated: 2026-04-14

Latest report: `experiments/artifacts/compare-legacy/2026-04-14T20-35-12-522Z/report.json`

## Highlights

- headers.first.accept-language: legacy=en-US,en;q=0.9 | modern=en-US
- headers.second.accept-language: legacy=en-US,en;q=0.9 | modern=en-US
- page.userAgentData.fullVersionList: legacy=[{"brand":"HeadlessChrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":"Not_A Brand","version":"24.0.0.0"}] | modern=[{"brand":"Google Chrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":";Not A Brand","version":"99"}]
- worker.languages: parity
- worker.hardwareConcurrency: parity
- worker.webgl.vendor: legacy=Google Inc. (Apple) | modern=Intel Inc.
- worker.webgl.renderer: legacy=ANGLE (Apple, Apple M4 Max, OpenGL 4.1) | modern=Intel Iris OpenGL Engine
- serviceWorker.userAgent: parity
- serviceWorker.userAgentData.brands: parity
- serviceWorker.userAgentData.fullVersionList: parity
- serviceWorker.webgl.vendor: parity
- serviceWorker.webgl.renderer: parity
- sharedWorker.languages: parity
- sharedWorker.hardwareConcurrency: parity
- sharedWorker.webgl.vendor: legacy=Google Inc. (Apple) | modern=Intel Inc.
- sharedWorker.webgl.renderer: legacy=ANGLE (Apple, Apple M4 Max, OpenGL 4.1) | modern=Intel Iris OpenGL Engine
- total differing leaf paths: 22

## Section Diffs

| Section | Differences |
| --- | ---: |
| `headers.first` | 3 |
| `headers.second` | 4 |
| `page` | 1 |
| `worker` | 4 |
| `sharedWorker` | 10 |
| `serviceWorker` | 0 |

## headers.first

| Path | Legacy | Modern |
| --- | --- | --- |
| `accept-language` | `en-US,en;q=0.9` | `en-US` |
| `cache-control` | `undefined` | `no-cache` |
| `pragma` | `undefined` | `no-cache` |

## headers.second

| Path | Legacy | Modern |
| --- | --- | --- |
| `accept-language` | `en-US,en;q=0.9` | `en-US` |
| `cache-control` | `undefined` | `no-cache` |
| `pragma` | `undefined` | `no-cache` |
| `sec-ch-ua-full-version-list` | `"HeadlessChrome";v="131.0.6778.33", "Chromium";v="131.0.6778.33", "Not_A Brand";v="24.0.0.0"` | `"Google Chrome";v="131.0.6778.33", "Chromium";v="131.0.6778.33", ";Not A Brand";v="99"` |

## page

| Path | Legacy | Modern |
| --- | --- | --- |
| `userAgentData.fullVersionList` | `[{"brand":"HeadlessChrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":"Not_A Brand","version":"24.0.0.0"}]` | `[{"brand":"Google Chrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":";Not A Brand","version":"99"}]` |

## worker

| Path | Legacy | Modern |
| --- | --- | --- |
| `deviceMemory` | `8` | `32` |
| `userAgentData.fullVersionList` | `[{"brand":"HeadlessChrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":"Not_A Brand","version":"24.0.0.0"}]` | `[{"brand":"Google Chrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":";Not A Brand","version":"99"}]` |
| `webgl.renderer` | `ANGLE (Apple, Apple M4 Max, OpenGL 4.1)` | `Intel Iris OpenGL Engine` |
| `webgl.vendor` | `Google Inc. (Apple)` | `Intel Inc.` |

## sharedWorker

| Path | Legacy | Modern |
| --- | --- | --- |
| `appVersion` | `5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.33 Safari/537.36` | `5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36` |
| `deviceMemory` | `8` | `32` |
| `userAgent` | `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.33 Safari/537.36` | `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36` |
| `userAgentData.architecture` | `arm` | `x86` |
| `userAgentData.brands` | `[{"brand":"HeadlessChrome","version":"131"},{"brand":"Chromium","version":"131"},{"brand":"Not_A Brand","version":"24"}]` | `[{"brand":"Google Chrome","version":"131"},{"brand":"Chromium","version":"131"},{"brand":";Not A Brand","version":"99"}]` |
| `userAgentData.fullVersionList` | `[{"brand":"HeadlessChrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":"Not_A Brand","version":"24.0.0.0"}]` | `[{"brand":"Google Chrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":";Not A Brand","version":"99"}]` |
| `userAgentData.platform` | `macOS` | `Mac OS X` |
| `userAgentData.platformVersion` | `26.4.1` | `10_15_7` |
| `webgl.renderer` | `ANGLE (Apple, Apple M4 Max, OpenGL 4.1)` | `Intel Iris OpenGL Engine` |
| `webgl.vendor` | `Google Inc. (Apple)` | `Intel Inc.` |

## serviceWorker

No differences.
