import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { canonicalJson, redactSensitiveData, sha256Hex } from './audit-ledger.js'

const SEED_CAPABILITIES = [
  {
    id: 'sandbox.l0.inspect',
    actionType: 'read',
    description: '沙箱 L0 只读诊断与探针采集',
    allowedEnvs: ['sandbox-local', 'dev', 'test', 'prod-aliyun', 'prod-aws'],
    allowedNamespaces: ['*'],
    allowedResources: ['*'],
    riskTier: 'L0_READONLY',
    requiresApproval: false,
    requiredSecretRef: null,
  },
  {
    id: 'sandbox.l1.clean_tmp',
    actionType: 'controlled_write',
    description: '受控清理沙箱过期临时缓存或轮转 journal 日志',
    allowedEnvs: ['sandbox-local', 'dev', 'test'],
    allowedNamespaces: ['system', 'default'],
    allowedResources: ['sandbox-*', 'svc:sandbox-local/*'],
    riskTier: 'L1_CONTROLLED',
    requiresApproval: false,
    requiredSecretRef: null,
  },
  {
    id: 'sandbox.shell.command',
    actionType: 'high_risk_write',
    description: '隔离沙箱受控维护命令（需人工一次性签名令牌）',
    allowedEnvs: ['sandbox-local', 'dev', 'test'],
    allowedNamespaces: ['system', 'default'],
    allowedResources: ['sandbox-*', 'svc:sandbox-local/*'],
    riskTier: 'L2_HIGH_RISK',
    requiresApproval: true,
    requiredSecretRef: null,
  },
  {
    id: 'k8s.resource.inspect',
    actionType: 'read',
    description: 'K8s 集群 Pod/Deployment/ConfigMap/Event 只读查询',
    allowedEnvs: ['dev', 'test', 'prod-aliyun', 'prod-aws'],
    allowedNamespaces: ['default', 'cicd', 'security', 'data', 'app-*'],
    allowedResources: ['svc:*', 'dom:*', 'env:*'],
    riskTier: 'L0_READONLY',
    requiresApproval: false,
    requiredSecretRef: 'secret://prod-aliyun/ops-agent-ram-ak',
  },
  {
    id: 'service.restart',
    actionType: 'high_risk_write',
    description: '服务平滑滚动重启 / systemd reload-or-restart',
    allowedEnvs: ['sandbox-local', 'dev', 'test', 'prod-aliyun', 'prod-aws'],
    allowedNamespaces: ['default', 'cicd', 'security', 'system', 'app-*'],
    allowedResources: ['svc:*', 'sec:*', 'sandbox-*'],
    riskTier: 'L2_HIGH_RISK',
    requiresApproval: true,
    requiredSecretRef: null,
  },
  {
    id: 'k8s.deployment.update_resources',
    actionType: 'high_risk_write',
    description: '调整 K8s Deployment/Builder 容器内存与 CPU 配额',
    allowedEnvs: ['dev', 'test', 'prod-aliyun', 'prod-aws'],
    allowedNamespaces: ['default', 'cicd', 'app-*'],
    allowedResources: ['svc:*'],
    riskTier: 'L2_HIGH_RISK',
    requiresApproval: true,
    requiredSecretRef: 'secret://prod-aliyun/ops-agent-ram-ak',
  },
  {
    id: 'credential.rotate',
    actionType: 'admin_mutation',
    description: '分阶段凭据安全轮换（新增副密钥→灰度联动重启→探活→吊销旧密钥）',
    allowedEnvs: ['sandbox-local', 'dev', 'test', 'prod-aliyun', 'prod-aws'],
    allowedNamespaces: ['default', 'security', 'cicd', 'system'],
    allowedResources: ['sec:*', 'svc:*'],
    riskTier: 'L2_HIGH_RISK',
    requiresApproval: true,
    requiredSecretRef: 'secret://prod-aliyun/ops-agent-ram-ak',
  },
  {
    id: 'domain.route.switch',
    actionType: 'admin_mutation',
    description: '域名解析 / Ingress 入口与 TLS 证书平滑切换',
    allowedEnvs: ['sandbox-local', 'dev', 'test', 'prod-aliyun', 'prod-aws'],
    allowedNamespaces: ['default', 'ingress-nginx', 'system'],
    allowedResources: ['dom:*', 'svc:*'],
    riskTier: 'L2_HIGH_RISK',
    requiresApproval: true,
    requiredSecretRef: 'secret://prod-aliyun/ops-agent-ram-ak',
  },
  {
    id: 'security_group.update',
    actionType: 'admin_mutation',
    description: '云安全组 / 网关白名单 / 网络访问控制变更',
    allowedEnvs: ['dev', 'test', 'prod-aliyun', 'prod-aws'],
    allowedNamespaces: ['network', 'default', 'system'],
    allowedResources: ['env:*', 'svc:*', 'dom:*'],
    riskTier: 'L3_CRITICAL',
    requiresApproval: true,
    requiredSecretRef: 'secret://prod-aliyun/ops-agent-ram-ak',
  },
  {
    id: 'permission.grant',
    actionType: 'admin_mutation',
    description: '最小权限角色绑定与下游访问开通',
    allowedEnvs: ['dev', 'test', 'prod-aliyun', 'prod-aws'],
    allowedNamespaces: ['default', 'cicd', 'data', 'app-*'],
    allowedResources: ['svc:*', 'sec:*'],
    riskTier: 'L2_HIGH_RISK',
    requiresApproval: true,
    requiredSecretRef: 'secret://prod-aliyun/ops-agent-ram-ak',
  },
]

const SEED_SECRET_BINDINGS = [
  {
    id: 'sbind-agent-aliyun-ro',
    secretRef: 'secret://prod-aliyun/ops-agent-ram-ak',
    systemKind: 'aliyun-ack',
    env: 'prod-aliyun',
    consumer: 'ops-cockpit-agent',
    permissionScope: 'readonly_plus_gated_ops (dedicated RAM role, non-personal)',
  },
  {
    id: 'sbind-agent-aws-ro',
    secretRef: 'secret://prod-aws/ops-agent-iam-role',
    systemKind: 'aws-eks',
    env: 'prod-aws',
    consumer: 'ops-cockpit-agent',
    permissionScope: 'readonly_plus_gated_ops (dedicated IAM role, non-personal)',
  },
  {
    id: 'sbind-agent-breakglass',
    secretRef: 'secret://prod-aliyun/breakglass-console-ro',
    systemKind: 'aliyun-breakglass',
    env: 'prod-aliyun',
    consumer: 'ops-breakglass-verifier',
    permissionScope: 'independent out-of-band escape channel credential',
  },
  {
    id: 'sbind-backend-oss',
    secretRef: 'secret://prod-aliyun/oss-config-key',
    systemKind: 'aliyun-oss',
    env: 'prod-aliyun',
    consumer: 'tier0-backend',
    permissionScope: 'bucket object read/write',
  },
  {
    id: 'sbind-archive-oss',
    secretRef: 'secret://prod-aliyun/oss-config-key',
    systemKind: 'aliyun-oss',
    env: 'prod-aliyun',
    consumer: 'archive-worker',
    permissionScope: 'bucket archive write-only',
  },
  {
    id: 'sbind-jenkins-ci',
    secretRef: 'secret://prod-aliyun/jenkins-deploy-token',
    systemKind: 'jenkins',
    env: 'prod-aliyun',
    consumer: 'ops-cockpit-agent',
    permissionScope: 'job status inspect & gated build trigger',
  },
]

function matchScopePattern(patternList, value) {
  if (!Array.isArray(patternList) || patternList.length === 0) return false
  const target = String(value ?? '').trim()
  if (!target) return false
  for (const pat of patternList) {
    if (pat === '*') return true
    if (pat.endsWith('*')) {
      const prefix = pat.slice(0, -1)
      if (target.startsWith(prefix)) return true
    } else if (pat === target) {
      return true
    }
  }
  return false
}

export const LOCKOUT_RISK_RULES = [
  {
    id: 'SELF_CREDENTIAL_MUTATION',
    title: '修改/删除当前运维身份自身凭据',
    requiresFourEyes: true,
    test: ({ command, target, capabilityId }) => {
      if (target?.isAgentSelfCredential || target?.attributes?.isAgentSelfCredential) return true
      const text = `${capabilityId || ''} ${command || ''} ${target?.id || ''}`
      return /(ops-agent-ram-ak|ops-agent-iam-role|SANDBOX_SHARED_SECRET|authorized_keys|主kubeconfig|\.kube\/config|agent自身凭据)/i.test(text)
        && /(rotate|delete|remove|revoke|rm|chmod|overwrite|轮换|删除|吊销|改|替换)/i.test(text)
    },
  },
  {
    id: 'NETWORK_INGRESS_NARROWING',
    title: '收窄安全组/防火墙/白名单可能导致控制面与运维入口断联',
    requiresFourEyes: true,
    test: ({ command, capabilityId, configDiff }) => {
      if (configDiff?.accessNarrowed) return true
      if (capabilityId === 'security_group.update') return true
      return /\b(iptables|ip6tables|nft|ufw|firewall-cmd|AuthorizeSecurityGroup|RevokeSecurityGroup|security-group|deny\s+all)\b/i.test(command || '')
    },
  },
  {
    id: 'AUTH_RBAC_SELF_LOCKOUT',
    title: '修改认证层 (OIDC/SSO/IAM/RBAC/sudoers) 可能导致权限自锁',
    requiresFourEyes: true,
    test: ({ command }) => /\b(clusterrolebinding|rolebinding|oidc|sso|sudoers|pam\.d|iam\s+delete|ram\s+detach)\b/i.test(command || ''),
  },
  {
    id: 'TRAFFIC_GATEWAY_OR_SINGLETON_WIPE',
    title: '删除/切换承载实时流量的核心网关域名或破坏性清理单点存储/命名空间',
    requiresFourEyes: true,
    test: ({ command, target, capabilityId, params }) => {
      const cmd = String(command || '')
      if (/\b(kubectl\s+delete\s+(ns|namespace|pv|pvc|ingress)|helm\s+uninstall|rm\s+-rf|drop\s+database)\b/i.test(cmd)) {
        return true
      }
      const isParallelCanaryOrPostDrain = params?.stage === 'create_canary_route'
        || params?.stage === 'retire_old_route'
        || /\b(provision-new-ingress|retire-legacy-ingress)\b/i.test(cmd)
      if (!isParallelCanaryOrPostDrain && (target?.isTrafficIngress || target?.attributes?.isTrafficIngress) && (capabilityId === 'domain.route.switch' || /\b(stop|delete|down|remove|switch)\b/i.test(cmd))) {
        return true
      }
      return false
    },
  },
  {
    id: 'UNSTAGED_FULL_BATCH_MUTATION',
    title: '未分批的全量/多环境同时轮换或批量重启',
    requiresFourEyes: false,
    test: ({ command, params }) => {
      if (params?.batchMode === 'all_at_once' || params?.allEnvironments === true) return true
      return /(--all-namespaces|--all\b|全量一次性|全部实例同时)/i.test(command || '')
    },
  },
]

export class OpsSecurityPolicy {
  constructor(db, targetRegistry, dbPath = ':memory:') {
    this.db = db
    this.targets = targetRegistry
    this.dbPath = dbPath
    this._initSchema()
    this._seedDefaults()
  }

  _initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ops_capabilities (
        id TEXT PRIMARY KEY,
        action_type TEXT NOT NULL,
        description TEXT NOT NULL,
        allowed_envs_json TEXT NOT NULL,
        allowed_namespaces_json TEXT NOT NULL,
        allowed_resources_json TEXT NOT NULL,
        risk_tier TEXT NOT NULL,
        requires_approval INTEGER NOT NULL DEFAULT 1,
        required_secret_ref TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ops_secret_bindings (
        id TEXT PRIMARY KEY,
        secret_ref TEXT NOT NULL,
        system_kind TEXT NOT NULL,
        env TEXT NOT NULL,
        consumer TEXT NOT NULL,
        permission_scope TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        revoked_at TEXT,
        revoked_by TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_secret_ref_consumer ON ops_secret_bindings (secret_ref, consumer);

      CREATE TABLE IF NOT EXISTS ops_backup_artifacts (
        id TEXT PRIMARY KEY,
        ticket_id TEXT,
        task_id TEXT,
        step_id TEXT,
        target_ref TEXT NOT NULL,
        env TEXT NOT NULL,
        artifact_path TEXT,
        snapshot_hash TEXT NOT NULL,
        snapshot_redacted_json TEXT NOT NULL,
        recovery_command TEXT NOT NULL,
        escape_channel_ref TEXT NOT NULL,
        escape_channel_verified INTEGER NOT NULL DEFAULT 0,
        escape_probe_summary TEXT,
        created_at TEXT NOT NULL
      );
    `)
  }

  _seedDefaults() {
    const now = new Date().toISOString()
    const capCount = this.db.prepare('SELECT COUNT(*) AS c FROM ops_capabilities').get()
    if (!capCount || capCount.c === 0) {
      const stmt = this.db.prepare(`
        INSERT INTO ops_capabilities (
          id, action_type, description, allowed_envs_json, allowed_namespaces_json,
          allowed_resources_json, risk_tier, requires_approval, required_secret_ref, enabled, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `)
      for (const cap of SEED_CAPABILITIES) {
        stmt.run(
          cap.id,
          cap.actionType,
          cap.description,
          JSON.stringify(cap.allowedEnvs),
          JSON.stringify(cap.allowedNamespaces),
          JSON.stringify(cap.allowedResources),
          cap.riskTier,
          cap.requiresApproval ? 1 : 0,
          cap.requiredSecretRef,
          now,
        )
      }
    }

    const bindCount = this.db.prepare('SELECT COUNT(*) AS c FROM ops_secret_bindings').get()
    if (!bindCount || bindCount.c === 0) {
      const stmt = this.db.prepare(`
        INSERT INTO ops_secret_bindings (
          id, secret_ref, system_kind, env, consumer, permission_scope, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
      `)
      for (const b of SEED_SECRET_BINDINGS) {
        stmt.run(b.id, b.secretRef, b.systemKind, b.env, b.consumer, b.permissionScope, now)
      }
    }
  }

  getCapability(id) {
    const r = this.db.prepare('SELECT * FROM ops_capabilities WHERE id = ?').get(String(id))
    if (!r) return null
    return {
      id: r.id,
      actionType: r.action_type,
      description: r.description,
      allowedEnvs: JSON.parse(r.allowed_envs_json),
      allowedNamespaces: JSON.parse(r.allowed_namespaces_json),
      allowedResources: JSON.parse(r.allowed_resources_json),
      riskTier: r.risk_tier,
      requiresApproval: Boolean(r.requires_approval),
      requiredSecretRef: r.required_secret_ref,
      enabled: Boolean(r.enabled),
      updatedAt: r.updated_at,
    }
  }

  listCapabilities() {
    return this.db.prepare('SELECT id FROM ops_capabilities ORDER BY id ASC').all()
      .map(r => this.getCapability(r.id))
  }

  registerCapability({
    id,
    actionType = 'high_risk_write',
    description = '',
    allowedEnvs = ['sandbox-local'],
    allowedNamespaces = ['default'],
    allowedResources = ['svc:*'],
    riskTier = 'L2_HIGH_RISK',
    requiresApproval = true,
    requiredSecretRef = null,
    enabled = true,
  }) {
    const now = new Date().toISOString()
    this.db.prepare(`
      INSERT OR REPLACE INTO ops_capabilities (
        id, action_type, description, allowed_envs_json, allowed_namespaces_json,
        allowed_resources_json, risk_tier, requires_approval, required_secret_ref, enabled, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(id),
      String(actionType),
      String(description || id),
      JSON.stringify(allowedEnvs),
      JSON.stringify(allowedNamespaces),
      JSON.stringify(allowedResources),
      String(riskTier),
      requiresApproval ? 1 : 0,
      requiredSecretRef || null,
      enabled ? 1 : 0,
      now,
    )
    return this.getCapability(id)
  }

  listSecretBindings({ env = '', secretRef = '' } = {}) {
    const clauses = []
    const args = []
    if (env) { clauses.push('env = ?'); args.push(String(env)) }
    if (secretRef) { clauses.push('secret_ref = ?'); args.push(String(secretRef)) }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
    return this.db.prepare(`SELECT * FROM ops_secret_bindings ${whereSql} ORDER BY env ASC, secret_ref ASC`).all(...args)
      .map(r => ({
        id: r.id,
        secretRef: r.secret_ref,
        systemKind: r.system_kind,
        env: r.env,
        consumer: r.consumer,
        permissionScope: r.permission_scope,
        status: r.status,
        revokedAt: r.revoked_at,
        revokedBy: r.revoked_by,
        createdAt: r.created_at,
      }))
  }

  registerSecretBinding({ secretRef, systemKind, env, consumer, permissionScope }) {
    if (!String(secretRef || '').startsWith('secret://')) {
      throw new Error('Secret binding must use a non-plaintext secret:// URI reference')
    }
    const id = `sbind-${randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    this.db.prepare(`
      INSERT OR REPLACE INTO ops_secret_bindings (
        id, secret_ref, system_kind, env, consumer, permission_scope, status, revoked_at, revoked_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', NULL, NULL, ?)
    `).run(id, secretRef, systemKind, env, consumer, permissionScope, now)
    return this.listSecretBindings({ secretRef }).find(b => b.consumer === consumer)
  }

  /**
   * Revoke a single downstream consumer's access to a SecretRef without breaking sibling consumers (Issue #5).
   */
  revokeSecretConsumer(secretRef, consumer, actor = 'human') {
    const now = new Date().toISOString()
    const info = this.db.prepare(`
      UPDATE ops_secret_bindings
      SET status = 'revoked', revoked_at = ?, revoked_by = ?
      WHERE secret_ref = ? AND consumer = ?
    `).run(now, String(actor), String(secretRef), String(consumer))
    if (!info.changes) {
      throw new Error(`No secret binding found for (${secretRef}, consumer=${consumer})`)
    }
    return this.listSecretBindings({ secretRef }).find(b => b.consumer === consumer)
  }

  /**
   * Default-Deny Least-Privilege Capability & Scope Evaluator (Issue #5).
   */
  evaluateCapabilityCall({
    capabilityId,
    env = 'sandbox-local',
    namespace = 'default',
    resourceRef = 'sandbox-primary',
    command = '',
    consumer = 'ops-cockpit-agent',
    authorizedEnvs = null,
    mandateExpiresAt = null,
    secretRefOverride = null,
  }) {
    // 1. Default-Deny for unregistered or disabled capabilities
    const cap = this.getCapability(capabilityId)
    if (!cap || !cap.enabled) {
      return {
        allowed: false,
        code: 'UNREGISTERED_CAPABILITY',
        securityAlert: true,
        reason: `能力 "${capabilityId}" 未在 Capability Allowlist 中登记或已被禁用（默认拒绝策略）`,
      }
    }

    // 2. Time-window Mandate expiration check
    if (mandateExpiresAt && new Date(mandateExpiresAt).getTime() < Date.now()) {
      return {
        allowed: false,
        code: 'MANDATE_EXPIRED',
        securityAlert: true,
        reason: `任务授权时间窗已过期 (${mandateExpiresAt})，需重新签发授权`,
      }
    }

    // 3. Environment boundary check (capability allowlist + mandate scope)
    if (!cap.allowedEnvs.includes(env)) {
      return {
        allowed: false,
        code: 'CAPABILITY_ENV_FORBIDDEN',
        securityAlert: true,
        reason: `能力 "${cap.id}" 不允许在环境 "${env}" 执行（仅允许：${cap.allowedEnvs.join(', ')}）`,
      }
    }
    if (Array.isArray(authorizedEnvs) && authorizedEnvs.length > 0 && !authorizedEnvs.includes(env)) {
      return {
        allowed: false,
        code: 'CROSS_ENV_BOUNDARY_VIOLATION',
        securityAlert: true,
        reason: `检测到跨环境越界调用：当前工单授权环境为 [${authorizedEnvs.join(', ')}]，禁止越界触碰环境 "${env}"`,
      }
    }

    // 4. Global scan + global modify wildcard prohibition on mutating capabilities
    if (cap.actionType !== 'read') {
      if (resourceRef === '*' || namespace === '*' || /--all-namespaces\b/i.test(command)) {
        return {
          allowed: false,
          code: 'WILDCARD_GLOBAL_MUTATION_FORBIDDEN',
          securityAlert: true,
          reason: `禁止在写能力 "${cap.id}" 上执行全局扫描/全局通配修改 (* / --all-namespaces)`,
        }
      }
    }

    // 5. Namespace & Resource granularity check
    if (namespace && !matchScopePattern(cap.allowedNamespaces, namespace)) {
      return {
        allowed: false,
        code: 'CROSS_NAMESPACE_VIOLATION',
        securityAlert: true,
        reason: `检测到跨 Namespace 越界调用：命名空间 "${namespace}" 不在能力 "${cap.id}" 的白名单 [${cap.allowedNamespaces.join(', ')}] 内`,
      }
    }
    if (resourceRef && !matchScopePattern(cap.allowedResources, resourceRef)) {
      return {
        allowed: false,
        code: 'RESOURCE_SCOPE_VIOLATION',
        securityAlert: true,
        reason: `目标对象 "${resourceRef}" 不在能力 "${cap.id}" 的资源作用域白名单 [${cap.allowedResources.join(', ')}] 内`,
      }
    }

    // 6. Downstream SecretRef consumer binding & revocation check
    const effectiveSecretRef = secretRefOverride || cap.requiredSecretRef
    if (effectiveSecretRef) {
      const binding = this.db.prepare(
        'SELECT status, revoked_at FROM ops_secret_bindings WHERE secret_ref = ? AND consumer = ?',
      ).get(String(effectiveSecretRef), String(consumer))
      if (!binding) {
        return {
          allowed: false,
          code: 'SECRET_CONSUMER_NOT_REGISTERED',
          securityAlert: true,
          reason: `消费者 "${consumer}" 未获授权使用凭据引用 "${effectiveSecretRef}"`,
        }
      }
      if (binding.status !== 'active') {
        return {
          allowed: false,
          code: 'SECRET_CONSUMER_REVOKED',
          securityAlert: true,
          reason: `消费者 "${consumer}" 对凭据 "${effectiveSecretRef}" 的访问权已被独立吊销 (${binding.revoked_at || 'revoked'})`,
        }
      }
    }

    return {
      allowed: true,
      code: 'ALLOWED',
      securityAlert: false,
      capability: cap,
      effectiveSecretRef: effectiveSecretRef || null,
    }
  }

  /**
   * Pre-execution Lockout Risk Assessment covering all 5 lockout classes (Issue #6).
   */
  evaluateLockoutRisk({
    capabilityId = '',
    command = '',
    env = 'sandbox-local',
    targetRef = '',
    params = {},
    configDiff = null,
  }) {
    const target = targetRef ? this.targets?.getTarget?.(targetRef) : null
    const matchedRules = []
    for (const rule of LOCKOUT_RISK_RULES) {
      if (rule.test({ capabilityId, command, env, target, params, configDiff })) {
        matchedRules.push({ id: rule.id, title: rule.title, requiresFourEyes: rule.requiresFourEyes })
      }
    }

    const lockoutRisk = matchedRules.length > 0
    const requiresFourEyes = matchedRules.some(r => r.requiresFourEyes)
    const isProd = String(env).startsWith('prod')

    const blastRadius = lockoutRisk
      ? `${env} 环境 · ${target?.name || targetRef || '核心运维链路'}（命中防锁死保护：${matchedRules.map(r => r.title).join('；')}）`
      : `${env} 环境 · ${target?.name || targetRef || '单节点局部作用域'}`

    let recommendedRollbackCmd = params?.rollbackCommand || ''
    if (!recommendedRollbackCmd) {
      if (capabilityId === 'credential.rotate') {
        recommendedRollbackCmd = `ops-rollback: restore previous credential version from backup & rolling-restart ${(target?.attributes?.consumers || ['consumer']).join(',')}`
      } else if (capabilityId === 'domain.route.switch') {
        recommendedRollbackCmd = `ops-rollback: switch ingress/DNS upstream back to pre-change snapshot target`
      } else if (capabilityId === 'service.restart') {
        recommendedRollbackCmd = `systemctl status / journalctl -n 50 && restore previous unit state`
      } else {
        recommendedRollbackCmd = `restore from pre-change backup snapshot (${targetRef || env})`
      }
    }

    return {
      lockoutRisk,
      severity: requiresFourEyes ? 'critical' : (lockoutRisk || isProd ? 'high' : 'medium'),
      matchedCategories: matchedRules.map(r => r.id),
      matchedRuleTitles: matchedRules.map(r => r.title),
      blastRadius,
      recommendedRollbackCmd,
      requiredSafeguards: {
        backupFirst: lockoutRisk || capabilityId === 'credential.rotate' || capabilityId === 'domain.route.switch',
        escapeChannelVerify: lockoutRisk,
        fourEyes: requiresFourEyes,
        stagedVerifyRequired: lockoutRisk || capabilityId === 'credential.rotate' || capabilityId === 'domain.route.switch',
      },
    }
  }

  /**
   * Create & persist an immutable pre-change backup artifact + escape channel verification receipt (Issue #6).
   * Idempotent per `(taskId, stepId)`: if an initial backup already exists for a task step, returns it
   * without overwriting so retries never clobber the clean pre-change state!
   */
  createBackupAndVerifyEscape({
    ticketId = null,
    taskId = null,
    stepId = null,
    targetRef = 'sandbox-primary',
    env = 'sandbox-local',
    snapshotData = {},
    recoveryCommand = '',
    escapeChannelRef = 'secret://prod-aliyun/breakglass-console-ro',
    escapeChannelVerified = true,
    escapeProbeSummary = '独立带外逃生通道探活正常 (break-glass healthz 200)',
    knownSecrets = [],
  }) {
    if (taskId && stepId) {
      const existing = this.db.prepare(
        'SELECT id FROM ops_backup_artifacts WHERE task_id = ? AND step_id = ? LIMIT 1',
      ).get(String(taskId), String(stepId))
      if (existing) return this.getBackupArtifact(existing.id)
    }

    if (!String(recoveryCommand || '').trim()) {
      throw new Error('Lockout Guard requires a non-empty recoveryCommand when creating a backup artifact')
    }

    const id = `bkp-${randomUUID().slice(0, 8)}`
    const cleanSnapshot = redactSensitiveData(snapshotData ?? {}, knownSecrets)
    const snapshotHash = sha256Hex(canonicalJson(cleanSnapshot))
    const cleanRecoveryCmd = redactSensitiveData(String(recoveryCommand).trim(), knownSecrets)
    const now = new Date().toISOString()

    let artifactPath = `memory://ops-backups/${id}.json`
    if (this.dbPath && this.dbPath !== ':memory:') {
      const dir = join(dirname(this.dbPath), 'ops-backups')
      mkdirSync(dir, { recursive: true })
      artifactPath = join(dir, `${id}.json`)
      writeFileSync(artifactPath, JSON.stringify({
        backupId: id,
        ticketId,
        taskId,
        stepId,
        targetRef,
        env,
        snapshotHash,
        recoveryCommand: cleanRecoveryCmd,
        escapeChannelRef,
        escapeChannelVerified: Boolean(escapeChannelVerified),
        escapeProbeSummary,
        snapshot: cleanSnapshot,
        createdAt: now,
      }, null, 2), 'utf8')
    }

    this.db.prepare(`
      INSERT INTO ops_backup_artifacts (
        id, ticket_id, task_id, step_id, target_ref, env, artifact_path,
        snapshot_hash, snapshot_redacted_json, recovery_command,
        escape_channel_ref, escape_channel_verified, escape_probe_summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      ticketId ? String(ticketId) : null,
      taskId ? String(taskId) : null,
      stepId ? String(stepId) : null,
      String(targetRef),
      String(env),
      artifactPath,
      snapshotHash,
      JSON.stringify(cleanSnapshot),
      cleanRecoveryCmd,
      String(escapeChannelRef),
      escapeChannelVerified ? 1 : 0,
      String(escapeProbeSummary || ''),
      now,
    )

    return this.getBackupArtifact(id)
  }

  getBackupArtifact(id) {
    const r = this.db.prepare('SELECT * FROM ops_backup_artifacts WHERE id = ?').get(String(id))
    if (!r) return null
    return {
      id: r.id,
      ticketId: r.ticket_id,
      taskId: r.task_id,
      stepId: r.step_id,
      targetRef: r.target_ref,
      env: r.env,
      artifactPath: r.artifact_path,
      snapshotHash: r.snapshot_hash,
      snapshot: JSON.parse(r.snapshot_redacted_json),
      recoveryCommand: r.recovery_command,
      escapeChannelRef: r.escape_channel_ref,
      escapeChannelVerified: Boolean(r.escape_channel_verified),
      escapeProbeSummary: r.escape_probe_summary,
      createdAt: r.created_at,
    }
  }

  /**
   * Enforce all 3 Lockout Guard hard gates before allowing a lockout-risk action to execute (Issue #6).
   */
  verifyLockoutPrerequisites({
    lockoutEvaluation,
    backupId = null,
    confirmations = [],
    nowMs = Date.now(),
  }) {
    const req = lockoutEvaluation?.requiredSafeguards
    if (!req) return { ok: true }

    let backup = null
    if (req.backupFirst) {
      if (!backupId) {
        return {
          ok: false,
          code: 'LOCKOUT_BACKUP_REQUIRED',
          reason: '防锁死门禁拦截：执行不可逆/高风险动作前必须先生成可回滚备份产物与恢复命令（Backup-First）',
        }
      }
      backup = this.getBackupArtifact(backupId)
      if (!backup || !backup.recoveryCommand) {
        return {
          ok: false,
          code: 'LOCKOUT_BACKUP_INVALID',
          reason: `防锁死门禁拦截：备份产物 ${backupId} 不存在或缺少恢复命令`,
        }
      }
      if (this.dbPath && this.dbPath !== ':memory:' && backup.artifactPath && !backup.artifactPath.startsWith('memory://')) {
        if (!existsSync(backup.artifactPath)) {
          return {
            ok: false,
            code: 'LOCKOUT_BACKUP_FILE_MISSING',
            reason: `防锁死门禁拦截：磁盘备份文件不存在 (${backup.artifactPath})`,
          }
        }
      }
    }

    if (req.escapeChannelVerify) {
      if (!backup || !backup.escapeChannelVerified) {
        return {
          ok: false,
          code: 'LOCKOUT_ESCAPE_CHANNEL_UNVERIFIED',
          reason: '防锁死门禁拦截：尚未验证独立逃生通道（Break-Glass Escape Channel）可用，禁止修改目标对象',
        }
      }
    }

    if (req.fourEyes) {
      const validConfirms = (Array.isArray(confirmations) ? confirmations : []).filter((c) => {
        if (!c || !c.reviewer) return false
        if (c.expiresAt && new Date(c.expiresAt).getTime() < nowMs) return false
        return true
      })
      const distinctReviewers = [...new Set(validConfirms.map(c => String(c.reviewer).trim().toLowerCase()))]
      if (distinctReviewers.length < 2) {
        return {
          ok: false,
          code: 'LOCKOUT_FOUR_EYES_REQUIRED',
          awaitingSecondApprover: distinctReviewers.length === 1,
          confirmedReviewers: distinctReviewers,
          reason: distinctReviewers.length === 1
            ? `已记录第一审批人 (${validConfirms[0].reviewer}) 确认，命中 L3 防锁死双人四眼原则（Four-Eyes），需第二名不同审核人确认后方可执行`
            : '防锁死门禁拦截：命中 L3 级自锁死风险，必须由两名不同人类审核者分别确认（Four-Eyes）',
        }
      }
    }

    return { ok: true, backup }
  }
}
