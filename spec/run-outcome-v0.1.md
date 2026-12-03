# Run outcome record (draft v0.1)

*Status: Informative · Draft proposal · Not part of any RCAN conformance level*

> RCAN has one maintainer. Nothing in this draft has been run on a machine by an
> independent party, and no implementation emits it yet.

Schema: [`schemas/run-outcome.json`](../schemas/run-outcome.json).
Fixtures: `fixtures/run-outcome/`. Tests: `tests/assurance/run-outcome.test.ts`.

## 1. Why

The `gate_decision` record (Appendix C.6) says what the machine was allowed to do. It
says nothing about whether the work got done. A robot can have every command allowed
and still fail the task, or finish it only because a person kept stepping in.

People who buy robot work increasingly ask for the second number: time per accepted
completion, with failed attempts, resets and human help counted, not hidden. A
success rate without the number of attempts behind it, and without the help that
made it possible, cannot be compared between robots, sites or versions.

`run_outcome` is one record per run of a task that carries those counts, tied to the
configuration the run was done under, so the effect of a change (a new gripper, a new
policy, a new prompt) can be read from records instead of asserted.

## 2. Fields

| Field | Content |
|---|---|
| `type` | `"run_outcome"` |
| `seq` | Monotonic, contiguous sequence number. |
| `run_id` | Identifier of the run, unique within the chain. |
| `ruri` | The robot that did the work (§3). |
| `task` | Task identifier as the operator declares it. Runs are only comparable within one task. |
| `config.manifest_sha256` | Hash of the signed robot manifest in force for the whole run. |
| `config.envelope` | Optional. Hash of the Appendix C envelope in force. |
| `config.change_ref` | Optional. The last change record before the run. |
| `started_at`, `ended_at` | Unix epoch milliseconds. |
| `attempts` | Attempts at the task, successful or not. |
| `accepted_completions` | Attempts whose result was accepted. |
| `acceptance.method` | `sensor` \| `person` \| `customer` \| `self_report`. |
| `acceptance.by` | Optional. Which sensor, person or customer judged. |
| `resets` | Times the task was reset so the robot could try again. |
| `interventions.count`, `interventions.seconds` | Times a person acted so the run could continue, and the total time they spent. |
| `supervised_s` | Optional. Seconds a person had to watch without acting. |
| `downtime_s` | Optional. Seconds the robot could not work. |
| `gate` | Optional. Counts of `allow`, `clamp`, `reject`, `stop` during the run, and the hashes of the first and last `gate_decision` records. |
| `note` | Optional free text. |
| `prev`, `hash` | Chain fields, same rules as C.6. |

## 3. What the counts are for

From a chain of these records a reader can compute, per task and per configuration:

- accepted completions over attempts, with a confidence interval (the attempt count is
  always present, so a rate is never shown without its denominator);
- wall time per accepted completion;
- interventions per hour and person-seconds per accepted completion;
- the same numbers before and after a change, using `config`.

This draft does not define how to compute or present them, only the record that makes
them computable.

## 4. Invariants a schema cannot express

An implementation that emits the record is expected to keep, and a reader is expected
to check:

1. `seq` is contiguous from 0, and `prev` is the `hash` of the previous record
   (`sha256:` + 64 zeros for the first).
2. `hash` is sha256 over the canonical JSON (spec/audit-bundle-v1.md) of the record
   with `hash` removed.
3. `ended_at` is not before `started_at`.
4. `accepted_completions` is not more than `attempts`.
5. `interventions.seconds` is 0 when `interventions.count` is 0.
6. `run_id` is not repeated within a chain.

## 5. Acceptance is the weak point

The record is only as good as the judgment of "accepted". `self_report` (the robot or
its policy says it succeeded) is the weakest method and is allowed only so it can be
labelled as such. A reader comparing runs should compare only runs with the same
`acceptance.method`.

## 6. Out of scope

- Whether a task was worth doing, done well enough, or done safely.
- Identity of the people who intervened beyond an optional principal in
  `acceptance.by`; this record counts help, it does not rate people.
- Pricing or billing based on the counts.

## 7. Open questions for review

1. Should an intervention be split by kind (reset, teleoperation, repair)?
2. Should `run_outcome` live in the §16 audit stream next to `gate_decision`, or in its
   own chain? This draft uses its own chain and links to the gate chain by hash.
3. Should a per-attempt record exist, with `run_outcome` as the summary?
