# Firestore Rules Deployment Review and Safe Workflow

Date: 2026-12-30
Branch: `fix/affiliate-firestore-production-readiness`
Production state was inspected read-only. No rules, Storage, IAM, Secret Manager, database, Hosting, or Cloud Run changes were made.

## 1. Live Rules References (Read-Only)

| Target | Release | Current Ruleset | Updated | SHA-256 (LF normalized) | Live lines |
|---|---|---|---|---|---|
| Firestore default DB | `projects/goppo-kahini/releases/cloud.firestore` | `projects/goppo-kahini/rulesets/f17e6f39-5870-455e-9a50-0a7d755e0ed1` | `2026-11-14T13:28:08.085339Z` | `7dee840ebd63071de6d210a718c594b133d3c9dc98e4f80f1beb6305ffe0c61b` | 119 |
| Firestore named production DB | `projects/goppo-kahini/releases/cloud.firestore/ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb` | `projects/goppo-kahini/rulesets/506ccf3d-5842-4e55-8844-692c870a8702` | `2026-12-11T20:10:50.369623Z` | `afa35f37328cc97d476f7d2261cb5950e641a7193a18237f3e5a8c653ed58e5a` | 504 |
| Storage default bucket (not changed) | `projects/goppo-kahini/releases/firebase.storage/goppo-kahini.firebasestorage.app` | `projects/goppo-kahini/rulesets/0e09730d-44d6-4904-a690-b015c911784f` | `2026-12-09T17:28:57.637171Z` | `484f75e748f2086a4506db26e5916caabb3115249f99dc0ea84467208966c016` | 107 |

Repository `firestore.rules` at commit `85b5602` (and current feature-branch working tree after workflow-only edits):
- 577 `wc -l` lines.
- SHA-256 (LF normalized): `e68750780972845ac94d9b313c126ac513111813c98d922ebc80fa2e28f89fe3`.
- It differs from both live rulesets.

Repository `storage.rules` is also different from the live Storage ruleset:
- Repo SHA-256 (LF normalized): `a2c56c5819caca904904c81d5468d034f74092964da381641a7bcc9f71017f66`, 115 lines.
- Live Storage SHA-256: `484f75e7...` above, 107 lines.
- Storage rules are **not** part of the Firestore-only workflow. Running the separate Storage job would deploy the repo Storage rules, so that job needs separate review/approval.

## 2. Complete Before/After Diffs Generated

Complete unified diffs are saved at:

- `RULES_DIFF_default.diff` — live default DB rules → repo `firestore.rules` (648 lines).
- `RULES_DIFF_named.diff` — live named production DB rules → repo `firestore.rules` (88 lines).

These files are report artifacts, not deployed.

### 2.1 Named Production Database Diff Review

The complete diff has only **two additive hunks**:

1. Adds helper `isAffiliateOwner(affiliateId)`, which checks that the signed-in user's Firebase UID matches the `firebaseUid` on the referenced affiliate document.
2. Adds rules for 9 affiliate collections:
   - `affiliateApplications`
   - `affiliates`
   - `affiliateLinks`
   - `affiliateClicks`
   - `affiliateAttributions`
   - `affiliateCommissions`
   - `affiliateWithdrawals`
   - `affiliateSettings`
   - `affiliatePaymentDetails`

No existing rule for users, stories, orders, admins, editors, categories, settings, ad settings, comments, or any other collection changes on the named production database. All existing lines remain intact.

Named DB impact:
- Existing users, stories, orders, admins, editors, comments, categories, settings, and ad settings keep the same access behavior.
- Affiliate collections currently have no explicit rule; they are default-denied by the global deny rule. The new rules grant owner/customer/admin reads as documented and keep all client writes denied. Some owner list queries must constrain `affiliateId` or `firebaseUid` as the emulator tests show.
- Payment details remain inaccessible directly from client code; all client reads/writes are denied. Owners use masked server APIs; admins use authorized server payout APIs.

### 2.2 Default Database Diff Review — Broad Change

The default DB ruleset is old and much smaller (119 lines). Deploying the repo rules replaces it with the current hardened 577-line ruleset. This is a **broad change** to existing collections, not only an affiliate change.

| Collection / area | Live default DB | Repository rules | Impact / risk |
|---|---|---|---|
| Global | No default-deny rule | `match /{document=**} { allow read, write: if false; }` | Safer default; unmatched paths denied |
| Admin check | `isAdmin()` used only `admins/{uid}` existence | Requires verified email and either bootstrapped owner email or `admins/{uid}` | Unverified or non-bootstrapped admins lose admin access |
| `admins` | Signed-in owner could create doc; admins could update/delete | Bootstrapped verified owner may create own doc once with strict schema; update/delete denied | Existing admin data may not match new schema on writes; admin doc changes must use server/console |
| `editors` | Signed-in editors could read own; admin create/update with loose schema | Admin-only create/update with strict allowed fields and permission list; own read allowed | Admin update paths must match new schema |
| `users` | Signed-in owner/admin; broad update permissions | Owner/admin read; create/update requires verified email, exact allowed keys, timestamps; owner may update only `name`, `preferredLanguage`, `updatedAt` | Existing clients writing other profile fields or docs missing `createdAt`/`updatedAt` will fail |
| `users/*/private` | Any subdoc readable/writable by owner/admin | Only `info`; strict email/uid/timestamp checks; writes verified owner/admin | Other private subdocs denied |
| `users/*/entitlements` | Owner/admin could create/update | Read owner/admin only; all client writes denied (server/Admin only) | Direct client entitlement writes break; server API must be used |
| `users/*/progress` | Owner/admin could read/write/delete broadly | Owner/admin read; strict field validation; owner can update only playback fields | Legacy progress docs with extra/missing fields may fail on client update |
| `users/*/fcmTokens` | No rule | New owner/admin rules with strict schema | New capability; client writes must match schema |
| `stories` | Any signed-in user could read/create/update/delete | Published stories public; drafts admin/`manage_stories`; create/update admin or `manage_stories` with strict schema; delete admin or draft editor; hero flag needs `manage_hero` | Direct client story writes by ordinary signed-in users break (intended); existing docs must match schema when updated |
| `categories` | Any signed-in user could read all; write with old schema | Public get by valid id; list requires document `id` in allowed set; create/update admin/`manage_categories`; strict schema; delete admin | Existing category docs missing `id` may not appear in list queries; writes stricter |
| `orders` | Any signed-in user could create; buyer/admin read; admin update/delete | Buyer/admin read only; all client writes denied | Client-created orders break; server API must create orders |
| `settings` | Admin read/write with no schema | Admin-only strict schema; update only allowed keys and `updatedBy`/`updatedAt` | Admin direct writes with other fields or missing schema fail |
| `ad_settings` | No rule | `published` public read; `draft`/writes admin-only with very strict schema | Existing ad documents must match schema when writing |
| `comments` | No rule | Public get/list; verified owner create/update; owner/admin delete; strict schema | New collection behavior; existing comments data (if any) must satisfy schema |
| Affiliate collections | No rule (default deny) | New owner/customer/admin rules; client writes denied | Only new access surface; payment details always denied |

Default DB recommendation:
- Prefer scope `named-production` first. That touches only the database used by the app and changes only affiliate rules.
- Deploy to `default` only after confirming no client, script, admin tool, or legacy integration still uses the default database with the old document shapes and write patterns. The default DB has not been data-audited in this phase.
- If both are approved, select scope `both`; the workflow dry-runs both before either deploy step runs.

## 3. Updated Rules Workflow Design

Changed file: `.github/workflows/firebase-deploy.yml`.

Removed the old combined input/job:
- Removed input `deploy_rules`.
- Removed job `deploy_security_rules`.
- Removed all combined command usage of `--only firestore:rules,storage`.

New manual inputs:

| Input | Type | Default | Purpose |
|---|---|---|---|
| `deploy_firestore_rules` | boolean | `false` | Enables Firestore-only rules job |
| `firestore_rules_scope` | choice: `named-production`, `default`, `both` | `named-production` | Explicit database target selection |
| `deploy_storage_rules` | boolean | `false` | Enables separate Storage-only rules job |

New explicit config files:
- `firebase.firestore-production.json` — Firestore object targeting named DB `ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb`, rules `firestore.rules`.
- `firebase.firestore-default.json` — Firestore object targeting `(default)`, rules `firestore.rules`.

Why separate config files: Firebase CLI `--only firestore:rules` does not accept a per-database colon filter; it deploys all configs in `firebase.json`. Single-database config files make the target database explicit for each command and prevent accidental default-database deployment. Firebase CLI help confirms multiple-database configs use explicit `database` IDs.

### 3.1 Job `deploy_firestore_rules`

- Trigger: `workflow_dispatch` and `inputs.deploy_firestore_rules == true`.
- Environment: `production-security-rules` (existing protected approval environment).
- Steps:
  1. Validate selected scope; fail invalid scope; check selected config has one explicit `firestore` object, exact expected database ID, rules file `firestore.rules`, no `storage`/`hosting` keys, and rules file exists.
  2. Create mode-600 temporary service account file from `FIREBASE_SERVICE_ACCOUNT_GOPPO_KAHINI`.
  3. Dry-run named DB when scope is `named-production` or `both`:
     `npx -y firebase-tools@13 deploy --config firebase.firestore-production.json --only firestore:rules --project goppo-kahini --dry-run --non-interactive`
  4. Dry-run default DB when scope is `default` or `both`:
     `npx -y firebase-tools@13 deploy --config firebase.firestore-default.json --only firestore:rules --project goppo-kahini --dry-run --non-interactive`
  5. Deploy named DB when selected (same command without `--dry-run`).
  6. Deploy default DB when selected (same command without `--dry-run`).
  7. Remove temporary service account file with `if: always()`.
- No Storage command exists in this job.
- Both dry-runs run before any deploy step. If either selected dry-run fails, no deploy step runs.

### 3.2 Job `deploy_storage_rules`

- Trigger: `workflow_dispatch` and `inputs.deploy_storage_rules == true`.
- Environment: `production-security-rules`.
- Validates `firebase.json` has one storage target using `storage.rules` and file exists.
- Runs only `firebase-tools@13 deploy --only storage` (dry-run then deploy).
- Contains no Firestore command. Preserves existing Storage rules unless this separate job is explicitly approved and run.

### 3.3 Trigger safety

- `push` to `main` does not trigger either rules job; both require `workflow_dispatch`.
- Firestore-only job cannot deploy Storage. Storage-only job cannot deploy Firestore.

## 4. Verification Results

| Check | Result |
|---|---|
| Workflow YAML parse (Bun YAML) | Pass; inputs and jobs parsed |
| Workflow static checks | Pass; confirmations: separate jobs/inputs, no old combined input/job, Firestore job has no Storage command, Storage job has no Firestore command, explicit config refs present |
| Validation script from workflow — scope `named-production` | Pass |
| Validation script from workflow — scope `default` | Pass |
| Validation script from workflow — scope `both` | Pass |
| Validation script from workflow — invalid scope `production` | Rejected (non-zero) |
| Validation script from workflow — Storage config | Pass |
| Named DB dry-run (Firebase CLI 13, exact workflow command) | Exit 0; `firestore.rules compiled successfully`; only `deploying firestore` |
| Default DB dry-run (Firebase CLI 13, exact workflow command) | Exit 0; `firestore.rules compiled successfully`; only `deploying firestore` |
| Storage-only dry-run (Firebase CLI 13, exact workflow command) | Exit 0; `storage.rules compiled successfully`; only `deploying storage` |
| Emulator rules suite (`tests/affiliate-rules-emulator.test.ts`) | 4 pass, 0 fail, 29 assertions |
| Emulator transaction/API suite (`tests/affiliate-firestore-emulator.test.ts`) | 11 pass, 0 fail, 171 assertions |
| `bun run lint` | Exit 0 |
| `bun run build` | Exit 0 |
| `bun test` (no emulator env; emulator suites skipped by gate) | 38 pass, 0 fail, 19 skip |
| `git diff --check` | Exit 0 |

Emulator limitation: emulator supports only `(default)` database, not the named production database. Both configs use the same `firestore.rules`; rules behavior was verified in emulator, and both explicit configs were verified by CLI 13 dry-run.

## 5. Exact Rollback Commands (Do Not Run Without Explicit Production Approval)

These commands restore the exact live rulesets captured before any deployment. They are documented here but were not executed.

Set a fresh token without printing it:

```bash
PROJECT=goppo-kahini
TOKEN="$(gcloud auth print-access-token)"
```

### 5.1 Roll back Firestore default database

```bash
curl -sS -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  "https://firebaserules.googleapis.com/v1/projects/$PROJECT/releases" \
  -d '{
    "name": "projects/goppo-kahini/releases/cloud.firestore",
    "rulesetName": "projects/goppo-kahini/rulesets/f17e6f39-5870-455e-9a50-0a7d755e0ed1"
  }'
```

### 5.2 Roll back Firestore named production database

```bash
curl -sS -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  "https://firebaserules.googleapis.com/v1/projects/$PROJECT/releases" \
  -d '{
    "name": "projects/goppo-kahini/releases/cloud.firestore/ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb",
    "rulesetName": "projects/goppo-kahini/rulesets/506ccf3d-5842-4e55-8844-692c870a8702"
  }'
```

### 5.3 Roll back Storage (only if the separate Storage job was used)

```bash
curl -sS -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  "https://firebaserules.googleapis.com/v1/projects/$PROJECT/releases" \
  -d '{
    "name": "projects/goppo-kahini/releases/firebase.storage/goppo-kahini.firebasestorage.app",
    "rulesetName": "projects/goppo-kahini/rulesets/0e09730d-44d6-4904-a690-b015c911784f"
  }'
```

### 5.4 Verify rollback (read-only)

Replace `RELEASE_PATH` with one of:
- `cloud.firestore`
- `cloud.firestore/ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb`
- `firebase.storage/goppo-kahini.firebasestorage.app`

```bash
curl -sS \
  -H "Authorization: Bearer $TOKEN" \
  "https://firebaserules.googleapis.com/v1/projects/$PROJECT/releases/$RELEASE_PATH"
```

Expected ruleset references after rollback:
- Default Firestore: `projects/goppo-kahini/rulesets/f17e6f39-5870-455e-9a50-0a7d755e0ed1`
- Named Firestore: `projects/goppo-kahini/rulesets/506ccf3d-5842-4e55-8844-692c870a8702`
- Storage: `projects/goppo-kahini/rulesets/0e09730d-44d6-4904-a690-b015c911784f`

Firebase Console alternative: open the project → Firestore Rules/Storage Rules history and restore the previous release. The API commands above restore exact ruleset IDs. Note: rollback itself is a production change and needs explicit approval.
