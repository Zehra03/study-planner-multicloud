# ---------------------------------------------------------------------------
# Google Cloud project with Firebase. It has no billing account, so it stays
# on the no-cost Spark plan: Firestore and Hosting run inside their free
# quotas and nothing can be charged.
# ---------------------------------------------------------------------------

resource "google_project" "main" {
  provider = google.setup

  project_id      = var.gcp_project_id
  name            = "Study Planner"
  deletion_policy = "DELETE"
}

locals {
  gcp_services = concat(
    [
      "cloudresourcemanager.googleapis.com",
      "serviceusage.googleapis.com",
      "iam.googleapis.com",
      "iamcredentials.googleapis.com",
      "sts.googleapis.com",
      "firebase.googleapis.com",
      "firebasehosting.googleapis.com",
      "firebaserules.googleapis.com",
      "firestore.googleapis.com",
    ],
    var.gcp_billing_account == "" ? [] : ["billingbudgets.googleapis.com"],
  )
}

resource "google_project_service" "main" {
  provider = google.setup
  for_each = toset(local.gcp_services)

  project            = google_project.main.project_id
  service            = each.value
  disable_on_destroy = false
}

resource "google_firebase_project" "main" {
  provider = google-beta
  project  = google_project.main.project_id

  depends_on = [google_project_service.main]
}

# The site lives here (not in infra/app) because the Entra app registration
# needs its URL for the SPA redirect URIs.
resource "google_firebase_hosting_site" "web" {
  provider = google-beta
  project  = google_firebase_project.main.project
  site_id  = var.firebase_site_id
}

# ---------------------------------------------------------------------------
# GitHub Actions -> Google Cloud through Workload Identity Federation: GitHub's
# OIDC token is exchanged for a short-lived token of the CI service account.
# No service account key exists for CI.
# ---------------------------------------------------------------------------

resource "google_iam_workload_identity_pool" "github" {
  project                   = google_project.main.project_id
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"

  depends_on = [google_project_service.main]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = google_project.main.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"
  display_name                       = "GitHub Actions OIDC"

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
  }
  attribute_condition = "assertion.repository == \"${var.github_repository}\""

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "ci" {
  project      = google_project.main.project_id
  account_id   = "${local.name}-ci"
  display_name = "GitHub Actions: Terraform (infra/app) and Firebase deploy"

  depends_on = [google_project_service.main]
}

# Same trust as the AWS role: the main branch and pull requests of this repository.
resource "google_service_account_iam_member" "ci_workload_identity" {
  for_each = toset(local.github_subjects)

  service_account_id = google_service_account.ci.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principal://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/subject/${each.value}"
}

# What infra/app and the web deploy need, and nothing on IAM policies.
resource "google_project_iam_member" "ci" {
  for_each = toset([
    "roles/datastore.owner",                   # create and delete the Firestore database
    "roles/firebaserules.admin",               # Firestore security rules
    "roles/firebasehosting.admin",             # deploy the web app
    "roles/serviceusage.serviceUsageConsumer", # call the project's APIs
  ])

  project = google_project.main.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.ci.email}"
}

# ---------------------------------------------------------------------------
# Identity of the AWS Lambdas in Google Cloud: read and write Firestore
# documents only. infra/app creates its key and stores it in AWS Secrets
# Manager, so CI may manage keys of this one account and nothing else.
# ---------------------------------------------------------------------------

resource "google_service_account" "api" {
  project      = google_project.main.project_id
  account_id   = "${local.name}-api"
  display_name = "Study Planner API (AWS Lambda)"

  depends_on = [google_project_service.main]
}

resource "google_project_iam_member" "api_firestore" {
  project = google_project.main.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.api.email}"
}

resource "google_service_account_iam_member" "ci_manages_api_keys" {
  service_account_id = google_service_account.api.name
  role               = "roles/iam.serviceAccountKeyAdmin"
  member             = "serviceAccount:${google_service_account.ci.email}"
}

# ---------------------------------------------------------------------------
# Budget alert. Budgets belong to a billing account. The project is not linked
# to one (so it cannot be charged), and a budget can only filter on projects
# that are linked; this one therefore counts the costs of resources labelled
# project=study-planner. The billing account's admins get the emails.
# ---------------------------------------------------------------------------

resource "google_billing_budget" "monthly" {
  provider = google-beta
  count    = var.gcp_billing_account == "" ? 0 : 1

  billing_account = var.gcp_billing_account
  display_name    = "${local.name}-monthly"

  budget_filter {
    labels          = { project = local.tags.project }
    calendar_period = "MONTH"
  }

  amount {
    specified_amount {
      units = tostring(var.gcp_budget_amount)
    }
  }

  threshold_rules {
    threshold_percent = 0.5
  }
  threshold_rules {
    threshold_percent = 0.9
  }
  threshold_rules {
    threshold_percent = 1.0
  }
  threshold_rules {
    threshold_percent = 1.0
    spend_basis       = "FORECASTED_SPEND"
  }

  depends_on = [google_project_service.main]
}
