/**
 * Draft proposal spec/hitl-approval-assurance-v0.1.md.
 *
 * Schema, binding and signature checks on the fixture. A fixture validating says
 * the messages are well formed and the signatures verify, not that any person or
 * robot did what they say. Software checks only: 0 PL/SIL.
 */

import { describe, it, expect } from "vitest";
import Ajv from "ajv";
import Ajv2020 from "ajv/dist/2020.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash, createPublicKey, verify as nodeVerify } from "node:crypto";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

const root = resolve(import.meta.dirname ?? ".", "..");
const read = (p: string) => JSON.parse(readFileSync(resolve(root, p), "utf-8"));
const fx = read("fixtures/hitl-approval/hitl-approval-v0.1.json");

// The same thought_ids, computed independently by rcan-py's rcan.hitl vectors
// (tests/vectors/hitl/hitl-v1.json there). Pinned so the two cannot drift.
const RCAN_PY_THOUGHT_IDS: Record<string, string> = {
  plan_execute: "invoke-sha256:eed9ea8d3559d2d6c5f5e9e901e255f3b1179f9d722caf47f276c846b466bbfa",
  estop_attest: "invoke-sha256:9427531cf506da6ea565669fcb1653b2db7632d700e2920da46f71be803f050e",
  trust_promote: "invoke-sha256:f8b4bc4e60777ed079964d0f32c269d311fdc8962ee414dfdaa9342511d6894a",
  // P7: computed with rcan-py rcan.hitl.invoke_thought_id over this fixture's preimage
  // (rcan-py has no lease vector of its own yet).
  autonomy_lease: "invoke-sha256:7200053057c5fa19920e0c35574069fe317f0f45afdfebe43d2c9b573d6b5851",
};

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) out[k] = sortKeys((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}
const canonical = (o: unknown) => new TextEncoder().encode(JSON.stringify(sortKeys(o)));
const sha256hex = (u8: Uint8Array) => createHash("sha256").update(u8).digest("hex");
const b64d = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

// ---- schemas ----
const ajv7 = new Ajv({ allErrors: true, strict: false });
ajv7.addSchema(read("schemas/ruri.json"));
ajv7.addSchema(read("schemas/messages/command.json"));
const validators: Record<string, ReturnType<Ajv["compile"]>> = {
  authorize: ajv7.compile(read("schemas/messages/authorize.json")),
  pending_auth: ajv7.compile(read("schemas/messages/pending_auth.json")),
};
const ajv20 = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
const preimageValidate = ajv20.compile(read("schemas/hitl-thought-preimage.json"));
const approverValidate = ajv20.compile(read("schemas/hitl-approver.json"));
const heartbeatValidate = ajv20.compile(read("schemas/hitl-presence-heartbeat.json"));

// ---- verification (message-signing v1, pinned approver entry) ----
type Msg = Record<string, any>;
type Pinned = { ed25519_pub: string; pq_pub_b64: string; pq_pub_sha256: string };

function verifyHybrid(msg: Msg, key: Pinned): boolean {
  const sig = msg.sig;
  if (!sig || typeof sig !== "object") return false;
  const pqPub = b64d(key.pq_pub_b64);
  if (sha256hex(pqPub) !== key.pq_pub_sha256) return false;
  if (msg.pq_kid !== key.pq_pub_sha256.slice(0, 8)) return false;
  if (sig.ed25519_pub !== key.ed25519_pub) return false; // keys carried in the message are never trusted
  const { sig: _drop, ...rest } = msg;
  const input = canonical(rest);
  try {
    if (!ml_dsa65.verify(b64d(sig.ml_dsa), input, pqPub)) return false;
    const ed = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(key.ed25519_pub, "base64").toString("base64url") }, format: "jwk" });
    return nodeVerify(null, input, ed, b64d(sig.ed25519));
  } catch {
    return false;
  }
}

const uvPreimage = (m: Msg) =>
  ["rcan-authorize-uv/1", m.message_id, m.thought_id, m.decision, String(m.timestamp_ms), m.principal_id].join("\n");

function verifyUv(m: Msg, pinnedUvSha: string): boolean {
  const uv = m.assurance?.uv_sig;
  if (!uv || uv.alg !== "ES256") return false;
  const pub = b64d(uv.pub);
  if (pub.length !== 65 || sha256hex(pub) !== pinnedUvSha) return false;
  const key = createPublicKey({
    key: { kty: "EC", crv: "P-256", x: Buffer.from(pub.slice(1, 33)).toString("base64url"), y: Buffer.from(pub.slice(33)).toString("base64url") },
    format: "jwk",
  });
  return nodeVerify("sha256", Buffer.from(uvPreimage(m), "utf8"), { key, dsaEncoding: "ieee-p1363" }, b64d(uv.sig));
}

const tk = fx.test_keys;
const pinned = {
  approver: { ed25519_pub: tk.approver.ed25519_public_key_base64, pq_pub_b64: tk.approver.ml_dsa_65_public_key_base64, pq_pub_sha256: tk.approver.pq_pub_sha256 },
  cell: { ed25519_pub: tk.cell.ed25519_public_key_base64, pq_pub_b64: tk.cell.ml_dsa_65_public_key_base64, pq_pub_sha256: tk.cell.pq_pub_sha256 },
} as Record<string, Pinned>;
const preimageByName: Record<string, Msg> = Object.fromEntries(fx.preimage_cases.map((c: Msg) => [c.name, c]));

describe("hitl schemas", () => {
  it("published copies match", () => {
    for (const p of ["hitl-thought-preimage.json", "hitl-approver.json", "hitl-presence-heartbeat.json", "messages/authorize.json", "messages/pending_auth.json"]) {
      expect(read(`public/schemas/${p}`), p).toEqual(read(`schemas/${p}`));
    }
  });

  it("today's AUTHORIZE and PENDING_AUTH shapes still validate (every addition is optional)", () => {
    const names = fx.valid_messages.map((c: Msg) => c.name);
    expect(names).toContain("authorize_today");
    expect(names).toContain("pending_auth_today");
    const today = fx.valid_messages.find((c: Msg) => c.name === "authorize_today").message;
    for (const k of ["pq_kid", "sig", "assurance", "pq_signing_pub"]) expect(today).not.toHaveProperty(k);
  });

  it("the schema examples with a valid RURI validate", () => {
    const ex = read("schemas/messages/authorize.json").examples.at(-1);
    expect(validators.authorize(ex), JSON.stringify(validators.authorize.errors)).toBe(true);
  });
});

describe("valid messages", () => {
  for (const c of fx.valid_messages) {
    it(`${c.name} passes ${c.schema}.json`, () => {
      const v = validators[c.schema];
      expect(v(c.message), JSON.stringify(v.errors)).toBe(true);
    });
    if (c.signer) {
      it(`${c.name} verifies under message-signing v1 against the pinned ${c.signer} key`, () => {
        expect(verifyHybrid(c.message, pinned[c.signer])).toBe(true);
        const other = c.signer === "cell" ? pinned.approver : pinned.cell;
        expect(verifyHybrid(c.message, other)).toBe(false);
      });
    }
    if (c.preimage) {
      it(`${c.name} thought_id names exactly its action`, () => {
        expect(c.message.thought_id).toBe(preimageByName[c.preimage].thought_id);
      });
    }
  }

  it("a changed member breaks the hybrid signature", () => {
    const c = fx.valid_messages.find((x: Msg) => x.name === "authorize_plan_execute_v1");
    expect(verifyHybrid({ ...c.message, decision: "REJECT" }, pinned.approver)).toBe(false);
    expect(verifyHybrid({ ...c.message, assurance: { ...c.message.assurance, user_verification: "none" } }, pinned.approver)).toBe(false);
  });

  it("v2 uv_sig verifies only against the uv key pinned in the approver entry", () => {
    const c = fx.valid_messages.find((x: Msg) => x.uv);
    const entry = fx.manifest_safety.hitl_approvers[0];
    expect(verifyUv(c.message, entry.uv_pub_sha256)).toBe(true);
    expect(verifyUv(c.message, "0".repeat(64))).toBe(false);
    expect(verifyUv({ ...c.message, thought_id: preimageByName.trust_promote.thought_id }, entry.uv_pub_sha256)).toBe(false);
  });
});

describe("invalid messages", () => {
  for (const c of fx.invalid_messages) {
    it(`${c.name} fails ${c.schema}.json (${c.why})`, () => {
      expect(validators[c.schema](c.message)).toBe(false);
    });
  }
});

describe("thought_id preimages", () => {
  for (const c of fx.preimage_cases) {
    it(`${c.name}: schema, canonical bytes, and the rcan-py thought_id`, () => {
      expect(preimageValidate(c.preimage), JSON.stringify(preimageValidate.errors)).toBe(true);
      expect(Buffer.from(canonical(c.preimage)).toString("utf8")).toBe(c.canonical_utf8);
      expect(c.thought_id).toBe("invoke-sha256:" + sha256hex(canonical(c.preimage)));
      expect(c.thought_id).toBe(RCAN_PY_THOUGHT_IDS[c.name]);
    });
  }
  for (const c of fx.invalid_preimages) {
    it(`${c.name} fails (${c.why})`, () => {
      expect(preimageValidate(c.preimage)).toBe(false);
    });
  }
  it("an unreserved tool_name is accepted with any tool_args", () => {
    expect(preimageValidate({ msg_id: "88888888-8888-4888-8888-888888888888", ruri: "rcan://local.rcan/generic/so-arm101/0000000b", scope: "MANIPULATE", tool_name: "arm.home", tool_args: {} })).toBe(true);
  });
  it("P5 invariant: a promotion moves exactly one tier up (checked by the gate, not the schema)", () => {
    const tierN = (t: string) => Number(/^L(\d+)/.exec(t)![1]);
    const a = preimageByName.trust_promote.preimage.tool_args;
    expect(tierN(a.to_tier) - tierN(a.from_tier)).toBe(1);
  });
});

describe("autonomy lease (P7)", () => {
  const lease = preimageByName.autonomy_lease;
  const args = lease.preimage.tool_args;

  it("is a one-tier step from the supervised tier to the autonomous one", () => {
    const tierN = (t: string) => Number(/^L(\d+)/.exec(t)![1]);
    expect(tierN(args.to_tier) - tierN(args.from_tier)).toBe(1);
  });

  it("binds the frozen skills sorted and unique, the 60 min default and the 30 s window", () => {
    expect([...args.frozen_skill_hashes].sort()).toEqual(args.frozen_skill_hashes);
    expect(args.lease_minutes).toBe(60);
    expect(args.heartbeat_timeout_s).toBe(30);
  });

  it("binds the heartbeat session key, which is not the approver key", () => {
    expect(args.heartbeat_ed25519_pub).toBe(tk.heartbeat_session.ed25519_public_key_base64);
    expect(args.heartbeat_ed25519_pub).not.toBe(tk.approver.ed25519_public_key_base64);
  });

  it("the lease AUTHORIZE is signed by the approver the lease names", () => {
    const c = fx.valid_messages.find((x: Msg) => x.name === "authorize_autonomy_lease_v1");
    expect(c.message.principal_id).toBe(args.approver_principal_id);
    expect(c.message.thought_id).toBe(lease.thought_id);
    expect(fx.lease.authority).toBe(c.message.message_id);
    expect(fx.lease.pending_message_id).toBe(lease.preimage.msg_id);
  });

  it("a move approval cannot stand in for a lease approval", () => {
    const move = fx.valid_messages.find((x: Msg) => x.name === "authorize_plan_execute_v1");
    expect(move.message.thought_id).not.toBe(lease.thought_id);
  });

  it("changing any bound lease value changes the thought_id", () => {
    for (const patch of [{ lease_minutes: 61 }, { frozen_skill_hashes: [...args.frozen_skill_hashes, "f".repeat(64)] }, { heartbeat_device_id: "phone-2" }]) {
      const pre = { ...lease.preimage, tool_args: { ...args, ...patch } };
      expect("invoke-sha256:" + sha256hex(canonical(pre))).not.toBe(lease.thought_id);
    }
  });
});

describe("presence heartbeats (P8)", () => {
  const leasePub = tk.heartbeat_session.ed25519_public_key_base64 as string;
  const verifyBeat = (m: Msg, pubB64: string): boolean => {
    const { sig, ...rest } = m;
    if (typeof sig !== "string") return false;
    const key = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(pubB64, "base64").toString("base64url") }, format: "jwk" });
    try {
      return nodeVerify(null, canonical(rest), key, b64d(sig));
    } catch {
      return false;
    }
  };

  for (const c of fx.valid_heartbeats) {
    it(`${c.name} passes hitl-presence-heartbeat.json`, () => {
      expect(heartbeatValidate(c.message), JSON.stringify(heartbeatValidate.errors)).toBe(true);
    });
    it(`${c.name} ${c.key === "lease" ? "verifies" : "does not verify"} against the key the lease AUTHORIZE bound`, () => {
      expect(verifyBeat(c.message, leasePub)).toBe(c.key === "lease");
    });
  }
  for (const c of fx.invalid_heartbeats) {
    it(`${c.name} fails (${c.why})`, () => expect(heartbeatValidate(c.message)).toBe(false));
  }

  it("names the lease and the device the AUTHORIZE bound, with an increasing seq", () => {
    const args = preimageByName.autonomy_lease.preimage.tool_args;
    const beats = fx.valid_heartbeats.filter((c: Msg) => c.key === "lease").map((c: Msg) => c.message);
    for (const b of beats) {
      expect(b.lease_id).toBe(fx.lease.lease_id);
      expect(b.pendant_id).toBe(args.heartbeat_device_id);
    }
    const seqs = beats.map((b: Msg) => b.seq);
    expect(seqs).toEqual([...seqs].sort((a: number, b: number) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  it("a changed member breaks the heartbeat signature", () => {
    const b = fx.valid_heartbeats[0].message;
    expect(verifyBeat({ ...b, seq: 99 }, leasePub)).toBe(false);
    expect(verifyBeat({ ...b, operator_present: false }, leasePub)).toBe(false);
  });

  // Reference reading of the P7/P8 end rules, so implementations can compare outcomes.
  const deadman = (c: Msg): { active: boolean; code?: string } => {
    const t = c.check_at_s as number;
    if (c.hold_at_s !== undefined && t >= c.hold_at_s) return { active: false, code: "SOFTWARE_HOLD" };
    if (c.end_at_s !== undefined && t >= c.end_at_s) return { active: false, code: "ENDED" };
    const last = Math.max(0, ...(c.accepted_beats_s as number[]).filter((s) => s <= t));
    if (t - last > c.window_s) return { active: false, code: "L3_HEARTBEAT_EXPIRED" };
    if (t >= c.lease_s) return { active: false, code: "L3_LEASE_EXPIRED" };
    return { active: true };
  };
  for (const c of fx.deadman_cases) {
    it(`dead-man case ${c.name}`, () => {
      const r = deadman(c);
      expect(r.active).toBe(c.expect.active);
      if (!c.expect.active) expect(r.code).toBe(c.expect.code);
      if (c.expect.code?.startsWith("L3_")) {
        expect(c.expect.hold).toBe("HOLD_WATCHDOG");
        expect(c.expect.tier_after).toBe("L0_OBSERVE");
      }
    });
  }
});

describe("approver entries (P3)", () => {
  for (const c of fx.valid_approvers) {
    it(`${c.name} validates`, () => expect(approverValidate(c.entry), JSON.stringify(approverValidate.errors)).toBe(true));
  }
  for (const c of fx.invalid_approvers) {
    it(`${c.name} fails (${c.why})`, () => expect(approverValidate(c.entry)).toBe(false));
  }
  it("the manifest entry pins the approver keys the fixtures were signed with", () => {
    const e = fx.manifest_safety.hitl_approvers[0];
    expect(e.ed25519_pub).toBe(tk.approver.ed25519_public_key_base64);
    expect(e.pq_pub_sha256).toBe(tk.approver.pq_pub_sha256);
    expect(e.uv_pub_sha256).toBe(tk.uv_p256.public_key_sha256);
  });
});
