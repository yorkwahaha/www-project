# Abuse Review Runbook v1

This runbook covers manual handling for vote abuse, coordinated attacks, malicious polls, and mistaken enforcement appeals. It is an operational design document only; it does not authorize deployment or production access by itself.

## Privacy Boundary

Reviewers may use coarse audit events, aggregate counters, public poll state, account status, and admin action history. Reviewers must not attempt to reconstruct which option a voter selected. Abuse audit records intentionally avoid `option_id`, `option_index`, `poll_option_id`, and selected-option metadata.

## Case Intake

Create an `abuse_review_cases` record when one of these triggers appears:

- Repeated `rate_limit_exceeded` events for auth, poll writes, creator writes, or admin writes.
- Suspicious vote velocity against a poll or client hash.
- User or creator report for coordinated attack, harassment, doxxing, discrimination, or malicious poll wording.
- Appeal against a prior warning, limitation, suspension, takedown, or dismissal.

Link relevant `abuse_audit_events` through `abuse_review_case_events`. Prefer narrow event links over broad account history exports.

## Review Flow

1. Triage: classify the case as `vote_abuse`, `coordinated_attack`, `malicious_poll`, `account_abuse`, or `appeal`.
2. Scope: identify the affected poll, user, creator, admin route, or client hash without adding option-level evidence.
3. Action: record each reviewer step in `abuse_review_actions` with a reason code and reason text.
4. Decision: choose one outcome: warn, temporary limit, suspend, restore, dismiss, escalate, or resolve.
5. Appeal: open an `appeal` case linked by `appeal_of_case_id`; a different admin should review when available.

## Decision Notes

- Vote abuse: use aggregate timing, duplicate rejection counts, rate-limit events, and account eligibility signals. Do not inspect or infer selected options.
- Coordinated attack: prioritize harm reduction for harassment, personal data exposure, threats, and discriminatory targeting.
- Malicious poll: evaluate public text, category, lifecycle state, and reports. Prefer correction or unpublish over account action when intent is ambiguous.
- Mistaken enforcement: restore access or poll state when evidence is insufficient, stale, or caused by shared network behavior.

## Deployment Boundary

This runbook and schema are safe to commit. Do not deploy, run production migrations, or access production credentials unless an operator explicitly provides the target environment and asks for deployment.