resource "azurerm_container_app_job" "ledger" {
  count                        = var.image_digest == "" || var.bootstrap_only ? 0 : 1
  name                         = "ch-${random_id.suffix.hex}-ledger"
  location                     = var.location
  resource_group_name          = azurerm_resource_group.pilot.name
  container_app_environment_id = azurerm_container_app_environment.pilot.id
  workload_profile_name        = "Consumption"
  replica_timeout_in_seconds   = 300
  replica_retry_limit          = 2
  schedule_trigger_config {
    cron_expression          = "7 * * * *"
    parallelism              = 1
    replica_completion_count = 1
  }
  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app["audit"].id]
  }
  registry {
    server   = azurerm_container_registry.pilot.login_server
    identity = azurerm_user_assigned_identity.app["audit"].id
  }
  template {
    container {
      name   = "audit"
      image  = local.image
      cpu    = 0.25
      memory = "0.5Gi"
      dynamic "env" {
        for_each = merge(local.environment, {
          CBAM_ROLE = "audit", AZURE_CLIENT_ID = azurerm_user_assigned_identity.app["audit"].client_id
        })
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }
  tags = local.tags
  depends_on = [
    azurerm_role_assignment.ledger_export, azurerm_role_assignment.pull, azurerm_private_endpoint.pilot,
    azurerm_container_app_job.bootstrap
  ]
}

output "ledger_job" {
  value = try(azurerm_container_app_job.ledger[0].name, null)
}
