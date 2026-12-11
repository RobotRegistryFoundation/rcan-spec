# HiTL approval assurance (draft v0.1)

*Status: Draft proposal · Not part of any RCAN conformance level · Needs maintainer approval after the comment window*

> RCAN has one maintainer, who approves spec changes after the comment window.
> Nothing in this draft has been run on a machine by an independent party. One
> implementation (rcan-py `rcan.hitl`, unreleased) produces the same thought_ids
> and keys as the fixture here.

Schemas: [`schemas/messages/authorize.json`](../schemas/messages/authorize.json),
[`schemas/messages/pending_auth.json`](../schemas/messages/pending_auth.json),
[`schemas/hitl-thought-preimage.json`](../schemas/hitl-thought-preimage.json),
[`schemas/hitl-approver.json`](../schemas/hitl-approver.json).
Fixture: `fixtures/hitl-approval/hitl-approval-v0.1.json`
(generator `scripts/fixtures/gen-hitl-approval-v0.1.mjs`).
Tests: `tests/hitl-approval.test.ts`.

**Safety boundary.** Every check in this proposal is software. It gives no PL or
SIL credit (0 PL/SIL) and never replaces a hardwired ISO 13850 emergency stop. A
STOP, ESTOP or software hold never needs an AUTHORIZE (section 9).

## 1. Why

§16.4 lets a robot hold an AI-proposed action (PENDING_AUTH, type 10) until a
person approves it (AUTHORIZE, type 45). Implementations that use this for real
moves of a robot arm found six gaps:

| | Gap | Proposal |
|---|---|---|
| P0 | A signed AUTHORIZE or PENDING_AUTH (message-signing v1 adds `pq_kid` and `sig`) fails its own schema, which has `additionalProperties: false`. | Allow the signing members, optional. |
| P1 | Nothing says how the approver was checked: a key on a laptop and a key behind a face match look the same. | Optional `assurance` on AUTHORIZE, with a hardware user-verification signature as version 2. |
| P2 | Gates accept "I tested the hardwired E-stop" as a boolean anyone can send. | A reserved `safety.estop_attest` action: a signed human statement. |
| P3 | Keys published for a robot have no purpose, so an approver key could be offered as a robot key and the reverse. | `purpose: "hitl_approver"` on approver entries and rcan-keys.json entries; `key_storage` and `uv_pub_sha256` on approver entries. |
| P4 | PENDING_AUTH says which model proposed the action, not where it ran. | Optional `model_locality` and `provider` on PENDING_AUTH. |
| P5 | Raising a robot's trust tier is not a recorded, approved action anywhere in RCAN or Bounded Embodiment. | A reserved `trust.promote` action. |
| P6 | `requires_auth_from_role` and `role_level` are described with three different numberings. | One numbering (§2 since v2.0); use 3 for approvals. |

Everything added is optional. Messages valid today stay valid, and the fixture
checks that.

## 2. Binding an approval to one action (background, not new)

An AUTHORIZE names the action it approves through `thought_id`. The rule used by
robot-md-gateway since its RC-004 check, and by rcan-py `rcan.hitl`:

```
thought_id = "invoke-sha256:" + hex(SHA-256(canonical JSON of
  { msg_id, ruri, scope, tool_name, tool_args }))
```

- `msg_id` is the PENDING_AUTH `message_id` (for a gateway INVOKE, the INVOKE
  `msg_id`). It is the gate's single-use nonce.
- Absent members hash as null, absent `tool_args` as `{}`.
- The gate computes the thought_id from its own stored pending item, never from
  values the client sends. Changing any bound value voids the approval.

`schemas/hitl-thought-preimage.json` describes the preimage object. It allows
any `tool_name` and fixes `scope` and `tool_args` for the three reserved names:
`plan.execute` (a move, used by the examples), `safety.estop_attest` (P2) and
`trust.promote` (P5).

Canonical JSON: RCAN canonical JSON (`fixtures/canonical-json-v1.json`); the
reference implementations use RFC 8785, which gives the same bytes for every
value in the reserved preimages (strings, integers, booleans, null). Floats in a
custom `tool_args` are the open issue already noted in message-signing v1.

## 3. The proposals

### P0. Signed HiTL messages validate

Add optional `pq_kid`, `pq_signing_pub` and `sig` to `authorize.json` and
`pending_auth.json`, with the meanings and verification rules of
`spec/message-signing-v1.md`. No new rule; this only stops the schemas from
rejecting a message signed the way the spec says to sign it. An implementation
that strips the signing members before validating keeps working.

### P1. `assurance` on AUTHORIZE

Optional object, closed, at least one member:

| Member | Content |
|---|---|
| `factors` | Subset of `possession`, `knowledge`, `inherence`, `gesture`, `proximity`. |
| `user_verification` | `biometric` (no passcode fallback), `passcode`, `biometric_or_passcode`, `none`. |
| `key_storage` | `software`, `keychain-biometric-current-set`, `secure-enclave`, `tpm`, `hsm`, `hardware-token`, or an `x-` value. |
| `uv_sig` | Version 2 only, see below. |

Rules:

1. Everything except `uv_sig` is the signer's own claim. A verifier MUST NOT
   accept an approval it would otherwise refuse because of these claims. It MAY
   refuse an approval whose claims fall below its policy, or that contradict the
   approver's pinned entry (for example `key_storage` differs).
2. The hybrid `sig` covers `assurance`, so a relay cannot change the claims.
3. The trusted statement of where a key lives is the owner's: `key_storage` in
   the approver entry of the signed manifest (P3). Version 1 clients record it
   there and need not send `assurance` at all.

**Honest assurance level of version 1.** A key stored as
`keychain-biometric-current-set` is a software key (Ed25519 and ML-DSA-65 cannot
live in a phone's secure element today) whose use the phone's OS gates on the
currently enrolled biometric. The verifier cannot prove from the signature that
a biometric check happened; it relies on the OS access control. This is below
LoA 3 (§5.9) and must be described that way.

**Version 2: `uv_sig`.** An ES256 signature by a hardware-bound P-256 key (for
example a Secure Enclave key created with a biometric access control):

- `alg`: `"ES256"`;
- `pub`: the 65-byte uncompressed SEC1 point, base64;
- `sig`: raw `r || s` (64 bytes), base64;
- signed bytes: UTF-8 of
  `rcan-authorize-uv/1` LF `message_id` LF `thought_id` LF `decision` LF
  `timestamp_ms` LF `principal_id` (no trailing LF).

The preimage leaves out `assurance` itself, so there is no circularity; the
hybrid signature then covers `uv_sig`. A verifier checks `uv_sig` only against a
key whose SHA-256 is pinned as `uv_pub_sha256` in the approver's entry; a key
that arrives only in the message is never trusted. When an approver entry has
`uv_pub_sha256`, a verifier MAY require `uv_sig` from that approver. `uv_sig`
proves the hardware key signed; that the key requires a biometric is still the
owner's enrollment statement, unless a platform key attestation is added later
(open question 3).

Nobody is asked to send `uv_sig` until this proposal is accepted and a version 2
client exists.

### P2. `safety.estop_attest`: a signed E-stop statement

Appendix C.5 separates the RCAN stop message from the hardwired stop
(`hardware_safety.physical_estop`). Gates today accept booleans such as
`hardware_estop_verified` for "a person tested the hardwired stop". Anyone,
including an agent, can send a boolean.

Proposal: a reserved action, approved with an ordinary AUTHORIZE.

- `tool_name`: `safety.estop_attest`; `scope`: `safety`.
- `tool_args`: `stop_device_id` (from `hardware_safety.physical_estop`),
  `statement_version`, `auth_qr_session_id` (a single-use code the robot
  displayed and the approving device scanned, or null).
- The gate issues a PENDING_AUTH for it like any other action, so the nonce,
  ruri and binding rules of section 2 apply.

**Statement version "1"** (the device id filled in from the manifest):

> I pressed the red hardwired E-stop {stop_device_id}, it stopped the robot, I
> released it, and it is within my reach. This phone, the Watch and the glasses
> can only send a software hold with no safety rating (0 PL/SIL).

The client shows exactly these words, on their own screen, never folded into a
move approval.

Rules:

1. It is a signed human statement, **not** machine verification of the stop,
   and must never be described as verification. If the runtime can read the stop
   circuit, it logs the observed press and release next to the statement;
   otherwise the record says self-attested.
2. It is valid until the first of: a hold or stop, a fault, a demotion, disarm,
   a change of the signed manifest, or 30 minutes. Actions that rely on it bind
   its `message_id` as `estop_attest_id`.
3. It never clears a latched stop. Release and E-stop clear stay a local act at
   the robot (§5.5 replay rules, rcan-spec#240).
4. An E-stop attestation is not a substitute for a risk assessment, a hardwired
   stop, or any ISO 13850 requirement.

### P3. Approver keys and their purpose

`schemas/hitl-approver.json` describes one entry of a signed manifest's
`safety.hitl_approvers` (the format robot-md and robot-md-gateway already use):
`principal_id`, `ed25519_pub`, `pq_pub_sha256`, plus optional:

- `purpose`: `"hitl_approver"`. The key may sign AUTHORIZE and nothing else. A
  verifier MUST NOT accept, as an approver, a key whose purpose is anything else.
- `key_storage`: the owner's statement of where the key lives (vocabulary of P1).
- `uv_pub_sha256`: version 2, pins the P-256 key behind `uv_sig`.

The same `purpose` member MAY appear on a `/.well-known/rcan-keys.json` entry
(key-rotation page), so a key published for approvals is not accepted for robot
or registry signatures, and the reverse. Revocation uses the existing
`revoked_at` (or Bounded Embodiment key-0.1 `revoked`).

Rules that already hold and are restated: the approver is identified by the full
Ed25519 key and the SHA-256 of the full ML-DSA-65 key, never by `pq_kid` (32
bits); keys carried inside a message are never trusted.

### P4. `model_locality` and `provider` on PENDING_AUTH

`model_id` says which model proposed the action. People approving a move also
need to know where it ran and who ran it.

- `model_locality`: `robot_host`, `operator_device`, `local_network`, `hosted`,
  `unknown`. Set by the runtime from how it reached the model, never from what the
  model says about itself.
- `provider`: lowercase token, for example `anthropic`, `openai`, `ollama`,
  `llama.cpp`, `apple-foundation-models`.

Both are informative. Until accepted, implementations carry locality in their own
audit records and not in the RCAN message.

### P5. `trust.promote`: raising a trust tier is an approved action

Bounded Embodiment and gate implementations have trust tiers (for example
`L0_OBSERVE`, `L1_ATOMIC_ASSIST`, `L2_SUPERVISED_CHAIN`). Nothing in RCAN records
a promotion as a person's decision.

- `tool_name`: `trust.promote`; `scope`: `admin`.
- `tool_args`: `robot_id`, `from_tier`, `to_tier`, `arm` (the same approval also
  arms the motors), `evidence_audit_hashes` (hashes of the gate's own audit
  records, for example C.6 `gate_decision` records, that justify the step),
  `estop_attest_id`, `auth_qr_session_id`.

Rules a schema cannot express, checked by the gate:

1. One tier at a time: `to_tier` is `from_tier` plus one, and `from_tier` is the
   tier in force.
2. `evidence_audit_hashes` come from the gate's own receipts. A client never
   supplies evidence; external "record a clean run" calls are refused.
3. Demotion never needs an AUTHORIZE. Anyone, including an agent, may demote.
4. A fault, hold, manifest change or approver change drops the tier.
5. Default maximum age of the AUTHORIZE: 300 s. For `plan.execute` (a real move):
   30 s.

### P6. One role numbering

Three numberings are in the repo today:

| Source | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| v1.x (docs/auth) | GUEST | USER | LEASEE | OWNER | CREATOR |
| v2.0+ (§2, spec/v2.0) | GUEST | OPERATOR | ADMIN | M2M_PEER | CREATOR |
| `command.json` before this PR | observer | operator | supervisor | admin | safety-override |

§16.4 says AUTHORIZE needs "OWNER or above". In v2.0 OWNER became ADMIN (3).
Read with the v1.x table, `requires_auth_from_role: 4` meant OWNER; read with v2,
4 is M2M_PEER, a machine role, which is the opposite of a human approval.

Proposal:

- The §2 numbering in force since v2.0 applies to `role_level` and
  `requires_auth_from_role`. The schema descriptions of `command.json`,
  `config.json` and `pending_auth.json` are corrected (description text only;
  validation does not change).
- Approval of a physical action uses `requires_auth_from_role: 3`.
- Senders MUST NOT use 4 to mean OWNER.
- `docs/auth` (the v1.x table) and the §16.4 wording "OWNER or above" are updated
  to say "ADMIN (3) or above; v1.x OWNER maps to ADMIN" when this is accepted.
  This PR does not edit site pages.

## 4. Verification order a gate should use

Accept an AUTHORIZE only if all hold (the reference behaviour of rcan-py
`rcan.hitl` and robot-md-gateway RC-004):

1. `message_type` 45, `decision` `APPROVE` (`REJECT` is a deny).
2. `ruri` matches the robot.
3. `thought_id` recomputes from the gate's own stored pending item, with its
   current tier and manifest hashes.
4. The nonce (`msg_id`) is outstanding and not expired; it is consumed on first
   use, and the spent set survives a restart.
5. Age: at most 30 s for `plan.execute`, 300 s otherwise; not in the future
   beyond a small clock skew.
6. The signer is pinned in the signed manifest's `safety.hitl_approvers`, its
   `purpose` (if set) is `hitl_approver`, and `principal_id` matches.
7. Both halves of the hybrid signature verify (message-signing v1).
8. If policy requires it, `assurance.uv_sig` verifies against the pinned
   `uv_pub_sha256`.
9. A referenced `estop_attest_id` is still valid (P2 rule 2).

The verification belongs at every path that can reach an actuator, not at one
HTTP route. Simulation-only paths may stay open without an AUTHORIZE.

## 5. Compatibility

- Every new member is optional. Today's AUTHORIZE and PENDING_AUTH validate
  (fixture cases `authorize_today`, `pending_auth_today`).
- AUTHORIZE and PENDING_AUTH stay closed (`additionalProperties: false`); only the
  members named here are added.
- Implementations that do not know the reserved tool names treat them as ordinary
  INVOKE-style actions; the binding rule is unchanged.

## 6. Not done here

No site page, no version bump, no conformance level. Those follow only if the
maintainer accepts the draft after the comment window. No implementation emits
`assurance`, `model_locality` or `provider` yet.

## 7. Open questions for review

1. Should statement version "2" of P2 use device-neutral wording ("this device
   and any paired displays")?
2. Should `approvers.set` (adding or removing an approver, approved by an existing
   approver) be reserved too?
3. Should version 2 add a platform key attestation (for example App Attest or
   Android Key Attestation) so a verifier can check that the uv key requires a
   biometric, instead of trusting the enrollment statement?
4. Should `assurance` be allowed on messages other than AUTHORIZE,
   for example a future pendant heartbeat?
5. Should the tier vocabulary of P5 move into Bounded Embodiment rather than RCAN?
