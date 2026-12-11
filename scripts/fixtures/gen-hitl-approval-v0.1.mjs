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

// Per-lease presence heartbeat session key (proposal P8). Ed25519 only: it is not
// an approver key and is trusted only because a lease AUTHORIZE bound its public half.
const HB_LABEL = "rcan hitl-approval v0.1 TEST heartbeat ed25519 seed (never use for real signing)";
const HB_OTHER_LABEL = "rcan hitl-approval v0.1 TEST other-device heartbeat ed25519 seed (never use for real signing)";
function edKey(label) {
  const priv = createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed(label))]),
    format: "der",
    type: "pkcs8",
  });
  const pub = new Uint8Array(Buffer.from(createPublicKey(priv).export({ format: "jwk" }).x, "base64url"));
  return { priv, pub };
}
const hbKey = edKey(HB_LABEL);
const hbOther = edKey(HB_OTHER_LABEL);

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
  autonomy_lease: {
    msg_id: "99999999-9999-4999-8999-999999999999",
    ruri: RURI,
    scope: "admin",
    tool_name: "autonomy.lease",
    tool_args: {
      robot_id: ROBOT,
      from_tier: "L2_SUPERVISED_CHAIN",
      to_tier: "L3_AUTONOMOUS_FROZEN",
      robot_md_sha256: H("a"),
      envelope_sha256: H("b"),
      frozen_skill_hashes: [H("d"), H("e")],
      lease_minutes: 60,
      heartbeat_timeout_s: 30,
      heartbeat_ed25519_pub: b64(hbKey.pub),
      heartbeat_device_id: "phone-1",
      approver_principal_id: "approver-1",
      estop_attest_id: "22222222-2222-4222-8222-222222222222",
      evidence_audit_hashes: [H("1"), H("2"), H("3"), H("4"), H("5")],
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
  ...(() => {
    const L = preimages.autonomy_lease;
    const withArgs = (patch) => ({ ...L, tool_args: { ...L.tool_args, ...patch } });
    const { heartbeat_ed25519_pub: _hb, ...noHbKey } = L.tool_args;
    return [
      { name: "autonomy_lease_over_ceiling", why: "P7: a lease lasts at most 240 minutes (4 h).", preimage: withArgs({ lease_minutes: 241 }) },
      { name: "autonomy_lease_no_skills", why: "P7: a lease names at least one frozen skill; it never means any skill.", preimage: withArgs({ frozen_skill_hashes: [] }) },
      { name: "autonomy_lease_wrong_scope", why: "P7: issuing a lease is an admin-scope action.", preimage: { ...L, scope: "control" } },
      { name: "autonomy_lease_no_heartbeat_key", why: "P7/P8: the dead-man key is bound into the approval.", preimage: { ...L, tool_args: noHbKey } },
      { name: "autonomy_lease_without_estop_attest", why: "P7: a lease always relies on a current E-stop attestation.", preimage: withArgs({ estop_attest_id: null }) },
      { name: "autonomy_lease_window_too_long", why: "P7: the dead-man window is 10 to 60 s.", preimage: withArgs({ heartbeat_timeout_s: 300 }) },
      { name: "autonomy_lease_envelope_absent", why: "P7: a lease is bound to a real envelope digest.", preimage: withArgs({ envelope_sha256: "absent" }) },
      { name: "autonomy_lease_extra_arg", why: "P7: the lease binds exactly the listed arguments; nothing widens it.", preimage: withArgs({ any_skill: true }) },
    ];
  })(),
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
// P7: the full-auto unlock. A fresh approval made for this one lease request.
const tLease = t0 + 120000;
const pendingLease = signHybrid(cell, {
  message_type: 10,
  ruri: RURI,
  thought_id: thoughtId(preimages.autonomy_lease),
  original_command: {
    message_type: 1,
    ruri: RURI,
    principal_id: "device:glasses-1",
    role_level: 2,
    scope: "admin",
    action: "autonomy.lease",
    parameters: {
      tool_args: preimages.autonomy_lease.tool_args,
      card: { title: "Turn on FULL AUTO for 60 min: frozen skills only, inside the signed bounds. HOLD ends it." },
    },
    timestamp_ms: tLease,
    message_id: "99999999-9999-4999-8999-99999999aaaa",
    priority: "NORMAL",
    session_token: "gate-held-0000000000000002",
  },
  confidence: 1.0,
  model_id: "none",
  requires_auth_from_role: 3,
  expires_at_ms: tLease + 30000,
  timestamp_ms: tLease,
  message_id: preimages.autonomy_lease.msg_id,
});
const authLease = signHybrid(
  approver,
  authorizeBase(preimages.autonomy_lease, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", tLease + 8000, { assurance: v1Assurance }),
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
  { name: "pending_auth_autonomy_lease", schema: "pending_auth", signer: "cell", message: pendingLease },
  { name: "authorize_autonomy_lease_v1", schema: "authorize", signer: "approver", preimage: "autonomy_lease", message: authLease },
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

// ---- presence heartbeats (P8) ----
const LEASE_ID = "lease-0123456789ab";
const hbSign = (key, m) => ({ ...m, sig: b64(new Uint8Array(nodeSign(null, canonical(m), key.priv))) });
const beat = (seq, tsMs, extra = {}, key = hbKey) =>
  hbSign(key, {
    type: "PENDANT_HEARTBEAT",
    schema_version: "1.0",
    pendant_id: "phone-1",
    timestamp_ms: tsMs,
    operator_present: true,
    approve_pressed: false,
    estop_wire_state: "unknown",
    battery_pct: 80,
    lease_id: LEASE_ID,
    seq,
    ...extra,
  });
const tStart = tLease + 9000; // the gate issued the lease 1 s after the AUTHORIZE arrived
const hb1 = beat(1, tStart + 10000);
const hb2 = beat(2, tStart + 20000);
const validHeartbeats = [
  { name: "phone_beat_1", key: "lease", message: hb1 },
  { name: "phone_beat_2", key: "lease", message: hb2 },
  {
    name: "pendant_shape_with_wire",
    key: "lease",
    message: beat(3, tStart + 30000, { estop_wire_state: "normal", fw_version: "0.2.0" }),
  },
  { name: "operator_gone", key: "lease", ends_lease: true, message: beat(4, tStart + 40000, { operator_present: false }) },
  { name: "signed_by_another_device", key: "other", message: beat(5, tStart + 50000, {}, hbOther) },
];
const invalidHeartbeats = [
  { name: "no_lease_id", why: "P8: a presence heartbeat names the lease it keeps alive.", message: (({ lease_id: _x, ...r }) => r)(hb1) },
  { name: "seq_zero", why: "P8: seq starts at 1 and increases.", message: { ...hb1, seq: 0 } },
  { name: "unsigned", why: "P8: an unsigned heartbeat keeps nothing alive.", message: (({ sig: _x, ...r }) => r)(hb1) },
  { name: "unknown_wire_state", why: "estop_wire_state is normal, tripped or unknown.", message: { ...hb1, estop_wire_state: "open" } },
  { name: "approval_member", why: "P8: a heartbeat never carries an approval; only an AUTHORIZE approves.", message: { ...hb1, approves_msg_id: "x" } },
  { name: "wrong_type", why: "P8 reuses PENDANT_HEARTBEAT; it is not the RCAN HEARTBEAT message.", message: { ...hb1, type: "HEARTBEAT" } },
];
// Dead-man timeline for the lease above (window 30 s, 60 min). Times are seconds after
// issue; each case lists heartbeats the gate accepted and the expected end.
const deadmanCases = [
  { name: "kept_alive", window_s: 30, lease_s: 3600, accepted_beats_s: [10, 20, 45, 70], check_at_s: 95, expect: { active: true } },
  { name: "missed_window", window_s: 30, lease_s: 3600, accepted_beats_s: [10, 20], check_at_s: 50.5, expect: { active: false, code: "L3_HEARTBEAT_EXPIRED", hold: "HOLD_WATCHDOG", tier_after: "L0_OBSERVE" } },
  { name: "rejected_beats_do_not_count", window_s: 30, lease_s: 3600, accepted_beats_s: [], rejected_beats_s: [15, 25], check_at_s: 31, expect: { active: false, code: "L3_HEARTBEAT_EXPIRED", hold: "HOLD_WATCHDOG", tier_after: "L0_OBSERVE" } },
  { name: "lease_ran_out", window_s: 30, lease_s: 60, accepted_beats_s: [20, 40, 59], check_at_s: 60, expect: { active: false, code: "L3_LEASE_EXPIRED", hold: "HOLD_WATCHDOG", tier_after: "L0_OBSERVE" } },
  { name: "software_hold", window_s: 30, lease_s: 3600, accepted_beats_s: [10], hold_at_s: 12, check_at_s: 12, expect: { active: false, code: "SOFTWARE_HOLD", tier_after: "L0_OBSERVE" } },
  { name: "person_ends_it", window_s: 30, lease_s: 3600, accepted_beats_s: [10], end_at_s: 15, check_at_s: 15, expect: { active: false, code: "ENDED", tier_after: "L2_SUPERVISED_CHAIN" } },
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
    heartbeat_session: { seed_label: HB_LABEL, ed25519_public_key_base64: b64(hbKey.pub) },
    heartbeat_other_device: { seed_label: HB_OTHER_LABEL, ed25519_public_key_base64: b64(hbOther.pub) },
  },
  manifest_safety: { hitl_approvers: [{ ...entryToday, purpose: "hitl_approver", key_storage: "secure-enclave", uv_pub_sha256: sha256hex(uvPub) }] },
  preimage_cases: preimageCases,
  invalid_preimages: invalidPreimages,
  valid_messages: validMessages,
  invalid_messages: invalidMessages,
  lease: { lease_id: LEASE_ID, issued_at_ms: tStart, authority: authLease.message_id, pending_message_id: preimages.autonomy_lease.msg_id },
  valid_heartbeats: validHeartbeats,
  invalid_heartbeats: invalidHeartbeats,
  deadman_cases: deadmanCases,
  valid_approvers: validApprovers,
  invalid_approvers: invalidApprovers,
};

mkdirSync("fixtures/hitl-approval", { recursive: true });
writeFileSync("fixtures/hitl-approval/hitl-approval-v0.1.json", JSON.stringify(out, null, 2) + "\n");
console.log("wrote fixtures/hitl-approval/hitl-approval-v0.1.json");
