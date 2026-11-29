# Message signing v1

> **Status:** Accepted 2026-11-29 by the maintainer, the foundation's only formal member, without waiting for a comment period. The 14-day period and two outside approvals are proposed governance rules that are not yet in force. Comments are still welcome; a later spec change can amend this one.
> **Fixture:** [`fixtures/message-signing-v1.json`](../fixtures/message-signing-v1.json)
> **Replaces:** the "canonical payload to sign" placeholder in `docs/crypto/pqc-profile.md` for RCAN messages.

## Why this exists

RCAN requires signed messages at L2 and above, but the spec never says which bytes a message signature covers. Each SDK picked its own answer, and they don't match:

| | rcan-py `main` | rcan-ts `master` |
|---|---|---|
| Fields signed | `rcan, msg_id, timestamp, cmd, target, params` | the same six |
| Nested key order | sorted | not sorted (top level only) |
| Non-ASCII | `\uXXXX` escapes | raw UTF-8 |
| `50.0` | `50.0` | `50` |
| Signature member | `sig` with `value` | `signature` with `sig` |
| Wire member names | snake_case (`msg_id`) | camelCase (`msgId`), and `msg_id` is not sent at all |

The spec's own `schemas/messages/command.json` uses a third set of names (`message_id`, `timestamp_ms`).

So a message signed by one SDK often fails in the other. And because only six members are signed, `scope`, `loa`, `sender_type` and `delegation_chain` can be changed in transit without breaking the signature. Two open PRs (rcan-py#73, rcan-ts#65) try to fix the second problem by signing more fields. They each chose a different list, so they would break cross-SDK verification again.

This draft removes the list.

## The rule

A signed RCAN message is a JSON object with two extra members:

- `pq_kid`: the first 8 lowercase hex characters of SHA-256 over the raw ML-DSA-65 public key bytes.
- `sig`: an object with three base64 (RFC 4648 §4, padded) strings:
  - `ml_dsa`: the ML-DSA-65 signature (FIPS 204, pure mode, empty context);
  - `ed25519`: the Ed25519 signature (RFC 8032);
  - `ed25519_pub`: the signer's 32-byte Ed25519 public key.

**Signing input.** Take the message object exactly as it will be transmitted. Remove the `sig` member and nothing else. Serialize the rest with RCAN canonical JSON (`fixtures/canonical-json-v1.json`). Those bytes are the signing input for both halves.

This is the same construction RRF already uses for robot and authority registration (`sign_body` in rcan-py, `signBody` in rcan-ts). Messages and registry bodies share one rule.

Consequences, each pinned by a fixture case:

1. **Every member is covered**, including members this spec doesn't know about. There is no list of signed fields to keep in step across SDKs (`all_security_members_covered`).
2. **Names are signed as sent.** The signer signs the object it serializes, and the receiver verifies the object it parsed, before mapping it into its own model. A camelCase sender and a snake_case receiver still agree, because the receiver never re-serializes (`member_names_as_sent`).
3. **Absent and null differ.** A member present with `null` is in the input; an absent member is not. Implementations MUST NOT drop nulls or default values before signing (`null_member_kept`).
4. **`pq_signing_pub` is optional.** A message MAY carry the 2.6 KB public key. Receivers normally resolve the key by `pq_kid` (`/v2/keys/{pq_kid}` at RRF or a local trust store). If the member is present, it MUST equal the resolved key.

## Verification

A receiver MUST reject the message unless all of these hold:

1. `sig` is an object, and `ml_dsa`, `ed25519` and `ed25519_pub` are all strings.
2. `pq_kid` equals the first 8 hex characters of SHA-256 over the resolved ML-DSA-65 public key (`pq_kid_mismatch`).
3. The ML-DSA-65 half verifies over the signing input (`ml_dsa_half_missing`).
4. The Ed25519 half verifies over the same bytes with `ed25519_pub` (`ed25519_half_wrong`). If the receiver has the signer's Ed25519 key on record (for example an RRF authority's `signing_pub`), `ed25519_pub` MUST equal it.

Both halves are required, as in `pqc-hybrid-v1`.

## What this does not settle

These are left to reviewers or later changes:

- **Canonicalization of non-integer numbers.** canonical-json-v1 doesn't pin how floats such as `1e-7` are written, and Python and JavaScript differ there. RFC 8785 (rcan-spec#224) would settle it. Until then, signers SHOULD avoid exponent-form numbers. The fixture uses none.
- **Members a relay must change.** If a relay appends to `delegation_chain` or sets a hop count, the original signature breaks. Under this rule each hop signs its own addition. A spec that lets relays rewrite signed members would need a separate envelope.
- **One set of wire names.** This rule works whatever names are sent, but three envelope shapes in one protocol is still a problem of its own.

## Migration

Today's six-member signatures don't verify under v1 (`legacy_six_member_signature`). Proposal:

- SDKs add v1 signing and verification behind the message's `rcan` version, starting at the next minor spec version.
- For one minor version, receivers MAY accept a legacy six-member signature from a message whose `rcan` version is older, and MUST log that they did.
- Receivers MUST reject a legacy signature on a message that claims the new version.

SDK changes needed: let `verify_body` / `verifyBody` work without `pq_signing_pub` in the body (the key is passed in), add the `pq_kid` check, and route `sign_message` / `signMessage` through the body signer. Both SDKs pass every vector once those changes land.

## Fixture

`fixtures/message-signing-v1.json` holds:

- 6 signing-input cases with the expected bytes (base64) and their SHA-256;
- 11 signature cases (2 valid, 9 that MUST be rejected);
- public test keys derived from published seeds, so anyone can regenerate them (`scripts/fixtures/gen-message-signing-v1.mjs`).

The vectors were generated with `@noble/post-quantum` (ML-DSA-65) and Node `crypto` (Ed25519). They were checked independently with rcan-py's `canonical_json`, `dilithium-py` and `cryptography`: all 17 cases agree. `tests/message-signing-v1.test.ts` re-checks them on every CI run.
