# External Challenge Corpus Replay

- Fixtures: `9`
- Matches: `9`
- Mismatches: `0`

| ID | Role | Policy | Status | Expected | Actual | Missing | Unexpected |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cloudflare.en.interstitial | positive | exact | match | captcha, cloudflare | captcha, cloudflare | none | none |
| cloudflare.en.attention | positive | exact | match | cloudflare | cloudflare | none | none |
| cloudflare.ru.interstitial | positive | exact | match | cloudflare | cloudflare | none | none |
| cloudflare.en.benign | negative | exact | match | none | none | none | none |
| datadome.en.interstitial | positive | exact | match | datadome | datadome | none | none |
| datadome.fr.interstitial | positive | exact | match | datadome | datadome | none | none |
| datadome.en.overlap | positive | superset | match | datadome | blocked, datadome | none | blocked |
| datadome.en.docs | negative | exact | match | none | none | none | none |
| generic.en.blocked | positive | exact | match | blocked | blocked | none | none |

