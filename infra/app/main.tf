# The GCP project, the Firebase Hosting site, the Entra app registration and
# the CI identities come from infra/bootstrap.
data "terraform_remote_state" "bootstrap" {
  backend = "s3"

  config = {
    bucket = var.state_bucket
    key    = "bootstrap/terraform.tfstate"
    region = var.aws_region
  }
}

locals {
  name        = "studyplanner"
  bootstrap   = data.terraform_remote_state.bootstrap.outputs
  gcp_project = local.bootstrap.gcp_project_id

  # Browsers may call the API and upload to S3 only from these origins.
  cors_origins = [local.bootstrap.frontend_url, var.local_dev_origin]

  tags = {
    project    = "study-planner"
    managed-by = "terraform"
    stack      = "app"
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = local.tags
  }
}

# In CI the credentials are the CI service account's, obtained through
# Workload Identity Federation (google-github-actions/auth).
provider "google" {
  project               = local.gcp_project
  billing_project       = local.gcp_project
  user_project_override = true

  default_labels = local.tags
}
