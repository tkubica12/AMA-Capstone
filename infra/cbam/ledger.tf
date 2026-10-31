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

# The hourly checkpoint once failed 25 runs in a row with no signal. A failed execution (after the replica
# retries) now notifies the owner. A job that stops being scheduled emits no failed execution; that residual
# gap is covered by the manual verification runs, not by this rule.
resource "azurerm_monitor_action_group" "operations" {
  count               = length(azurerm_container_app_job.ledger)
  name                = "ch-${random_id.suffix.hex}-operations"
  resource_group_name = azurerm_resource_group.pilot.name
  short_name          = "ch-ops"
  email_receiver {
    name                    = "owner"
    email_address           = var.budget_email
    use_common_alert_schema = true
  }
  tags = local.tags
}

resource "azurerm_monitor_metric_alert" "ledger_failed" {
  count               = length(azurerm_container_app_job.ledger)
  name                = "ch-${random_id.suffix.hex}-ledger-failed"
  resource_group_name = azurerm_resource_group.pilot.name
  scopes              = [azurerm_container_app_job.ledger[0].id]
  description         = "A ledger digest checkpoint execution failed: retained digests are no longer being verified. Inspect the job execution logs."
  severity            = 1
  frequency           = "PT15M"
  window_size         = "PT1H"
  auto_mitigate       = true
  criteria {
    metric_namespace = "Microsoft.App/jobs"
    metric_name      = "Executions"
    aggregation      = "Total"
    operator         = "GreaterThan"
    threshold        = 0
    dimension {
      name     = "state"
      operator = "Include"
      values   = ["Failed"]
    }
  }
  action {
    action_group_id = azurerm_monitor_action_group.operations[0].id
  }
  tags = local.tags
}

output "ledger_job" {
  value = try(azurerm_container_app_job.ledger[0].name, null)
}
