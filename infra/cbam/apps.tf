locals {
  image = "${azurerm_container_registry.pilot.login_server}/carbon-harbor@${var.image_digest}"
  environment = {
    CBAM_MODE          = "azure"
    SQL_SERVER         = azurerm_mssql_server.pilot.fully_qualified_domain_name
    SERVICE_BUS_HOST   = "${azurerm_servicebus_namespace.pilot.name}.servicebus.windows.net"
    BLOB_URL           = "https://${azapi_resource.storage.name}.blob.core.windows.net/"
    FOUNDRY_ENDPOINT   = azurerm_cognitive_account.foundry.endpoint
    DOCUMENT_ENDPOINT  = azurerm_cognitive_account.documents.endpoint
    TENANT_ID          = var.tenant_id
    APP_CLIENT_ID      = azuread_application.pilot.client_id
    AUTH_ALLOWED_ROLES = jsonencode({ (var.operator_object_id) = ["importer-a.operator", "importer-a.finance", "importer-a.declarant"] })
  }
}

resource "azurerm_container_app_job" "bootstrap" {
  count                        = var.image_digest == "" ? 0 : 1
  name                         = "ch-${random_id.suffix.hex}-bootstrap"
  location                     = var.location
  resource_group_name          = azurerm_resource_group.pilot.name
  container_app_environment_id = azurerm_container_app_environment.pilot.id
  replica_timeout_in_seconds   = 300
  replica_retry_limit          = 0
  manual_trigger_config {
    parallelism              = 1
    replica_completion_count = 1
  }
  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app["bootstrap"].id]
  }
  registry {
    server   = azurerm_container_registry.pilot.login_server
    identity = azurerm_user_assigned_identity.app["bootstrap"].id
  }
  template {
    container {
      name   = "bootstrap"
      image  = local.image
      cpu    = 0.5
      memory = "1Gi"
      dynamic "env" {
        for_each = merge(local.environment, {
          CBAM_ROLE = "bootstrap", AZURE_CLIENT_ID = azurerm_user_assigned_identity.app["bootstrap"].client_id,
          DB_PRINCIPALS = jsonencode([for role in ["api", "evidence", "calculation", "reporting"] : {
            name           = azurerm_user_assigned_identity.app[role].name,
            id             = azurerm_user_assigned_identity.app[role].client_id,
            legacyObjectId = azurerm_user_assigned_identity.app[role].principal_id
          }])
        })
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }
  tags       = local.tags
  depends_on = [azurerm_role_assignment.pull, azurerm_private_endpoint.pilot, azurerm_mssql_database.pilot]
}

resource "azurerm_container_app" "app" {
  for_each                     = var.image_digest == "" || var.bootstrap_only ? toset([]) : toset(["api", "evidence", "calculation", "reporting"])
  name                         = "ch-${random_id.suffix.hex}-${each.key}"
  resource_group_name          = azurerm_resource_group.pilot.name
  container_app_environment_id = azurerm_container_app_environment.pilot.id
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app[each.key].id]
  }
  registry {
    server   = azurerm_container_registry.pilot.login_server
    identity = azurerm_user_assigned_identity.app[each.key].id
  }
  dynamic "ingress" {
    for_each = each.key == "api" ? [1] : []
    content {
      external_enabled = true
      target_port      = 8080
      transport        = "http"
      traffic_weight {
        percentage      = 100
        latest_revision = true
      }
    }
  }
  template {
    min_replicas = each.key == "api" ? 1 : 0
    max_replicas = 1
    container {
      name   = each.key
      image  = local.image
      cpu    = 0.5
      memory = "1Gi"
      dynamic "env" {
        for_each = merge(local.environment, { CBAM_ROLE = each.key, AZURE_CLIENT_ID = azurerm_user_assigned_identity.app[each.key].client_id })
        content {
          name  = env.key
          value = env.value
        }
      }
    }
    dynamic "custom_scale_rule" {
      for_each = each.key == "api" ? [] : [1]
      content {
        name             = "service-bus"
        custom_rule_type = "azure-servicebus"
        identity_id      = azurerm_user_assigned_identity.app[each.key].id
        metadata = {
          namespace    = azurerm_servicebus_namespace.pilot.name
          queueName    = each.key
          messageCount = "5"
        }
      }
    }
  }
  tags = local.tags
  depends_on = [azurerm_role_assignment.pull, azurerm_role_assignment.blob, azurerm_role_assignment.bus_sender,
  azurerm_role_assignment.bus_receiver, azurerm_role_assignment.foundry, azurerm_role_assignment.documents]
}

resource "azuread_application_redirect_uris" "pilot" {
  count          = var.image_digest == "" || var.bootstrap_only ? 0 : 1
  application_id = azuread_application.pilot.id
  type           = "SPA"
  redirect_uris  = ["https://${azurerm_container_app.app["api"].ingress[0].fqdn}/"]
}

output "bootstrap_job" { value = try(azurerm_container_app_job.bootstrap[0].name, null) }
output "application_url" { value = try("https://${azurerm_container_app.app["api"].ingress[0].fqdn}", null) }
