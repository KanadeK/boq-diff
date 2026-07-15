## Summary

<!-- Explain the user problem and the outcome of this change. -->

## Related issue

<!-- Use "Closes #123" when appropriate. -->

## Changes

-

## Verification performed

Record actual results. Leave a box unchecked when the command was not run and explain why.

- [ ] `npm run lint`
- [ ] `npm run format:check`
- [ ] `npm run typecheck`
- [ ] `npm run test:unit`
- [ ] `npm run build`
- [ ] `npm run test:e2e`

Test counts and relevant output:

<!-- Do not claim checks passed unless you ran them on this commit. -->

## Review impact

- Matching or normalization behavior:
- Amount calculation or report format:
- Privacy, persistence, or network behavior:
- Accessibility or keyboard behavior:
- Documentation or migration notes:

## Screenshots

<!-- Required for visible UI changes. Use the real running app with fictional demo data only. -->

## Data and safety checklist

- [ ] The change is focused and respects the current roadmap boundary.
- [ ] Domain logic remains outside React components and has deterministic tests where applicable.
- [ ] Match results remain explainable; quantity and price are not primary identity signals.
- [ ] No backend, upload, analytics, telemetry, external runtime API, or sensitive persistence was added.
- [ ] No real project, company, person, credential, proprietary template, commercial-software file, or protected pricing data is included.
- [ ] Fixtures and screenshots are entirely fictional and reproducible where applicable.
- [ ] User-visible behavior, matching rules, and CHANGELOG documentation were updated when needed.
- [ ] I reviewed the diff for secrets, absolute local paths, debug logging, and generated artifacts.
