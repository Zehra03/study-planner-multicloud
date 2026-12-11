data "aws_caller_identity" "current" {}

# ---------------------------------------------------------------------------
# Private bucket for uploaded notes
# ---------------------------------------------------------------------------

resource "aws_s3_bucket" "notes" {
  bucket        = "${local.name}-notes-${data.aws_caller_identity.current.account_id}"
  force_destroy = true # lets `terraform destroy` remove a bucket that still has notes
}

resource "aws_s3_bucket_public_access_block" "notes" {
  bucket = aws_s3_bucket.notes.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "notes" {
  bucket = aws_s3_bucket.notes.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "notes" {
  bucket = aws_s3_bucket.notes.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Browsers upload with a presigned POST and download with a presigned GET.
resource "aws_s3_bucket_cors_configuration" "notes" {
  bucket = aws_s3_bucket.notes.id

  cors_rule {
    allowed_methods = ["GET", "POST"]
    allowed_origins = local.cors_origins
    allowed_headers = ["*"]
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

data "aws_iam_policy_document" "notes_tls_only" {
  statement {
    sid     = "DenyInsecureTransport"
    effect  = "Deny"
    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.notes.arn,
      "${aws_s3_bucket.notes.arn}/*",
    ]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "notes" {
  bucket = aws_s3_bucket.notes.id
  policy = data.aws_iam_policy_document.notes_tls_only.json

  depends_on = [aws_s3_bucket_public_access_block.notes]
}

# ---------------------------------------------------------------------------
# Lambda packages (built by `npm run build` in api/ before plan/apply)
# ---------------------------------------------------------------------------

data "archive_file" "api" {
  type        = "zip"
  source_dir  = "${path.module}/../../api/dist/api"
  output_path = "${path.module}/.build/api.zip"
}

data "archive_file" "process_note" {
  type        = "zip"
  source_dir  = "${path.module}/../../api/dist/process-note"
  output_path = "${path.module}/.build/process-note.zip"
}

# ---------------------------------------------------------------------------
# Least-privilege execution roles ("studyplanner-app-*" is the only role
# prefix the CI role may manage)
# ---------------------------------------------------------------------------

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "api" {
  name               = "${local.name}-app-api"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

data "aws_iam_policy_document" "api" {
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.api.arn}:*"]
  }

  statement {
    sid       = "Notes"
    actions   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.notes.arn}/uploads/*"]
  }

  statement {
    sid       = "GcpKeySecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.gcp_key.arn]
  }
}

resource "aws_iam_role_policy" "api" {
  name   = "api"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}

resource "aws_iam_role" "process_note" {
  name               = "${local.name}-app-process-note"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

data "aws_iam_policy_document" "process_note" {
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.process_note.arn}:*"]
  }

  statement {
    sid       = "ReadNotes"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.notes.arn}/uploads/*"]
  }

  statement {
    sid       = "GcpKeySecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.gcp_key.arn]
  }
}

resource "aws_iam_role_policy" "process_note" {
  name   = "process-note"
  role   = aws_iam_role.process_note.id
  policy = data.aws_iam_policy_document.process_note.json
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/${local.name}-api"
  retention_in_days = 14
}

resource "aws_cloudwatch_log_group" "process_note" {
  name              = "/aws/lambda/${local.name}-process-note"
  retention_in_days = 14
}

# ---------------------------------------------------------------------------
# Functions
# ---------------------------------------------------------------------------

resource "aws_lambda_function" "api" {
  function_name    = "${local.name}-api"
  description      = "HTTP API: validates Entra tokens, stores data in Firestore (GCP), signs S3 URLs."
  role             = aws_iam_role.api.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.api.output_path
  source_code_hash = data.archive_file.api.output_base64sha256
  memory_size      = 256
  timeout          = 10

  environment {
    variables = {
      GCP_PROJECT_ID             = local.gcp_project
      GCP_CREDENTIALS_SECRET_ARN = aws_secretsmanager_secret.gcp_key.arn
      NOTES_BUCKET               = aws_s3_bucket.notes.bucket
      ENTRA_TENANT_ID            = local.bootstrap.entra_tenant_id
      ENTRA_CLIENT_ID            = local.bootstrap.entra_client_id
      NODE_OPTIONS               = "--enable-source-maps"
    }
  }

  depends_on = [aws_cloudwatch_log_group.api, aws_iam_role_policy.api]
}

resource "aws_lambda_function" "process_note" {
  function_name    = "${local.name}-process-note"
  description      = "S3 ObjectCreated: reads the uploaded note and writes its metadata to Firestore (GCP)."
  role             = aws_iam_role.process_note.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.process_note.output_path
  source_code_hash = data.archive_file.process_note.output_base64sha256
  memory_size      = 512
  timeout          = 30

  environment {
    variables = {
      GCP_PROJECT_ID             = local.gcp_project
      GCP_CREDENTIALS_SECRET_ARN = aws_secretsmanager_secret.gcp_key.arn
      NODE_OPTIONS               = "--enable-source-maps"
    }
  }

  depends_on = [aws_cloudwatch_log_group.process_note, aws_iam_role_policy.process_note]
}

# ---------------------------------------------------------------------------
# HTTP API (API Gateway v2)
# ---------------------------------------------------------------------------

resource "aws_apigatewayv2_api" "http" {
  name          = "${local.name}-http"
  protocol_type = "HTTP"

  # API Gateway answers CORS preflight requests itself.
  cors_configuration {
    allow_origins = local.cors_origins
    allow_methods = ["GET", "POST", "PATCH", "DELETE", "OPTIONS"]
    allow_headers = ["authorization", "content-type"]
    max_age       = 3600
  }
}

resource "aws_apigatewayv2_integration" "api" {
  api_id                 = aws_apigatewayv2_api.http.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.invoke_arn
  payload_format_version = "2.0"
}

# One route per method rather than "ANY /{proxy+}": an ANY route also matches
# the browser's CORS preflight (OPTIONS) and sends it to the Lambda, which
# answers 404 and the browser blocks the real request. With no OPTIONS route,
# API Gateway answers preflights itself and the Lambda is not invoked.
resource "aws_apigatewayv2_route" "proxy" {
  for_each = toset(["GET", "POST", "PATCH", "DELETE"])

  api_id    = aws_apigatewayv2_api.http.id
  route_key = "${each.key} /{proxy+}"
  target    = "integrations/${aws_apigatewayv2_integration.api.id}"
}

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.http.id
  name        = "$default"
  auto_deploy = true

  # Caps the request rate so a runaway client cannot run up a bill.
  default_route_settings {
    throttling_burst_limit = 50
    throttling_rate_limit  = 20
  }
}

resource "aws_lambda_permission" "api_gateway" {
  statement_id  = "AllowApiGatewayInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}

# ---------------------------------------------------------------------------
# Event trigger: every new object under uploads/ invokes process-note
# ---------------------------------------------------------------------------

resource "aws_lambda_permission" "s3" {
  statement_id   = "AllowS3Invoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.process_note.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = aws_s3_bucket.notes.arn
  source_account = data.aws_caller_identity.current.account_id
}

resource "aws_s3_bucket_notification" "notes" {
  bucket = aws_s3_bucket.notes.id

  lambda_function {
    lambda_function_arn = aws_lambda_function.process_note.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "uploads/"
  }

  depends_on = [aws_lambda_permission.s3]
}
