# Goppo Kahini — Production Deployment, IAM, External Admin & Backup Guide

> This document is **preparation only**. No Cloud Run service, DNS record, database migration, Firebase Rules deployment, or GitHub push is performed without explicit approval.

---

## 1. Central Firebase Architecture (Single Source of Truth)

| Setting | Value |
| :--- | :--- |
| Firebase Project ID | `goppo-kahini` |
| Firestore Database ID | `ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb` |
| Storage Bucket | `goppo-kahini.firebasestorage.app` |
| Auth Domain | `goppo-kahini.firebaseapp.com` |
| Primary Website | `https://goppokahini.in` |

All clients (Main Website, In-App `/admin`, and any future External Admin Panel) **MUST** point to the exact same `projectId`, `firestoreDatabaseId` (named DB — never `(default)`), and `storageBucket`. Never create a duplicate database.

---

## 2. Cloud Run Region (Confirmed)

- **Firestore Database Location (Verified in GCP Console):** **`asia-southeast1` (Singapore)**
- **Confirmed Cloud Run Region:** **`asia-southeast1` (Singapore)**
  - Co-located with Firestore (`ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb`) for lowest DB read/write latency on every order price check, episode authorization refresh, and webhook/verify lookup, with zero cross-region egress.
  - Matches the Storage Bucket & AI Studio preview region (`asia-southeast1`).
- **Target Cloud Run Service Name:** **`goppo-kahini-app`** *(verify existing configuration in GCP Console before enabling deploys; workflow refuses to create a duplicate service automatically unless `ALLOW_INITIAL_CLOUD_RUN_CREATE=true` is explicitly set).*

---

## 3. Cloud Run Service Account IAM Permissions (CRITICAL for Permanent Orders)

Without Firestore IAM permissions on the **Cloud Run runtime service account**, `syncOrderToFirestoreRest()` and `syncEntitlementToFirestoreRest()` fail with `HTTP 403 PERMISSION_DENIED` (warnings are logged as `[PERSISTENCE_WARNING]`).

Grant the following least-privilege roles to the Cloud Run runtime service account (e.g. `goppo-run-sa@goppo-kahini.iam.gserviceaccount.com`):

- `roles/datastore.user` — permanent writes to `orders/{orderId}` and `users/{uid}/entitlements/{storyId}`
- `roles/secretmanager.secretAccessor` — read Cashfree secrets & `MEDIA_SIGNING_SECRET` injected from Secret Manager
- `roles/storage.objectAdmin` *(optional)* — only if backend mirrors uploaded media to Cloud Storage

---

## 4. Required Secrets (Names Only — Never Commit Values)

### A. Cloud Run Runtime Secrets (Google Secret Manager / Cloud Run env)
- `CASHFREE_APP_ID`
- `CASHFREE_SECRET_KEY`
- `CASHFREE_WEBHOOK_SECRET` *(if separate from secret key)*
- `CASHFREE_ENV=PRODUCTION`
- `CASHFREE_API_URL=https://api.cashfree.com/pg`
- `APP_URL=https://goppokahini.in`
- `ALLOW_SANDBOX_PAYMENT=false`
- `OWNER_ADMIN_EMAILS=joydas.21071997@gmail.com`
- `ADMIN_ALLOWED_ORIGINS` *(optional, comma-separated HTTPS origins if External Admin Panel lives on another domain)*
- `MEDIA_SIGNING_SECRET` *(32+ random chars)*
- `FIREBASE_PROJECT_ID=goppo-kahini`
- `FIREBASE_DATABASE_ID=ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb`

### B. GitHub Actions Repository Secrets & Variables
| Name | Type | Purpose |
| :--- | :--- | :--- |
| `GCP_PROJECT_ID` | Variable (or Secret) | `goppo-kahini` |
| `GCP_REGION` | Variable (or Secret) | `asia-southeast1` |
| `GCP_SERVICE_NAME` | Variable (or Secret) | `goppo-kahini-app` *(after verifying existing service)* |
| `GCP_ARTIFACT_REPO` | Variable *(optional)* | Defaults to `goppo-kahini` |
| `GCP_CLOUD_RUN_RUNTIME_SA` | Variable (or Secret) | Runtime SA email with `roles/datastore.user` & `roles/secretmanager.secretAccessor` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Secret | Workload Identity Federation provider resource name (no long-lived JSON key!) |
| `GCP_SERVICE_ACCOUNT` | Secret | Deployer service account email with Cloud Run & Artifact Registry deploy roles |
| `FIREBASE_SERVICE_ACCOUNT_GOPPO_KAHINI` | Secret | Existing secret used by Hosting & manual Rules deploy |
| `ADMIN_ALLOWED_ORIGINS` | Variable *(optional)* | Comma-separated HTTPS origins for a separate External Admin Panel |
| `ENABLE_CLOUD_RUN_DEPLOY` | Repository Variable | Keep unset/`false` until verified; set to `true` **only after** Cloud Run service, Artifact Registry repo, Secret Manager secrets, IAM, and WIF are verified |
| `ALLOW_INITIAL_CLOUD_RUN_CREATE` | Repository Variable *(optional)* | Defaults to `false` so workflow never creates a duplicate service automatically |

> **Migration note:** If `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_WEBHOOK_SECRET`, or `MEDIA_SIGNING_SECRET` already exist as *plain env vars* on the existing Cloud Run service, remove them (`--remove-env-vars`) once before binding them via Secret Manager (`--update-secrets`).

---

## 5. Safely Adding a Separate Web-Based External Admin Panel

Do **not** create a second database. Use one of these two safe approaches against the existing `goppo-kahini` backend:

1. **Recommended — Standalone Admin Web App (Separate Repo or Hosting Site) on Same Firebase Project:**
   - Initialize Firebase with the exact same `projectId`, `firestoreDatabaseId`, `storageBucket`, and `authDomain`.
   - Authenticate via Google Sign-In (`email_verified == true`) and verify `/admins/{uid}` (or owner email + UID).
   - Read/write stories, episodes, categories, pricing, and media directly to the same Firestore collections and Storage paths (`stories/premium/...` for paid, `stories/free/...` for free/artwork).
   - Because `src/App.tsx` now listens to Firestore `onSnapshot` on `stories` and `categories`, **every update syncs automatically to the live website without touching AI Studio**.
   - Add the External Admin origin to Cloud Run `ADMIN_ALLOWED_ORIGINS` (HTTPS, no trailing slash) if it calls `/api/admin/*` routes.
2. **Zero-Extra-Code Alternative — Separate Firebase Hosting Site or Future Subdomain (`admin.goppokahini.in`):**
   - Only configure DNS/subdomain after explicit approval. Current `/admin` route remains unchanged.

---

## 6. Firebase Hosting → Cloud Run Rewrite Activation

Active `firebase.json` is kept untouched until the verified Cloud Run service (`goppo-kahini-app`) is deployed. Once deployed:
1. Use `firebase.hosting.cloudrun.template.json` (already pre-configured with `serviceId: "goppo-kahini-app"`, `region: "asia-southeast1"`, and all existing SEO/cache headers).
2. Merge the `/api/**` rewrite rule into `firebase.json` **above** the `** → /index.html` rule.
3. Verify:
   - `GET https://goppokahini.in/api/health` → `HTTP 200 (application/json)`
   - `GET https://goppokahini.in/api/payments/status` → `HTTP 200 (application/json)`
4. Configure Cashfree Dashboard → Developers → Webhooks → `https://goppokahini.in/api/cashfree/webhook` (`PAYMENT_SUCCESS_WEBHOOK`, `PAYMENT_FAILED_WEBHOOK`, `PAYMENT_USER_DROPPED_WEBHOOK`) and whitelist `https://goppokahini.in`.

---

## 7. Backup, Recovery & Rollback Strategy

- **Firestore:** Enable scheduled exports (daily to a dedicated GCS bucket) + Point-in-Time Recovery (PITR) in Google Cloud Console for database `ai-studio-goppokahini-8fc50751-41fa-4471-951d-a2defd71fdfb`.
- **Cloud Storage:** Enable Object Versioning on `goppo-kahini.firebasestorage.app` and a retention lifecycle rule so replaced/deleted media can be restored.
- **Accidental Delete Protection:** Prefer unpublishing (`publicationStatus: "draft"`) over hard deleting stories/episodes; keep Admin JSON export snapshots before bulk edits.
- **Deployment Rollback:**
  - *Cloud Run:* shift 100% traffic back to the previous healthy revision (`gcloud run services update-traffic goppo-kahini-app --region=asia-southeast1 --to-revisions=<PREV_REV>=100`).
  - *Firebase Hosting:* roll back in Firebase Console → Hosting → Release History → Rollback.
  - *GitHub:* revert the commit on `main` (never force-push).
