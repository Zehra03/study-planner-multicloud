output "api_url" {
  value = aws_apigatewayv2_api.http.api_endpoint
}

output "frontend_url" {
  value = local.bootstrap.frontend_url
}

output "firebase_site_id" {
  value = local.bootstrap.firebase_site_id
}

output "gcp_project_id" {
  value = local.gcp_project
}

output "entra_tenant_id" {
  value = local.bootstrap.entra_tenant_id
}

output "entra_client_id" {
  value = local.bootstrap.entra_client_id
}

output "notes_bucket" {
  value = aws_s3_bucket.notes.bucket
}

output "firestore_database" {
  value = google_firestore_database.main.name
}

output "gcp_key_secret_arn" {
  value = aws_secretsmanager_secret.gcp_key.arn
}
