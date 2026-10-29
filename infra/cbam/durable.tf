resource "azapi_resource" "scheduler" {
  type      = "Microsoft.DurableTask/schedulers@2025-11-01"
  name      = local.name
  parent_id = azurerm_resource_group.pilot.id
  location  = var.location
  body = {
    properties = {
      sku         = { name = "Consumption" }
      ipAllowlist = ["0.0.0.0/0"]
    }
  }
  response_export_values = ["properties.endpoint"]
  tags                   = local.tags
}

resource "azapi_resource" "taskhub" {
  type      = "Microsoft.DurableTask/schedulers/taskHubs@2025-11-01"
  name      = "carbonharbor-${var.data_epoch}"
  parent_id = azapi_resource.scheduler.id
  body      = { properties = {} }
}

resource "azurerm_role_assignment" "durable" {
  for_each             = toset(["api", "execution"])
  scope                = azapi_resource.taskhub.id
  role_definition_name = "Durable Task Data Contributor"
  principal_id         = azurerm_user_assigned_identity.app[each.key].principal_id
}

resource "azurerm_role_assignment" "durable_operator" {
  scope                = azapi_resource.taskhub.id
  role_definition_name = "Durable Task Data Contributor"
  principal_id         = var.operator_object_id
}

resource "azapi_resource" "verification_taskhub" {
  type      = "Microsoft.DurableTask/schedulers/taskHubs@2025-11-01"
  name      = "carbonharbor-integration"
  parent_id = azapi_resource.scheduler.id
  body      = { properties = {} }
}

resource "azurerm_role_assignment" "verification_operator" {
  scope                = azapi_resource.verification_taskhub.id
  role_definition_name = "Durable Task Data Contributor"
  principal_id         = var.operator_object_id
}

output "scheduler_endpoint" { value = azapi_resource.scheduler.output.properties.endpoint }
output "taskhub" { value = azapi_resource.taskhub.name }
output "verification_taskhub" { value = azapi_resource.verification_taskhub.name }
