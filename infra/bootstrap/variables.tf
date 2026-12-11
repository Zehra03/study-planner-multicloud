variable "github_repository" {
  description = "GitHub repository (owner/name) that is allowed to use the CI identities through OIDC."
  type        = string
  default     = "Zehra03/study-planner-multicloud"
}

variable "github_subject_prefix" {
  description = <<-EOT
    Start of the "sub" claim in this repository's GitHub OIDC tokens. The repository uses GitHub's
    immutable subject format, repo:OWNER@OWNER_ID/REPO@REPO_ID, which keeps the trust valid only for
    this exact repository even if a repository with the same name is created later.
    Check it with: gh api repos/OWNER/REPO/actions/oidc/customization/sub
  EOT
  type        = string
  default     = "repo:Zehra03@120973755/study-planner-multicloud@1492348789"
}

variable "aws_region" {
  description = "AWS region for the state bucket and the application."
  type        = string
  default     = "eu-central-1"
}

variable "gcp_project_id" {
  description = "ID of the Google Cloud project that Terraform creates (globally unique)."
  type        = string
  default     = "study-planner-mc-5317"
}

variable "firebase_site_id" {
  description = "Firebase Hosting site; the web app is served at https://<site>.web.app (globally unique)."
  type        = string
  default     = "study-planner-5317"
}

variable "budget_amount" {
  description = "Monthly AWS budget in USD."
  type        = number
  default     = 5
}

variable "budget_email" {
  description = "Address that receives the AWS budget alerts. Set it in terraform.tfvars (gitignored); never commit it."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_email))
    error_message = "Set budget_email in infra/bootstrap/terraform.tfvars (see terraform.tfvars.example)."
  }
}

variable "gcp_billing_account" {
  description = <<-EOT
    Billing account that holds the Google Cloud budget alert, as XXXXXX-XXXXXX-XXXXXX.
    The project itself is never linked to it, so nothing in Google Cloud can be charged.
    Set it in terraform.tfvars (gitignored); leave it empty to skip the GCP budget.
  EOT
  type        = string
  default     = ""
}

variable "gcp_budget_amount" {
  description = "Monthly Google Cloud budget, in the billing account's currency."
  type        = number
  default     = 5
}
