locals {
  cleanup_probe = var.enable_automatic_cleanup && var.enable_cleanup_probe
}

data "azuread_service_principal" "graph" {
  count     = var.enable_automatic_cleanup ? 1 : 0
  client_id = "00000003-0000-0000-c000-000000000000"
}

resource "azuread_app_role_assignment" "cleanup" {
  count               = var.enable_automatic_cleanup ? 1 : 0
  app_role_id         = data.azuread_service_principal.graph[0].app_role_ids["Application.ReadWrite.OwnedBy"]
  principal_object_id = azurerm_user_assigned_identity.app["cleanup"].principal_id
  resource_object_id  = data.azuread_service_principal.graph[0].object_id
}

resource "azurerm_resource_group" "cleanup_probe" {
  count    = local.cleanup_probe ? 1 : 0
  name     = "${local.name}-cleanup-probe"
  location = var.location
  tags     = merge(local.tags, { expires_at = "2026-01-01T00:00:00Z" })
}
resource "azuread_application" "cleanup_probe" {
  count        = local.cleanup_probe ? 1 : 0
  display_name = azurerm_resource_group.cleanup_probe[0].name
  owners       = [var.operator_object_id, azurerm_user_assigned_identity.app["cleanup"].principal_id]
}
resource "azuread_service_principal" "cleanup_probe" {
  count     = local.cleanup_probe ? 1 : 0
  client_id = azuread_application.cleanup_probe[0].client_id
  owners    = [var.operator_object_id, azurerm_user_assigned_identity.app["cleanup"].principal_id]
}

locals {
  cleanup_targets = merge({
    demo = {
      resource_group_id    = azurerm_resource_group.pilot.id
      application_id       = azuread_application.pilot.object_id
      client_id            = azuread_application.pilot.client_id
      service_principal_id = azuread_service_principal.pilot.object_id
      expires_at           = var.expires_at
    }
    }, local.cleanup_probe ? {
    probe = {
      resource_group_id    = azurerm_resource_group.cleanup_probe[0].id
      application_id       = azuread_application.cleanup_probe[0].object_id
      client_id            = azuread_application.cleanup_probe[0].client_id
      service_principal_id = azuread_service_principal.cleanup_probe[0].object_id
      expires_at           = "2026-01-01T00:00:00Z"
    }
  } : {})
}

resource "azurerm_role_assignment" "cleanup" {
  for_each             = var.enable_automatic_cleanup ? local.cleanup_targets : {}
  scope                = each.value.resource_group_id
  role_definition_name = "Contributor"
  principal_id         = azurerm_user_assigned_identity.app["cleanup"].principal_id
}

resource "azurerm_container_app_job" "cleanup" {
  for_each                     = var.image_digest == "" || !var.enable_automatic_cleanup ? {} : local.cleanup_targets
  name                         = "ch-${random_id.suffix.hex}-cleanup-${each.key}"
  location                     = var.location
  resource_group_name          = azurerm_resource_group.pilot.name
  container_app_environment_id = azurerm_container_app_environment.pilot.id
  workload_profile_name        = "Consumption"
  replica_timeout_in_seconds   = 300
  replica_retry_limit          = 2
  dynamic "schedule_trigger_config" {
    for_each = each.key == "demo" ? [1] : []
    content {
      cron_expression          = "*/15 * * * *"
      parallelism              = 1
      replica_completion_count = 1
    }
  }
  dynamic "manual_trigger_config" {
    for_each = each.key == "probe" ? [1] : []
    content {
      parallelism              = 1
      replica_completion_count = 1
    }
  }
  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app["cleanup"].id]
  }
  registry {
    server   = azurerm_container_registry.pilot.login_server
    identity = azurerm_user_assigned_identity.app["cleanup"].id
  }
  template {
    container {
      name    = "cleanup"
      image   = local.image
      command = ["python", "-m", "carbon_harbor.cleanup"]
      cpu     = 0.25
      memory  = "0.5Gi"
      dynamic "env" {
        for_each = merge({
          for key, value in merge(each.value, {
            identity_object_id = azurerm_user_assigned_identity.app["cleanup"].principal_id,
            run_id             = var.run_id
          }) : "CLEANUP_${upper(key)}" => value
          }, {
          AZURE_CLIENT_ID = azurerm_user_assigned_identity.app["cleanup"].client_id
        })
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }
  tags       = local.tags
  depends_on = [azuread_app_role_assignment.cleanup, azurerm_role_assignment.cleanup, azurerm_role_assignment.pull]
}

output "cleanup_job" {
  value = try(azurerm_container_app_job.cleanup["demo"].name, null)
}
output "expires_at" {
  value = var.expires_at
}
