variable "state_bucket" {
  description = "S3 bucket that holds the Terraform state (output tfstate_bucket of infra/bootstrap)."
  type        = string
}

variable "aws_region" {
  description = "AWS region of the application."
  type        = string
  default     = "eu-central-1"
}

variable "firestore_location" {
  description = "Firestore location. europe-west3 is Frankfurt, the same city as the AWS region."
  type        = string
  default     = "europe-west3"
}

variable "local_dev_origin" {
  description = "Origin of the Vite dev server, allowed by CORS for local development."
  type        = string
  default     = "http://localhost:5173"
}
