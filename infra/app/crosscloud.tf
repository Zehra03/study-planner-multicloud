# The one application secret: the key of the GCP service account that the
# Lambdas use for Firestore. Terraform creates it in Google Cloud and writes it
# straight into AWS Secrets Manager, so it never appears in code, in GitHub or
# in a Lambda environment variable (the functions only get the secret ARN).
# The value is also in the Terraform state, which lives in a private,
# encrypted, TLS-only S3 bucket.

resource "google_service_account_key" "api" {
  service_account_id = local.bootstrap.gcp_api_service_account
}

resource "aws_secretsmanager_secret" "gcp_key" {
  name                    = "${local.name}/gcp-firestore-key"
  description             = "Key of the GCP service account the Study Planner Lambdas use for Firestore."
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "gcp_key" {
  secret_id     = aws_secretsmanager_secret.gcp_key.id
  secret_string = base64decode(google_service_account_key.api.private_key)
}
