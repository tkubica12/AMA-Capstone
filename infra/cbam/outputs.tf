output "resource_group" { value = azurerm_resource_group.pilot.name }
output "registry" { value = azurerm_container_registry.pilot.login_server }
output "registry_name" { value = azurerm_container_registry.pilot.name }
output "sql_server" { value = azurerm_mssql_server.pilot.fully_qualified_domain_name }
output "foundry_endpoint" { value = azurerm_cognitive_account.foundry.endpoint }
output "document_endpoint" { value = azurerm_cognitive_account.documents.endpoint }
output "application_client_id" { value = azuread_application.pilot.client_id }
output "tenant_id" { value = var.tenant_id }
