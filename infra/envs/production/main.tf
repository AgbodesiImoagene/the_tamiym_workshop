terraform {
  required_version = ">= 1.6.0"

  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "~> 2.49"
    }
  }
}

locals {
  public_hostnames = {
    web   = var.web_hostname
    app   = var.app_hostname
    admin = var.admin_hostname
    api   = var.api_hostname
  }

  # Intended cookie / CORS contract strings for app configuration (TTW-063+).
  customer_cookie_domain = var.customer_cookie_domain
  admin_cookie_domain    = var.admin_cookie_domain
  cors_allowed_origins = join(",", [
    "https://${var.web_hostname}",
    "https://${var.app_hostname}",
    "https://${var.admin_hostname}",
  ])
  paystack_webhook_url = "https://${var.api_hostname}/v1/webhooks/paystack"
}

module "labeling" {
  source = "../../modules/labeling"

  project     = var.project
  environment = var.environment_label
  managed_by  = var.managed_by
  ticket      = var.ticket
}

module "project" {
  source = "../../modules/digitalocean_project"

  name        = var.do_project_name
  description = var.do_project_description
  purpose     = var.do_project_purpose
  environment = var.do_project_environment
  is_default  = false
}

module "vpc" {
  source = "../../modules/vpc"

  name        = var.vpc_name
  region      = var.region
  ip_range    = var.vpc_ip_range
  description = var.vpc_description
}

module "firewall" {
  source = "../../modules/firewall"

  name             = var.firewall_name
  tags             = module.labeling.tag_list
  droplet_ids      = var.enable_app_droplet ? [module.droplet[0].id] : []
  ssh_source_cidrs = var.ssh_source_cidrs
  ssh_allow_all    = var.ssh_allow_all
  vpc_ip_range     = var.vpc_ip_range
}

module "reserved_ip" {
  source = "../../modules/reserved_ip"

  region = var.region
}

module "droplet" {
  count  = var.enable_app_droplet ? 1 : 0
  source = "../../modules/droplet"

  name                 = var.droplet_name
  region               = var.region
  size                 = var.droplet_size
  image                = var.droplet_image
  vpc_uuid             = module.vpc.uuid
  ssh_key_fingerprints = var.droplet_ssh_key_fingerprints
  tags                 = module.labeling.tag_list
  user_data            = file("${path.module}/../../runtime/cloud-init/droplet.yaml")
  assign_reserved_ip   = true
  reserved_ip          = module.reserved_ip.ip_address
}

module "postgres" {
  count  = var.enable_managed_postgres ? 1 : 0
  source = "../../modules/postgres"

  name                = var.postgres_name
  region              = var.region
  size                = var.postgres_size
  engine_version      = var.postgres_version
  vpc_uuid            = module.vpc.uuid
  project_id          = module.project.id
  tags                = module.labeling.tag_list
  deletion_protection = true
  maintenance_day     = var.postgres_maintenance_day
  maintenance_hour    = var.postgres_maintenance_hour
  # Trusted sources: VPC CIDR only at launch (never 0.0.0.0/0).
  # Droplet ID is attached via Cloud Firewall; DB trust remains VPC CIDR.
  firewall_rules = [
    { type = "ip_addr", value = var.vpc_ip_range }
  ]
}

module "spaces" {
  source = "../../modules/spaces_protected"

  name_prefix       = var.spaces_name_prefix
  region            = var.spaces_region
  enable_versioning = true
  cors_allowed_origins = [
    "https://${var.web_hostname}",
    "https://${var.app_hostname}",
    "https://${var.admin_hostname}",
  ]
}

module "valkey_config" {
  source = "../../modules/valkey_config"
}

# TTW-401 — nightly PostgreSQL dumps when PostgreSQL runs on the Droplet.
resource "digitalocean_spaces_bucket" "backups" {
  count  = var.backups_bucket_name == "" ? 0 : 1
  name   = var.backups_bucket_name
  region = var.spaces_region
  acl    = "private"

  versioning {
    enabled = false
  }

  lifecycle_rule {
    id      = "expire-dumps"
    enabled = true
    expiration {
      days = var.backups_retention_days
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}
