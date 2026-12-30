# Goppo Kahini — Pre-Production Approval Package

Date: 2026-12-30
Branch: `fix/affiliate-firestore-production-readiness`
Latest commit: `025706e`
Prior feature-branch commit: `bec46c2ada44f076350d5befdbd3f1c159d2271a`
Production `main`: `c4bb8e31b27062dfc2aa7aae41f3ba1388b254e6` (unchanged)

**Production boundary:** No production Secret Manager, IAM, Firestore, Rules, Storage, Cashfree, billing, Cloud Run or Hosting changes were made. The feature branch was pushed, but not merged into `main`.

---

## A. Emulator Setup and Test Results — Verified Complete

- No system Java was installed. A portable Eclipse Temurin JDK 21.0.13.1+2 was downloaded and extracted under the system temp folder:
  `C:\Users\JOY\AppData\Local\Temp\goppo-jdk\extracted\jdk-21.0.13.1+2`
- Firebase CLI: `15.30.2`. Firestore Emulator JAR: `cloud-firestore-emulator-v1.22.0.jar` (in the standard Firebase CLI cache).
- Emulator ran with project `demo-goppo-kahini` — a demo project. Requests to non-emulated Google services fail for a demo project ID.
- The emulator reports: **"Cloud Firestore Emulator does not support multiple databases yet."** It supports only `(default)`. Emulator tests therefore run with `FIREBASE_DATABASE_ID=(default)` and a safety guard that refuses to run unless all are true:
  - `FIRESTORE_EMULATOR_HOST` is set
  - `FIREBASE_PROJECT_ID` starts with `demo-` and is not `goppo-kahini`
  - `FIREBASE_DATABASE_ID` is `(default)`
- Production uses the named database `ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb`. That named database cannot be emulated. Production-connection safety is enforced by the demo-project gate and demo-project network isolation.
- Emulator config used for rules tests was placed in temp, outside the repo, and loaded the current `firestore.rules`.
- Auth Emulator was also used locally to test Firestore rules with real signed-in test users. No production Auth data was touched.

Commands run:

```bash
# Transaction/API emulator tests
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
FIREBASE_PROJECT_ID=demo-goppo-kahini \
FIREBASE_DATABASE_ID='(default)' \
K_SERVICE=emulator-test \
GOPPO_DISABLE_CLOUD_METADATA=true \
bun test --timeout 30000 tests/affiliate-firestore-emulator.test.ts

# Rules emulator tests
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIREBASE_PROJECT_ID=demo-goppo-kahini \
FIREBASE_DATABASE_ID='(default)' \
K_SERVICE=emulator-test \
GOPPO_DISABLE_CLOUD_METADATA=true \
bun test --timeout 30000 tests/affiliate-rules-emulator.test.ts
```

Results:

| Check | Result |
|---|---|
| Emulator transaction + API suite | **11 pass, 0 fail, 171 assertions** |
| Emulator security-rules suite | **4 pass, 0 fail, 29 assertions** |
| `bun run lint` | exit 0 |
| `bun run build` | exit 0 |
| `bun test` (no emulator env; emulator suites skipped by safety gate) | **38 pass, 0 fail, 19 skip** |
| Firebase rules dry-run (`firebase deploy --only firestore:rules --dry-run`) | exit 0 |
| Firebase rules + storage dry-run (`--only firestore:rules,storage --dry-run`) | exit 0 |

Caveat: the local emulator ran in Standard edition. The production named database is Firestore Native Enterprise edition with optimistic concurrency. The emulator tests prove transaction logic and retry behavior, but they are not an exact production-edition run.

---

## B. Firestore Transaction and Concurrency Test Results — Verified Complete (Emulator)

| Requirement | Result and evidence |
|---|---|
| Affiliate application creation | Pass. Two concurrent submissions for the same user create exactly one application. Sequential duplicates return `ALREADY_EXISTS`. An existing affiliate returns `ALREADY_AFFILIATE`. |
| Application approval and rejection | Pass. Concurrent approvals with different affiliate IDs create one affiliate. The loser returns `ALREADY_APPROVED`. Rejection updates status/reason and creates no affiliate. |
| Referral attribution | Pass. Two concurrent attributions for one customer: one wins; the loser gets `ALREADY_ATTRIBUTED` and cannot overwrite the map. |
| Commission creation | Pass. Creates pending commission and updates affiliate/link counters. Inactive affiliate is rejected with `AFFILIATE_NOT_ACTIVE`. |
| Duplicate commission prevention | Pass. Same commission ID returns `ALREADY_EXISTS`. Same customer with another order returns `CUSTOMER_ALREADY_COMMISSIONED`. Concurrent orders for one customer create one commission and increment counters once. |
| Commission manual clearance | Pass. Pending -> available; counters move from pending to available. Duplicate clear returns `INVALID_TRANSITION_available`. |
| Automatic clearance when configured | Pass. Null/0 clearance returns `CLEARANCE_NOT_CONFIGURED`. New commission returns `NOT_YET_ELIGIBLE`. Due commission clears. Batch clearance clears only due commissions; second run clears none. |
| Refund reversal | Pass. Pending and available commissions reverse with correct counter changes. Reversal is idempotent (`ALREADY_REVERSED`). Concurrent duplicate refunds reverse once. |
| Withdrawal balance reservation | Pass. Below-minimum and insufficient-balance requests are rejected. Successful request creates one pending withdrawal and records reservation metadata. |
| Concurrent withdrawal requests | Pass. Two concurrent 100-unit requests against 150 available reserve only one. The loser returns `PENDING_WITHDRAWAL_EXISTS` or `INSUFFICIENT_BALANCE`. Only one withdrawal document is created. |
| Withdrawal review transitions | Pass. Concurrent approvals allow only one approval. Approved -> paid succeeds; duplicate paid fails with `INVALID_TRANSITION_paid`. Rejected pending withdrawal releases the reservation for a later request. |
| Duplicate webhook processing | Pass. Same success webhook replayed: one commission, counters counted once, replay returns `alreadyVerified`. Refund webhook replayed: one reversal and no double decrement. |
| Firestore failure handling | Pass. Direct transaction helper returns `FIRESTORE_UNAVAILABLE` when disabled. Existing production fail-closed test confirms production affiliate/admin endpoints return HTTP 500 instead of memory fallback. |
| Multiple simultaneous operations | Pass. Clearance raced against refund on one commission ends with `reversed`, and all affiliate counters at zero. |
| Read-before-write ordering | Pass across all transaction helpers. Emulator tests executed successfully with no `TRANSACTION_FAILED` results. |
| Retry behavior | Pass in emulator concurrency tests. Caveat in Section A: emulator standard edition, not production Enterprise edition. |

**Refund webhook bug fixed in `025706e`:**

- Before: a `PAYMENT_SUCCESS_WEBHOOK`-verified order returned `alreadyVerified` early. A later refund webhook for that VERIFIED order was skipped, so commission reversal did not run.
- After: `isRefundEvent` is detected before the early return. A VERIFIED order still processes refund events. The emulator API test sends a `REFUND_SUCCESS_WEBHOOK` after the order is VERIFIED and confirms the Firestore commission becomes `reversed` with `refundStatus: reversed` and counters decrease once.
- Refund replay still returns 200 `refunded: true`, without a second decrement.

---

## C. Encryption Implementation and Test Results — Verified Complete (Local/Emulator); Production Key Not Created

Implementation in `server.ts` and `server/affiliateFirestore.ts`:

- Field encryption uses AES-256-GCM with a random 96-bit (12-byte) IV and 128-bit (16-byte) authentication tag.
- Key derivation: SHA-256 of the configured secret string gives the 32-byte AES key.
- Stored format: `gcm:<iv hex>:<authTag hex>:<ciphertext hex>`.
- Decryption validates format, IV length (24 hex chars), tag length (32 hex chars), and GCM authentication tag. Invalid or tampered GCM values return empty string and never plaintext.
- Legacy CBC format `<iv hex>:<ciphertext hex>` is still supported for existing data with a 16-byte IV. Invalid/tampered legacy values now return empty string instead of returning the ciphertext.
- Legacy plaintext values without `:` remain readable (backward compatibility for old stored plaintext; new writes are always GCM).
- Startup calls `initAffiliateEncryptionKey()` before loading affiliate state and before listening. Production fails closed when the key is missing, equals the development fallback key, or is shorter than 16 characters. The dev fallback key is rejected in production.
- Minimum runtime length is 16 characters. For production, use **32 random bytes encoded as 64 hex characters** (or 44-character Base64). Never reuse the local test key.
- No production key is hardcoded. The only fallback constant is the development-only key string, explicitly rejected in production.
- Logs: no code logs payment UPI, bank account, IFSC, or key values. API tests assert responses do not contain plaintext UPI.
- Affiliate API returns masked payout values: UPI shows first 2 + `****` + last 2; bank account shows `XXXX-XXXX-<last4>`. Full decrypted values are returned only by authorized admin payout-review endpoints. Firestore client access to `affiliatePaymentDetails` is now denied for all users; owners/admins use server APIs.

Tests that passed:

- Emulator API lifecycle: payment details saved as `gcm:` ciphertext, owner response masked, admin endpoint decrypted, non-admin endpoint 403, tampered GCM auth tag yields no plaintext, legacy CBC decrypt works and stays masked for owner.
- Production fail-closed unit test: missing key, dev fallback key, and too-short key are rejected.

---

## D. Exact Secret Manager Creation Requirements — Blocked Pending Approval (Not Created)

Current state (read-only audit, metadata only): Secret Manager contains only:
`CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `GEMINI_API_KEY`, `MEDIA_SIGNING_SECRET`.
`AFFILIATE_PAYMENT_ENCRYPTION_KEY` **does not exist**.

Required secret:

| Item | Value / requirement |
|---|---|
| Project | `goppo-kahini` (project number `147448265622`) |
| Secret name | `AFFILIATE_PAYMENT_ENCRYPTION_KEY` |
| Replication | Automatic (same pattern as existing secrets; metadata shows no custom rotation/expiry) |
| Version | `latest` — one active version |
| Payload | One random 32-byte value encoded as 64 lowercase hex characters, or 44-character Base64. No whitespace. Use a CSPRNG. |
| Never do | Print the value, commit it, put it in chat, reuse the local test key, or rotate/delete it after encrypted payment data exists without a re-encryption plan. |

Suggested approved action (generate and pipe without displaying the value):

```bash
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" \
  | gcloud secrets create AFFILIATE_PAYMENT_ENCRYPTION_KEY \
      --project=goppo-kahini \
      --replication-policy=automatic \
      --data-file=-
```

If the secret already exists but has no version:

```bash
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" \
  | gcloud secrets versions add AFFILIATE_PAYMENT_ENCRYPTION_KEY \
      --project=goppo-kahini --data-file=-
```

How the app receives it:

- The GitHub workflow adds `AFFILIATE_PAYMENT_ENCRYPTION_KEY=AFFILIATE_PAYMENT_ENCRYPTION_KEY:latest` to Cloud Run secret environment bindings.
- The workflow's required-secret loop now includes `AFFILIATE_PAYMENT_ENCRYPTION_KEY`. **A `main` deployment will fail before build/deploy if this secret is missing.**
- Optional path: `GOPPO_USE_SECRET_MANAGER=true` reads the same secret through Secret Manager REST. The workflow does not set this variable; the secret environment binding is the default. If the optional path is enabled later, the runtime service account still needs secret-level access.

What changes / why / resource / data impact / rollback:

- **What:** Creates one Secret Manager secret and version; workflow will bind it to Cloud Run on the next approved deployment.
- **Why:** Required for production encryption startup and payout-data encryption at rest.
- **Resource:** Secret Manager secret `projects/goppo-kahini/secrets/AFFILIATE_PAYMENT_ENCRYPTION_KEY`; later Cloud Run revision environment binding.
- **Existing data:** Secret creation itself changes no data. If deployed before any encrypted affiliate data exists, no data depends on it. Later key rotation needs decrypt/re-encrypt.
- **Rollback:** Before any encrypted data exists, secret can be disabled/deleted by an approved action. After encrypted data exists, do not delete or overwrite the key; restore access or re-encrypt with a planned migration.

---

## E. Exact IAM Permission Requirements — Blocked Pending Approval (Not Changed)

Current read-only findings:

- Runtime SA `goppo-kahini-cloudrun-runtime@goppo-kahini.iam.gserviceaccount.com` has project role `roles/datastore.user` only.
- Deployer SA `goppo-kahini-cloudrun-deploy@goppo-kahini.iam.gserviceaccount.com` has project roles `roles/artifactregistry.writer` and `roles/run.developer`.
- Secret-level `getIamPolicy` calls returned HTTP 404 with the current CLI token, so existing per-secret bindings are **unverified** in this audit. Confirm with `gcloud secrets get-iam-policy` before applying changes.
- Existing Cloud Run secret bindings for the 4 existing secrets work in the current revision.

Required least-privilege additions **on the new secret only**:

```bash
gcloud secrets add-iam-policy-binding AFFILIATE_PAYMENT_ENCRYPTION_KEY \
  --project=goppo-kahini \
  --member="serviceAccount:goppo-kahini-cloudrun-runtime@goppo-kahini.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"

gcloud secrets add-iam-policy-binding AFFILIATE_PAYMENT_ENCRYPTION_KEY \
  --project=goppo-kahini \
  --member="serviceAccount:goppo-kahini-cloudrun-deploy@goppo-kahini.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

Why each:

- Runtime SA: Cloud Run must read the secret version at runtime. Secret-level binding avoids broad project access.
- Deployer SA: Workflow deployment checks and binds the secret to Cloud Run. Existing secret deployments work, so do not add project-wide roles unless the actual deploy fails with a clear permission error. If Cloud Run asks for `actAs` permission, verify existing `roles/iam.serviceAccountUser` on the runtime SA before adding anything.

Do **not** grant project-wide `roles/secretmanager.secretAccessor` or `roles/secretmanager.admin` for this task.

Workflow IAM check note: the workflow's "Check Runtime Service Account IAM Roles" step looks for project-level `roles/secretmanager.secretAccessor`. The current runtime SA has only `roles/datastore.user` at project level. The current deploy succeeds because the deployer cannot read project IAM policy and takes the workflow's fallback path. If the deployer later gains project IAM-read permission, that check could fail unless the workflow is changed to accept secret-level access. No workflow/IAM change was made for this.

What changes / why / resource / data impact / rollback:

- **What:** Adds secret-level `roles/secretmanager.secretAccessor` for runtime and deployer SAs on the new secret.
- **Why:** Needed for runtime decryption and deployment binding; least privilege.
- **Resource:** IAM policy of secret `AFFILIATE_PAYMENT_ENCRYPTION_KEY` only.
- **Existing data:** No data touched.
- **Rollback:** Remove only the new secret-level bindings with `gcloud secrets remove-iam-policy-binding`. No existing IAM bindings should be removed.

---

## F. Firestore Rules Before/After Comparison — Review Complete; Deployment Blocked Pending Approval

Live read-only audit (Firebase Rules API; no values modified):

| Database | Live release | Ruleset | Updated | Hash | Affiliate rules? |
|---|---|---|---|---|---|
| `(default)` | `projects/goppo-kahini/releases/cloud.firestore` | `f17e6f39-5870-455e-9a50-0a7d755e0ed1` | 2026-11-14T13:28:08Z | `7dee840e...` | None |
| Named production DB `ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb` | `cloud.firestore/ai-studio-...` | `506ccf3d-5842-4e55-8844-692c870a8702` | 2026-12-11T20:10:50Z | `afa35f37...` | None |

- Live `(default)`: 120 lines; no affiliate rules; no wildcard allow. Unmatched affiliate paths are default-denied.
- Live named production DB: 505 lines; starts with `match /{document=**} { allow read, write: if false; }`; no affiliate rules. Affiliate paths are default-denied.
- Repository rules: 600+ lines (hash before commit `10f531c2...`), includes all current content rules plus new affiliate rules.
- Repo currently targets **both** `(default)` and the named DB through the `firebase.json` `firestore` array. Deploying rules will change both databases, including the older default DB rules beyond affiliate rules. That broader default-DB change needs explicit review/approval. The app uses the named DB; if default DB rules are not approved, deploy only the named database or get separate approval for both.

New repository affiliate access rules:

| Collection | Read | Write |
|---|---|---|
| `affiliateApplications` | Owner by `firebaseUid` (legacy `userId` fallback) or admin | Denied to clients; server/admin only |
| `affiliates` | Owner by `firebaseUid`/`userId` or admin | Denied to clients; server/admin only |
| `affiliateLinks` | `isAffiliateOwner(affiliateId)` or admin | Denied to clients; server/admin only |
| `affiliateClicks` | Admin only | Denied to clients; server only |
| `affiliateAttributions` | Customer `customerId == auth.uid` or admin | Denied to clients; server only |
| `affiliateCommissions` | Customer match, `isAffiliateOwner`, or admin | Denied to clients; server only |
| `affiliateWithdrawals` | `isAffiliateOwner` or admin | Denied to clients; server only |
| `affiliateSettings` | Any signed-in user | Admin only (server writes use Admin SDK) |
| `affiliatePaymentDetails` | **Denied to all clients, including owner and admin** | **Denied to all clients** |

Why payment details rule changed in `025706e`: the earlier feature-branch rule allowed owner direct read of encrypted payment-detail documents. The new rule denies all client reads/writes. Owners use masked server APIs; admins use authorized server payout-review APIs. Admin SDK bypasses client rules, so server workflows still work. Emulator rules tests confirm owner, other-user, unauthenticated, and write attempts are denied.

Security-rules emulator results:

- Unauthenticated reads of affiliate, commission, withdrawal, payment details, settings: denied.
- Signed-in A reads own affiliate/application/link/commission/withdrawal: allowed.
- Signed-in A reads B's same documents: denied for all tested collections.
- Owner-scoped list queries for own commissions/withdrawals/affiliates return only own records.
- Payment details direct read denied for owner and other user; client writes to payment details, affiliate balances, commissions, and withdrawals denied.
- Clicks read denied for non-admin.

**Storage rules side effect:** the current `deploy_security_rules` workflow step runs:

```bash
npx -y firebase-tools@13 deploy --only firestore:rules,storage --project goppo-kahini --non-interactive
```

So using that workflow with `deploy_rules=true` will also deploy `storage.rules` to production. Both `firestore.rules` and `storage.rules` compile in dry-run. This is an extra production change and needs separate explicit approval, or use an approved command limited to Firestore rules / adjust the workflow before running it.

What changes / why / resource / data impact / rollback:

- **What:** Replaces rules releases for both Firestore databases (and, if workflow is used, Storage Rules).
- **Why:** Adds affiliate ownership isolation, server-only financial writes, and denies all client payment-detail access.
- **Resource:** Firestore Rules releases for `(default)` and named DB; Storage bucket rules if workflow path is used.
- **Existing data:** Rules deployment does not modify documents. It changes client access behavior. Existing app areas covered by old rules could be affected by deploying the full current ruleset to the older `(default)` DB.
- **Rollback:** Rules releases are versioned. Restore previous ruleset IDs `f17e6f39-...` / `506ccf3d-...` (or deploy reverted `firestore.rules`) via approved console/API/CLI action. Storage rollback requires its previous ruleset; audit before deploying Storage.

---

## G. Production Deployment Plan — Prepared, Blocked Pending Explicit Approval

Exact sequence after approval (do not start before approval):

1. **Approve and create secret** `AFFILIATE_PAYMENT_ENCRYPTION_KEY`; confirm metadata shows it; never print value.
2. **Approve and add secret-level IAM** for runtime and deployer SAs; verify with `gcloud secrets get-iam-policy` (metadata only, no payload access).
3. **Preflight (read-only):** verify `ENABLE_CLOUD_RUN_DEPLOY` repository variable, required GitHub secrets/vars, `GCP_CLOUD_RUN_RUNTIME_SA` value, current Cloud Run service revision, and rules approval environment reviewer. Confirm secret exists.
4. **Approve merge/push to `main`** (currently branch only; main stays `c4bb8e31`). Pushing feature branch does not trigger production deployment. Merging/pushing `main` triggers `.github/workflows/firebase-deploy.yml`.
   - Expected changed paths trigger backend and frontend jobs.
   - `deploy_backend` runs only when `vars.ENABLE_CLOUD_RUN_DEPLOY == 'true'`.
   - Workflow validates required secrets, builds image tagged with new commit SHA, deploys Cloud Run in place, runs health/payment post-check.
   - `deploy_hosting` deploys built `dist`.
   - `deploy_security_rules` is skipped on push because it requires `workflow_dispatch` with `deploy_rules=true`.
5. **Verify deployment (read-only):**
   - Cloud Run latest revision image equals new `main` commit SHA.
   - Runtime env secret bindings include `AFFILIATE_PAYMENT_ENCRYPTION_KEY`.
   - `/api/health` is healthy with `firestoreConfigured: true`.
   - `/api/payments/status` still shows Cashfree production, sandbox disabled.
   - `/api/affiliate/settings` returns expected defaults (15%, minimum null, clearance null until configured).
   - New revision is running; if encryption key startup fails, rollout must not receive production traffic.
   - Hosting release version and asset changed; no production customer data was seeded.
6. **Separately approve rules deployment.** Preferred least-change order: approve only `firestore:rules` first (both DBs only if approved), or use workflow `deploy_rules=true` only after confirming Storage rules approval too. Workflow requires environment `production-security-rules` approval and secret `FIREBASE_SERVICE_ACCOUNT_GOPPO_KAHINI`.
7. **Post-rules verification (read-only):** read Firestore Rules releases for both DBs; confirm ruleset hash matches deployed repo file; confirm Storage only if approved; run safe auth checks or observe live health; do not write customer data.
8. **Do not** create production test customer records, do not test real charges, do not rotate secrets, do not change Cashfree or billing.

---

## H. Required GitHub Actions Steps — Prepared, Blocked Pending Approval

Current workflow: `.github/workflows/firebase-deploy.yml`

- `push` to `main` auto-runs:
  1. `detect_changes`
  2. `validate_and_test` (secret scan check, Bun install, TypeScript lint, Firebase Rules ESLint, `bun run test:security`, build, upload artifact)
  3. `deploy_backend` when `vars.ENABLE_CLOUD_RUN_DEPLOY == 'true'` and backend changed (build/push image, verify secrets metadata, check runtime IAM, Cloud Run deploy, health check)
  4. `deploy_hosting`
  - `deploy_security_rules` is skipped on push.
- Manual `workflow_dispatch` inputs: `deploy_hosting` (default true), `deploy_backend` (default false), `deploy_rules` (default false).
- Rules job condition: `workflow_dispatch && inputs.deploy_rules == true`; environment `production-security-rules` approval required; uses `FIREBASE_SERVICE_ACCOUNT_GOPPO_KAHINI`; runs `firebase-tools@13 deploy --only firestore:rules,storage`.
- Required repository secrets/vars seen in workflow: `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `FIREBASE_SERVICE_ACCOUNT_GOPPO_KAHINI`, `GCP_CLOUD_RUN_RUNTIME_SA` (vars or secret), `GCP_PROJECT_ID`/`GCP_REGION`/`GCP_SERVICE_NAME`/`GCP_ARTIFACT_REPO` (vars/secrets/defaults), `ENABLE_CLOUD_RUN_DEPLOY=true`.
- Important CI gap: the workflow does **not** run `bun test` and does **not** run the Firestore Emulator tests. Those were run locally in this phase. Adding emulator tests to CI is a separate optional change and was not made.
- Required approvals in GitHub: `production-cloud-run` environment (if protected) for backend deployment; `production-security-rules` environment for rules deployment. Ensure the rules environment has a required reviewer before dispatch.

---

## I. Potential Risks and Rollback Plan — Detailed

| Risk/action | What changes | Why needed | Affected resource | Existing data risk | Safe rollback |
|---|---|---|---|---|---|
| Create new secret | New Secret Manager secret + version | Production encryption/startup | Secret Manager | None before encrypted data | Disable/delete only before data exists; after data exists, do not delete/rotate without re-encrypt plan |
| Secret-level IAM | New bindings on one secret | Runtime/deployer access | Secret IAM policy | None | Remove only new bindings |
| Merge/push `main` | Cloud Run image/env and Hosting dist update | Deploy verified code | Cloud Run service, Hosting site | Existing orders/stories/users should remain; no migration run; new affiliate collections start from existing Firestore state | Revert merge commit on branch/PR and push for auto-redeploy; or shift traffic to previous revision `goppo-kahini-app-00008-wd9` after approval; Hosting rollback to previous version `9f8f55f992fb4472` after approval |
| Deploy Firestore rules | New rules releases on both DBs | Affiliate isolation + payment privacy | Firestore Rules for `(default)` and named DB | No document writes; client access changes; default DB older rules replaced broadly | Redeploy previous rulesets `f17e6f39-...` / `506ccf3d-...` or revert rules and deploy |
| Deploy Storage rules via workflow | Storage rules release | Side effect of existing workflow command | Storage bucket rules | Unknown/not audited this phase; could affect existing media/public access | Do not use combined workflow if Storage not approved; if deployed, restore previous Storage rules release after audit |
| Workflow fails before deploy | No Cloud Run update; job exits | Required secret/IAM check | CI run only | None | Create secret/grant IAM, rerun approved workflow |
| Key unavailable at startup | New revision fails startup; old revision stays serving | Fail-closed design | Cloud Run revision | No encrypted writes possible; old revision still handles traffic | Fix secret/IAM and redeploy; do not weaken fail-closed checks |
| Emulator vs production edition difference | None until deploy | Testing gap | Production named DB | Unknown edge concurrency behavior | Run isolated approved smoke checks if needed; monitor logs; rollback traffic |

Additional risks to note:

- Production named DB uses Firestore Native Enterprise edition with optimistic concurrency; emulator ran Standard edition. Transaction logic is tested, but production-edition behavior is not directly verified.
- Existing 4 secret-level IAM bindings could not be read via REST during this audit (404); verify with `gcloud secrets get-iam-policy` before changing IAM.
- The `(default)` Firestore database is in `nam5` with STANDARD edition; named DB is in `asia-southeast1` with ENTERPRISE edition. `firebase.json` now deploys the same rules to both; the older default DB has different existing rules.
- Named DB has PITR disabled and delete protection disabled (audit observation only; no change proposed).
- No real admin browser/API session with production credentials was used; admin flows were tested with synthetic test auth against local emulator and mocks.
- `bun run build` emits a chunk-size warning; build succeeded.
- No production write/concurrency smoke test was run. The affiliate collections were empty/absent in the prior audit; no new production data was written.

---

## J. All Changed Files and GitHub Commits — Complete

Feature branch only: `origin/fix/affiliate-firestore-production-readiness` at `025706e`.
`main`/`origin/main` remains `c4bb8e31b27062dfc2aa7aae41f3ba1388b254e6`.

Commits on branch:

1. `bec46c2ada44f076350d5befdbd3f1c159d2271a` — `fix: harden affiliate Firestore authority and production safety`
2. `85b56029dd83df9a8424f996ca8abe8069c9e4d6` — `fix: restore refund reversal and add emulator verification`
3. `025706e` — `feat: add Firestore-only rules deployment workflow and review`

Combined diff vs `main` (`8 files changed, 2722 insertions(+), 238 deletions(-)`):

- `.github/workflows/firebase-deploy.yml` — requires/binds `AFFILIATE_PAYMENT_ENCRYPTION_KEY`; rules job described above.
- `firebase.json` — Firestore targets `(default)` and named production DB; both use `firestore.rules`; storage config remains.
- `firestore.rules` — affiliate owner rules, `isAffiliateOwner` using `firebaseUid`, server-only financial writes, payment details denied to all clients.
- `server.ts` — Firestore per-request hydration/fail-closed endpoints, transactions, deterministic application/commission handling, encrypted withdrawal/payment fields, masking, startup key init, refund webhook processing on VERIFIED orders, hardened GCM/CBC validation.
- `server/affiliateFirestore.ts` — Admin Firestore settings, Secret Manager REST support, fail-closed key initialization, transactional helpers, atomic batches, read-before-write fixes, per-affiliate withdrawal lock.
- `tests/affiliate-production-fail-closed.test.ts` — key fail-closed + production endpoint fail-closed tests; new short-key test.
- `tests/affiliate-firestore-emulator.test.ts` — new emulator transaction, concurrency, refund webhook, encryption, API authorization tests.
- `tests/affiliate-rules-emulator.test.ts` — new emulator security-rules tests.

Pre-existing untracked reports and `handover/` were left untouched. This approval package file is new and untracked (not committed).

---

## K. Remaining Blockers — Blocked Pending User Approval

1. **Production Secret:** `AFFILIATE_PAYMENT_ENCRYPTION_KEY` does not exist. Must be created before merging the branch to `main`; deployment workflow will reject missing secret.
2. **Production IAM:** Secret-level `roles/secretmanager.secretAccessor` for runtime and deployer SAs must be approved/applied; existing secret IAM cannot be read with current REST attempt and must be verified with gcloud.
3. **Production merge/deploy:** No approval yet to merge/push `main` or deploy Cloud Run/Hosting. `main` is unchanged.
4. **Production Rules:** No approval yet to deploy Firestore rules. Current workflow would also deploy Storage rules; separate approval or workflow/command change is required.
5. **Production data/testing:** No approval for isolated production writes/cleanup or live admin testing. No production Firestore data was modified.
6. **Production edition gap:** Named DB Enterprise edition cannot be emulated locally; production-edition concurrency/retry behavior remains verified by emulator only.
7. **Real admin/browser check:** Not performed with real credentials. Only local synthetic auth/emulator/mocked tests were used.
8. **CI gap:** Emulator tests are not run by GitHub Actions. Adding them is optional and not done.

**Stop point reached.** Waiting for explicit authorization for any production Secret, IAM, Firestore Rules, Storage, database, merge, Hosting, or Cloud Run action.
