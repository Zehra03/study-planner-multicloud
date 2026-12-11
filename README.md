# Study Planner: a multi-cloud serverless web app

Study Planner lets a student keep coursework deadlines and lecture notes in one place.
Students sign in with Microsoft Entra ID, add tasks with due dates, and upload lecture notes (PDF or images).
When a note is uploaded, an event-triggered function reads the file and records its size and page count.

The application is deliberately small. The point of the project is the architecture: two cloud providers, Google
Cloud and AWS, that call each other. Both are managed entirely with Terraform and deployed by GitHub Actions through
OIDC federation, at close to zero cost.

| | |
|---|---|
| Live app | https://study-planner-5317.web.app |
| Demo video | `<VIDEO_LINK>` |
| Course | CSE415 Fundamentals of Cloud Computing, term project |

## Architecture

```mermaid
flowchart LR
  user([Browser])
  entra[Microsoft Entra ID<br/>app registration]
  ga[Google Analytics 4]

  subgraph GCP[Google Cloud]
    hosting[Firebase Hosting<br/>React SPA]
    firestore[(Firestore<br/>europe-west3)]
  end

  subgraph AWS[AWS eu-central-1]
    apigw[API Gateway<br/>HTTP API]
    api[Lambda<br/>studyplanner-api]
    s3[(S3 bucket<br/>private)]
    proc[Lambda<br/>studyplanner-process-note]
    sm[Secrets Manager<br/>GCP service account key]
  end

  user -- loads the SPA --> hosting
  user -- signs in --> entra
  user -- REST + Bearer token --> apigw --> api
  api -- validates the JWT with the tenant keys --> entra
  api -- tasks and notes --> firestore
  api -- reads the GCP key --> sm
  api -- presigned POST / GET --> s3
  user -- uploads the file directly --> s3
  s3 -- ObjectCreated event --> proc
  proc -- reads the GCP key --> sm
  proc -- status, pages, size --> firestore
  user -- gtag events --> ga
```

### Which component runs where, and why

| Component | Cloud and service | Why this choice |
|---|---|---|
| Web interface | Google Cloud: Firebase Hosting | Free global CDN with HTTPS; the SPA is plain static files |
| Authentication | Microsoft Entra ID (app registration with an `access_as_user` scope) | Required by the brief; the same registration is the SPA client and the API audience |
| Database | Google Cloud: Firestore (Native mode), `europe-west3` | Serverless document database with a free quota; tasks and notes are small JSON documents |
| Backend API | AWS: API Gateway (HTTP API) + Lambda (Node.js 22, arm64) | Mature serverless stack that deploys in seconds and scales to zero |
| Object storage | AWS: S3, private bucket | Browsers upload straight to S3 with presigned POSTs; S3 enforces size and type |
| Event-driven function | AWS: Lambda triggered by S3 `ObjectCreated` | Native S3 trigger, no polling. Extracts size, SHA-256 and the PDF page count |
| Secrets | AWS: Secrets Manager | Holds the only application secret (the key of the GCP service account the Lambdas use for Firestore) |
| Analytics | Google Analytics 4 (gtag.js) | Custom events `task_created` and `upload_note`, plus `login` and `task_completed` |
| Infrastructure as code | Terraform, remote state in S3 with native locking | `infra/bootstrap` (applied once by the owner) and `infra/app` (applied by CI) |
| CI/CD | GitHub Actions + OIDC federation to both clouds | No cloud credentials are stored in GitHub |

Both clouds run in Frankfurt: AWS `eu-central-1` and Firestore `europe-west3`. Every API request crosses from AWS
to Google Cloud, so keeping both in one metro area keeps that hop to a few milliseconds.

The Google Cloud project has **no billing account**. It runs on Firebase's no-cost Spark plan, where Hosting and
Firestore stop at their free quotas instead of charging.

### How the two clouds talk to each other

1. The SPA served by Firebase Hosting (GCP) calls the AWS API with an Entra access token.
2. The API Lambda reads and writes tasks and notes in Firestore (GCP) on every request. It signs in as a GCP
   service account: it signs a JWT with the account's key and exchanges it for a one-hour OAuth token
   (`api/src/lib/firestore.js`).
3. The S3-triggered Lambda (AWS) writes the processing result into Firestore (GCP).
4. Terraform creates the GCP service account key and writes it straight into AWS Secrets Manager
   (`infra/app/crosscloud.tf`).
5. GitHub Actions federates its OIDC token into both clouds: an IAM role on AWS, and Workload Identity Federation on
   Google Cloud.

## Request flows

**Sign-in.** MSAL redirects to Entra ID and requests `api://<client-id>/access_as_user`. MSAL v5 returns the
response through the `redirect.html` bridge page. Every API call carries the access token as a Bearer token.

**Tasks.** For every request, `api/src/lib/auth.js` verifies the token:

- the signature against the tenant's JWKS;
- the issuer (`https://login.microsoftonline.com/<tenant>/v2.0`);
- the audience (the client id);
- the expiry;
- the `access_as_user` scope.

The `oid` claim names the user's Firestore subtree, `users/{oid}/tasks` and `users/{oid}/notes`. A user can therefore
only reach their own documents.

**Notes.**

1. `POST /notes` creates the note document with status `uploading`.
2. The API returns a presigned POST, valid for 5 minutes, limited to 10 MB and to the declared content type.
3. The browser uploads directly to the private bucket.
4. S3 emits `ObjectCreated`, which starts `studyplanner-process-note`.
5. The function reads the file, computes its SHA-256, counts the PDF pages, and updates the document to `processed`.
6. The SPA polls until the status changes. Downloads use a presigned GET.

## Repository layout

```
api/                   Lambda code (Node.js 22, bundled with esbuild) and unit tests (vitest)
web/                   React + Vite + MSAL single-page app, firebase.json (Hosting headers and rewrites)
infra/bootstrap/       GCP project, Firebase, Hosting site, CI identities on both clouds, state bucket, budgets, Entra app
infra/app/             Firestore and its rules, service account key, Secrets Manager, S3, Lambdas, API Gateway
.github/workflows/     pr.yml (checks + plan), deploy.yml (apply + deploy), destroy.yml
docs/                  Cost screenshots
```

## Security

- **No secrets in the repository or in GitHub.** GitHub Actions gets short-lived credentials through OIDC: it
  assumes an IAM role on AWS and impersonates a service account through Workload Identity Federation on Google Cloud.
  Only non-secret identifiers are stored, as repository variables.
- **Narrow federation trust.** Both clouds accept only these GitHub token subjects:
  - `repo:Zehra03@120973755/study-planner-multicloud@1492348789:ref:refs/heads/main`
  - `repo:Zehra03@120973755/study-planner-multicloud@1492348789:pull_request`

  This is GitHub's immutable subject format: it contains the numeric owner and repository IDs. If the repository
  were deleted and a new one created under the same name, the new one would not be trusted. The Workload Identity
  provider also rejects tokens from any other repository.
- **One application secret: the GCP service account key.** It lives in AWS Secrets Manager. The Lambdas receive only
  the secret ARN as an environment variable, and IAM lets each function read only that secret.
  The service account itself holds just `roles/datastore.user`, so the key can only read and write Firestore documents.
- **Firestore is closed to browsers.** The security rules (`infra/app/firestore.rules`) deny every client SDK request.
  Only the backend reaches the data, through IAM.
- **Terraform state contains the key.** The state bucket is private, versioned, encrypted, and refuses non-TLS
  requests.
- **The uploads bucket is private.** All public access is blocked, encryption is on, non-TLS requests are refused, and
  CORS allows only the app's origins. Uploads and downloads use 5-minute presigned URLs.
- **Least-privilege CI.**
  - AWS: the CI role can manage only `studyplanner-app-*` roles, so it cannot change its own permissions.
  - GCP: the CI service account has no rights over IAM policies. It may manage keys of the API service account only.
- **Abuse limits.** API Gateway throttles at 20 requests per second (burst 50), and budget alerts are on both clouds.

## Infrastructure as code

Every cloud resource is created by Terraform, including the Google Cloud project itself. There are two stacks, and
both keep their state in S3:

| Stack | Applied by | State key | Contents |
|---|---|---|---|
| `infra/bootstrap` | the owner, locally, once | `bootstrap/terraform.tfstate` | **GCP:** project, APIs, Firebase, Hosting site, Workload Identity pool and provider, CI and API service accounts and their roles, budget. **AWS:** state bucket, GitHub OIDC provider, CI role, budget. **Entra:** app registration with admin consent |
| `infra/app` | GitHub Actions | `app/terraform.tfstate` | **GCP:** Firestore database and security rules, service account key. **AWS:** Secrets Manager secret, S3 bucket, both Lambdas with roles and log groups, HTTP API, S3 trigger |

**Why two stacks.**

- The CI identities and the state bucket have to exist before CI can run.
- The Entra app registration and the GCP IAM bindings need administrator rights that the CI identities deliberately
  do not have.
- The Hosting site lives in `bootstrap` because the app registration needs its URL as a redirect URI.

## CI/CD

| Event | Workflow | What happens |
|---|---|---|
| Pull request to `main` | `pr.yml` | API tests and build, web build, `terraform fmt -check`, `terraform validate`, gitleaks secret scan; then `terraform plan` through OIDC, posted as a PR comment |
| Push or merge to `main` | `deploy.yml` | Tests, `terraform apply`, web build with the Terraform outputs, Firebase Hosting deploy with the federated identity (no Firebase token), smoke tests |
| Manual | `destroy.yml` | `terraform destroy` of `infra/app` after the demo |

## Deploy it yourself

**Prerequisites:** Terraform 1.10 or newer, Google Cloud CLI, AWS CLI v2, Azure CLI (for Entra ID only), Node.js 22,
`gh`.

1. **Sign in.**
   - Google Cloud: `gcloud auth login`. Terraform uses the token from `gcloud auth print-access-token`
     (`GOOGLE_OAUTH_ACCESS_TOKEN`).
   - AWS: `aws login`, as an administrator of the account.
   - Entra ID: `az login --tenant <tenant-id> --allow-no-subscriptions`, as an administrator of the tenant.
     No Azure subscription is needed.
2. **Bootstrap**, from `infra/bootstrap`:
   1. Copy `terraform.tfvars.example` to `terraform.tfvars` and fill it in. The file is gitignored.
   2. Pick a free project ID and site ID (`gcp_project_id` and `firebase_site_id` in `variables.tf`).
   3. Run `terraform init` and `terraform apply` with local state.
   4. Move the state to S3: add `backend.tf` as committed in this repository, then run
      `terraform init -migrate-state -backend-config="bucket=<tfstate_bucket>"`.
3. **Repository variables.** Set these from `terraform output`, for example
   `gh variable set AWS_ROLE_ARN --body "<value>"`:
   - `AWS_REGION`
   - `AWS_ROLE_ARN`
   - `TF_STATE_BUCKET`
   - `GCP_WORKLOAD_IDENTITY_PROVIDER`
   - `GCP_CI_SERVICE_ACCOUNT`
   - `GA_MEASUREMENT_ID`
4. **Deploy.** Push to `main`. `deploy.yml` creates `infra/app` and publishes the SPA.
5. **Local development.**
   1. Copy `web/.env.example` to `web/.env.local` and fill in the outputs.
   2. Run `npm run dev` in `web/`. The deployed API already allows `http://localhost:5173`.

## Created by hand, and why

| Item | Why it is not in Terraform |
|---|---|
| AWS account, Google account with a billing account, Entra tenant | Account-level prerequisites; Terraform runs inside them |
| GA4 property and web data stream | Google Analytics has no Terraform provider for GA4 properties |
| GitHub repository variables | Not cloud resources; set once with `gh variable set` from the bootstrap outputs |
| First `apply` of `infra/bootstrap` from a laptop | Chicken-and-egg: it creates the state bucket and the federated identities that CI needs |

## Cost

| Service | Usage during the project | Estimated monthly cost |
|---|---|---|
| Firebase Hosting, Firestore (Spark plan, no billing account) | < 1 GB stored, < 50,000 reads a day | $0.00, and it cannot be charged |
| Entra ID Free, Workload Identity Federation | 1 app registration, 1 pool | $0.00 |
| Lambda, API Gateway HTTP API, S3, CloudWatch Logs | < 10,000 requests, < 100 MB | ~$0.02 |
| Secrets Manager | 1 secret | $0.40 (prorated daily) |
| **Total** | | **< $1** |

**Budget alerts.**

- **AWS:** USD 5 a month. Email at 80% of actual cost and at 100% of forecast; credits are excluded.
- **Google Cloud:** a budget on the billing account for costs labelled `project=study-planner`. A budget can only
  filter on projects linked to the billing account, and this project is deliberately not linked.

Actual cost: `<COST_SCREENSHOTS>`

## What I would improve

- **Keyless access from Lambda to Firestore.** Federate the Lambda's IAM role into Google Cloud through Workload
  Identity Federation with an AWS provider, and delete the service account key. Today the key is the only long-lived
  secret.
- **CI roles.** Read-only identities for `terraform plan` on pull requests, separate from the deploy identities. Add a
  permissions boundary on the AWS roles that CI creates.
- **Front end hardening.** A Content-Security-Policy header and a custom domain.
- **Features.** A scheduled function that emails upcoming deadlines.

## Contribution

| Member | Contribution |
|---|---|
| Zehra Bozkurt | Everything: architecture, Terraform, Lambda code, front end, CI/CD, documentation and demo |
