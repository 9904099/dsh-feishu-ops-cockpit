#!/usr/bin/env bash
# ==============================================================================
# One-Click Installer for DSH Isolated Sandbox Ops Agent (Container / VM / Daemon)
#
# Usage (via curl):
#   curl -fsSL https://raw.githubusercontent.com/9904099/dsh-feishu-ops-cockpit/main/install-sandbox-agent.sh | bash
#
# Custom flags:
#   curl -fsSL .../install-sandbox-agent.sh | bash -s -- \
#     --mode auto \
#     --port 18790 \
#     --bind 0.0.0.0 \
#     --id vm-prod-01 \
#     --secret "your-custom-hmac-secret"
#
# Uninstall:
#   curl -fsSL .../install-sandbox-agent.sh | bash -s -- --uninstall
# ==============================================================================
set -euo pipefail

REPO_SLUG="${OPS_REPO_SLUG:-9904099/dsh-feishu-ops-cockpit}"
REPO_BRANCH="${OPS_REPO_BRANCH:-main}"
MODE="${SANDBOX_DEPLOY_MODE:-auto}"          # auto | docker | systemd | daemon
BIND_HOST="${SANDBOX_BIND_HOST:-0.0.0.0}"
PORT="${SANDBOX_PORT:-18790}"
HOST_SHORT="$(hostname -s 2>/dev/null || hostname || echo 'node')"
SANDBOX_ID="${SANDBOX_ID:-sandbox-${HOST_SHORT}}"
SHARED_SECRET="${SANDBOX_SHARED_SECRET:-}"
DEEPSEEK_KEY="${DEEPSEEK_API_KEY:-}"
INSTALL_DIR="${SANDBOX_INSTALL_DIR:-/opt/dsh-sandbox-ops-agent}"
SERVICE_NAME="dsh-sandbox-ops-agent"
CONTAINER_NAME="dsh-sandbox-ops-agent"
UNINSTALL=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode) MODE="$2"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --bind) BIND_HOST="$2"; shift 2 ;;
    --id) SANDBOX_ID="$2"; shift 2 ;;
    --secret) SHARED_SECRET="$2"; shift 2 ;;
    --deepseek-key) DEEPSEEK_KEY="$2"; shift 2 ;;
    --install-dir) INSTALL_DIR="$2"; shift 2 ;;
    --repo) REPO_SLUG="$2"; shift 2 ;;
    --branch) REPO_BRANCH="$2"; shift 2 ;;
    --uninstall) UNINSTALL=1; shift ;;
    -h|--help)
      cat <<'EOF'
DSH Isolated Sandbox Ops Agent Installer

Options:
  --mode <auto|docker|systemd|daemon>  Deployment isolation mode (default: auto)
  --port <port>                        Listening TCP port (default: 18790)
  --bind <ip>                          Bind address (default: 0.0.0.0)
  --id <sandbox-id>                    Unique sandbox node ID
  --secret <secret>                    HMAC-SHA256 shared secret (auto-generated if omitted)
  --deepseek-key <key>                 Optional DeepSeek API key for in-sandbox LLM synthesis
  --install-dir <dir>                  Target directory (default: /opt/dsh-sandbox-ops-agent)
  --uninstall                          Stop and remove container, systemd unit, and files
EOF
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

run_priv() {
  if [[ "$(id -u)" -eq 0 ]]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    "$@"
  fi
}

log_info() { printf '\033[1;34m[ops-agent]\033[0m %s\n' "$*"; }
log_ok()   { printf '\033[1;32m[ops-agent]\033[0m %s\n' "$*"; }
log_warn() { printf '\033[1;33m[ops-agent]\033[0m %s\n' "$*"; }
log_err()  { printf '\033[1;31m[ops-agent]\033[0m %s\n' "$*" >&2; }

# ── Uninstall flow ─────────────────────────────────────────────────────────────
if [[ "$UNINSTALL" -eq 1 ]]; then
  log_info "Uninstalling DSH Sandbox Ops Agent..."
  if command -v docker >/dev/null 2>&1; then
    docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
  fi
  if command -v systemctl >/dev/null 2>&1; then
    run_priv systemctl disable --now "${SERVICE_NAME}.service" >/dev/null 2>&1 || true
    run_priv rm -f "/etc/systemd/system/${SERVICE_NAME}.service" "/etc/default/${SERVICE_NAME}"
    run_priv systemctl daemon-reload >/dev/null 2>&1 || true
  fi
  if [[ -f "${INSTALL_DIR}/agent.pid" ]]; then
    kill "$(cat "${INSTALL_DIR}/agent.pid")" >/dev/null 2>&1 || true
  fi
  run_priv rm -rf "$INSTALL_DIR"
  log_ok "Uninstalled cleanly."
  exit 0
fi

# ── Generate cryptographic HMAC secret if not supplied ────────────────────────
if [[ -z "$SHARED_SECRET" ]]; then
  if command -v openssl >/dev/null 2>&1; then
    SHARED_SECRET="$(openssl rand -hex 24)"
  elif command -v node >/dev/null 2>&1; then
    SHARED_SECRET="$(node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))")"
  else
    SHARED_SECRET="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  fi
fi

# ── Auto-detect optimal sandbox isolation mode ────────────────────────────────
check_node_22() {
  if ! command -v node >/dev/null 2>&1; then return 1; fi
  local major
  major="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
  [[ "$major" -ge 22 ]]
}

if [[ "$MODE" == "auto" ]]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    MODE="docker"
  elif [[ -d /run/systemd/system ]] && command -v systemctl >/dev/null 2>&1 && check_node_22; then
    MODE="systemd"
  elif check_node_22; then
    MODE="daemon"
  else
    log_err "Neither a running Docker daemon nor Node.js >= 22 was found."
    log_err "Install Docker (for container sandbox) or Node.js >= 22 (for VM systemd/daemon sandbox) and retry."
    exit 1
  fi
fi

log_info "Selected deployment mode: ${MODE} (id=${SANDBOX_ID}, listen=${BIND_HOST}:${PORT})"

# ── Stage sandbox-ops-agent source files ──────────────────────────────────────
SCRIPT_DIR=""
if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

run_priv mkdir -p "$INSTALL_DIR"

if [[ -n "$SCRIPT_DIR" && -f "${SCRIPT_DIR}/sandbox-ops-agent/server.mjs" ]]; then
  log_info "Copying sandbox-ops-agent from local checkout (${SCRIPT_DIR}/sandbox-ops-agent)..."
  run_priv cp -rf "${SCRIPT_DIR}/sandbox-ops-agent/." "$INSTALL_DIR/"
else
  TARBALL_URL="https://codeload.github.com/${REPO_SLUG}/tar.gz/refs/heads/${REPO_BRANCH}"
  log_info "Downloading sandbox-ops-agent from ${TARBALL_URL} ..."
  TMP_ARCHIVE="$(mktemp -d)"
  trap 'rm -rf "$TMP_ARCHIVE"' EXIT
  curl -fsSL "$TARBALL_URL" | tar -xz -C "$TMP_ARCHIVE"
  EXTRACTED_ROOT="$(find "$TMP_ARCHIVE" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
  if [[ -z "$EXTRACTED_ROOT" || ! -f "${EXTRACTED_ROOT}/sandbox-ops-agent/server.mjs" ]]; then
    log_err "Downloaded archive does not contain sandbox-ops-agent/server.mjs"
    exit 1
  fi
  run_priv cp -rf "${EXTRACTED_ROOT}/sandbox-ops-agent/." "$INSTALL_DIR/"
fi

# ── Launch in selected isolation mode ─────────────────────────────────────────
ISOLATION_LABEL="vm"

if [[ "$MODE" == "docker" ]]; then
  ISOLATION_LABEL="container"
  log_info "Building hardened sandbox container image..."
  docker build -t dsh-sandbox-ops-agent:latest "$INSTALL_DIR"
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
  log_info "Starting hardened container (${CONTAINER_NAME})..."
  docker run -d \
    --name "$CONTAINER_NAME" \
    --restart unless-stopped \
    -p "${BIND_HOST}:${PORT}:18790" \
    -e SANDBOX_BIND_HOST="0.0.0.0" \
    -e SANDBOX_PORT="18790" \
    -e SANDBOX_ID="${SANDBOX_ID}" \
    -e SANDBOX_SHARED_SECRET="${SHARED_SECRET}" \
    -e DEEPSEEK_API_KEY="${DEEPSEEK_KEY}" \
    --read-only \
    --tmpfs /tmp:size=64m,noexec,nosuid,nodev \
    --cap-drop ALL \
    --security-opt no-new-privileges:true \
    --pids-limit 128 \
    --memory 256m \
    --cpus 0.50 \
    dsh-sandbox-ops-agent:latest >/dev/null

elif [[ "$MODE" == "systemd" ]]; then
  ISOLATION_LABEL="vm"
  if ! check_node_22; then
    log_err "systemd mode requires Node.js >= 22 on PATH."
    exit 1
  fi
  NODE_BIN="$(command -v node)"
  if ! id -u opsagent >/dev/null 2>&1; then
    run_priv useradd --system --no-create-home --shell /usr/sbin/nologin opsagent
  fi
  run_priv chown -R opsagent:opsagent "$INSTALL_DIR"

  ENV_FILE="/etc/default/${SERVICE_NAME}"
  run_priv bash -c "umask 077 && cat > '${ENV_FILE}' <<EOF
SANDBOX_BIND_HOST=${BIND_HOST}
SANDBOX_PORT=${PORT}
SANDBOX_ID=${SANDBOX_ID}
SANDBOX_SHARED_SECRET=${SHARED_SECRET}
DEEPSEEK_API_KEY=${DEEPSEEK_KEY}
EOF"

  UNIT_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
  run_priv bash -c "cat > '${UNIT_FILE}' <<EOF
[Unit]
Description=DSH Isolated Sandbox Ops Agent Daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=opsagent
Group=opsagent
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${NODE_BIN} ${INSTALL_DIR}/server.mjs
Restart=on-failure
RestartSec=3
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
EOF"

  run_priv systemctl daemon-reload
  run_priv systemctl enable --now "${SERVICE_NAME}.service"

elif [[ "$MODE" == "daemon" ]]; then
  ISOLATION_LABEL="vm"
  if ! check_node_22; then
    log_err "daemon mode requires Node.js >= 22 on PATH."
    exit 1
  fi
  if [[ -f "${INSTALL_DIR}/agent.pid" ]]; then
    kill "$(cat "${INSTALL_DIR}/agent.pid")" >/dev/null 2>&1 || true
    rm -f "${INSTALL_DIR}/agent.pid"
  fi
  ENV_LOCAL="${INSTALL_DIR}/.ops-agent.env"
  (umask 077 && cat > "$ENV_LOCAL" <<EOF
SANDBOX_BIND_HOST=${BIND_HOST}
SANDBOX_PORT=${PORT}
SANDBOX_ID=${SANDBOX_ID}
SANDBOX_SHARED_SECRET=${SHARED_SECRET}
DEEPSEEK_API_KEY=${DEEPSEEK_KEY}
EOF
  )
  nohup env \
    SANDBOX_BIND_HOST="${BIND_HOST}" \
    SANDBOX_PORT="${PORT}" \
    SANDBOX_ID="${SANDBOX_ID}" \
    SANDBOX_SHARED_SECRET="${SHARED_SECRET}" \
    DEEPSEEK_API_KEY="${DEEPSEEK_KEY}" \
    node "${INSTALL_DIR}/server.mjs" > "${INSTALL_DIR}/agent.log" 2>&1 &
  echo $! > "${INSTALL_DIR}/agent.pid"
else
  log_err "Unsupported --mode '${MODE}'. Choose auto, docker, systemd, or daemon."
  exit 1
fi

# ── Verify live /healthz readiness ────────────────────────────────────────────
HEALTH_HOST="127.0.0.1"
if [[ "$BIND_HOST" != "0.0.0.0" && "$BIND_HOST" != "::" ]]; then
  HEALTH_HOST="$BIND_HOST"
fi

READY=0
for _ in $(seq 1 25); do
  if curl -fsS "http://${HEALTH_HOST}:${PORT}/healthz" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.3
done

if [[ "$READY" -ne 1 ]]; then
  log_err "Sandbox Ops Agent did not pass /healthz check on http://${HEALTH_HOST}:${PORT}/healthz"
  exit 1
fi

ADVERTISED_IP="$BIND_HOST"
if [[ "$ADVERTISED_IP" == "0.0.0.0" ]]; then
  ADVERTISED_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo '127.0.0.1')"
  [[ -z "$ADVERTISED_IP" ]] && ADVERTISED_IP="127.0.0.1"
fi

echo ""
log_ok "DSH Sandbox Ops Agent is up and verified!"
cat <<EOF
================================================================================
  复制以下节点信息填入 DSH 左侧栏「运维驾驶舱 -> 沙箱与飞书配置」:
--------------------------------------------------------------------------------
  节点 ID (Sandbox ID)          : ${SANDBOX_ID}
  沙箱隔离形态 (Kind)           : ${ISOLATION_LABEL}  (部署模式: ${MODE})
  沙箱地址 (Endpoint URL)       : http://${ADVERTISED_IP}:${PORT}
  HMAC 共享密钥 (Shared Secret) : ${SHARED_SECRET}
--------------------------------------------------------------------------------
  健康检查 : curl -s http://${HEALTH_HOST}:${PORT}/healthz
  一键卸载 : curl -fsSL https://raw.githubusercontent.com/${REPO_SLUG}/${REPO_BRANCH}/install-sandbox-agent.sh | bash -s -- --install-dir ${INSTALL_DIR} --uninstall
================================================================================
EOF
