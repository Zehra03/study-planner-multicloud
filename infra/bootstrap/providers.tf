locals {
  name = "studyplanner"

  tags = {
    project    = "study-planner"
    managed-by = "terraform"
    stack      = "bootstrap"
  }

  # GitHub OIDC subjects that may use the CI identities on both clouds:
  # pushes and manual runs on main, and pull requests.
  github_subjects = [
    "repo:${var.github_repository}:ref:refs/heads/main",
    "repo:${var.github_repository}:pull_request",
  ]
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = local.tags
  }
}

# Creates the Google Cloud project and turns on its APIs.
provider "google" {
  alias = "setup"

  default_labels = local.tags
}

# Everything inside the project: identities, federation, IAM.
provider "google" {
  project = var.gcp_project_id

  default_labels = local.tags
}

# Firebase and Billing Budget APIs reject end-user credentials without a quota
# project, so these requests name the project as their own quota project.
provider "google-beta" {
  project               = var.gcp_project_id
  billing_project       = var.gcp_project_id
  user_project_override = true

  default_labels = local.tags
}

# Microsoft Entra ID: the tenant comes from `az login --tenant <id> --allow-no-subscriptions`.
provider "azuread" {}
