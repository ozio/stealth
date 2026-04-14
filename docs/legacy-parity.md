# Legacy Fingerprint Diff

Last updated: 2026-04-14

Latest report: `artifacts/compare-legacy/2026-04-14T14-37-43-473Z/report.json`

## Highlights

- headers.first.accept-language: legacy=en-US,en;q=0.9 | modern=en-US
- headers.second.accept-language: legacy=en-US,en;q=0.9 | modern=en-US
- page.userAgentData.fullVersionList: legacy=[{"brand":"HeadlessChrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":"Not_A Brand","version":"24.0.0.0"}] | modern=[{"brand":"Google Chrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":";Not A Brand","version":"99"}]
- worker.languages: parity
- worker.hardwareConcurrency: parity
- worker.webgl.vendor: parity
- worker.webgl.renderer: parity
- serviceWorker.userAgent: parity
- serviceWorker.userAgentData.brands: parity
- serviceWorker.userAgentData.fullVersionList: parity
- serviceWorker.webgl.vendor: parity
- serviceWorker.webgl.renderer: parity
- sharedWorker.languages: parity
- sharedWorker.hardwareConcurrency: parity
- sharedWorker.webgl.vendor: parity
- sharedWorker.webgl.renderer: parity
- total differing leaf paths: 10

## Section Diffs

| Section | Differences |
| --- | ---: |
| `headers.first` | 1 |
| `headers.second` | 2 |
| `page` | 1 |
| `worker` | 6 |
| `sharedWorker` | 0 |
| `serviceWorker` | 0 |

## headers.first

| Path | Legacy | Modern |
| --- | --- | --- |
| `accept-language` | `en-US,en;q=0.9` | `en-US` |

## headers.second

| Path | Legacy | Modern |
| --- | --- | --- |
| `accept-language` | `en-US,en;q=0.9` | `en-US` |
| `sec-ch-ua-full-version-list` | `"HeadlessChrome";v="131.0.6778.33", "Chromium";v="131.0.6778.33", "Not_A Brand";v="24.0.0.0"` | `"Google Chrome";v="131.0.6778.33", "Chromium";v="131.0.6778.33", ";Not A Brand";v="99"` |

## page

| Path | Legacy | Modern |
| --- | --- | --- |
| `userAgentData.fullVersionList` | `[{"brand":"HeadlessChrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":"Not_A Brand","version":"24.0.0.0"}]` | `[{"brand":"Google Chrome","version":"131.0.6778.33"},{"brand":"Chromium","version":"131.0.6778.33"},{"brand":";Not A Brand","version":"99"}]` |

## worker

| Path | Legacy | Modern |
| --- | --- | --- |
| `appVersion` | `5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36` | `5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.33 Safari/537.36` |
| `userAgent` | `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36` | `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.33 Safari/537.36` |
| `userAgentData.architecture` | `x86` | `arm` |
| `userAgentData.brands` | `[{"brand":"Google Chrome","version":"131"},{"brand":"Chromium","version":"131"},{"brand":";Not A Brand","version":"99"}]` | `[{"brand":"HeadlessChrome","version":"131"},{"brand":"Chromium","version":"131"},{"brand":"Not_A Brand","version":"24"}]` |
| `userAgentData.platform` | `Mac OS X` | `macOS` |
| `userAgentData.platformVersion` | `10_15_7` | `26.4.1` |

## sharedWorker

No differences.

## serviceWorker

No differences.
