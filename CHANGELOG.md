# RCAN Spec Changelog

## [Unreleased]

### Added: §5.8 (formerly §8.6) domain proof and validity of signed records (#241)
- `src/pages/docs/key-rotation.astro`: optional `domain_proof` member on Ed25519 keys in
  `rcan-keys.json` (Ed25519 over `rcan-keys domain-proof/1 domain=<host> kid=<thumbprint>`),
  so a verifier can tell a key's holder chose to publish it on that domain. Readers that do
  not use it ignore it (RFC 7517 §4).
- Same page: rule for signed records with their own signing time (accept a key that was
  valid when the record was signed; reject at or after `revoked_at`), and note that a key
  set may carry Bounded Embodiment `key-0.1` entries.
- Additive and optional; no change to how live messages are verified.

### Added: `cell-passport` audit-bundle artifact type (#244)
- Adds `cell-passport` to the `artifact_type` enum in `schemas/audit-bundle-v1.json`
  and to the registry table in `spec/audit-bundle-v1.md` (audit bundle v1.1, additive).
  A cell passport is the signed record of one robot cell as commissioned, chained
  across later changes of limits. Normative; accepted 2026-11-29 by the maintainer.

### Fixed: the rcan.dev root node now publishes its public key
- `/.well-known/rcan-node.json` served `public_key: null`, so SDK `NodeClient`
  discovery against rcan.dev failed with `missing_pubkey`. The manifest code was
  already in place; the deployment had no key configured. The root node now has an
  Ed25519 key (kid `ed25519-d626701596f726df`, minted 2026-10-16): the public half is
  committed in `wrangler.toml` `[vars]`, the private half is the Pages secret
  `RCAN_NODE_ED25519_PRIVKEY`, and the manifest is self-signed. No wire or schema
  change. `pqc_public_key` stays null.
- Tests check that the committed vars hold a consistent 32-byte key and that the
  manifest built from them carries a key and validates against
  `rcan-node.schema.json`.

Proposed as **v3.3.0** (MINOR: additive and optional, no breaking change, per
VERSIONING.md). v3.3 was earlier pencilled in for the §8.7 voice block; if voice ships
first, this becomes v3.4.0.

### Added: Appendix C, Physical Assurance Profile (Bounded Embodiment), informative
- `spec/appendix-c-physical-assurance.md`: the model proposes, a bounded layer
  disposes. States the prior art (Simplex, Sha 2001; run-time assurance, ASTM F3269),
  maps requirements R1–R5 onto existing RCAN sections, defines physical assurance
  levels BE-1 to BE-3 as an axis independent of protocol levels L1–L4, separates the RCAN
  ESTOP message from a hardwired stop, and lists what is out of scope. MUST/SHOULD are
  used only to restate requirements RCAN already makes.
- `schemas/envelope.json` (JSON Schema 2020-12, also published under
  `public/schemas/`): machine-readable workspace, motion, force, proximity, sensing,
  stop and heartbeat limits. `heartbeat.on_loss` accepts only `stop`.
- `schemas/gate-decision.json`: optional hash-chained `gate_decision` audit record with
  decisions `allow | clamp | reject | stop`.
- `rcan-config.json` (both copies): optional `envelope` block. Existing configs are
  unaffected.
- `fixtures/envelope/` (rover and tabletop arm valid; fail-open heartbeat and
  L3-as-assurance-level invalid) and `fixtures/gate-decision/rover-chain.valid.json`.
- `scripts/conformance/rcan-assurance-v0.1.json`: EV-01 to EV-09 cases in the existing
  conformance case shape. Numbers are illustrative defaults, not thresholds.
- `scripts/assurance/evidence-chain.ts`: reference verifier for chain linkage,
  authority on executed commands, and replay against the envelope.
- `tests/assurance/`: 54 tests of the schemas, fixtures and verifier; EV tests that need
  an implementation or instruments are registered as skipped placeholders. These test
  the method, not any robot.
- `docs/alignment/bounded-embodiment-audit.md`: audit of existing coverage, gaps, and
  naming, section-number and claim issues left open for the maintainer.

### Changed: Appendix C aligned with the Bounded Embodiment talk (16 October 2026)
- Appendix C text now matches the slides and written version of the talk: the gap, the
  one testable property, "The model proposes. A bounded layer disposes.", "not a new
  safety layer: a test for the ones that exist" (Simplex, ASTM F3269, ISO/IEC TR 5469
  non-AI safety functions, safety-rated monitoring), the requirement names and "verified
  by" wording (R2 is now "a safety function below the model"), the disclosure that the
  property does not depend on RCAN, and the standards list (ISO 10218:2025, ISO 13482,
  ISO/CD 25785-1, ISO 13849-1, IEC 61508, IEC 60204-1, ISO/IEC TR 5469, IEEE 7009,
  ITU-T F.748.44). The requirement-to-RCAN columns stay, labelled as RCAN's mapping.
- New informative subsections: C.1.2 architecture (every path to motion passes the
  gate) and C.1.3 recovery (clamp, reject, protective stop, repeated stops, emergency
  stop; declared safe state per machine). C.3 adds typical machines per BE level and
  what passing proves and doesn't. C.7 adds EV-10 (liveness) and a plain summary of EV-03.
  No new conformance obligation.
- `schemas/envelope.json` (both copies): optional `stop.safe_state` and optional
  `recovery` block (`on_reject`: `hold` | `slow_down`; `repeated_stops` with
  `escalate_after_count`, `count_window_s`, `escalate_after_s`; `estop_reset`: `manual`
  only). Additive: existing envelopes still validate.
- `schemas/gate-decision.json` (both copies): optional `stop_kind`
  (`protective` | `repeated` | `emergency`, only with `stop`) and optional
  `reason_returned` (not with `allow`). Additive: existing records still validate, and
  no field or enum value was renamed or removed.
- Fixtures: `fixtures/envelope/legged-recovery.valid.json`,
  `fixtures/envelope/estop-auto-restart.invalid.json`,
  `fixtures/gate-decision/legged-recovery-chain.valid.json`.
- `scripts/conformance/rcan-assurance-v0.1.json`: EV-10 liveness case (requirement
  `all`). Tests in `tests/assurance/`: 71 passing and 10 skipped placeholders (was 54
  and 9).

### Fixed: ecosystem consistency (see audit §7)
- RCAN is expanded as "Robot Communication and Addressing Network" everywhere in this repo.
- Message schemas use the §3.2 MessageType numbers (HEARTBEAT 4, CONFIG 5, AUTH 7,
  INVOKE_CANCEL 13), matching rcan-py and rcan-ts. The SAFETY schema no longer calls the
  ESTOP message an actuator cut.
- AUTHORIZE (§16.4) gets MessageType **45**, appended to the §3.2 table. Its schema
  previously carried 9, which is DISCOVER.
- README, conformance README and governance charter use the published L1–L4 definitions
  (Core, Safety, AI Accountability, Registry Integration); README lists §22–§27 and names
  Appendix B correctly; unsourced SDK test counts removed.
- `/governance` states the real status (one maintainer, no board, no certification
  program, AAIF proposal not accepted); removed the Benefit Corporation, revenue-pledge,
  501(c)(3) and certification-program claims. `/about` no longer claims ISO/TC 299
  engagement. `/api` tier descriptions match the code.
- Compliance docs attribute tamper evidence to the SHA-256 hash chain and describe
  QuantumLink-Sim as an optional simulation.
- Section references on the MCP, training-consent, messages, delegation and compliance
  pages fixed; `continuonai` GitHub links point at RobotRegistryFoundation.
- `VERSIONING.md` current version is v3.2.0.

### Changed: canonical JSON states RFC 8785's rules (audit-bundle-v1), normative
- `spec/audit-bundle-v1.md` said both "Unicode code-point order" and "matches RFC 8785".
  It now states RFC 8785's rules: member names in UTF-16 code-unit order, binary64
  numbers written as ECMAScript's `Number::toString` writes them, the string escapes,
  and an error for NaN, Infinity and unpaired surrogates.
- `fixtures/canonical-json-v1.json` gains five cases (UTF-16 order, integer-like names,
  ECMAScript number forms, integers beyond 2^53, string escapes) and an `error_cases`
  array of inputs that must fail. The 12 existing cases are unchanged, and consumers
  that read only `cases` are unaffected.
- `scripts/assurance/evidence-chain.ts` throws `CanonicalJsonError`
  (`non_finite_number`, `invalid_string`) where it wrote `null` or an escape. Its output
  for every other value is unchanged, so the existing hashes (rover envelope
  `sha256:b36eaa…`, chain head `sha256:b580f2…`) still hold.
- The SDKs follow in their own releases: rcan-py#66 and rcan-ts#55.

### Changed
- Physical assurance levels renamed A1–A3 → BE-1, BE-2, BE-3 (Bounded Embodiment), because "A3" is the Association for Advancing Automation, which publishes ANSI/A3 R15.06 and runs the US delegation to ISO/TC 299.
- `/.well-known/rcan-node.json` builds its `capabilities` list from the key material
  actually configured on the deployment. `register` and `resolve` are always listed;
  `verify` only when `RCAN_NODE_ED25519_PUBKEY` is set; `delegate` only when the
  private half is bound and produces a signature. The root node no longer advertises
  verify and delegate while publishing null keys.
- `/.well-known/rcan-node.json` no longer emits `last_sync`. A value stamped per
  request is a generation time, not a sync time. The field stays in the schema,
  marked deprecated.
- `POST /api/v1/sync` answers `501` with
  `{ "error": "federation is not enabled on this node", "delegations": 0 }` when
  `namespace_delegations` is empty, instead of a `403` implying the caller is merely
  absent from a list. The `403` still applies once delegations exist.
- The federation page states what the deployment actually runs: one node, zero
  delegations, no cryptographic check over a pushed sync body, and that being listed
  in the federation index is not a certification. It also says that the node manifest
  is the only thing this deployment signs: resolve responses carry no signature over
  the record and `verify=true` is reserved and does nothing, so the Federation Proof
  shape on the same page is the protocol and not what rcan.dev returns.
- `public/schemas/rcan-node.schema.json` accepts `null` for `public_key`, and for
  `ed25519_public_key` and `pqc_public_key`. A node with no key configured now
  validates against the published schema instead of failing it, which is the state
  rcan.dev serves until the key is provisioned. The `ed25519:` pattern still applies
  to any string value, so a malformed key is still rejected. This is the only
  constraint relaxed.
- README stack table: the registry row drops its comparison with the domain-name
  authority, and the wire-protocol row names the §22–§26 document formats (FRIA, safety
  benchmark, instructions for use, post-market monitoring, EU register submission)
  instead of calling them EU AI Act compliance artifacts. The forbidden-phrase lint
  workflow now also checks every tracked file against the patterns in
  `.github/forbidden-phrases-local.txt`: a tripwire for those two exact phrases (with
  case, spacing and dash variants), not for paraphrases.

### Added
- `/.well-known/rcan-node.json` self-signs: `manifest_signature` is
  `{alg, kid, sig, note}` over the canonical JSON of the manifest with
  `manifest_signature` removed. The `note` states that a self-signed declaration
  proves control of the published key and nothing about the operator's independence.
  When no usable signing key is configured, `sig` and `kid` are null and `reason`
  says which variable is missing.
- `/.well-known/rcan-node.json` publishes `capability_notes`, inside the signed
  bytes, saying what the advertised verbs mean: `delegate` means the node holds a
  working Ed25519 signing key, the mechanical prerequisite for signing a namespace
  delegation. It asserts no delegation exists, describes no delegation protocol, and
  grants nobody authority.
- `public/schemas/rcan-node.schema.json` documents the key and signature encodings
  and the canonical JSON rule, so a reader holding only the response and the schema
  can check the self-signature: raw 32-byte Ed25519 key, base64url unpadded; raw
  64-byte signature, base64url unpadded; object keys sorted by UTF-16 code unit,
  recursively, no whitespace, UTF-8 bytes.
- `scripts/init-rcan-node-key.ts` mints the root node Ed25519 keypair and prints the
  wrangler commands for the operator. It contacts nothing and sets nothing. Its
  `mintNodeKey()` is exported so the test suite round-trips the exact printed
  encodings through the deployed manifest builder.

### Removed
- `POST /api/v1/sync` no longer documents an optional payload-signing field in its
  request body. The endpoint never read it. Push sync is authenticated by the admin
  bearer token plus the `namespace_delegations` allowlist, and by nothing else.

## [3.2.3] - 2026-05-03

_Reconstructed on 2026-10-22 from the `v3.2.3` tag (dated 2026-05-03 UTC), its GitHub
release and the titles of the pull requests merged between `v3.2.2` and `v3.2.3`._

Tag message: "rcan-spec v3.2.3 — emit-version-tuple action: pass --repo to gh release upload".

### Merged pull requests
- docs: Plan 2 Phase 2 — rcan-spec/rcan.dev wording pass (#204)
- site: Plan 2 Phase 2.5 — retire hardcoded versions from marketing surfaces (#205)
- ci: Plan 2 Phase 2.5 — wire forbidden-phrase-lint workflow (#206)
- feat: redirect RCAN spec prose to docs.rcan.dev (#207)
- spec: audit-bundle v1.0 schema (#208)
- fix(emit-version-tuple): pass --repo to gh release upload (#209)

The only other commits in this range are 10 of the CI bot's
`ci: update sdk-status.json [skip ci]` commits:
[v3.2.2...v3.2.3](https://github.com/RobotRegistryFoundation/rcan-spec/compare/v3.2.2...v3.2.3).

## [3.2.2] - 2026-05-03

_Reconstructed on 2026-10-22 from the annotated `v3.2.2` tag (dated 2026-05-03 UTC) and
its GitHub release, whose notes are only a compare link. No pull request was merged
between `v3.2.1` and `v3.2.2`._

Tag message: "v3.2.2 — schema: loosen pq_kid/kid pattern". The tag's annotation says:
- The `pq_kid`/`kid` pattern in the `version-tuple-envelope.json` schema is loosened from
  `^[0-9a-f]{8,}$` to `^[A-Za-z0-9_-]{8,}$`, so it accepts both aggregator-style sha256
  hex kids and release-signing namespaced kids.
- `release-notify.yml` gains the emit-version-tuple step and an ensure-release-exists
  guard, so release-notify runs from v3.2.2 on emit a signed envelope on the rcan-spec
  release itself.
- Tests: `tests/version-tuple-schema.test.ts`.
- "No spec/protocol semantic changes. Patch bump."

Apart from 5 of the CI bot's `ci: update sdk-status.json [skip ci]` commits, the range
holds the two commits the annotation describes:
[v3.2.1...v3.2.2](https://github.com/RobotRegistryFoundation/rcan-spec/compare/v3.2.1...v3.2.2).

## [3.2.1] - 2026-05-02

_Reconstructed on 2026-10-22 from the annotated `v3.2.1` tag (dated 2026-05-02 UTC), its
GitHub release (published 2026-05-03) and the title of the pull request merged between
`v3.2.0` and `v3.2.1`._

Tag message: "rcan-spec v3.2.1 — emit-version-tuple filename namespacing fix". The
annotation adds that the composite action now names its output file by its `field` input
(for example `version-tuple-envelope-cli_version.json`), so a project that calls the
action twice on the same release no longer overwrites the first envelope.

### Merged pull requests
- fix(emit-version-tuple): namespace output filename by field (#203)

The only other commit in this range is one of the CI bot's
`ci: update sdk-status.json [skip ci]` commits:
[v3.2.0...v3.2.1](https://github.com/RobotRegistryFoundation/rcan-spec/compare/v3.2.0...v3.2.1).

## [3.2.0] - 2026-05-02

_Reconstructed on 2026-10-22 from the annotated `v3.2.0` tag and the titles of the pull
requests merged between `v2.3.1` and `v3.2.0`. No GitHub release was published for this
tag._

**Date.** This entry is dated by the `v3.2.0` tag, 2026-05-02 (UTC), as the maintainer
decided on 2026-10-22. The site changelog ([`src/pages/changelog.astro`](src/pages/changelog.astro))
dates v3.2.0 2026-04-23.

Tag message: "RCAN spec v3.2 — profile freeze (decisions in
spec/decisions/2026-05-04-profile-freeze.md)". The tag's annotation says the release:
- adopts `pqc-hybrid-v1` with a PQ-required, classical-optional verifier policy;
- includes the version-tuple payload and envelope schemas (Plan 1 Task 4);
- includes the emit-version-tuple composite action (Plan 1 Task 5), referenced as
  `continuonai/rcan-spec/.github/actions/emit-version-tuple@v3.2.0`. The repository has
  since moved from `continuonai` to `RobotRegistryFoundation`.

### Merged pull requests
- spec(§8.7): add optional voice: block — wake aliases, language, TTS voice (#198).
  Merged before this tag as v3.3 material: the page it adds labels the section
  "8.7 Voice Block (v3.3, optional)", so §8.7 is not part of v3.2.
- spec: profile freeze v3.2 (Plan 1 Task 3) (#200)
- schemas: add version-tuple payload + hybrid envelope (Plan 1 Task 4) (#201)
- actions(emit-version-tuple): hybrid-signing composite action (Plan 1 Task 5) (#202)

Most changes between `v2.3.1` and `v3.2.0` were committed directly to `master`, without a
pull request, so this entry doesn't list them:
[v2.3.1...v3.2.0](https://github.com/RobotRegistryFoundation/rcan-spec/compare/v2.3.1...v3.2.0).
The site changelog describes v3.0.0 (2026-04-11), v3.1.0 (2026-04-24) and v3.2.0. No tag
or GitHub release exists for 3.0 or 3.1, and this file has no entries for them.

## [2.3.1] - 2026-04-02

_Reconstructed on 2026-10-22 from the `v2.3.1` tag (dated 2026-04-02 UTC), its GitHub
release ("RCAN Spec v2.3.1 — Robot Memory Schema") and the titles of the pull requests
merged between `v2.3.0` and `v2.3.1`._

### Merged pull requests
- fix: delete stale package-lock.json (project uses pnpm; causes false Dependabot alerts) (#192)
- docs: robot-memory.md schema spec v1.0.0-draft (closes #191) (#193)

The release notes describe `docs/robot-memory-schema.md`, which is in the tagged tree.
They also name `governance/CHARTER.md` and `governance/STAKEHOLDER-MAP.md` as merged
earlier; neither file is in the `v2.3.0` or `v2.3.1` tree. The only other commits in this
range are 4 of the CI bot's `ci: update sdk-status.json [skip ci]` commits:
[v2.3.0...v2.3.1](https://github.com/RobotRegistryFoundation/rcan-spec/compare/v2.3.0...v2.3.1).

## [2.3.0] - 2026-03-31

### Added
- `pqc-hybrid-v1` cryptographic profile: Ed25519 + ML-DSA-65/Dilithium3 (NIST FIPS 204) dual-signature scheme. Both halves required; single-half sigs MUST be rejected.
- `pqc-v1` profile defined (future, post-2028): ML-DSA-65 only.
- `/.well-known/rcan-node.json` extended with `crypto_profile`, `pqc_public_key` (base64url), `ed25519_public_key` (base64url) fields.
- §1.6.4: `?sig=pqc-hybrid-v1.<ed25519_b64url>.<ml_dsa_b64url>` combined encoding for signed RURIs.
- `docs/crypto/pqc-profile.md`: canonical spec for encoding, key sizes, migration timeline, reference implementations.

## [2.2.1] - 2026-03-28

### Added
- §21.2.2 Multi-Type Entity Numbering — formal specification of RRN/RCN/RMN/RHN
  numbering scheme; all use `{PREFIX}-{000000000001..999999999999}` format;
  sequential, registry-assigned, globally unique across all entity types


## [1.9.0] - 2026-03-21
### Added
- Castor Credits protocol — full reference for CONTRIBUTE scope (credit grants, badge tiers, payout schema)
- RCAN Foundation governance framework page
- Competition formats reference (Sprint, Threshold Race, Model×Hardware Brackets)
- "See also" link in MessageType section pointing to Credits protocol

---

## v1.6.3 — 2026-03-18

### Summary
Adds §2.8 Multi-Participant Mission Threads (R2R2H) with full multi-human enterprise support. Formalizes the data model, fanout dispatch protocol, scope invariants, @mention handling, human role hierarchy, and audit requirements for multi-robot, multi-human group mission sessions.

### Added

#### §2.8 — Multi-Participant Mission Threads (R2R2H)
- A **Mission** is a scoped conversation context shared by one or more robots and zero or more human principals
- **§2.8.1** Mission commands MUST include `mission_id`, `participants` (RRN list), and `context: "mission_thread"`
- **§2.8.2** Mission scope is `chat` by default; robots MUST NOT escalate scope; P66 invariants apply independently per robot
- **§2.8.3** After processing, robot MUST write response to `missions/{id}/messages/`; fanout is bridge coordinator's responsibility
- **§2.8.4** Robots in `mentions[]` SHOULD prioritize responding; unmentioned robots MAY respond; advisory only
- **§2.8.5** Human Role Hierarchy: `owner > operator > observer`; only owner/operator may dispatch robot commands; observer is read-only; fanout scope capped by sender role (non-escalation §2.7); owner role assigned at creation only
- **§2.8.6** Multi-Human Audit: all messages retained; `from_role` on every human message; deletion requires owner role; `participant_uids` flat array for efficient Firestore queries; `mission_invites` subcollection is permanent audit record
- New Astro doc page: `/docs/missions`
- New Cloud Functions: `inviteToMission`, `joinMission`

---

## v1.6.2 — 2026-03-18

### Summary
Patch release closing the gap between RCAN v1.6 and OpenCastor channel/agent implementation. Adds formal spec for channel-layer scope assignment and multi-hop scope propagation. No changes to message type integers, wire formats, or existing section numbering.

### Added

#### §2.6 — Channel-Layer Scope Assignment
- Implementations receiving commands via messaging channels (WhatsApp, Telegram, Slack, Signal, etc.) MUST assign `rcan_scope` at the channel boundary before command processing
- **Scope resolution table** (priority order): Owner/admin → `chat` (loa=1); Allowlisted → `chat` (loa=0); Robot peer (RRN) → `status` (loa=0); Pairing/unverified → `discover` (loa=0); Unknown → Block
- **§2.6.2** `/api/chat` endpoint MUST enforce `sender_scope` ≤ `chat`; any higher claim silently downgraded and logged
- **§2.6.3** `sender_scope` + `sender_loa` SHOULD be included in inbound message metadata
- New config key: `rcan_protocol.channel_admin_scope` for operator override above `chat`

#### §2.7 — Multi-Hop Scope Propagation
- Formalizes non-escalation invariant for R2R delegation chains: `scope_level(C) ≤ scope_level(B) ≤ scope_level(A)` for any A → B → C chain
- **§2.7.2** Delegated commands MUST carry `originating_scope` + `delegated_scope` fields alongside the existing `delegation_chain` (§12); `delegated_scope` MUST be ≤ `originating_scope`
- **§2.7.3** Reference action allowlist per scope level for sub-agent action filtering (vetoed by safety/guardian layer)
- Scope level ordering: `discover` < `status` < `chat` < `control` < `system` < `safety`

### Notes
- §2.6–2.7 are additive; existing §2.1–2.5 and all other sections are unchanged
- §4 (mDNS Discovery) is unaffected; new sections placed in §2 (RBAC) where scope is defined

---

## v1.6.1 — 2026-03-17

### Summary
Maintenance release finalizing the v1.6 spec. Adds EU AI Act compliance templates, CONFIG_SHARE RFC, and R2RAM implementation reference. No changes to message types, wire formats, or protocol semantics.

### Added
- **EU AI Act compliance templates**: conformance checklists and documentation templates for RCAN deployments subject to EU AI Act requirements.
- **CONFIG_SHARE RFC**: formal specification for the CONFIG_SHARE protocol used by OpenCastor Community Hub (robot profile sharing, version pinning, config discovery).
- **R2RAM implementation reference**: reference implementation notes for Robot-to-Robot Access Model (R2RAM) — covers role mapping, scope enforcement, and cross-registry consent flows.
- **OpenCastor 2026.3.17.13 conformance**: verified 100/100 conformance score against v1.6 spec; referenced in ecosystem registry.

### Metadata
- `package.json`: `version` bumped from `1.0.0` → `1.6.1`
- Ecosystem registry (`opencastor-ops/config/repos.json`): `rcan_spec_version` updated to `"1.6"`

---

## v1.6.0 — 2026-03-16

### Summary
4 gaps addressed from the v1.6 backlog (all deferred from v1.5 due to complexity). No breaking changes to existing v1.5 features. No new MessageType integers (types remain 1–31). Three existing message types gain extended payload schemas.

### New Spec Pages

#### §5.4 — Multi-Modal Payloads (GAP-18) `multimodal.astro`
- `media_chunks[]` array field on `RCANMessage` envelope: `{chunk_id, mime_type, encoding, hash_sha256, size_bytes, data_b64?, ref_url?, ref_expires?}`
- **Inline mode** (base64): for payloads < 64 KB; data embedded in message JSON
- **Reference mode** (ref_url): for large payloads; robot hosts at `GET /api/v1/media/{chunk_id}`; URL is HMAC-signed, 5-minute TTL
- **CommitmentRecord extension**: `media_hashes: {chunk_id: sha256}` included in HMAC chain — audit trail proves exactly what binary data was sent
- **Streaming mode**: `SENSOR_DATA` gains `stream_id`, `chunk_index`, `is_final` fields for continuous video streams
- **TRAINING_DATA deprecation**: JSON-only binary in `payload` deprecated in v1.6; triggers WARNING audit event. All image/video/audio training data MUST use `media_chunks[]`. JSON-only rejection planned for v1.7.
- **Size limits by transport**: HTTP=64MB, Compact=512KB (ref only), Minimal=not supported

#### §8.7 — Registry Trust Anchors and Identity Verification (GAP-14) `identity.astro`
- **Level of Assurance (LoA)**: 1 (anonymous/pseudonymous), 2 (email verified), 3 (government ID / hardware token)
- `loa: 1|2|3` required field in all JWT claims from v1.6; backward compat defaults: authoritative→2, community→1
- `registry_tier: "root"|"authoritative"|"community"` on registry identity records
- Root registry: manages trust anchors; signs authoritative registry keys; example: RRF (rcan.dev)
- Authoritative registry: verified by root; can issue LoA 2/3 JWTs; must pass annual audit
- Community registry: self-signed; can only issue LoA 1 JWTs; robots MAY reject LoA 1 for control commands
- **Trust anchor discovery**: `_rcan-registry.<domain>` DNSSEC TXT → `v=rcan1; tier=...; kfp=sha256:...`
- **Recommended enforcement**: require LoA ≥ 2 for `control` scope, LoA ≥ 3 for `safety` scope
- **Hardware token support**: FIDO2/WebAuthn binding to JWT; `fido2_credential_id` field on identity records
- **Protocol 66 integration**: `min_loa_for_control: int` field in P66 manifest; default 1 (backward compat)

#### §18 — Registry Federation Protocol (GAP-16) `federation.astro`
- **FEDERATION_SYNC (type 12) full payload spec**: `{source_registry, target_registry, sync_type: "consent"|"revocation"|"key", payload, signature, federation_id, timestamp, expires_at}`
- `sync_type: "consent"`: portable ConsentRecord format accepted by both registries; `owner_signature` self-verifying
- `sync_type: "revocation"`: cross-registry ROBOT_REVOCATION propagation
- `sync_type: "key"`: JWKS key sync for cross-registry JWT verification
- **Cross-registry JWT trust chains**: DNSSEC → JWKS → root signature → JWT verification (7-step flow documented)
- **Trust anchor discovery**: `_rcan.<registry-domain>` DNSSEC TXT → registry public key fingerprint + root signature
- **Registry tiers** on registry records: `"root" | "authoritative" | "community"`
- **Cross-registry ESTOP propagation**: ESTOP always accepted; RESUME requires verified consent + local owner ack
- **12-step federation flow**: Alice (reg-1) → consent request → Robot B (reg-2) → complete sequence diagram
- **Protocol 66 integration**: `federation_enabled: bool`, `trusted_registries: []`, `min_loa_for_control: int` in manifest

#### §19 — Constrained Transport Encoding (GAP-17) `constrained-transport.astro`
- **Three transport tiers**: RCAN-HTTP (full JSON, 64KB), RCAN-Compact (CBOR, 512B), RCAN-Minimal (32-byte binary)
- **RCAN-Compact**: CBOR encoding, mandatory field abbreviations (`t`=type, `i`=msg_id, `ts`=timestamp, `f`=from, `to`=to, `s`=scope bitmask, `p`=payload, `sig`=signature, `q`=qos, `pr`=priority); scope as bitmask; Content-Type: `application/rcan+cbor`
- **Byte budgets**: ESTOP < 200 bytes, STATUS < 512 bytes
- **RCAN-Minimal**: Fixed 32-byte binary frame — `[2B type][8B RRN-from compressed][8B RRN-to compressed][4B timestamp-unix32][8B sig-truncated][2B CRC-16]`
- Only ESTOP (type 6) and ACK (type 17) supported in RCAN-Minimal
- **LoRa SF12**: ~250 bps → 32 bytes = ~1s transmit time; fits in single LoRa frame at all standard SF settings
- **BLE L2CAP framing**: MTU 251 bytes; 4-byte fragment header `[flags][frag_index][total_length_uint16]`; RCAN service UUID defined
- **Transport negotiation**: DISCOVER response gains `supported_transports: ["http", "compact", "minimal", "ble"]`
- **Security note**: RCAN-Minimal truncated 8-byte signature is NOT for high-value commands; ESTOP only
- **Protocol 66 integration**: `supported_transports: string[]` in P66 manifest

### Updates to Existing Pages
- **`messages.astro`**: FEDERATION_SYNC (type 12) updated with full protocol reference and corrected QoS=1; TRAINING_DATA (type 10) notes v1.6 deprecation of JSON-only binary; DISCOVER (type 9) notes `supported_transports` field; v1.6 changes callout added
- **`index.astro`**: New "v1.6 Features" navigation section with links to all 4 new pages + v1.6 badges
- **`safety.astro`**: Protocol 66 manifest gains 3 new v1.6 fields: `min_loa_for_control` (default 1), `federation_enabled` (default false), `supported_transports` (default ["http"]); complete v1.6 manifest example

### Metadata
- `public/sdk-status.json`: spec_version updated to "1.6"; SDK versions updated to 0.6.0
- `public/compatibility.json`: v1.6 entry added; v1.5 status updated to "maintained"

### No New MessageType Integers
v1.6 extends existing types without adding new integers. The canonical v1.5 table (types 1–31) remains unchanged.

### SDK Compatibility
- rcan-py >= 0.6.0
- rcan-ts >= 0.6.0
- OpenCastor >= 2026.4.x

---

## v1.5.0 — 2026-03-16

### Summary
18 gaps addressed from the v1.5 gap analysis (12 MUST + 6 SHOULD). Resolves MessageType enum mismatch between spec and rcan-py, SPEC_VERSION drift in registry.py, and adds production-safety-critical features required for deployments of >5 robots.

### Breaking Changes
- **MessageType integer table canonicalized** — the v1.4 spec had a different integer table than rcan-py. v1.5 defines one canonical table. Old spec integers: DISCOVER=1, STATUS=2, COMMAND=3 are retired. New canonical: COMMAND=1, STATUS=3, DISCOVER=9, TRANSPARENCY=11. Code using hardcoded integers must migrate to named enum constants.
- **SPEC_VERSION drift fixed** — `rcan-py/rcan/registry.py` was sending `rcan_version: "1.2"`. Now imports `SPEC_VERSION` from `rcan/message.py` (single source of truth).

### New Sections

#### MUST (deployment blockers)
- **§8.3 Replay Attack Prevention** (`replay-prevention.astro`) — 30s sliding window, msg_id seen-set, apply before signature verification (anti-DoS). Safety messages: 10s max window.
- **§8.4 Clock Synchronization** (`safety.astro`) — NTP/NTS required before operational mode; `clock_synchronized` in P66 manifest; ±5s drift tolerance; restricted mode when unsynced.
- **§8.5 Cloud Relay Identity** (`cloud-relay.astro`) — `sender_type` enum: "human"|"robot"|"cloud_function"|"system"; cloud functions MUST include `cloud_provider`; audit trail records sender_type.
- **§3.5 Message Format Versioning** (`messages.astro`) — `rcan_version` validated first; MAJOR mismatch rejected; unknown fields ignored; missing required fields get spec-defined defaults.
- **§13 Robot Identity Revocation** (`revocation.astro`) — GET /api/v1/robots/{rrn}/revocation-status; ROBOT_REVOCATION broadcast (type 19); 1h TTL cache; offline quarantine after max_revocation_staleness_s.
- **§11.2 Consent Wire Protocol** (`consent.astro`) — CONSENT_REQUEST(20)/GRANT(21)/DENY(22) on-wire format; JSON schema; sequence diagram; offline consent blobs.
- **§8.6 Key Rotation** (`key-rotation.astro`) — JWKS at /.well-known/rcan-keys.json; `key_id` on signed messages; grace period (overlap_s=3600); KEY_ROTATION broadcast (type 27).
- **§17 Training Data Consent** (`training-consent.astro`) — TRAINING_CONSENT_REQUEST(28)/GRANT(29)/DENY(30); EU AI Act Article 10; `consent_token` required on TRAINING_DATA; right-to-erasure API.
- **§5.3 QoS / Delivery Guarantees** (`qos.astro`) — QoS 0/1/2; ESTOP MUST use QoS 2; ACK timeout 500ms; retry with exponential backoff; safety halt on ACK timeout; COMMAND_NACK(31).
- **§14 Offline Operation** (`offline.astro`) — offline_grace_s=300 trigger; local key cache; local SQLite consent store; cross-owner grace period; reconnection re-auth.
- **§9.2 CONFIG_UPDATE Protocol** (`messages.astro`) — required payload schema; creator JWT for safety_overrides; config_hash validation; rollback grace period 300s; confidence gates immutable.
- **§12 Command Delegation Chain** (`delegation.astro`) — `delegation_chain` array; DelegationHop structure; max 4 hops; signature verification per hop; DELEGATION_CHAIN_EXCEEDED error.

#### SHOULD (operational improvements)
- **§15 Fleet Broadcast** (`messages.astro`) — FLEET_COMMAND(23); UDP multicast 239.255.66.0/24:6600; TCP fallback; fleet ESTOP SLA 500ms for ≤100 robots.
- **§8.8 Observer Mode** (`messages.astro`) — SUBSCRIBE(24)/UNSUBSCRIBE(25); observer JWT scope (read-only); SSE streaming endpoints.
- **§8.9 Physical Presence** (`delegation.astro`) — `presence_verified`, `proximity_m`, `presence_token` on ESTOP_CLEAR; QR/BLE/UWB proof-of-presence; 300s token TTL.
- **§16 Structured Fault Reporting** (`messages.astro`) — FAULT_REPORT(26); severity levels; standard fault code taxonomy; P66 manifest integration.
- **§20 Audit Trail Export** (`safety.astro`) — GET /api/v1/audit endpoint; signed JSONL export; root hash + issuer signature; P66 manifest audit fields.
- **§11.3 Third-Party Control Flow** (`consent.astro`) — normative 7-step sequence; scoped JWT minting at step 5.

### New MessageType Integers
| Integer | Name | Source |
|---------|------|--------|
| 19 | ROBOT_REVOCATION | GAP-02 |
| 20 | CONSENT_REQUEST | GAP-05 |
| 21 | CONSENT_GRANT | GAP-05 |
| 22 | CONSENT_DENY | GAP-05 |
| 23 | FLEET_COMMAND | GAP-13 |
| 24 | SUBSCRIBE | GAP-15 |
| 25 | UNSUBSCRIBE | GAP-15 |
| 26 | FAULT_REPORT | GAP-20 |
| 27 | KEY_ROTATION | GAP-09 |
| 28 | TRAINING_CONSENT_REQUEST | GAP-10 |
| 29 | TRAINING_CONSENT_GRANT | GAP-10 |
| 30 | TRAINING_CONSENT_DENY | GAP-10 |
| 31 | COMMAND_NACK | GAP-11 |

### Deferred to v1.6
- GAP-14: Human Identity Verification (trust anchor architecture)
- GAP-16: Federated Consent (multi-org, 10+ pages)
- GAP-17: Bandwidth-Constrained Transports (LoRa/BLE)
- GAP-18: Multi-Modal Payloads (binary framing)

### SDK Compatibility
- rcan-py >= 0.5.0
- rcan-ts >= 0.5.0
- OpenCastor >= 2026.3.17.0

---

## v1.4 — 2026-03-14

57-page spec; §1–§16 fully expanded; REGISTRY_REGISTER_RESULT (§21.6) MessageType=16; REGISTRY_RESOLVE_RESULT (§21.7) MessageType=17; structured RRN URI rrn://[org]/[category]/[model]/[id]; Appendix F.

## v1.3 — 2026-03-13

§18-20 + Appendix B stable; §21 Registry Integration; conformance L4; INVOKE_CANCEL (§19.4) MessageType=15; REGISTRY_REGISTER (§21.4) MessageType=13; REGISTRY_RESOLVE (§21.5) MessageType=14.

## v1.2 — 2026-03-07

Adds §17–§20 + Appendix B (Distributed Registry, Capability Advertisement, INVOKE, Telemetry Fields, WebSocket).

## v1.1

AI Accountability Layer (§16).

## v1.0

Initial release.
