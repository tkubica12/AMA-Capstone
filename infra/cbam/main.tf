resource "random_id" "suffix" { byte_length = 3 }

locals {
  name    = "ch-${var.run_id}-${random_id.suffix.hex}"
  compact = substr(replace(local.name, "-", ""), 0, 24)
  tags = {
    application = "Carbon Harbor"
    run_id      = var.run_id
    managed_by  = "Terraform"
    data        = "Synthetic only"
    expires_at  = var.expires_at
    lifecycle   = var.enable_automatic_cleanup ? "Seven-day demo; scheduled automatic deletion" : "Demo; no automatic cleanup, manual teardown by expires_at"
  }
  roles            = toset(concat(["api", "business", "execution", "bootstrap", "audit"], var.enable_automatic_cleanup ? ["cleanup"] : []))
  directory_owners = concat([var.operator_object_id], [for role, identity in azurerm_user_assigned_identity.app : identity.principal_id if role == "cleanup"])
}

resource "azurerm_resource_group" "pilot" {
  name     = local.name
  location = var.location
  tags     = local.tags
}

resource "azurerm_user_assigned_identity" "app" {
  for_each            = local.roles
  name                = "${local.name}-${each.key}"
  location            = var.location
  resource_group_name = azurerm_resource_group.pilot.name
  tags                = local.tags
}

resource "azurerm_log_analytics_workspace" "pilot" {
  name                = local.name
  location            = var.location
  resource_group_name = azurerm_resource_group.pilot.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
  daily_quota_gb      = 0.5
  tags                = local.tags
}

resource "azurerm_application_insights" "pilot" {
  name                = local.name
  location            = var.location
  resource_group_name = azurerm_resource_group.pilot.name
  workspace_id        = azurerm_log_analytics_workspace.pilot.id
  application_type    = "web"
  retention_in_days   = 30
  tags                = local.tags
}

resource "azurerm_role_assignment" "telemetry" {
  for_each             = toset(["api", "business", "execution", "audit"])
  scope                = azurerm_application_insights.pilot.id
  role_definition_name = "Monitoring Metrics Publisher"
  principal_id         = azurerm_user_assigned_identity.app[each.key].principal_id
}

resource "azurerm_container_registry" "pilot" {
  name                = local.compact
  location            = var.location
  resource_group_name = azurerm_resource_group.pilot.name
  sku                 = "Basic"
  admin_enabled       = false
  tags                = local.tags
}

resource "azurerm_role_assignment" "pull" {
  for_each             = local.roles
  scope                = azurerm_container_registry.pilot.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.app[each.key].principal_id
}

resource "azurerm_virtual_network" "pilot" {
  name                = local.name
  location            = var.location
  resource_group_name = azurerm_resource_group.pilot.name
  address_space       = ["10.86.0.0/16"]
  tags                = local.tags
}
resource "azurerm_subnet" "apps" {
  name                 = "container-apps"
  resource_group_name  = azurerm_resource_group.pilot.name
  virtual_network_name = azurerm_virtual_network.pilot.name
  address_prefixes     = ["10.86.0.0/23"]
  delegation {
    name = "container-apps"
    service_delegation {
      name    = "Microsoft.App/environments"
      actions = ["Microsoft.Network/virtualNetworks/subnets/join/action"]
    }
  }
}
resource "azurerm_subnet" "private" {
  name                 = "private-endpoints"
  resource_group_name  = azurerm_resource_group.pilot.name
  virtual_network_name = azurerm_virtual_network.pilot.name
  address_prefixes     = ["10.86.2.0/24"]
}

resource "azurerm_container_app_environment" "pilot" {
  name                       = local.name
  location                   = var.location
  resource_group_name        = azurerm_resource_group.pilot.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.pilot.id
  infrastructure_subnet_id   = azurerm_subnet.apps.id
  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }
  tags = local.tags
}

resource "azurerm_mssql_server" "pilot" {
  name                          = local.name
  resource_group_name           = azurerm_resource_group.pilot.name
  location                      = var.location
  version                       = "12.0"
  minimum_tls_version           = "1.2"
  public_network_access_enabled = false
  # Enabled by the subscription's security governance; declared so applies keep it on.
  express_vulnerability_assessment_enabled = true
  azuread_administrator {
    login_username              = azurerm_user_assigned_identity.app["bootstrap"].name
    object_id                   = azurerm_user_assigned_identity.app["bootstrap"].principal_id
    tenant_id                   = var.tenant_id
    azuread_authentication_only = true
  }
  tags = local.tags
}
resource "azurerm_mssql_database" "pilot" {
  name           = "carbonharbor-${var.data_epoch}"
  server_id      = azurerm_mssql_server.pilot.id
  sku_name       = "Basic"
  max_size_gb    = 2
  zone_redundant = false
  tags           = local.tags
}

resource "azapi_resource" "storage" {
  type      = "Microsoft.Storage/storageAccounts@2023-05-01"
  name      = local.compact
  parent_id = azurerm_resource_group.pilot.id
  location  = var.location
  body = {
    kind = "StorageV2"
    sku  = { name = "Standard_LRS" }
    properties = {
      accessTier            = "Cool"
      minimumTlsVersion     = "TLS1_2"
      allowSharedKeyAccess  = false
      allowBlobPublicAccess = false
      publicNetworkAccess   = "Disabled"
    }
  }
  tags = local.tags
}
resource "azapi_update_resource" "blob_service" {
  type        = "Microsoft.Storage/storageAccounts/blobServices@2023-05-01"
  resource_id = "${azapi_resource.storage.id}/blobServices/default"
  body        = { properties = { isVersioningEnabled = true } }
}
resource "azapi_resource" "evidence_container" {
  type      = "Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01"
  name      = "evidence"
  parent_id = azapi_update_resource.blob_service.id
  body      = { properties = { publicAccess = "None" } }
}
resource "azapi_resource" "ledger_container" {
  type      = "Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01"
  name      = "ledger-digests"
  parent_id = azapi_update_resource.blob_service.id
  body      = { properties = { publicAccess = "None" } }
}
resource "azurerm_role_assignment" "ledger_export" {
  scope                = azapi_resource.ledger_container.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.app["audit"].principal_id
}

locals {
  private_services = {
    sql  = { id = azurerm_mssql_server.pilot.id, group = "sqlServer", zone = "privatelink.database.windows.net" }
    blob = { id = azapi_resource.storage.id, group = "blob", zone = "privatelink.blob.core.windows.net" }
  }
}
resource "azurerm_private_dns_zone" "pilot" {
  for_each            = local.private_services
  name                = each.value.zone
  resource_group_name = azurerm_resource_group.pilot.name
  tags                = local.tags
}
resource "azurerm_private_dns_zone_virtual_network_link" "pilot" {
  for_each              = local.private_services
  name                  = "${local.name}-${each.key}"
  resource_group_name   = azurerm_resource_group.pilot.name
  private_dns_zone_name = azurerm_private_dns_zone.pilot[each.key].name
  virtual_network_id    = azurerm_virtual_network.pilot.id
  tags                  = local.tags
}
resource "azurerm_private_endpoint" "pilot" {
  for_each            = local.private_services
  name                = "${local.name}-${each.key}"
  location            = var.location
  resource_group_name = azurerm_resource_group.pilot.name
  subnet_id           = azurerm_subnet.private.id
  private_service_connection {
    name                           = each.key
    private_connection_resource_id = each.value.id
    subresource_names              = [each.value.group]
    is_manual_connection           = false
  }
  private_dns_zone_group {
    name                 = each.key
    private_dns_zone_ids = [azurerm_private_dns_zone.pilot[each.key].id]
  }
  tags = local.tags
}

resource "azurerm_servicebus_namespace" "pilot" {
  name                = local.name
  location            = var.location
  resource_group_name = azurerm_resource_group.pilot.name
  sku                 = "Standard"
  local_auth_enabled  = false
  minimum_tls_version = "1.2"
  tags                = local.tags
}
resource "azurerm_servicebus_queue" "work" {
  for_each                                = toset(["business"])
  name                                    = each.key
  namespace_id                            = azurerm_servicebus_namespace.pilot.id
  requires_duplicate_detection            = true
  duplicate_detection_history_time_window = "PT10M"
  lock_duration                           = "PT1M"
  max_delivery_count                      = 5
  dead_lettering_on_message_expiration    = true
}
resource "azurerm_role_assignment" "bus_sender" {
  for_each             = toset(["api"])
  scope                = azurerm_servicebus_namespace.pilot.id
  role_definition_name = "Azure Service Bus Data Sender"
  principal_id         = azurerm_user_assigned_identity.app[each.key].principal_id
}
resource "azurerm_role_assignment" "bus_receiver" {
  for_each             = toset(["business"])
  scope                = azurerm_servicebus_queue.work[each.key].id
  role_definition_name = "Azure Service Bus Data Receiver"
  principal_id         = azurerm_user_assigned_identity.app[each.key].principal_id
}
resource "azurerm_role_assignment" "blob" {
  for_each             = toset(["api", "execution"])
  scope                = azapi_resource.evidence_container.id
  role_definition_name = each.key == "execution" ? "Storage Blob Data Reader" : "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.app[each.key].principal_id
}

resource "azurerm_cognitive_account" "foundry" {
  name                          = "${local.name}-foundry"
  location                      = var.location
  resource_group_name           = azurerm_resource_group.pilot.name
  kind                          = "AIServices"
  sku_name                      = "S0"
  custom_subdomain_name         = "${local.name}-foundry"
  project_management_enabled    = true
  local_auth_enabled            = false
  public_network_access_enabled = true
  identity { type = "SystemAssigned" }
  tags = local.tags
}
resource "azapi_resource" "foundry_project" {
  type      = "Microsoft.CognitiveServices/accounts/projects@2025-06-01"
  name      = "carbon-harbor"
  parent_id = azurerm_cognitive_account.foundry.id
  location  = var.location
  identity { type = "SystemAssigned" }
  body                   = { properties = { displayName = "Carbon Harbor", description = "Bounded extraction and grounded explanation; synthetic pilot." } }
  response_export_values = ["identity.principalId"]
  tags                   = local.tags
  depends_on             = [azurerm_cognitive_deployment.extraction]
}
resource "azapi_resource" "foundry_appinsights_connection" {
  type                      = "Microsoft.CognitiveServices/accounts/projects/connections@2025-06-01"
  name                      = "${local.name}-appinsights"
  parent_id                 = azapi_resource.foundry_project.id
  schema_validation_enabled = false
  body = {
    properties = {
      category  = "AppInsights"
      target    = azurerm_application_insights.pilot.id
      authType  = "ProjectManagedIdentity"
      isDefault = true
      metadata = {
        ApiType                             = "Azure"
        ResourceId                          = azurerm_application_insights.pilot.id
        ApplicationInsightsConnectionString = azurerm_application_insights.pilot.connection_string
      }
    }
  }
}
resource "azurerm_role_assignment" "foundry_telemetry_publisher" {
  scope                = azurerm_application_insights.pilot.id
  role_definition_name = "Monitoring Metrics Publisher"
  principal_id         = azapi_resource.foundry_project.output.identity.principalId
}
resource "azurerm_role_assignment" "foundry_telemetry_reader" {
  scope                = azurerm_application_insights.pilot.id
  role_definition_name = "Reader"
  principal_id         = azapi_resource.foundry_project.output.identity.principalId
}
resource "azurerm_role_assignment" "foundry_logs_reader" {
  scope                = azurerm_log_analytics_workspace.pilot.id
  role_definition_name = "Log Analytics Reader"
  principal_id         = azapi_resource.foundry_project.output.identity.principalId
}
resource "azurerm_cognitive_deployment" "extraction" {
  name                   = "evidence"
  cognitive_account_id   = azurerm_cognitive_account.foundry.id
  version_upgrade_option = "NoAutoUpgrade"
  model {
    format  = "OpenAI"
    name    = var.model_name
    version = var.model_version
  }
  sku {
    name     = "DataZoneStandard"
    capacity = 100
  }
}
resource "azurerm_cognitive_account" "documents" {
  name                  = "${local.name}-documents"
  location              = var.location
  resource_group_name   = azurerm_resource_group.pilot.name
  kind                  = "FormRecognizer"
  sku_name              = "S0"
  custom_subdomain_name = "${local.name}-documents"
  local_auth_enabled    = false
  tags                  = local.tags
}
resource "azurerm_role_assignment" "foundry" {
  scope                = azurerm_cognitive_account.foundry.id
  role_definition_name = "Cognitive Services OpenAI User"
  principal_id         = azurerm_user_assigned_identity.app["execution"].principal_id
}
resource "azurerm_role_assignment" "documents" {
  scope                = azurerm_cognitive_account.documents.id
  role_definition_name = "Cognitive Services User"
  principal_id         = azurerm_user_assigned_identity.app["execution"].principal_id
}

resource "random_uuid" "scope" {}
resource "azuread_application" "pilot" {
  display_name     = local.name
  sign_in_audience = "AzureADMyOrg"
  owners           = local.directory_owners
  lifecycle { ignore_changes = [identifier_uris, single_page_application] }
  api {
    requested_access_token_version = 2
    oauth2_permission_scope {
      id                         = random_uuid.scope.result
      value                      = "access_as_user"
      type                       = "User"
      admin_consent_display_name = "Use the synthetic Carbon Harbor pilot"
      admin_consent_description  = "Access importer-scoped pilot actions. No real filing or purchase."
      user_consent_display_name  = "Use Carbon Harbor"
      user_consent_description   = "Access your assigned synthetic importer."
    }
  }
}
resource "azuread_application_identifier_uri" "pilot" {
  application_id = azuread_application.pilot.id
  identifier_uri = "api://${azuread_application.pilot.client_id}"
}
resource "azuread_service_principal" "pilot" {
  client_id                    = azuread_application.pilot.client_id
  app_role_assignment_required = false
  owners                       = local.directory_owners
}
resource "azuread_application_pre_authorized" "cli" {
  application_id       = azuread_application.pilot.id
  authorized_client_id = "04b07795-8ddb-461a-bbee-02f9e1bf7b46"
  permission_ids       = [random_uuid.scope.result]
}

resource "azurerm_consumption_budget_resource_group" "pilot" {
  name              = "bounded-pilot"
  resource_group_id = azurerm_resource_group.pilot.id
  amount            = var.budget_native_currency
  time_grain        = "Monthly"
  time_period { start_date = "${formatdate("YYYY-MM", plantimestamp())}-01T00:00:00Z" }
  notification {
    enabled        = true
    threshold      = 50
    operator       = "GreaterThan"
    contact_emails = [var.budget_email]
  }
  lifecycle { ignore_changes = [time_period] }
}
