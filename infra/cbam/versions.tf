terraform {
  required_version = ">= 1.10, < 2.0"
  backend "local" {}
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = ">= 4.0, < 5.0" }
    azapi   = { source = "Azure/azapi", version = ">= 2.0, < 3.0" }
    azuread = { source = "hashicorp/azuread", version = ">= 3.0, < 4.0" }
    random  = { source = "hashicorp/random", version = ">= 3.6, < 4.0" }
  }
}

provider "azurerm" {
  subscription_id                 = var.subscription_id
  tenant_id                       = var.tenant_id
  resource_provider_registrations = "none"
  features {
    resource_group { prevent_deletion_if_contains_resources = true }
    cognitive_account { purge_soft_delete_on_destroy = true }
  }
}

provider "azapi" {
  subscription_id = var.subscription_id
  tenant_id       = var.tenant_id
}

provider "azuread" { tenant_id = var.tenant_id }
