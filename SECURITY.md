# Security Policy

## Supported Versions

| Version | Status |
|---------|--------|
| v3.2.x (current; latest release v3.2.3) | Supported. Fixes land in the next v3.2 patch or the next minor release. |
| v2.x and v1.x | Not maintained. No fixes are backported. |

There is one maintainer, so only the current version receives fixes.

## Reporting a Vulnerability

**Do not file a public GitHub issue for security vulnerabilities.**

Report privately via one of the following:

- **GitHub Security Advisories** (preferred): [github.com/RobotRegistryFoundation/rcan-spec/security/advisories/new](https://github.com/RobotRegistryFoundation/rcan-spec/security/advisories/new)
- **Email**: craigm26@gmail.com, the maintainer's address. No PGP key is published; for a report with sensitive detail, use the GitHub advisory form above, which is private.

Include in your report:
- Spec version and section affected
- A clear description of the vulnerability
- Steps to reproduce or a proof-of-concept
- Your assessment of impact and exploitability
- Whether you have a proposed fix

## Response Timeline

| Stage | Commitment |
|-------|-----------|
| Acknowledgement | Within 48 hours |
| Triage (severity assessment) | Within 7 days |
| Status update | Every 14 days until resolved |
| Patch for Critical/High | Within 30 days |
| Patch for Medium | Within 90 days |
| Patch for Low/Informational | Next scheduled release |
| CVE coordination | On request for Critical/High |

## Scope

**In scope:**
- Spec ambiguities or contradictions that enable protocol-level security bypasses
- RURI format vulnerabilities (injection, spoofing, traversal)
- Role hierarchy flaws that allow privilege escalation across RCAN levels
- Safety invariant bypasses — any spec language that permits remote commands to override local safety checks
- Registry API vulnerabilities (rcan.dev/registry, /api/v1/)
- §16 AI accountability weaknesses — spec gaps that allow tampered audit records to appear valid
- Cryptographic weaknesses in commitment chain specification

**Out of scope:**
- Implementation vulnerabilities in third-party RCAN implementations (report to those maintainers)
- Physical hardware security (outside RCAN's protocol scope)
- Social engineering
- Denial of service against rcan.dev (report via GitHub issues)

## CVE Process

For Critical and High severity vulnerabilities, we will:
1. Request a CVE from MITRE via GitHub's CVE numbering authority partnership
2. Coordinate embargo with the reporter (typically 90 days maximum)
3. Publish a security advisory and spec errata simultaneously with the patch

## Responsible Disclosure Hall of Fame

We thank the following researchers for responsible disclosure:

*(None yet — be the first.)*

---

This policy follows [coordinated vulnerability disclosure](https://vuls.cert.org/confluence/display/CVD/Executive+Summary) guidelines from CERT/CC and aligns with ISO/IEC 29147 (vulnerability disclosure) and ISO/IEC 30111 (vulnerability handling).
