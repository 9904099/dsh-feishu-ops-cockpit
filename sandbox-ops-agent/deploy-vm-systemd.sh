#!/usr/bin/env bash
# Deploy sandbox-ops-agent inside an isolated Linux VM (KVM / Firecracker / Cloud VM)
# with systemd kernel-level sandboxing (ProtectSystem, PrivateTmp, NoNewPrivileges).
set -euo pipefail

INSTALL_DIR="/opt/dsh-sandbox-ops-agent"
SERVICE_FILE="/etc/systemd/system/dsh-sandbox-ops-agent.service"

if ! id -u opsagent >/dev/null 2>&1; then
  sudo useradd --system --no-create-home --shell /usr/sbin/nologin opsagent
fi

sudo mkdir -p "$INSTALL_DIR"
sudo cp -r package.json server.mjs src "$INSTALL_DIR/"
sudo chown -R opsagent:opsagent "$INSTALL_DIR"

cat <<'EOF' | sudo tee "$SERVICE_FILE" >/dev/null
[Unit]
Description=DSH Isolated Sandbox Ops Agent Daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=opsagent
Group=opsagent
WorkingDirectory=/opt/dsh-sandbox-ops-agent
Environment="SANDBOX_BIND_HOST=0.0.0.0"
Environment="SANDBOX_PORT=18790"
Environment="SANDBOX_ID=vm-sandbox-01"
EnvironmentFile=-/etc/default/dsh-sandbox-ops-agent
ExecStart=/usr/bin/env node /opt/dsh-sandbox-ops-agent/server.mjs
Restart=on-failure
RestartSec=3

# Kernel & systemd sandboxing
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
LockPersonality=true
MemoryMax=256M
TasksMax=128

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
echo "Installed systemd unit at $SERVICE_FILE."
echo "Configure SANDBOX_SHARED_SECRET in /etc/default/dsh-sandbox-ops-agent, then run:"
echo "  sudo systemctl enable --now dsh-sandbox-ops-agent"
