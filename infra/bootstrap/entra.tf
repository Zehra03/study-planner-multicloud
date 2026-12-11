data "azuread_client_config" "current" {}

locals {
  microsoft_graph_app_id = "00000003-0000-0000-c000-000000000000"
  graph_user_read_id     = "e1fe6dd8-ba31-4d61-89e7-88639da4683d" # delegated User.Read
}

resource "random_uuid" "access_as_user" {}

# One registration serves both the SPA (sign-in) and the API (token audience).
resource "azuread_application" "web" {
  display_name     = "Study Planner"
  sign_in_audience = "AzureADMyOrg"
  owners           = [data.azuread_client_config.current.object_id]

  # redirect.html is the MSAL v5 redirect bridge; the root URIs are the
  # post-logout destinations.
  single_page_application {
    redirect_uris = [
      "${google_firebase_hosting_site.web.default_url}/",
      "${google_firebase_hosting_site.web.default_url}/redirect.html",
      "http://localhost:5173/",
      "http://localhost:5173/redirect.html",
    ]
  }

  api {
    # v2 tokens: iss = https://login.microsoftonline.com/<tenant>/v2.0, aud = client id
    requested_access_token_version = 2

    oauth2_permission_scope {
      id                         = random_uuid.access_as_user.result
      value                      = "access_as_user"
      type                       = "User"
      enabled                    = true
      admin_consent_display_name = "Access the Study Planner API"
      admin_consent_description  = "Allows the app to call the Study Planner API on behalf of the signed-in user."
      user_consent_display_name  = "Access your study planner"
      user_consent_description   = "Allows the app to read and change your tasks and notes."
    }
  }

  required_resource_access {
    resource_app_id = local.microsoft_graph_app_id

    resource_access {
      id   = local.graph_user_read_id
      type = "Scope"
    }
  }

  # The identifier URI is managed by azuread_application_identifier_uri below
  # because it contains this application's own client id.
  lifecycle {
    ignore_changes = [identifier_uris]
  }
}

resource "azuread_application_identifier_uri" "web" {
  application_id = azuread_application.web.id
  identifier_uri = "api://${azuread_application.web.client_id}"
}

resource "azuread_service_principal" "web" {
  client_id = azuread_application.web.client_id
  owners    = [data.azuread_client_config.current.object_id]
}

# Tenant-wide (admin) consent, so the demo sign-in shows no consent prompt.
data "azuread_service_principal" "msgraph" {
  client_id = local.microsoft_graph_app_id
}

resource "azuread_service_principal_delegated_permission_grant" "graph" {
  service_principal_object_id          = azuread_service_principal.web.object_id
  resource_service_principal_object_id = data.azuread_service_principal.msgraph.object_id
  claim_values                         = ["openid", "profile", "offline_access", "User.Read"]
}

resource "azuread_service_principal_delegated_permission_grant" "api" {
  service_principal_object_id          = azuread_service_principal.web.object_id
  resource_service_principal_object_id = azuread_service_principal.web.object_id
  claim_values                         = ["access_as_user"]

  depends_on = [azuread_application_identifier_uri.web]
}
