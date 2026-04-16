# External Challenge Fixture Corpus

- Fixtures: `9`
- Vendors: `3`
- Locales: `3`
- Classes: `6`
- Intents: `9`
- Indicators: `4`
- Replay policies: `2`
- Corpus roles: `2`

| ID | Role | Vendor | Locale | Class | Indicators | Replay | Intent | Title |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cloudflare.en.attention | positive | cloudflare | en | attention | cloudflare | exact | alternate_english_cloudflare_copy | Attention Required! |
| cloudflare.en.benign | negative | cloudflare | en | benign |  | exact | benign_cloudflare_brand_mention_without_challenge | Cloudflare-hosted stand |
| cloudflare.en.interstitial | positive | cloudflare | en | interstitial | captcha, cloudflare | exact | english_cloudflare_interstitial_with_captcha_overlap | Just a moment... |
| cloudflare.ru.interstitial | positive | cloudflare | ru | interstitial | cloudflare | exact | localized_cloudflare_interstitial | Один момент… |
| datadome.en.docs | negative | datadome | en | docs |  | exact | benign_datadome_documentation_mention | DataDome integration guide |
| datadome.en.interstitial | positive | datadome | en | interstitial | datadome | exact | english_vendor_specific_datadome_page | DataDome protection |
| datadome.en.overlap | positive | datadome | en | overlap | datadome | superset | vendor_specific_page_with_allowed_generic_block_overlap | Access denied \| DataDome |
| datadome.fr.interstitial | positive | datadome | fr | interstitial | datadome | exact | localized_vendor_specific_datadome_page | Protection DataDome |
| generic.en.blocked | positive | generic | en | blocked | blocked | exact | generic_block_page_without_vendor_copy | Access denied |

| Dimension | Values |
| --- | --- |
| vendor | cloudflare (4), datadome (4), generic (1) |
| locale | en (7), fr (1), ru (1) |
| class | attention (1), benign (1), blocked (1), docs (1), interstitial (4), overlap (1) |
| indicator | blocked (1), captcha (1), cloudflare (3), datadome (3) |
| replay-policy | exact (8), superset (1) |
| role | negative (2), positive (7) |

