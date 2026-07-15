# Contributing to BOQ Diff

Thank you for helping make BOQ comparisons more reliable and reviewable. Contributions can include code, tests, documentation, accessibility fixes, and sanitized template-compatibility reports.

By participating, you agree to follow the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Before opening an issue

- Search existing issues first.
- Use the bug, feature, or template-compatibility form that best fits the request.
- Never attach a real project workbook, client name, bid amount, proprietary commercial-software export, copyrighted pricing database, credential, or other confidential information.
- Reproduce format problems with the built-in fictional data or a minimal workbook created from scratch. Replace names, codes, descriptions, quantities, and prices rather than merely hiding columns.
- Report security vulnerabilities privately according to [SECURITY.md](./SECURITY.md), not in a public issue.

## Development setup

Use Node.js 24 LTS and npm. Do not replace npm or `package-lock.json` with another package manager.

```bash
npm ci
npm run generate:fixtures
npm run dev
```

Before submitting a pull request, run:

```bash
npm run verify
npm run test:e2e
```

If Playwright browsers are not installed locally, run `npx playwright install chromium` once. Do not report checks as passing unless you actually ran them and recorded the result in the pull request.

## Engineering expectations

- Keep parsing, normalization, matching, diffing, and export logic in the TypeScript domain layer rather than React components.
- Preserve deterministic behavior. Identical input and settings must produce identical matches.
- Keep match reasons and confidence visible. Do not add opaque AI or network-backed matching.
- Do not use quantity or price as the main item identity signal.
- Preserve original cell values, source row numbers, exclusions, and calculated-total provenance.
- Do not silently discard rows or invent values for formulas that lack safe cached results.
- Keep file processing in browser memory. Never add uploads, analytics, telemetry, external runtime APIs, or persistence of workbook data.
- Maintain keyboard access, visible focus, clear Chinese error messages, and the desktop-first table workflow.
- Add or update unit tests for domain behavior and Playwright coverage for user-visible flows.
- Keep fixtures deterministic, fictional, and free from commercial templates or protected data.

## Pull requests

1. Keep each pull request focused and explain the user problem it solves.
2. Describe behavior changes, privacy impact, matching-rule impact, and report-format impact.
3. List the exact commands you ran and their results.
4. Add screenshots for visible UI changes, using the real running application.
5. Update the README, detailed docs, and changelog when behavior or public interfaces change.
6. Allow maintainers to request smaller changes or additional test cases before merge.

Small pull requests are easier to review. A proposal may be valid but deferred when it belongs to a later milestone in [docs/ROADMAP.md](./docs/ROADMAP.md).

## Commit and content guidance

Use clear, imperative commit subjects. Do not commit generated `dist`, secrets, absolute local paths, dependency caches, real workbooks, or screenshots containing sensitive data. Generated fictional fixtures are acceptable when the generator is committed and reproducible.

Unless stated otherwise, contributions are provided under the project's [MIT License](./LICENSE).
