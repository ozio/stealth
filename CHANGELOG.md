# Changelog

All notable user-facing changes to this project should be recorded here.

## Unreleased

- Added repository-level OSS readiness docs: contributing guide, security policy, code of conduct, changelog, issue templates, pull request template, and CI workflow.
- Clarified public package requirements and compatibility notes in the README.
- Added a package smoke-test workflow to GitHub Actions alongside typecheck and Playwright test coverage.
- Fixed packaging so `npm pack` and publish flows always build `dist` on a clean checkout before producing the tarball.
