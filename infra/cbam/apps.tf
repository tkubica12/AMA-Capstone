locals {
  image = "${azurerm_container_registry.pilot.login_server}/carbon-harbor@${var.image_digest}"
  environment = {
    CBAM_MODE            = "azure"
    SQL_SERVER           = azurerm_mssql_server.pilot.fully_qualified_domain_name
    SQL_DATABASE         = azurerm_mssql_database.pilot.name
    SERVICEBUS_NAMESPACE = "${azurerm_servicebus_namespace.pilot.name}.servicebus.windows.net"
    BLOB_URL             = "https://${azapi_resource.storage.name}.blob.core.windows.net/"
    FOUNDRY_ENDPOINT     = azurerm_cognitive_account.foundry.endpoint
    MODEL_FAMILY         = var.model_name
    DOCUMENT_ENDPOINT    = azurerm_cognitive_account.documents.endpoint
    ENTRA_TENANT_ID      = var.tenant_id
    ENTRA_CLIENT_ID      = azuread_application.pilot.client_id
    ENTRA_PERMISSIONS = jsonencode(merge(
      { (var.operator_object_id) = ["importer-a.operator", "importer-a.finance", "importer-a.declarant", "importer-a.commercial"] },
      var.extra_permissions
    ))
    DURABLE_TASK_ENDPOINT                 = azapi_resource.scheduler.output.properties.endpoint
    DURABLE_TASK_HUB                      = azapi_resource.taskhub.name
    CBAM_EXPIRES_AT                       = var.expires_at
    CBAM_MAX_PAID_CALLS                   = "500"
    APPLICATIONINSIGHTS_CONNECTION_STRING = azurerm_application_insights.pilot.connection_string
    APPLICATIONINSIGHTS_EXPERIMENTAL_FEATURES = "gen_ai_input_output_limit_increase"
  }
}

resource "azurerm_container_app_job" "bootstrap" {
  count                        = var.image_digest == "" ? 0 : 1
  name                         = "ch-${random_id.suffix.hex}-bootstrap"
  location                     = var.location
  resource_group_name          = azurerm_resource_group.pilot.name
  container_app_environment_id = azurerm_container_app_environment.pilot.id
  workload_profile_name        = "Consumption"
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
          DB_PRINCIPALS = jsonencode([for role in ["api", "business", "execution", "audit"] : {
            name = azurerm_user_assigned_identity.app[role].name,
            id   = azurerm_user_assigned_identity.app[role].client_id,
            role = role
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

resource "azapi_resource" "app" {
  for_each  = var.image_digest == "" || var.bootstrap_only ? toset([]) : toset(["api", "business", "execution"])
  type      = "Microsoft.App/containerApps@2025-07-01"
  name      = "ch-${random_id.suffix.hex}-${each.key}"
  parent_id = azurerm_resource_group.pilot.id
  location  = var.location
  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app[each.key].id]
  }
  body = {
    properties = {
      environmentId       = azurerm_container_app_environment.pilot.id
      workloadProfileName = "Consumption"
      configuration = merge({
        activeRevisionsMode = "Single"
        registries = [{
          server   = azurerm_container_registry.pilot.login_server
          identity = azurerm_user_assigned_identity.app[each.key].id
        }]
        }, each.key == "api" ? merge({
        ingress = {
          external      = true
          targetPort    = 8080
          transport     = "Http"
          allowInsecure = false
          traffic       = [{ weight = 100, latestRevision = true }]
        }
        }, var.reviewer_passcode != "" ? {
        secrets = [{ name = "reviewer-passcode", value = var.reviewer_passcode }]
      } : {}) : {})
      template = {
        containers = [{
          name      = each.key
          image     = local.image
          resources = { cpu = 0.5, memory = "1Gi" }
          env = concat([for name, value in merge(local.environment, {
            CBAM_ROLE = each.key, AZURE_CLIENT_ID = azurerm_user_assigned_identity.app[each.key].client_id
            }) : { name = name, value = value }],
            each.key == "api" && var.reviewer_passcode != "" ? [{ name = "REVIEWER_PASSCODE", secretRef = "reviewer-passcode" }] : []
          )
          probes = each.key == "api" ? [
            { type = "Liveness", httpGet = { path = "/healthz", port = 8080 }, periodSeconds = 10, timeoutSeconds = 3, failureThreshold = 3 },
            { type = "Readiness", httpGet = { path = "/readyz", port = 8080 }, periodSeconds = 10, timeoutSeconds = 5, failureThreshold = 3 },
            { type = "Startup", httpGet = { path = "/healthz", port = 8080 }, periodSeconds = 5, timeoutSeconds = 3, failureThreshold = 60 }
          ] : []
        }]
        scale = {
          minReplicas     = 0
          maxReplicas     = each.key == "execution" ? 2 : 1
          cooldownPeriod  = each.key == "api" ? 300 : 60
          pollingInterval = 15
          rules = concat(each.key == "api" ? [{
            name = "http-scaling"
            http = {
              metadata = {
                concurrentRequests = "10"
              }
            }
            }] : [], each.key == "business" ? [{
            name = "service-bus"
            custom = {
              type     = "azure-servicebus"
              identity = azurerm_user_assigned_identity.app[each.key].id
              metadata = {
                namespace    = azurerm_servicebus_namespace.pilot.name
                queueName    = "business"
                messageCount = "1"
              }
            }
            }] : [], each.key == "execution" ? [for kind in ["Orchestration", "Activity"] : {
            name = "durable-${lower(kind)}"
            custom = {
              type     = "azure-durabletask-scheduler"
              identity = azurerm_user_assigned_identity.app[each.key].id
              metadata = {
                endpoint                    = azapi_resource.scheduler.output.properties.endpoint
                taskhubName                 = azapi_resource.taskhub.name
                workItemType                = kind
                maxConcurrentWorkItemsCount = "2"
              }
            }
          }] : [])
        }
      }
    }
  }
  response_export_values = ["properties.configuration.ingress.fqdn"]
  tags                   = local.tags
  depends_on = [azurerm_role_assignment.pull, azurerm_role_assignment.blob, azurerm_role_assignment.bus_sender,
    azurerm_role_assignment.bus_receiver, azurerm_role_assignment.foundry, azurerm_role_assignment.documents,
  azurerm_role_assignment.durable]
}

resource "azuread_application_redirect_uris" "pilot" {
  count          = var.image_digest == "" || var.bootstrap_only ? 0 : 1
  application_id = azuread_application.pilot.id
  type           = "SPA"
  redirect_uris  = ["https://${azapi_resource.app["api"].output.properties.configuration.ingress.fqdn}/"]
}

output "bootstrap_job" { value = try(azurerm_container_app_job.bootstrap[0].name, null) }
output "application_url" { value = try("https://${azapi_resource.app["api"].output.properties.configuration.ingress.fqdn}", null) }
