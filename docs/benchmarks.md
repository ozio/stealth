# Bot Test Comparison

Last updated: 2026-04-14

## Stacks

| Stack | Core versions | Detector report |
| --- | --- | --- |
| Legacy `playwright-extra` + `puppeteer-extra-plugin-stealth` | `playwright@1.49.1`, `playwright-extra@4.3.6`, `puppeteer-extra-plugin-stealth@2.11.2` | `artifacts/legacy-detectors/2026-04-14T14-54-05-100Z/report.json` |
| New `playwright-stealth` | latest local package build on current `playwright` | `artifacts/detectors/2026-04-14T15-12-46-016Z/report.json` |

## Detector Results

| Detector | Legacy plugin | New plugin | Notes |
| --- | --- | --- | --- |
| Sannysoft | Key stealth rows pass | Key stealth rows pass | Both runs show `webdriver missing`, `chrome present`, `plugins=3`, `PluginArray passed`. |
| Rebrowser bot detector | 6 red / 3 green / 1 neutral | 2 red / 7 green / 1 neutral | Focuses on Playwright/Puppeteer automation leaks like `navigator.webdriver`, default viewport, and UA-CH hints. |
| AreYouHeadless | You are not Chrome headless | You are not Chrome headless | This was the main fresh-Playwright blocker and is now fixed. |
| CreepJS headless score | 50% like headless: fd55fadd | 56% like headless: 9b9422a0 | New stack is still weaker here. |
| CreepJS stealth line | 100% stealth: 25df384c | 100% stealth: 25df384c | Same displayed stealth line in both runs. |

## Sannysoft Key Rows

| Row | Legacy plugin | New plugin |
| --- | --- | --- |
| User Agent (Old) | `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36` | `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.7727.15 Safari/537.36` |
| WebDriver (New) | `missing (passed)` | `missing (passed)` |
| Chrome (New) | `present (passed)` | `present (passed)` |
| Permissions (New) | `prompt` | `prompt` |
| Plugins Length (Old) | `3` | `3` |
| Plugins is of type PluginArray | `passed` | `passed` |
| WebGL Vendor | `Intel Inc.` | `Intel Inc.` |
| WebGL Renderer | `Intel Iris OpenGL Engine` | `Intel Iris OpenGL Engine` |

## Rebrowser Key Rows

| Check | Legacy plugin | New plugin |
| --- | --- | --- |
| runtimeEnableLeak | `red runtimeEnableLeak` | `green runtimeEnableLeak` |
| navigatorWebdriver | `green navigatorWebdriver` | `green navigatorWebdriver` |
| viewport | `red viewport` | `green viewport` |
| pwInitScripts | `red pwInitScripts` | `green pwInitScripts` |
| useragent | `red useragent` | `green useragent` |

## Notes

| Topic | Status |
| --- | --- |
| Practical parity on Sannysoft key rows | Reached |
| Rebrowser benchmark coverage | Integrated |
| Practical parity on AreYouHeadless | Reached |
| Practical parity on CreepJS | Not yet |
| Biggest remaining gap | CreepJS headless score on newer Chromium runtime |
