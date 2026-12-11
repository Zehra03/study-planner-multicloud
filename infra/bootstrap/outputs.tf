# Everything here is an identifier, not a secret. infra/app reads these
# outputs through terraform_remote_state, and the GitHub repository variables
# are set from them (see README, "Deploy").

output "tfstate_bucket" {
  value = aws_s3_bucket.tfstate.bucket
}

output "aws_region" {
  value = var.aws_region
}

output "aws_role_arn" {
  value = aws_iam_role.github_actions.arn
}

output "gcp_project_id" {
  value = google_project.main.project_id
}

output "gcp_workload_identity_provider" {
  description = "Full name of the Workload Identity provider that GitHub Actions authenticates with."
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "gcp_ci_service_account" {
  value = google_service_account.ci.email
}

output "gcp_api_service_account" {
  description = "Service account the Lambdas use for Firestore; infra/app creates its key."
  value       = google_service_account.api.email
}

output "firebase_site_id" {
  value = google_firebase_hosting_site.web.site_id
}

output "frontend_url" {
  value = google_firebase_hosting_site.web.default_url
}

output "entra_tenant_id" {
  value = data.azuread_client_config.current.tenant_id
}

output "entra_client_id" {
  value = azuread_application.web.client_id
}

output "entra_api_scope" {
  value = "api://${azuread_application.web.client_id}/access_as_user"
}
