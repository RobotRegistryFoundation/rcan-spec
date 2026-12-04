/**
 * Draft run_outcome record (spec/run-outcome-v0.1.md).
 *
 * Schema and chain tests only. A fixture validating says the record is
 * well-formed, not that any run happened the way it says.
 */

import { describe, it, expect } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import { readFileSync, readdirSync } from "fs";
import { resolve } from "path";
import { GENESIS_PREV, canonicalJson } from "../../scripts/assurance/evidence-chain.ts";
import { createHash } from "crypto";

const root = resolve(import.meta.dirname ?? ".", "../..");
const read = (p: string) => JSON.parse(readFileSync(resolve(root, p), "utf-8"));
const SCHEMA = read("schemas/run-outcome.json");
const DIR = "fixtures/run-outcome";

const hashOf = (rec: Record<string, unknown>) => {
  const { hash: _drop, ...rest } = rec;
  return "sha256:" + createHash("sha256").update(canonicalJson(rest), "utf8").digest("hex");
};

/** The section 4 invariants a JSON Schema cannot express. */
function invariantErrors(chain: Record<string, any>[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  chain.forEach((r, i) => {
    if (r.seq !== i) errs.push(`${i}: seq ${r.seq} is not ${i}`);
    if (r.prev !== (i === 0 ? GENESIS_PREV : chain[i - 1].hash)) errs.push(`${i}: prev does not link`);
    if (r.hash !== hashOf(r)) errs.push(`${i}: hash does not match the record`);
    if (r.ended_at < r.started_at) errs.push(`${i}: ended_at before started_at`);
    if (r.accepted_completions > r.attempts) errs.push(`${i}: more accepted completions than attempts`);
    if (r.interventions.count === 0 && r.interventions.seconds > 0) errs.push(`${i}: intervention time with no interventions`);
    if (ids.has(r.run_id)) errs.push(`${i}: run_id repeated`);
    ids.add(r.run_id);
  });
  return errs;
}

function compile() {
  return new Ajv2020({ allErrors: true, strict: true }).compile(SCHEMA);
}

describe("run-outcome.json", () => {
  it("compiles as JSON Schema 2020-12", () => expect(() => compile()).not.toThrow());
  it("published copy under public/schemas matches", () => {
    expect(read("public/schemas/run-outcome.json")).toEqual(SCHEMA);
  });
});

describe("run_outcome fixtures", () => {
  const validate = compile();
  const files = readdirSync(resolve(root, DIR));

  it("every record in the valid chain passes the schema and the invariants", () => {
    const chain = read(`${DIR}/bench-chain.valid.json`);
    for (const r of chain) expect(validate(r), JSON.stringify(validate.errors)).toBe(true);
    expect(invariantErrors(chain)).toEqual([]);
  });

  it.each(files.filter((f) => f.endsWith(".invalid.json")))("%s fails the schema", (f) => {
    expect(validate(read(`${DIR}/${f}`))).toBe(false);
  });

  it("the invariants catch what the schema cannot", () => {
    const chain = read(`${DIR}/bench-chain.valid.json`);
    const more = structuredClone(chain);
    more[1].accepted_completions = 21;
    expect(invariantErrors(more)).toContain("1: more accepted completions than attempts");
    const edited = structuredClone(chain);
    edited[0].resets = 0;
    expect(invariantErrors(edited)).toEqual(["0: hash does not match the record"]);
    const backwards = structuredClone(chain);
    backwards[0].ended_at = backwards[0].started_at - 1;
    expect(invariantErrors(backwards)).toContain("0: ended_at before started_at");
  });
});
