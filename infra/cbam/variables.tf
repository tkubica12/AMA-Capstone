variable "subscription_id" {
  type = string
}
variable "tenant_id" {
  type = string
}
variable "operator_object_id" {
  type        = string
  description = "Existing signed-in human, assigned roles only on this new pilot application."
}
variable "expires_at" {
  type        = string
  description = "UTC seven-day demo expiry. Also enforced before paid work and by the automatic cleanup schedule."
  validation {
    condition     = can(timeadd(var.expires_at, "0s"))
    error_message = "Supply an RFC 3339 UTC expiry timestamp."
  }
}
variable "location" {
  type    = string
  default = "swedencentral"
}
variable "run_id" {
  type        = string
  description = "Lowercase unique deployment identifier. Every owned resource is tagged."
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,25}$", var.run_id))
    error_message = "Use 3-26 lowercase characters, starting with a letter."
  }
}
variable "image_digest" {
  type        = string
  default     = ""
  description = "Immutable ACR image digest. Empty provisions dependencies without application containers."
}
variable "bootstrap_only" {
  type        = bool
  default     = true
  description = "Deploy the schema job before starting application identities."
}
variable "enable_automatic_cleanup" {
  type        = bool
  default     = true
  description = "Scheduled cleanup job, its identity/roles and the tenant-admin Graph Application.ReadWrite.OwnedBy grant. False only when that consent is unavailable: nothing deletes the demo at expires_at, so the operator must run a reviewed terraform plan -destroy. Paid work is still refused after expires_at."
}
variable "enable_cleanup_probe" {
  type        = bool
  default     = false
  description = "Temporary owned resource-group/Entra deletion proof. Disable after verifying actual deletion. Ignored unless enable_automatic_cleanup is true."
}
variable "model_name" {
  type        = string
  default     = "gpt-6-luna"
  description = "Model of the `evidence` deployment; also the application's MODEL_FAMILY request semantics. gpt-4.1-mini (2025-04-14) is the explicit rollback."
  validation {
    condition     = contains(["gpt-6-luna", "gpt-4.1-mini"], var.model_name)
    error_message = "Only model families with explicit, tested request semantics are supported."
  }
}
variable "model_version" {
  type        = string
  default     = "2026-09-22"
  description = "Pinned version tested with the family's request semantics."
  validation {
    condition = (var.model_name == "gpt-6-luna" && var.model_version == "2026-09-22") || (
    var.model_name == "gpt-4.1-mini" && var.model_version == "2025-04-14")
    error_message = "Use gpt-6-luna 2026-09-22, or gpt-4.1-mini 2025-04-14 for rollback; change name and version together."
  }
}
variable "budget_native_currency" {
  type        = number
  default     = 1000
  description = "Conservative Azure alert in billing currency, NOT a hard cap or EUR conversion."
}
variable "budget_email" {
  type        = string
  description = "Private operator email for cost alerts. Pass through ignored tfvars or TF_VAR; never commit it."
  sensitive   = true
}
variable "extra_permissions" {
  description = "Additional Entra object ID -> scoped role allowlist entries (e.g., read-only Agent User OIDs for Barnacle and Albatross)."
  type        = map(list(string))
  default     = {}
}

variable "reviewer_passcode" {
  description = "Optional evaluator read-only passcode for Azure mode (empty disables passcode login; writes always require Entra ID)."
  type        = string
  default     = ""
  sensitive   = true
}

variable "data_epoch" {
  description = "Disposable SQL database and business task-hub generation. Changing it destroys synthetic data/history."
  type        = string
  default     = "ledger-v1"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,20}$", var.data_epoch))
    error_message = "Use an explicit lowercase demo data generation."
  }
}
