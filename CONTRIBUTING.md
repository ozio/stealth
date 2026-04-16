# Contributing

Thanks for helping improve `@mr_ozio/playwright-stealth`.

## Ground Rules

- Keep changes focused. Small, reviewable pull requests are much easier to validate against detector regressions.
- Include tests or a clear explanation for why a change is test-only, docs-only, or intentionally untested.
- Avoid mixing unrelated stealth experiments in one pull request.
- Do not commit local secrets, private target URLs, or `.env.local` files.

## Local Setup

```bash
npm ci
npx playwright install chromium
```

## Verification

Run the smallest useful check for your change before opening a pull request:

- Type-only or API shape change: `npm run check`
- Runtime stealth change: `npm test`
- Packaging change: `npm run smoke:package`
- Release-ready pass: `npm pack --dry-run && npm run check && npm test && npm run smoke:package`

If your change affects detector-facing behavior, include the relevant benchmark or detector result you used to validate it.

## Pull Requests

- Explain the user-visible or detector-visible behavior change.
- Call out any tradeoffs, especially if one detector improves while another becomes noisier.
- Update README or docs when the public contract, workflow, or supported environment changes.
- Add a changelog entry under `Unreleased` for notable user-facing changes.

## Experiment Work

This repository includes a repeatable benchmark workflow for contributor research:

- [experiments/docs/research-loop.md](./experiments/docs/research-loop.md)
- [experiments/docs/hypotheses.md](./experiments/docs/hypotheses.md)
- [experiments/docs/benchmark-radar.md](./experiments/docs/benchmark-radar.md)

When proposing a detector-oriented change, prefer one hypothesis at a time and leave enough notes for the next contributor to reproduce the result.
