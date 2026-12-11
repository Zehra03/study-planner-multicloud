# Added after the first apply: the state moved from the laptop into the bucket
# this stack created (see README, "Deploy it yourself"). The bucket name comes
# from -backend-config="bucket=<tfstate_bucket>".
terraform {
  backend "s3" {
    key          = "bootstrap/terraform.tfstate"
    region       = "eu-central-1"
    use_lockfile = true
    encrypt      = true
  }
}
