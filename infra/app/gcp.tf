# Firestore (Native mode) holds the tasks and notes, under users/{userId}.
# Only the API service account reaches it, through IAM; the security rules
# below shut out every browser client SDK.

resource "google_firestore_database" "main" {
  project     = local.gcp_project
  name        = "(default)"
  location_id = var.firestore_location
  type        = "FIRESTORE_NATIVE"

  delete_protection_state = "DELETE_PROTECTION_DISABLED"
  deletion_policy         = "DELETE"
}

resource "google_firebaserules_ruleset" "firestore" {
  project = local.gcp_project

  source {
    files {
      name    = "firestore.rules"
      content = file("${path.module}/firestore.rules")
    }
  }

  depends_on = [google_firestore_database.main]

  lifecycle {
    create_before_destroy = true
  }
}

resource "google_firebaserules_release" "firestore" {
  project      = local.gcp_project
  name         = "cloud.firestore"
  ruleset_name = "projects/${local.gcp_project}/rulesets/${google_firebaserules_ruleset.firestore.name}"

  lifecycle {
    replace_triggered_by = [google_firebaserules_ruleset.firestore]
  }
}
