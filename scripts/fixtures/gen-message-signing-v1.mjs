#!/usr/bin/env node
// Generates fixtures/message-signing-v1.json.
//
// The keys below are TEST KEYS derived from published seeds. They exist only so
// every implementation can reproduce and check the vectors. Never use them to
// sign anything real.
//
// Run from the repo root: node scripts/fixtures/gen-message-signing-v1.mjs
import { writeFileSync } from "node:fs";
import { createHash, createPrivateKey, createPublicKey, sign as nodeSign } from "node:crypto";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

// rcan-canonical-json-v1: keys sorted at every level, no whitespace,
// raw UTF-8, whole-number floats written as integers.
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
const seed = (label) => new Uint8Array(createHash("sha256").update(label).digest());

const SEED_LABELS = {
  ml_dsa: "rcan message-signing-v1 TEST ml-dsa-65 seed (never use for real signing)",
  ed25519: "rcan message-signing-v1 TEST ed25519 seed (never use for real signing)",
};
const pq = ml_dsa65.keygen(seed(SEED_LABELS.ml_dsa));
const edSecret = seed(SEED_LABELS.ed25519);
// Ed25519 from a 32-byte seed via node:crypto (PKCS8 = fixed prefix + seed).
const edKey = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(edSecret)]), format: "der", type: "pkcs8" });
const edPub = new Uint8Array(Buffer.from(createPublicKey(edKey).export({ format: "jwk" }).x, "base64url"));
const ed25519 = { sign: (msg) => new Uint8Array(nodeSign(null, msg, edKey)) };
const pqKid = sha256hex(pq.publicKey).slice(0, 8);

function signingInput(msg) {
  const rest = {};
  for (const [k, v] of Object.entries(msg)) if (k !== "sig") rest[k] = v;
  return canonical(rest);
}

function sign(msg) {
  const unsigned = { ...msg, pq_kid: pqKid };
  const input = signingInput(unsigned);
  return {
    ...unsigned,
    sig: {
      ml_dsa: b64(ml_dsa65.sign(input, pq.secretKey)),
      ed25519: b64(ed25519.sign(input)),
      ed25519_pub: b64(edPub),
    },
  };
}

const base = {
  rcan: "3.0",
  msg_id: "6f1c2d3e-0000-4000-8000-000000000001",
  timestamp: 1764374400.5,
  cmd: "move_joint",
  target: "rcan://robotregistryfoundation.org/example/arm/v1/unit-001",
  params: { joint: "elbow_flex", target_rad: 0.25 },
};

const full = {
  ...base,
  msg_id: "6f1c2d3e-0000-4000-8000-000000000002",
  type: 1,
  sender: "operator-7",
  sender_type: "human",
  scope: "control",
  loa: 2,
  sequence_number: 41,
  firmware_hash: "sha256:" + "ab".repeat(32),
  delegation_chain: [{ issuer_ruri: "rcan://robotregistryfoundation.org/example/fleet/v1/hub", scope: "control", issued_at: 1764374000 }],
  x_vendor_note: "extension members are covered too",
};

// ---- canonicalization cases: signing input bytes, no keys involved ----
const canonCases = [
  {
    name: "minimal_command",
    description: "The six members every SDK already sends.",
    message: base,
  },
  {
    name: "all_security_members_covered",
    description: "Every member except sig is in the input, including scope, loa, sender_type, delegation_chain and an unknown extension member. There is no list of signed fields.",
    message: full,
  },
  {
    name: "sig_member_excluded",
    description: "A sig member, whatever it holds, is removed before canonicalization. Expected bytes equal minimal_command's.",
    message: { ...base, sig: { ml_dsa: "AAAA", ed25519: "AAAA", ed25519_pub: "AAAA" } },
    same_bytes_as: "minimal_command",
  },
  {
    name: "member_names_as_sent",
    description: "The input uses the member names exactly as transmitted. A camelCase envelope signs over camelCase names; a receiver verifies the object it received, before mapping it into its own model.",
    message: { rcan: "3.0", msgId: base.msg_id, timestamp: base.timestamp, cmd: base.cmd, target: base.target, params: base.params, senderType: "human" },
  },
  {
    name: "null_member_kept",
    description: "A member present with value null is part of the input. Only absent members are absent.",
    message: { ...base, scope: null },
  },
  {
    name: "nested_order_unicode_whole_float",
    description: "Nested keys sorted, non-ASCII as raw UTF-8, 50.0 written as 50.",
    message: { ...base, params: { z: { b: 2, a: 1 }, label: "Café ☕", speed_pct: 50.0 } },
  },
].map((c) => {
  const bytes = signingInput(c.message);
  return { ...c, expected_signing_input_base64: b64(bytes), expected_signing_input_sha256: sha256hex(bytes) };
});

// ---- signature cases ----
const signedBase = sign(base);
const signedFull = sign(full);

function tamper(name, description, mutate) {
  const m = structuredClone(signedFull);
  mutate(m);
  return { name, description, message: m, expected_valid: false };
}

// A signature over the legacy six-member subset of `full` (what rcan-py and
// rcan-ts main sign today). It must not verify under v1.
const legacy = (() => {
  const six = { rcan: full.rcan, msg_id: full.msg_id, timestamp: full.timestamp, cmd: full.cmd, target: full.target, params: full.params };
  const input = canonical(six);
  return {
    ...structuredClone(full),
    pq_kid: pqKid,
    sig: { ml_dsa: b64(ml_dsa65.sign(input, pq.secretKey)), ed25519: b64(ed25519.sign(input)), ed25519_pub: b64(edPub) },
  };
})();

const sigCases = [
  { name: "valid_minimal", description: "Both halves verify.", message: signedBase, expected_valid: true },
  { name: "valid_full", description: "Both halves verify over every member.", message: signedFull, expected_valid: true },
  tamper("scope_raised", "scope changed from control to admin after signing.", (m) => { m.scope = "admin"; }),
  tamper("loa_raised", "loa changed from 2 to 3 after signing.", (m) => { m.loa = 3; }),
  tamper("params_changed", "params.target_rad changed after signing.", (m) => { m.params.target_rad = 1.5; }),
  tamper("member_added", "A member added after signing.", (m) => { m.read_only = false; }),
  tamper("member_removed", "delegation_chain removed after signing.", (m) => { delete m.delegation_chain; }),
  tamper("ed25519_half_wrong", "Ed25519 half replaced by a signature over different bytes; ML-DSA half intact. Both halves are required.", (m) => {
    m.sig.ed25519 = b64(ed25519.sign(new TextEncoder().encode("other")));
  }),
  tamper("ml_dsa_half_missing", "ML-DSA half removed.", (m) => { delete m.sig.ml_dsa; }),
  tamper("pq_kid_mismatch", "pq_kid does not match the first 8 hex of SHA-256 over the raw ML-DSA public key.", (m) => { m.pq_kid = "00000000"; }),
  { name: "legacy_six_member_signature", description: "Signed over only rcan, msg_id, timestamp, cmd, target, params (today's SDK behaviour) while carrying more members. Must not verify under v1.", message: legacy, expected_valid: false },
];

const fixture = {
  format: "rcan-message-signing-v1",
  status: "Accepted 2026-11-29, see spec/message-signing-v1.md",
  description: "Signing input and hybrid signature vectors for RCAN messages. rcan-py, rcan-ts and any other implementation MUST produce the same signing input bytes and the same accept/reject result for every case.",
  canonicalization: "rcan-canonical-json-v1 (fixtures/canonical-json-v1.json)",
  test_keys: {
    warning: "TEST KEYS from published seeds. Never trust them outside these vectors.",
    ml_dsa_65_seed_label: SEED_LABELS.ml_dsa,
    ml_dsa_65_seed_derivation: "seed = SHA-256(UTF-8 label); keypair = ML-DSA-65 KeyGen_internal(seed) (FIPS 204, 32-byte xi)",
    ml_dsa_65_public_key_base64: b64(pq.publicKey),
    pq_kid: pqKid,
    ed25519_seed_label: SEED_LABELS.ed25519,
    ed25519_public_key_base64: b64(edPub),
  },
  signing_input_cases: canonCases,
  signature_cases: sigCases,
};

writeFileSync("fixtures/message-signing-v1.json", JSON.stringify(fixture, null, 2) + "\n");
console.log(`wrote fixtures/message-signing-v1.json: ${canonCases.length} input cases, ${sigCases.length} signature cases, pq_kid ${pqKid}`);
