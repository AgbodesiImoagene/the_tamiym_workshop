# TTW-402 — Apply Droplet hardening and allow key-only SSH from anywhere

**Epic:** 06 — Production infrastructure as code  
**Status:** In review  
**Risk:** High  
**Blocked by:** None  
**Blocks:** None

## Background

- `infra/runtime/cloud-init/droplet.yaml` held UTF-8 em dashes. DigitalOcean's metadata service
  garbled them, cloud-init logged `unacceptable character #x0080` and skipped the whole file, so the
  production Droplet came up without the TTW-065 hardening: fail2ban off, no sshd drop-in,
  `PermitRootLogin yes`.
- The sshd drop-in was named `99-*`, but sshd keeps the first value it reads and the image ships
  `50-cloud-init.conf` and `60-cloudimg-settings.conf`, so even a parsed file could lose.
- SSH was limited to one operator IP. The owner and the developer have changing IPs, and the owner
  asked (2026-12-26) to open SSH to every address for whoever holds an authorised key.

## Proposal

- Cloud-init is ASCII-only; the drop-in is `10-tamiym-hardening.conf`.
- New firewall input `ssh_allow_all` (default `false`): when `true`, TCP/22 accepts `0.0.0.0/0` and
  `::/0`. `ssh_source_cidrs` keeps its validation. Production sets it `true` (owner decision).
- `assert-network-invariants` accepts public SSH only in that exact conditional form, and only while
  cloud-init keeps `PasswordAuthentication no`, `PermitRootLogin prohibit-password`, fail2ban and
  ASCII-only content.

Rejected: Tailscale or a bastion (new account or cost); keeping the allowlist (operators lock
themselves out when their IP changes).

## Invariants

- SSH accepts keys only; passwords and keyboard-interactive are off; root needs a key.
- Every other inbound rule is unchanged; data ports stay closed.

## Verification evidence

- Live Droplet after applying the corrected file: `sshd -T` → `permitrootlogin without-password`,
  `passwordauthentication no`, `allowtcpforwarding no`; fail2ban and unattended-upgrades active;
  key login still works.
- `bash infra/scripts/validate-all.sh` → `all infra validations passed`.
- Negative checks: with `PasswordAuthentication yes` in cloud-init the policy fails
  (`ssh_allow_all needs cloud-init hardening`); a literal `["0.0.0.0/0"]` SSH source fails
  (`SSH (port 22) must not be open to 0.0.0.0/0`).
- `tofu apply` (production): 0 added, 1 changed (firewall SSH sources), 0 destroyed.

## Completion summary

Pending review.
