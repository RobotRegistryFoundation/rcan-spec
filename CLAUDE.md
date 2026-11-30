# CLAUDE.md — rcan-spec

The official specification for the RCAN (Robot Communication and Addressing Network) protocol. Astro static site published at **rcan.dev** via Cloudflare Pages. This spec is the primary compliance reference for every ecosystem repo, so changes here ripple outward.

**Branch is `master`, not `main`.** Version format `vMAJOR.MINOR.PATCH`. For the current version read `public/sdk-status.json` (`spec_version`) — don't trust a number written into this file.

## Styling rules

**Tailwind exclusively — no inline `style=` attributes.**

- Backgrounds `bg-bg`, `bg-bg-card`, `bg-bg-alt` · text `text-text`, `text-text-muted`, `text-text-faint`, `text-accent` · borders `border-border` · accent `bg-accent/10`, `border-accent/20`
- Status badges — stable: `bg-green-500/10 text-green-400 border-green-500/20` · draft: `bg-amber-500/10 text-amber-400 border-amber-500/20` · latest version: `bg-accent/15 text-accent border-accent/30`
- Code blocks always go through `<CodeWindow code={...} language="json|yaml|python" title="..." />` — never a raw `<pre>`.

## Section pages

`src/pages/spec/index.astro` is the **monolithic** spec with every section inline; `section-N.astro` files are the dedicated per-section pages. Both exist and must stay consistent.

New section pages follow the established structure — breadcrumb, header with title + status badge + version + back link, overview paragraph, content, prev/next nav. **Copy `section-19.astro`, `section-20.astro`, or `section-21.astro` rather than working from a description** — they are the reference implementations.

## Bumping a spec version — the 7 files that must all change

1. `src/pages/changelog.astro` — new entry at the top of the `versions` array
2. `src/pages/about.astro` — add to the versions timeline array
3. `src/pages/spec/index.astro` — update `<DocsLayout title="Specification vX.Y.Z">`
4. `src/pages/spec/vX.Y.astro` — create the snapshot page
5. `public/sdk-status.json` — update `spec_version` and `updated`
6. `src/pages/implementations/index.astro` — update OpenCastor + rcan-py version badges
7. `src/pages/conformance/index.astro` — update the description, and the badge block if a new L-level was added

Miss one and the site ships inconsistent version claims. The per-version content history lives in `changelog.astro` and `VERSIONING.md` — read those rather than duplicating the table here.

## Conformance levels (domain glossary)

| Level | Label | Key requirement |
|---|---|---|
| L1 | Core | DISCOVER, STATUS, COMMAND, RURI addressing, JWT auth |
| L2 | Secure | L1 + HiTL gates, Ed25519 signing, AuditChain |
| L3 | Federated | L2 + commitment chain, cross-registry discovery, capability advertisement |
| L4 | Registry | L3 + REGISTRY_REGISTER/RESOLVE roundtrip, RRN validation (both formats) |

**In the conformance tables, ❌ means "must reject" — the error path IS the correct behaviour.** ❌ is not a failing test; don't "fix" it.

## Before pushing

```bash
git pull --rebase origin master
npm run build                             # Astro build must be clean
npx vitest run tests/functions.test.ts    # all must pass
```

Run both every time — a broken build here breaks the published spec.
