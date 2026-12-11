#!/usr/bin/env node
// Generates fixtures/hitl-approval/hitl-approval-v0.1.json for the draft
// proposal spec/hitl-approval-assurance-v0.1.md.
//
// The keys below are TEST KEYS derived from published labels. They are the same
// labels rcan-py's rcan.hitl vectors use, so both sets can be checked against each
// other. Never use them to sign anything real.
//
// ML-DSA-65 signatures here are deterministic (noble default), ES256 signatures
// are randomized; regenerating changes those bytes and nothing else.
//
// Run from the repo root: node scripts/fixtures/gen-hitl-approval-v0.1.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { createECDH, createHash, createPrivateKey, createPublicKey, sign as nodeSign } from "node:crypto";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

// rcan-canonical-json-v1: keys sorted at every level, no whitespace, raw UTF-8.
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
    return out;
  }
  return v;
}
const canonical = (o) => new TextEncoder().encode(JSON.stringify(sortKeys(o)));
const b64 = (u8) => Buffer.from(u8).toString("base64");
const sha256hex = (u8) => createHash("sha256").update(u8).digest("hex");
const seed = (label) => new Uint8Array(createHash("sha256").update(label, "utf8").digest());

function hybridKey(name) {
  const pqLabel = `rcan hitl v1 TEST ${name} ml-dsa-65 seed (never use for real signing)`;
  const edLabel = `rcan hitl v1 TEST ${name} ed25519 seed (never use for real signing)`;
  const pq = ml_dsa65.keygen(seed(pqLabel));
  const ed = createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed(edLabel))]),
    format: "der",
    type: "pkcs8",
  });
  const edPub = new Uint8Array(Buffer.from(createPublicKey(ed).export({ format: "jwk" }).x, "base64url"));
  return {
    labels: { ml_dsa_65_seed_label: pqLabel, ed25519_seed_label: edLabel },
    pq,
    ed,
    edPub,
    pqKid: sha256hex(pq.publicKey).slice(0, 8),
    pqSha: sha256hex(pq.publicKey),
  };
}

const approver = hybridKey("approver");
const cell = hybridKey("cell");
const stranger = hybridKey("stranger");

// P-256 user-verification key (the version 2 uv_sig of proposal P1).
const UV_LABEL = "rcan hitl-approval v0.1 TEST uv p-256 seed (never use for real signing)";
const ecdh = createECDH("prime256v1");
ecdh.setPrivateKey(Buffer.from(seed(UV_LABEL)));
const uvPub = new Uint8Array(ecdh.getPublicKey()); // 65 bytes, uncompressed X9.63
const uvKey = createPrivateKey({
  key: {
    kty: "EC",
    crv: "P-256",
    d: Buffer.from(seed(UV_LABEL)).toString("base64url"),
    x: Buffer.from(uvPub.slice(1, 33)).toString("base64url"),
    y: Buffer.from(uvPub.slice(33, 65)).toString("base64url"),
  },
  format: "jwk",
});

function signHybrid(key, msg) {
  const unsigned = { ...msg, pq_kid: key.pqKid };
  const input = canonical(unsigned);
  return {
    ...unsigned,
    sig: {
      ml_dsa: b64(ml_dsa65.sign(input, key.pq.secretKey)),
      ed25519: b64(new Uint8Array(nodeSign(null, input, key.ed))),
      ed25519_pub: b64(key.edPub),
    },
  };
}

const uvPreimage = (m) =>
  ["rcan-authorize-uv/1", m.message_id, m.thought_id, m.decision, String(m.timestamp_ms), m.principal_id].join("\n");

function uvSig(m) {
  const sig = nodeSign("sha256", Buffer.from(uvPreimage(m), "utf8"), { key: uvKey, dsaEncoding: "ieee-p1363" });
  return { alg: "ES256", pub: b64(uvPub), sig: b64(new Uint8Array(sig)) };
}

const PREFIX = "invoke-sha256:";
const thoughtId = (pre) => PREFIX + sha256hex(canonical(pre));

const RURI = "rcan://local.rcan/generic/so-arm101/0000000b";
const ROBOT = "RRN-000000000011";
const H = (c) => c.repeat(64);

// ---- thought_id preimages (P2, P5, and the plan.execute move) ----
const preimages = {
  plan_execute: {
    msg_id: "33333333-3333-4333-8333-333333333333",
    ruri: RURI,
    scope: "control",
    tool_name: "plan.execute",
    tool_args: {
      plan_hash: "e5d27947d67e97d8fb5ef7089b81c96b1c8fbd000c2d2ca9bdfcd0ce506d4b03",
      robot_id: ROBOT,
      trust_tier: "L1_ATOMIC_ASSIST",
      robot_md_sha256: H("a"),
      envelope_sha256: H("b"),
      estop_attest_id: "22222222-2222-4222-8222-222222222222",
    },
  },
  estop_attest: {
    msg_id: "11111111-1111-4111-8111-111111111111",
    ruri: RURI,
    scope: "safety",
    tool_name: "safety.estop_attest",
    tool_args: { stop_device_id: "estop-main", statement_version: "1", auth_qr_session_id: "authqr-0001" },
  },
  trust_promote: {
    msg_id: "66666666-6666-4666-8666-666666666666",
    ruri: RURI,
    scope: "admin",
    tool_name: "trust.promote",
    tool_args: {
      robot_id: ROBOT,
      from_tier: "L0_OBSERVE",
      to_tier: "L1_ATOMIC_ASSIST",
      arm: true,
      evidence_audit_hashes: [H("c")],
      estop_attest_id: "22222222-2222-4222-8222-222222222222",
      auth_qr_session_id: "authqr-0002",
    },
  },
};

const preimageCases = Object.entries(preimages).map(([name, preimage]) => ({
  name,
  preimage,
  canonical_utf8: Buffer.from(canonical(preimage)).toString("utf8"),
  thought_id: thoughtId(preimage),
}));

const invalidPreimages = [
  {
    name: "estop_attest_missing_stop_device",
    why: "P2: an E-stop attestation names the hardwired stop it is about.",
    preimage: { ...preimages.estop_attest, tool_args: { statement_version: "1", auth_qr_session_id: "authqr-0001" } },
  },
  {
    name: "estop_attest_wrong_scope",
    why: "P2: the attestation is a safety-scope action.",
    preimage: { ...preimages.estop_attest, scope: "control" },
  },
  {
    name: "estop_attest_unknown_statement",
    why: "P2: the statement version names exact words; an unknown version cannot be shown or checked.",
    preimage: { ...preimages.estop_attest, tool_args: { ...preimages.estop_attest.tool_args, statement_version: "99" } },
  },
  {
    name: "trust_promote_missing_evidence",
    why: "P5: a promotion carries the gate's evidence hashes, even if the list is empty.",
    preimage: (() => {
      const { evidence_audit_hashes: _drop, ...rest } = preimages.trust_promote.tool_args;
      return { ...preimages.trust_promote, tool_args: rest };
    })(),
  },
  {
    name: "trust_promote_arm_as_string",
    why: "P5: arm is a boolean.",
    preimage: { ...preimages.trust_promote, tool_args: { ...preimages.trust_promote.tool_args, arm: "yes" } },
  },
  {
    name: "plan_execute_extra_arg",
    why: "A move binds exactly the listed arguments, so two implementations hash the same object.",
    preimage: { ...preimages.plan_execute, tool_args: { ...preimages.plan_execute.tool_args, speed_pct: 30 } },
  },
];

// ---- messages ----
const t0 = 1765400060000;

const pendingPlan = signHybrid(cell, {
  message_type: 10,
  ruri: RURI,
  thought_id: thoughtId(preimages.plan_execute),
  original_command: {
    message_type: 1,
    ruri: RURI,
    principal_id: "agent:example/model-1",
    role_level: 2,
    scope: "control",
    action: "plan.execute",
    parameters: {
      tool_args: preimages.plan_execute.tool_args,
      card: { title: "Pick the red block", clearance_mm: 42 },
    },
    timestamp_ms: t0,
    message_id: "33333333-3333-4333-8333-33333333aaaa",
    priority: "NORMAL",
    session_token: "gate-held-0000000000000001",
  },
  confidence: 0.8,
  model_id: "example/model-1",
  requires_auth_from_role: 3,
  expires_at_ms: t0 + 30000,
  timestamp_ms: t0,
  message_id: preimages.plan_execute.msg_id,
  model_locality: "local_network",
  provider: "ollama",
});

const authorizeBase = (pre, mid, ts, extra = {}) => ({
  message_type: 45,
  ruri: RURI,
  thought_id: thoughtId(pre),
  principal_id: "approver-1",
  decision: "APPROVE",
  timestamp_ms: ts,
  message_id: mid,
  ...extra,
});

const v1Assurance = { factors: ["possession", "inherence", "gesture"], user_verification: "biometric", key_storage: "keychain-biometric-current-set" };

const authPlan = signHybrid(
  approver,
  authorizeBase(preimages.plan_execute, "44444444-4444-4444-8444-444444444444", t0 + 10000, { assurance: v1Assurance }),
);
const authEstop = signHybrid(
  approver,
  authorizeBase(preimages.estop_attest, "22222222-2222-4222-8222-222222222222", t0 - 60000, {
    assurance: { ...v1Assurance, factors: ["possession", "inherence", "proximity"] },
  }),
);
const authPromote = signHybrid(
  approver,
  authorizeBase(preimages.trust_promote, "77777777-7777-4777-8777-777777777777", t0 - 30000, {
    assurance: { ...v1Assurance, factors: ["possession", "inherence", "gesture", "proximity"] },
  }),
);
// Version 2: the same move approval with a Secure Enclave style uv_sig inside assurance.
const v2Unsigned = authorizeBase(preimages.plan_execute, "55555555-5555-4555-8555-555555555555", t0 + 12000, {
  assurance: { factors: ["possession", "inherence", "gesture"], user_verification: "biometric", key_storage: "secure-enclave" },
});
v2Unsigned.assurance.uv_sig = uvSig(v2Unsigned);
const authPlanV2 = signHybrid(approver, v2Unsigned);
// Today's shape: no assurance, no signature members. Must keep validating.
const authToday = authorizeBase(preimages.plan_execute, "88888888-8888-4888-8888-888888888888", t0 + 5000);
const pendingToday = (() => {
  const { pq_kid: _a, sig: _b, model_locality: _c, provider: _d, ...rest } = pendingPlan;
  return rest;
})();

const validMessages = [
  { name: "pending_auth_plan_signed_with_locality", schema: "pending_auth", signer: "cell", message: pendingPlan },
  { name: "pending_auth_today", schema: "pending_auth", message: pendingToday },
  { name: "authorize_today", schema: "authorize", message: authToday },
  { name: "authorize_plan_execute_v1", schema: "authorize", signer: "approver", preimage: "plan_execute", message: authPlan },
  { name: "authorize_estop_attest_v1", schema: "authorize", signer: "approver", preimage: "estop_attest", message: authEstop },
  { name: "authorize_trust_promote_v1", schema: "authorize", signer: "approver", preimage: "trust_promote", message: authPromote },
  { name: "authorize_plan_execute_v2_uv_sig", schema: "authorize", signer: "approver", preimage: "plan_execute", uv: true, message: authPlanV2 },
];

const invalidMessages = [
  {
    name: "assurance_unknown_factor",
    schema: "authorize",
    why: "P1: factors come from a closed list.",
    message: { ...authToday, assurance: { factors: ["voice"] } },
  },
  {
    name: "assurance_empty",
    schema: "authorize",
    why: "P1: an assurance member that says nothing is not allowed.",
    message: { ...authToday, assurance: {} },
  },
  {
    name: "uv_sig_wrong_alg",
    schema: "authorize",
    why: "P1 v2: uv_sig is ES256 only.",
    message: { ...authToday, assurance: { uv_sig: { ...authPlanV2.assurance.uv_sig, alg: "EdDSA" } } },
  },
  {
    name: "sig_missing_half",
    schema: "authorize",
    why: "P0 / message-signing v1: both halves and ed25519_pub are required.",
    message: { ...authPlan, sig: { ml_dsa: authPlan.sig.ml_dsa, ed25519_pub: authPlan.sig.ed25519_pub } },
  },
  {
    name: "authorize_unknown_member",
    schema: "authorize",
    why: "AUTHORIZE stays closed: only the members this proposal names are added.",
    message: { ...authToday, approve_reason: "looks fine" },
  },
  {
    name: "pending_unknown_locality",
    schema: "pending_auth",
    why: "P4: model_locality comes from a closed list.",
    message: { ...pendingToday, model_locality: "cloud" },
  },
  {
    name: "pending_provider_uppercase",
    schema: "pending_auth",
    why: "P4: provider is a lowercase token.",
    message: { ...pendingToday, provider: "Anthropic" },
  },
];

// ---- approver entries (P3) ----
const entryToday = { principal_id: "approver-1", ed25519_pub: b64(approver.edPub), pq_pub_sha256: approver.pqSha };
const validApprovers = [
  { name: "today", entry: entryToday },
  { name: "v1_with_purpose_and_storage", entry: { ...entryToday, purpose: "hitl_approver", key_storage: "keychain-biometric-current-set" } },
  { name: "v2_with_uv_key", entry: { ...entryToday, purpose: "hitl_approver", key_storage: "secure-enclave", uv_pub_sha256: sha256hex(uvPub) } },
  { name: "backup_offline_laptop", entry: { principal_id: "approver-2", ed25519_pub: b64(stranger.edPub), pq_pub_sha256: stranger.pqSha, purpose: "hitl_approver", key_storage: "software" } },
];
const invalidApprovers = [
  { name: "purpose_robot_signing", why: "P3: an approver key is for approvals only.", entry: { ...entryToday, purpose: "robot_signing" } },
  { name: "pq_kid_instead_of_hash", why: "pq_kid (32 bits) is not an identity; the full hash is pinned.", entry: { ...entryToday, pq_pub_sha256: approver.pqKid } },
  { name: "unknown_key_storage", why: "P1/P3: key_storage values are listed or x- prefixed.", entry: { ...entryToday, key_storage: "cloud-kms" } },
];

const out = {
  format: "rcan-hitl-approval-fixture/0.1",
  status: "Draft proposal fixture for spec/hitl-approval-assurance-v0.1.md. Not part of any conformance level.",
  regenerate: "node scripts/fixtures/gen-hitl-approval-v0.1.mjs (ES256 signatures are randomized and change; everything else is stable)",
  safety_note: "Software checks only: 0 PL/SIL. Nothing here replaces a hardwired ISO 13850 emergency stop. A stop or software hold never needs an AUTHORIZE.",
  test_keys: {
    warning: "TEST KEYS from published labels, shared with rcan-py's rcan.hitl vectors. Never trust them outside fixtures.",
    seed_derivation: "seed = SHA-256(UTF-8 label); ML-DSA-65 KeyGen_internal(seed); Ed25519 private key = seed; P-256 private scalar = seed",
    approver: { ...approver.labels, ml_dsa_65_public_key_base64: b64(approver.pq.publicKey), pq_kid: approver.pqKid, pq_pub_sha256: approver.pqSha, ed25519_public_key_base64: b64(approver.edPub) },
    cell: { ...cell.labels, ml_dsa_65_public_key_base64: b64(cell.pq.publicKey), pq_kid: cell.pqKid, pq_pub_sha256: cell.pqSha, ed25519_public_key_base64: b64(cell.edPub) },
    uv_p256: { seed_label: UV_LABEL, public_key_x963_base64: b64(uvPub), public_key_sha256: sha256hex(uvPub) },
  },
  manifest_safety: { hitl_approvers: [{ ...entryToday, purpose: "hitl_approver", key_storage: "secure-enclave", uv_pub_sha256: sha256hex(uvPub) }] },
  preimage_cases: preimageCases,
  invalid_preimages: invalidPreimages,
  valid_messages: validMessages,
  invalid_messages: invalidMessages,
  valid_approvers: validApprovers,
  invalid_approvers: invalidApprovers,
};

mkdirSync("fixtures/hitl-approval", { recursive: true });
writeFileSync("fixtures/hitl-approval/hitl-approval-v0.1.json", JSON.stringify(out, null, 2) + "\n");
console.log("wrote fixtures/hitl-approval/hitl-approval-v0.1.json");
