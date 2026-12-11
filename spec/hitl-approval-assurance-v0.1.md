# HiTL approval assurance (draft v0.1)

*Status: Draft proposal · Not part of any RCAN conformance level · Needs maintainer approval after the comment window*

> RCAN has one maintainer, who approves spec changes after the comment window.
> Nothing in this draft has been run on a machine by an independent party. One
> implementation (rcan-py `rcan.hitl`, unreleased) produces the same thought_ids
> and keys as the fixture here. P7 and P8 match robot-gate's full-auto unlock
> (unreleased), whose heartbeat check verifies the fixture's heartbeats.

Schemas: [`schemas/messages/authorize.json`](../schemas/messages/authorize.json),
[`schemas/messages/pending_auth.json`](../schemas/messages/pending_auth.json),
[`schemas/hitl-thought-preimage.json`](../schemas/hitl-thought-preimage.json),
[`schemas/hitl-approver.json`](../schemas/hitl-approver.json),
[`schemas/hitl-presence-heartbeat.json`](../schemas/hitl-presence-heartbeat.json).
Fixture: `fixtures/hitl-approval/hitl-approval-v0.1.json`
(generator `scripts/fixtures/gen-hitl-approval-v0.1.mjs`).
Tests: `tests/hitl-approval.test.ts`.

**Safety boundary.** Every check in this proposal is software. It gives no PL or
SIL credit (0 PL/SIL) and never replaces a hardwired ISO 13850 emergency stop. A
STOP, ESTOP or software hold never needs an AUTHORIZE (section 9), and any of
them ends an autonomy lease (P7).

## 1. Why

§16.4 lets a robot hold an AI-proposed action (PENDING_AUTH, type 10) until a
person approves it (AUTHORIZE, type 45). Implementations that use this for real
moves of a robot arm found eight gaps:

| | Gap | Proposal |
|---|---|---|
| P0 | A signed AUTHORIZE or PENDING_AUTH (message-signing v1 adds `pq_kid` and `sig`) fails its own schema, which has `additionalProperties: false`. | Allow the signing members, optional. |
| P1 | Nothing says how the approver was checked: a key on a laptop and a key behind a face match look the same. | Optional `assurance` on AUTHORIZE, with a hardware user-verification signature as version 2. |
| P2 | Gates accept "I tested the hardwired E-stop" as a boolean anyone can send. | A reserved `safety.estop_attest` action: a signed human statement. |
| P3 | Keys published for a robot have no purpose, so an approver key could be offered as a robot key and the reverse. | `purpose: "hitl_approver"` on approver entries and rcan-keys.json entries; `key_storage` and `uv_pub_sha256` on approver entries. |
| P4 | PENDING_AUTH says which model proposed the action, not where it ran. | Optional `model_locality` and `provider` on PENDING_AUTH. |
| P5 | Raising a robot's trust tier is not a recorded, approved action anywhere in RCAN or Bounded Embodiment. | A reserved `trust.promote` action. |
| P6 | `requires_auth_from_role` and `role_level` are described with three different numberings. | One numbering (§2 since v2.0); use 3 for approvals. |
| P7 | Nothing in RCAN says how a person approves a period of unsupervised autonomy (full auto), or what that approval is bound to. | A reserved `autonomy.lease` action: one fresh AUTHORIZE issues one bounded lease. |
| P8 | A lease needs proof that the approver is still there, and an unsigned keepalive proves nothing. | A signed presence heartbeat from the approver's device, reusing robot-md-pendant's `PENDANT_HEARTBEAT`. |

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
any `tool_name` and fixes `scope` and `tool_args` for the four reserved names:
`plan.execute` (a move, used by the examples), `safety.estop_attest` (P2),
`trust.promote` (P5) and `autonomy.lease` (P7).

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
(`hardware_safety.physical_estop`, a boolean in `rcan-config.json` and the
Protocol 66 manifest). Gates today accept booleans such as
`hardware_estop_verified` for "a person tested the hardwired stop". Anyone,
including an agent, can send a boolean.

Proposal: a reserved action, approved with an ordinary AUTHORIZE.

- `tool_name`: `safety.estop_attest`; `scope`: `safety`.
- `tool_args`: `stop_device_id` (the id of one hardwired stop device listed in
  the signed manifest; in a ROBOT.md that is `safety.estop.devices[].id`,
  next to the existing `safety.estop.hardware` boolean. The device ids are kept
  out of `hardware_safety.physical_estop` so that member stays a boolean),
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

**Enrollment payload.** A device that makes an approver key hands the cell its
public half as `rcan-hitl-approver-enrollment/0.1` (usually a QR code):
`schema`, `ed25519_pub`, `pq_pub_sha256` and/or the full `pq_pub`, optional
`pq_kid` and `principal_id` (default: the RFC 7638 thumbprint of the Ed25519
key), `fingerprint`, `purpose` (`hitl_approver`), `key_storage` (vocabulary of
P1) and `device_label`. `fingerprint` is the lowercase hex SHA-256 of the 32 raw
Ed25519 public key bytes followed by the 32 bytes of `pq_pub_sha256`. The payload
is not signed: the person compares the fingerprint the device shows with the one
the cell shows before the entry is written, and the owner then re-signs the
manifest. robot-md defines the JSON Schema
(`https://robotmd.dev/schema/v1/hitl-approver-enrollment.schema.json`) and shared
vectors (`cli/tests/vectors/approver-enrollment-v0.1.json`); this proposal asks
RRF to adopt the payload under that name.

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

### P7. `autonomy.lease`: unlocking full auto with one fresh approval

Gates already have a top tier where a robot runs frozen skills without a person
approving each move (robot-gate calls it `L3_AUTONOMOUS_FROZEN`, full auto). Today
the way in is local to each gate. This proposal makes entering it an approved
RCAN action, bound to one bounded lease, and keeps the lease format the gate
already has.

- `tool_name`: `autonomy.lease`; `scope`: `admin`.
- `tool_args` (all required, nothing else allowed):

| Member | Content |
|---|---|
| `robot_id` | The cell or robot. |
| `from_tier`, `to_tier` | The supervised tier in force and the autonomous tier one above it. |
| `robot_md_sha256`, `envelope_sha256` | Digests of the signed manifest and the Appendix C envelope in force. |
| `frozen_skill_hashes` | SHA-256 of each frozen skill file allowed, sorted, at least one. |
| `lease_minutes` | Default 60, ceiling 240 (4 h). A gate may lower the ceiling, never raise it. The lease also ends when its bound E-stop attestation stops being current (rule 6), so in practice it lasts at most 30 minutes after that attestation was signed; a longer run needs a fresh attestation and a new lease. |
| `heartbeat_timeout_s` | The dead-man window, 10 to 60 s, default 30. |
| `heartbeat_ed25519_pub`, `heartbeat_device_id` | The per-lease presence key and the device that holds it (P8). |
| `approver_principal_id` | The approver who must sign, pinned in `safety.hitl_approvers`. |
| `estop_attest_id` | The current E-stop attestation (P2). Never null for a lease. |
| `evidence_audit_hashes` | The gate's own records that earned the supervised tier (P5 rule 2). |

The gate fills every value from its own state when it issues the PENDING_AUTH,
and recomputes them when the AUTHORIZE arrives. A client only asks (and may name a
shorter lease or a subset of the frozen skills). A device without an approver key,
for example glasses or a watch, may ask; the AUTHORIZE is always made on the
approver's device, which shows the card.

Rules, checked by the gate:

1. **Offered only when earned.** The gate issues the PENDING_AUTH only when the
   cell is at `from_tier` with that tier's evidence (P5), at least one frozen skill
   exists, the motors are armed, an E-stop attestation is current, no hold is
   latched, the gate's watchdogs are clear and an envelope exists. The AUTHORIZE
   never skips the trust ladder.
2. **Fresh and single use.** Maximum age 30 s, the same as a move. The AUTHORIZE
   names one pending lease request, so a move approval, a promotion, an earlier
   lease approval or a reused one cannot issue a lease. The signer must be
   `approver_principal_id`. A client must not cache the approval: each unlock is a
   new user verification on the approver's device (P1 `user_verification`
   `biometric`).
3. **One approval, one step.** Accepting it promotes the cell by exactly one tier
   (P5 rule 1, with the bound evidence) and issues the lease. No separate
   `trust.promote` is needed for this step.
4. **The lease is the gate's own signed record**, not a new RCAN message. It
   carries at least: lease id, the two digests, the frozen skill hashes, the
   lease length and expiry, the dead-man window, the presence key and device, the
   approver, and the AUTHORIZE `message_id` as its authority. robot-gate's
   `graft.autonomy_lease/0.1` (signed with the cell key, `authFactor:
   "rcan_authorize"`, `authority`, `principal`, `pendingMessageId`,
   `frozenSkillHashes`, `heartbeatKey`) is the one implementation; this proposal
   does not define a second format (open question 6).
5. **Inside the lease, never wider.** A live move needs no per-move AUTHORIZE only
   while the lease is active, only for a skill in `frozen_skill_hashes` whose file
   still has that hash, only when the commanded motion is itself one step of that
   skill as the gate reads it from the hashed file (a caller-chosen joint target,
   pose or position that merely carries a lease skill's hash is refused), and only
   after every other check the gate makes (envelope, latch, servo health) passes. Anything else is refused and is not added to the
   lease. Other actions (for example a `plan.execute` outside the skills) still
   need their own AUTHORIZE. Each lease move is recorded (for example as a C.6
   `gate_decision`) with the approver as principal and the lease AUTHORIZE as
   authority.
6. **How it ends.** A missed dead-man window (P8), lease expiry, the bound E-stop
   attestation (`estop_attest_id`) no longer being current (P2 rule 2: at most 30
   minutes, or earlier on a hold, fault, demotion, disarm or manifest change), a
   manifest or envelope change, a digest mismatch or any watchdog fault ends it
   fail closed:
   a software hold (robot-gate: `HOLD_WATCHDOG`), the lightest tier
   (`L0_OBSERVE`) and the motors disarmed. Any STOP, ESTOP or software hold from
   any surface (phone, glasses, watch, agent) ends it at once and needs no
   authority. A gate restart revokes it: restart is never resume. A person
   turning it off returns the cell to `from_tier`, which is not a fault.
7. **Re-entry** after any end needs a new request and a new AUTHORIZE. After a
   fault the ladder is climbed again.
8. **Visible.** A gate should expose the lease state to every paired surface:
   on or off, time left, heartbeat age and window, and the hold route, so the
   phone, glasses and watch can show "FULL AUTO ON" with a one-gesture hold.

The lease is software with no safety rating (0 PL/SIL). It is not an E-stop and
does not reduce what the risk assessment requires; the hardwired ISO 13850 stop
stays within reach.

### P8. Presence heartbeat: the approver's device is the dead-man

RRF robot-md-pendant defines `PENDANT_HEARTBEAT` 1.0 (type, pendant_id,
schema_version, timestamp_ms, operator_present, approve_pressed,
estop_wire_state, battery_pct, fw_version, sig), with an Ed25519 `sig` over the
other members in sorted key order, and it is in RRF's message-type list. P8 reuses
it as the presence signal for a lease instead of inventing one.

`schemas/hitl-presence-heartbeat.json` profiles it. Proposed additions to the
pendant shape, to be raised with robot-md-pendant (until accepted there they are
an RRF proposal, not part of `PENDANT_HEARTBEAT` 1.0):

- `lease_id`: the lease the heartbeat keeps alive.
- `seq`: starts at 1 and strictly increases within a lease.
- The key: a per-lease Ed25519 session key the approver's device creates for this
  lease. Its public half is bound into the lease AUTHORIZE
  (`heartbeat_ed25519_pub`), so the person approved this key with the same user
  verification. It is not the approver key (no biometric prompt per beat) and not
  a key registered for a hardware pendant.

`sig` covers every other member, in RCAN canonical JSON (RFC 8785; for the strings,
integers and booleans here this is the pendant spec's sorted-key form).

Rules, checked by the gate:

1. Accept a heartbeat only if it verifies against the lease's bound key,
   `pendant_id` equals `heartbeat_device_id`, `lease_id` names the active lease,
   `seq` is above the last accepted one, and `timestamp_ms` is within 10 s of the
   gate clock.
2. A refused heartbeat does not refresh anything and does not by itself end the
   lease; the window keeps running.
3. With no accepted heartbeat for `heartbeat_timeout_s`, the lease ends (P7 rule
   6). The pendant spec's 3 s safe-stop is for a wired pendant; a phone uses the
   lease's window, at most 60 s.
4. `operator_present: false` or `estop_wire_state: "tripped"` ends the lease at
   once.
5. A heartbeat never approves anything. Only an AUTHORIZE approves.
6. Only the lease's own heartbeat refreshes it. A runtime's internal keepalive
   does not.

If the operating system suspends the app, heartbeats stop and the lease ends:
the failure is closed, never open.

## 4. Verification order a gate should use

Accept an AUTHORIZE only if all hold (the reference behaviour of rcan-py
`rcan.hitl` and robot-md-gateway RC-004):

1. `message_type` 45, `decision` `APPROVE` (`REJECT` is a deny).
2. `ruri` matches the robot.
3. `thought_id` recomputes from the gate's own stored pending item, with its
   current tier and manifest hashes.
4. The nonce (`msg_id`) is outstanding and not expired; it is consumed on first
   use, and the spent set survives a restart.
5. Age: at most 30 s for `plan.execute` and `autonomy.lease`, 300 s otherwise;
   not in the future beyond a small clock skew.
6. The signer is pinned in the signed manifest's `safety.hitl_approvers`, its
   `purpose` (if set) is `hitl_approver`, and `principal_id` matches.
7. Both halves of the hybrid signature verify (message-signing v1).
8. If policy requires it, `assurance.uv_sig` verifies against the pinned
   `uv_pub_sha256`.
9. A referenced `estop_attest_id` is still valid (P2 rule 2).
10. For `autonomy.lease`: the signer is `approver_principal_id`, and the offer
    conditions of P7 rule 1 still hold at the moment of activation.

The verification belongs at every path that can reach an actuator, not at one
HTTP route. So does the lease check of P7 rule 5. Simulation-only paths may stay open without an AUTHORIZE.

## 5. Compatibility

- Every new member is optional. Today's AUTHORIZE and PENDING_AUTH validate
  (fixture cases `authorize_today`, `pending_auth_today`).
- AUTHORIZE and PENDING_AUTH stay closed (`additionalProperties: false`); only the
  members named here are added.
- Implementations that do not know the reserved tool names treat them as ordinary
  INVOKE-style actions; the binding rule is unchanged.
- P7 and P8 add no member to any RCAN message. A gate without a lease keeps
  requiring an approval per live move. `PENDANT_HEARTBEAT` messages without
  `lease_id` and `seq` stay valid under the pendant spec; they just cannot keep a
  lease alive.

## 6. Not done here

No site page, no version bump, no conformance level. Those follow only if the
maintainer accepts the draft after the comment window. No implementation emits
`assurance`, `model_locality` or `provider` yet. No change to robot-md-pendant is
made here; P8's additions are raised there separately.

## 7. Open questions for review

1. Should statement version "2" of P2 use device-neutral wording ("this device
   and any paired displays")?
2. Should `approvers.set` (adding or removing an approver, approved by an existing
   approver) be reserved too?
3. Should version 2 add a platform key attestation (for example App Attest or
   Android Key Attestation) so a verifier can check that the uv key requires a
   biometric, instead of trusting the enrollment statement?
4. Should `assurance` be allowed on messages other than AUTHORIZE? P8 says no
   for heartbeats: the user verification happens once, on the lease AUTHORIZE
   that binds the heartbeat key.
5. Should the tier vocabulary of P5 move into Bounded Embodiment rather than RCAN?
6. Should the lease record of P7 rule 4 become a Bounded Embodiment format, so a
   third party can check a lease and the moves made under it without knowing the
   gate's own file?
7. Should robot-md-pendant accept `lease_id`, `seq` and the session-key binding
   of P8 as `PENDANT_HEARTBEAT` 1.1, or as a separate message type?
