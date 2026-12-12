<!-- security-audit-routing -->
## Security Audit Skill (opt-in, project-local)

This project has the Cloudflare `security-audit` skill enabled at `.opencode/skills/security-audit/SKILL.md` (pinned upstream; see ai-engkit `.opencode/baked-skills/enable-security-audit/UPSTREAM.md`).

- For security questions, focused reviews, or methodology help: load the skill in guidance mode (relevant sections only, no file creation).
- For explicit audit / pen-test / full-review / report-artifact requests: run the full six-phase workflow; write output outside the target repo (default `~/security-audit-skill/<repo>/run-<N>`), inside the target only when the user explicitly selects an ignored directory.
- Validators: `node .opencode/skills/security-audit/validate-findings.cjs`, `node .opencode/skills/security-audit/validate-coverage-ledger.cjs` (container `node` is a Bun shim: `node <file>.cjs` works, `node --test` does not — run validator tests with `bun test`).
- V2 note: no `team_mode` toggle exists on this line (no `~/.omo/omo.jsonc`); audit never required it. Use native subagents for isolated hunters/verifiers under the skill's write-isolation boundaries.
<!-- /security-audit-routing -->
