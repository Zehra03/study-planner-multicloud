# Sevenly: a principle-centered weekly planner on two clouds

> Plan with purpose. Live with intention.

Sevenly is a weekly planner built on Stephen R. Covey's *7 Habits*. It plans a week from what matters, not from
what is urgent:

1. A personal mission.
2. The roles you play.
3. Goals for each role.
4. Eight weekly priorities.
5. The big rocks, placed on the calendar first.
6. Daily priorities.
7. A daily and a weekly review.
8. Renewal in four dimensions ("sharpen the saw").

Students sign in with Microsoft Entra ID. The interface is Turkish by default and also available in English.

Under the product is the point of the course project: two cloud providers, Google Cloud and AWS, that call each
other. Both are managed entirely with Terraform and deployed by GitHub Actions through OIDC federation, at close to
zero cost.

| | |
|---|---|
| Live app | https://study-planner-5317.web.app |
| Demo video | https://www.youtube.com/watch?v=R-N3pRSwNj8 |
| Course | CSE415 Fundamentals of Cloud Computing, term project |

## The planning flow

Every planning page shows this ribbon under its title. The current step is highlighted, and each step links to the
page where it happens:

```
MISSION → ROLES → GOALS → PRIORITIES → CALENDAR → DAILY → REVIEW → RENEWAL
```

| Module | Route | What it does |
|---|---|---|
| Dashboard | `/` | Today's date and the mission line, today's three priorities and timeline, deadlines and appointments of the next seven days, a "window on the week" (planned and done hours per day), weekly priorities, goals by role, time in Quadrant II, renewal balance, quick actions. A first-run welcome lets a new user pick roles from suggestions; nothing is created without a choice. |
| Personal Mission | `/mission` | Mission, vision, what matters most, values (up to 12) and principles. Everything saves while you type. Long-term goals by role. |
| Roles & Goals | `/roles` | Up to seven roles, as on the paper worksheet. Each role has long-term goals, this week's goals (with a warning above two), its activities this week and its progress. Roles can be reordered. Deleting a role asks first and deletes its goals. |
| Weekly Planner | `/planner?week=` | See below. |
| Time Matrix | `/matrix` | Covey's four quadrants, with Quadrant II as the focus. Tasks move between quadrants by drag and drop or from a menu. A tray holds tasks from the earlier version that have no quadrant yet. A time audit shows how the week's planned hours split across the quadrants, with one non-judgemental sentence of reflection. |
| Sharpen the Saw | `/renewal?week=` | The four dimensions (physical, mental, spiritual, social and emotional). Each has a weekly intention and its renewal activities, which also appear on the calendar. A balance view, without streaks or badges. |
| Daily Review | `/daily?date=` | Night-toned. What was done and what was not. Each open item can move to tomorrow, move to another day, or be let go. Weekly goals are never changed from here. Tomorrow's one to three priorities. Three questions, plus "Did I make time for what matters?" |
| Weekly Review | `/weekly-review?week=` | A summary of the week: goals, priorities, big rocks, hours, the quadrant split and the renewal balance. Seven questions. Unfinished goals and priorities are carried into next week only when chosen and confirmed. |
| Study Materials | `/materials` | Upload with a drop zone (or the keyboard) and real upload progress. States: uploading → uploaded → processing → processed or failed. A course filter, page counts and downloads. |
| Settings | `/settings` | Profile from Entra ID, language, analytics consent (when off, gtag.js is not even loaded), data export as JSON, sign-out, and "Where does this app run?" |

**The Weekly Planner** follows both pages of the paper worksheet:

- **The planning ritual.** Six steps: review roles, set goals, choose priorities, place the big rocks, arrange the
  rest, review. Each step links to its section.
- **Roles and this week's goals,** at most eight weekly priorities, and the big rocks tray.
- **A Monday-to-Sunday calendar:**
  - three daily priorities on each day;
  - a morning band, a ruled 08:00–20:00 grid in half hours, and an evening band in the night tone;
  - overlapping activities sit side by side; today is marked and a "now" line moves through it;
  - each day shows its free time, with a gentle warning above nine planned hours.
- **Interactions:**
  - click an empty slot to create an activity;
  - drag an activity to move it (its duration is kept), or drag a big rock from the tray onto a day;
  - every drag has a keyboard alternative in the activity dialog.
  - When you add anything else while big rocks are still waiting in the tray, a "big rocks first" note appears. It
    does not block you.
- **Sharpen the saw:** four boxes at the bottom.
- **On phones** the calendar becomes a day view with day chips.

## Architecture

```mermaid
flowchart LR
  user([Browser])
  entra[Microsoft Entra ID<br/>app registration]
  ga[Google Analytics 4]

  subgraph GCP[Google Cloud]
    hosting[Firebase Hosting<br/>Sevenly SPA, React + TypeScript]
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
  api -- planning data, profile, notes --> firestore
  api -- reads the GCP key --> sm
  api -- presigned POST / GET --> s3
  user -- uploads the file directly --> s3
  s3 -- ObjectCreated event --> proc
  proc -- reads the GCP key --> sm
  proc -- status, pages, size --> firestore
  user -- gtag events, no content --> ga
```

### Which component runs where, and why

| Component | Cloud and service | Why this choice |
|---|---|---|
| Web interface | Google Cloud: Firebase Hosting | Free global CDN with HTTPS; the SPA is plain static files. Fonts are self-hosted, so the page makes no third-party font requests |
| Authentication | Microsoft Entra ID (app registration with an `access_as_user` scope) | Required by the brief; the same registration is the SPA client and the API audience |
| Database | Google Cloud: Firestore (Native mode), `europe-west3` | Serverless document database with a free quota; every user's planning data is a small set of documents under `users/{oid}` |
| Backend API | AWS: API Gateway (HTTP API) + Lambda (Node.js 22, arm64) | Mature serverless stack that deploys in seconds and scales to zero |
| Object storage | AWS: S3, private bucket | Browsers upload straight to S3 with presigned POSTs; S3 enforces size and type |
| Event-driven function | AWS: Lambda triggered by S3 `ObjectCreated` | Native S3 trigger, no polling. Marks the material as processing, then records its size, SHA-256 and PDF page count |
| Secrets | AWS: Secrets Manager | Holds the only application secret (the key of the GCP service account the Lambdas use for Firestore) |
| Analytics | Google Analytics 4 (gtag.js) | Nine custom events without any content; see below |
| Infrastructure as code | Terraform, remote state in S3 with native locking | `infra/bootstrap` (applied once by the owner) and `infra/app` (applied by CI) |
| CI/CD | GitHub Actions + OIDC federation to both clouds | No cloud credentials are stored in GitHub |

Both clouds run in Frankfurt: AWS `eu-central-1` and Firestore `europe-west3`. Every API request crosses from AWS
to Google Cloud, so keeping both in one metro area keeps that hop to a few milliseconds.

The Google Cloud project has **no billing account**. It runs on Firebase's no-cost Spark plan, where Hosting and
Firestore stop at their free quotas instead of charging.

### How the two clouds talk to each other

1. The SPA served by Firebase Hosting (GCP) calls the AWS API with an Entra access token.
2. The API Lambda reads and writes the planning data in Firestore (GCP) on every request. It signs in as a GCP
   service account: it signs a JWT with the account's key and exchanges it for a one-hour OAuth token
   (`api/src/lib/firestore.js`).
3. The S3-triggered Lambda (AWS) writes the processing status and result into Firestore (GCP).
4. Terraform creates the GCP service account key and writes it straight into AWS Secrets Manager
   (`infra/app/crosscloud.tf`).
5. GitHub Actions federates its OIDC token into both clouds: an IAM role on AWS, and Workload Identity Federation on
   Google Cloud.

## Data model

Everything lives in Firestore under `users/{oid}`, where `oid` is the user's Entra object id taken from the validated
token. Weeks are named by their Monday. The server always derives `weekStart` from a date.

| Collection | Fields | Notes |
|---|---|---|
| `users/{oid}` (document) | `mission`, `vision`, `mattersMost`, `values[{name, note}]`, `principles[]`, `locale`, `onboardingDone` | Personal mission and settings |
| `roles` | `name`, `description`, `order` | At most 7 |
| `goals` | `roleId`, `title`, `horizon` (`long` or `week`), `weekStart`, `parentId`, `done`, `doneAt` | A weekly goal can serve a long-term goal |
| `priorities` | `weekStart`, `title`, `roleId`, `goalId`, `done`, `order`, `carriedFrom`, `carriedTo` | At most 8 a week |
| `daily` | `date`, `weekStart`, `title`, `roleId`, `goalId`, `priorityId`, `done`, `order` | At most 3 a day |
| `activities` | `title`, `category` (`bigRock`, `study`, `personal`, `appointment`, `renewal`), `date`, `start`, `end`, `durationMin`, `roleId`, `goalId`, `taskId`, `course`, `dimension`, `quadrant`, `done` | No date: the activity waits in the big rocks tray. Renewal activities carry a dimension |
| `tasks` | `title`, `course`, `dueDate`, `quadrant`, `roleId`, `goalId`, `notes`, `done` | Tasks from the earlier version still load and show as "not sorted" |
| `weeks/{monday}` | `ritual{6 steps}`, `saw{4 dimensions}`, `review{answers{7}, completed, completedAt}`, `plannedAt` | The weekly plan and the weekly review |
| `days/{date}` | `review{wentWell, improve, learned, mattered}`, `completed`, `completedAt` | The daily review |
| `notes` | `fileName`, `course`, `contentType`, `sizeBytes`, `status`, `pageCount`, `sha256` | Study materials |

Every query filters on a single field with equality (`weekStart`, `date` or `roleId`). Firestore's automatic indexes
are therefore enough, and no composite index is needed.

## API

All routes need an Entra access token, except `GET /health`. Bodies are JSON.

| Method and path | Purpose |
|---|---|
| `GET /health` | Liveness, public |
| `GET /me` | The validated user (`userId`, `name`, `username`) |
| `GET`, `PATCH /profile` | Mission, values, principles, language, onboarding |
| `GET /{resource}[?week=YYYY-MM-DD]`, `POST /{resource}` | List (optionally one week) or create, for `roles`, `goals`, `priorities`, `daily`, `activities`, `tasks` |
| `PATCH`, `DELETE /{resource}/{id}` | Partial update (the server keeps `doneAt` in step with `done`), delete. Deleting a role deletes its goals |
| `GET /weeks/{monday}` | The whole week in one round trip: week document, priorities, daily priorities, activities, day reviews |
| `PATCH /weeks/{monday}` | Ritual steps, saw intentions, review answers. Nested maps are merged; the first save plans the week |
| `POST /weeks/{monday}/carry` | Copies the chosen unfinished goals and priorities into the next week and marks the originals |
| `PATCH /days/{date}` | The daily review |
| `GET /export` | All of the user's data as one JSON document |
| `GET`, `POST /notes`, `GET /notes/{id}/download`, `DELETE /notes/{id}` | Study materials with presigned S3 URLs |

**Validation.** `api/src/lib/validate.js` is a small schema validator without dependencies. It rejects unknown
fields and checks types, lengths, enums, dates, times and Mondays. The limits (7 roles, 8 priorities a week,
3 daily priorities) return `409`.

## Analytics (GA4)

Events carry no titles, names, e-mail addresses or file names, only the coarse parameters below. Users can turn
analytics off in Settings; gtag.js is then not loaded at all.

| Event | Parameters | Sent when |
|---|---|---|
| `login` | `method` | Sign-in succeeds |
| `task_created` | `quadrant`, `has_due_date` | A task is added |
| `task_completed` | `quadrant` | A task is checked off |
| `study_session_created` | `duration_min` | A study activity is added to the calendar |
| `weekly_plan_created` | – | The first thing is saved into a week |
| `goal_created` | `horizon` | A goal is added |
| `material_uploaded` | `file_type`, `size_kb` | S3 accepts an upload |
| `daily_review_completed` | `mattered` | A day is closed in the daily review |
| `weekly_review_completed` | – | A week is completed in the weekly review |

## Request flows

**Sign-in.** MSAL redirects to Entra ID and requests `api://<client-id>/access_as_user`. MSAL v5 returns the
response through the `redirect.html` bridge page. Every API call carries the access token as a Bearer token.

**Planning data.** For every request, `api/src/lib/auth.js` verifies the token:

- the signature against the tenant's JWKS;
- the issuer (`https://login.microsoftonline.com/<tenant>/v2.0`);
- the audience (the client id);
- the expiry;
- the `access_as_user` scope.

The `oid` claim names the user's Firestore subtree (`users/{oid}/...`), so a user can only reach their own
documents. In the web app, TanStack Query updates the screen at once when something is checked off or moved, and
rolls the change back if the API refuses it.

**Study materials.**

1. `POST /notes` creates the material document with status `uploading`.
2. The API returns a presigned POST, valid for 5 minutes, limited to 10 MB and to the declared content type.
3. The browser uploads directly to the private bucket and shows the real progress.
4. S3 emits `ObjectCreated`, which starts `studyplanner-process-note`.
5. The function marks the document `processing`.
6. It then reads the file, computes its SHA-256, counts the PDF pages, and marks the document `processed`.
7. The SPA polls while a material is pending. Downloads use a presigned GET.

## Repository layout

```
api/                   Lambda code (Node.js 22, bundled with esbuild), schema validation, unit tests (vitest)
web/                   Sevenly: React 19 + TypeScript + Vite + MSAL + TanStack Query; ESLint, vitest; firebase.json
  src/design/          Design tokens ("Academic Atelier"), base and component styles
  src/i18n/            Turkish (default, source of truth) and English dictionaries
  src/features/        One folder per module; the planner holds the calendar layout and drag and drop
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
| Pull request to `main` | `pr.yml` | API tests and build; web lint (ESLint with the React Compiler rules), type check, tests and build; `terraform fmt -check`, `terraform validate`, gitleaks secret scan; then `terraform plan` through OIDC, posted as a PR comment |
| Push or merge to `main` | `deploy.yml` | Tests, `terraform apply`, web checks and build with the Terraform outputs, Firebase Hosting deploy with the federated identity (no Firebase token), smoke tests (`/health`, 401 without a token on `/tasks`, `/profile` and `/weeks/{monday}`, the CORS preflight) |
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
   3. `npm run lint`, `npm run typecheck` and `npm test` run the same checks as CI. `api/.env.example` lists
      the variables the Lambda reads.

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

Actual cost: <img width="1833" height="980" alt="image" src="https://github.com/user-attachments/assets/689aadea-cd45-4598-81d1-81845058f397" />
<img width="1833" height="980" alt="Screenshot From 2026-12-13 23-32-27" src="https://github.com/user-attachments/assets/4e373030-d1a8-4a62-967f-4de2482f00d1" />
<img width="1833" height="980" alt="image" src="https://github.com/user-attachments/assets/3b058c85-7d8c-41eb-8415-620d43e79501" />



## What I would improve

- **Keyless access from Lambda to Firestore.** Federate the Lambda's IAM role into Google Cloud through Workload
  Identity Federation with an AWS provider, and delete the service account key. Today the key is the only long-lived
  secret.
- **CI roles.** Read-only identities for `terraform plan` on pull requests, separate from the deploy identities. Add a
  permissions boundary on the AWS roles that CI creates.
- **Front end hardening.** A Content-Security-Policy header and a custom domain.
- **Features.** Recurring activities, a calendar export (iCal), and a scheduled function that emails upcoming
  deadlines and the Sunday planning reminder.

## Contribution

| Member | Contribution |
|---|---|
| Zehra Bozkurt | Everything: architecture, Terraform, Lambda code, front end, CI/CD, documentation and demo |
