# Governance

This document says who decides what in the RCAN specification today, and how that changes when a
second person joins. It describes what operates now. The
[draft founding charter](docs/governance/robot-registry-foundation.md) describes a proposed
foundation with a board; none of that exists yet, and where the two differ this document applies.

**Status, 11 December 2026.** One maintainer. No steering group member other than him, no second
committer, and no outside reviewer. The Robot Registry Foundation is a proposal, not a legal entity.
Conformance to RCAN is self-asserted and is not certification.

## 1 Scope

This document covers this repository: the specification text in `spec/`, the schemas, the
conformance suite in `scripts/conformance/`, the fixtures and tests, and the rcan.dev site built
from it.

It does not cover:

- [Bounded Embodiment](https://github.com/RobotRegistryFoundation/bounded-embodiment), which has its
  own governance and does not depend on RCAN. Appendix C here is RCAN's mapping onto it; the
  requirements and the test method are decided there.
- The registry service and its data, the SDKs (`rcan-py`, `rcan-ts`) and the reference
  implementations (`robot-md-gateway`, OpenCastor). Each follows its own repository. They are
  maintained by the same person today.

## 2 Roles

**Maintainer.** Craig Merry ([@craigm26](https://github.com/craigm26)) administers this repository
and the rcan.dev deployment, and is the only person who can merge. He also maintains the registry,
the SDKs and the reference implementations named above, and builds commercial products that use
RCAN. Those are standing interests, stated here so a reader can weigh his decisions.

**Steering group.** Three seats decide normative changes and changes to this document.

| Seat | Member | Since |
|---|---|---|
| 1 | Craig Merry, as maintainer | 11 December 2026 |
| 2 | vacant | |
| 3 | vacant | |

Seats 2 and 3 are for people not affiliated with the maintainer. Two people are affiliated if either
employs, pays or directs the other, they work for the same organization, they are family, or either
has a financial stake in a project the other leads. Unpaid contributions make no one affiliated. A
seat is held by a person, not an organization.

**Committers.** People with merge access. Today only the maintainer. A contributor with three merged
pull requests here, or three reviews that found a problem the author then fixed, over at least 60
days, can be nominated in an issue by anyone, themselves included.

**Contributors.** Anyone may open issues and pull requests and comment in any comment period.

**AI agents.** Much of this repository is written with AI coding agents directed by the maintainer.
A change an agent writes is the change of the person who directs it. An agent is never a member or a
committer, and an agent's review is not an independent review.

## 3 Decisions

| Kind | Examples | Comment period | Decided by |
|---|---|---|---|
| Editorial | Typos, wording that changes no requirement, examples, site pages | none | any committer |
| Tooling | Tests, CI, the conformance checker's code where no clause changes | none | any committer, once CI passes |
| Normative | A change to a requirement, a wire format, a schema, a conformance clause or a message type | 14 days | steering group |
| Breaking | A normative change that makes a conforming implementation stop conforming | 30 days | steering group |
| This document | Any change other than recording a seat | 14 days | steering group |

A comment period opens when the pull request or its issue is labelled `spec-change` or `breaking`,
and the label comment gives the closing date. The steering group decides when more than half of the
seated members who are not recused support the change. A member recuses from a decision in which
they or their employer have a particular interest beyond the standing ones they have declared.

A fix for a security problem may merge before its comment period. The pull request says why, and the
period runs afterwards.

Every normative or breaking decision is recorded in a comment on the pull request: the kind of
change, the dates of the comment period, who supported it, and each objection with how it was
answered.

## 4 While one member is seated

Until seat 2 or 3 is filled, the maintainer decides alone. That is the fact today, and this section
is the limit on it:

1. The record in section 3 is still written, marked "decided by the maintainer alone".
2. An objection posted before the comment period closes, saying what is wrong and why, is answered
   on the pull request before the change merges.
3. The maintainer may close a comment period early. When he does, the record says so and gives the
   reason. [#255](https://github.com/RobotRegistryFoundation/rcan-spec/pull/255), merged on
   29 November 2026, was the first change accepted this way.
4. A release that contains changes decided under this section lists them in `CHANGELOG.md`.

These rules do not make a one-person decision independent. They make it visible.

## 5 Filling a seat

Anyone may nominate someone for seat 2 or 3, themselves included, by opening an issue. The nominee
accepts on the issue and states their employer, who funds their work on robots or AI, and any tie to
the maintainer or his projects. After 14 days the seated members decide; while only the maintainer
is seated, he decides, and answers on the issue any objection that the nominee is affiliated with
him. A member leaves by resigning on the repository, or after 180 days without responding to a
request for a decision.

When a second member is seated:

- section 4 stops applying to normative and breaking changes, which then need both members;
- that member is offered administrator access to this repository; and
- `CODEOWNERS` and `SECURITY.md` are updated to name them.

## 6 What this document does not claim

- No organization has endorsed, adopted or reviewed RCAN. A presentation or a submitted comment is
  not an endorsement.
- RCAN was proposed to the Agentic AI Foundation as a Sandbox project and declined as too early on
  2 October 2026 ([aaif/project-proposals#43](https://github.com/aaif/project-proposals/issues/43)).
  The reviewers asked for an operating body. A table with two vacant seats is a start on that, not
  the thing itself.
- Nothing here certifies, approves or rates any robot, implementation or person.

## 7 Changing this document, and moving the project

Changes follow section 3. Moving the specification to a foundation or a standards body is a change
to this document, and it goes only to a body that neither the maintainer nor anyone affiliated with
him controls. Once two members are seated, a change that adds to what one member may decide alone
needs both.

## Licences

Specification text and schemas are CC BY 4.0 and code is Apache-2.0; see [`LICENSE`](LICENSE).
Contributions are licensed like the files they change.
