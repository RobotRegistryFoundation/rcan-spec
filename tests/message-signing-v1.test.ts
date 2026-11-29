import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHash, createPublicKey, verify as nodeVerify } from "node:crypto";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

const fx = JSON.parse(readFileSync("fixtures/message-signing-v1.json", "utf8"));

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) out[k] = sortKeys((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}
const b64d = (s: string) => new Uint8Array(Buffer.from(s, "base64"));
function signingInput(msg: Record<string, unknown>): Uint8Array {
  const rest = Object.fromEntries(Object.entries(msg).filter(([k]) => k !== "sig"));
  return new TextEncoder().encode(JSON.stringify(sortKeys(rest)));
}

const pqPub = b64d(fx.test_keys.ml_dsa_65_public_key_base64);
const kidOf = (pub: Uint8Array) => createHash("sha256").update(pub).digest("hex").slice(0, 8);

function verify(msg: Record<string, unknown>): boolean {
  const sig = msg.sig as Record<string, unknown> | undefined;
  if (!sig || typeof sig !== "object") return false;
  for (const k of ["ml_dsa", "ed25519", "ed25519_pub"]) if (typeof sig[k] !== "string") return false;
  if (msg.pq_kid !== kidOf(pqPub)) return false;
  const input = signingInput(msg);
  try {
    if (!ml_dsa65.verify(b64d(sig.ml_dsa as string), input, pqPub)) return false;
    const edKey = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(sig.ed25519_pub as string, "base64").toString("base64url") }, format: "jwk" });
    return nodeVerify(null, input, edKey, b64d(sig.ed25519 as string));
  } catch {
    return false;
  }
}

describe("message-signing-v1 fixture", () => {
  it("pins pq_kid to SHA-256 over the raw public key", () => {
    expect(fx.test_keys.pq_kid).toBe(kidOf(pqPub));
  });

  for (const c of fx.signing_input_cases) {
    it(`signing input: ${c.name}`, () => {
      const got = signingInput(c.message);
      expect(Buffer.from(got).toString("base64")).toBe(c.expected_signing_input_base64);
      expect(createHash("sha256").update(got).digest("hex")).toBe(c.expected_signing_input_sha256);
    });
  }

  it("sig_member_excluded has the same bytes as minimal_command", () => {
    const by = Object.fromEntries(fx.signing_input_cases.map((c: { name: string }) => [c.name, c]));
    expect(by.sig_member_excluded.expected_signing_input_base64).toBe(by.minimal_command.expected_signing_input_base64);
  });

  for (const c of fx.signature_cases) {
    it(`signature: ${c.name} -> ${c.expected_valid ? "accept" : "reject"}`, () => {
      expect(verify(c.message)).toBe(c.expected_valid);
    });
  }

  it("has at least one accept and one reject case", () => {
    const v = fx.signature_cases.map((c: { expected_valid: boolean }) => c.expected_valid);
    expect(v).toContain(true);
    expect(v).toContain(false);
  });
});
