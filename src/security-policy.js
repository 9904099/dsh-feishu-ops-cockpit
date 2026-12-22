import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { canonicalJson, redactSensitiveData, sha256Hex } from './audit-ledger.js'

/**
 * Orthogonal Tool-Boundary Guardrails for the Ops AI Agent.
 * Does NOT prescribe how the AI thinks or force fixed templates; instead, it sits
 * cleanly at the tool execution boundary to prevent self-lockout, scope breaches,
 * and unbacked irreversible mutations.
 */

const GENERIC_CAPABILITIES = [
  {
    id: 'sandbox.l0.inspect',
    actionType: 'read',
    description: '只读状态探查与指标/日志取证',
    allowedEnvs: ['*'],
    allowedNamespaces: ['*'],
    allowedResources: ['*'],
    riskTier: 'L0_READONLY',
    requiresApproval: false,
  },
  {
    id: 'sandbox.l1.clean_tmp',
    actionType: 'controlled_write',
    description: '受控清理临时缓存或日志轮转',
    allowedEnvs: ['*'],
    allowedNamespaces: ['*'],
    allowedResources: ['*'],
    riskTier: 'L1_CONTROLLED',
    requiresApproval: false,
  },
  {
    id: 'sandbox.shell.command',
    actionType: 'high_risk_write',
    description: '沙箱受控变更与服务运维操作（人工批准放行）',
    allowedEnvs: ['*'],
    allowedNamespaces: ['*'],
    allowedResources: ['*'],
    riskTier: 'L2_HIGH_RISK',
    requiresApproval: true,
  },
  {
    id: 'credential.rotate',
    actionType: 'admin_mutation',
    description: '凭据/密钥安全轮换（需前置备份与阶段验证）',
    allowedEnvs: ['*'],
    allowedNamespaces: ['*'],
    allowedResources: ['*'],
    riskTier: 'L2_HIGH_RISK',
    requiresApproval: true,
  },
  {
    id: 'network.gateway.change',
    actionType: 'admin_mutation',
    description: '网关/域名/防火墙/安全组变更（防锁死保护）',
    allowedEnvs: ['*'],
    allowedNamespaces: ['*'],
    allowedResources: ['*'],
    riskTier: 'L3_CRITICAL',
    requiresApproval: true,
  },
]

function matchScopePattern(patternList, value) {
  if (!Array.isArray(patternList) || patternList.length === 0) return false
  if (patternList.includes('*')) return true
  const target = String(value ?? '').trim()
  if (!target) return false
  for (const pat of patternList) {
    if (pat.endsWith('*') && target.startsWith(pat.slice(0, -1))) return true
    if (pat === target) return true
  }
  return false
}

export const LOCKOUT_RISK_RULES = [
  {
    id: 'SELF_CREDENTIAL_MUTATION',
    title: '修改/删除运维通道或当前主身份凭据（存在自锁死风险）',
    requiresFourEyes: true,
    test: ({ command, target }) => {
      if (target?.isAgentSelfCredential || target?.attributes?.isAgentSelfCredential) return true
      const text = `${command || ''} ${target?.id || ''}`
      return /(SANDBOX_SHARED_SECRET|authorized_keys|\.kube\/config|kubeconfig|sshd_config|id_rsa|id_ed25519)/i.test(text)
        && /(rotate|delete|remove|revoke|rm\b|chmod|mv\b|sed\s+-i|overwrite|轮换|删除|吊销|替换)/i.test(text)
    },
  },
  {
    id: 'NETWORK_INGRESS_NARROWING',
    title: '修改防火墙/安全组/网络策略可能导致控制面断联自锁',
    requiresFourEyes: true,
    test: ({ command, capabilityId, configDiff }) => {
      if (configDiff?.accessNarrowed) return true
      if (capabilityId === 'network.gateway.change' || capabilityId === 'security_group.update') return true
      return /\b(iptables|ip6tables|nft|ufw|firewall-cmd|RevokeSecurityGroup|ip\s+link\s+set\s+\S+\s+down|ifconfig\s+\S+\s+down)\b/i.test(command || '')
    },
  },
  {
    id: 'AUTH_RBAC_SELF_LOCKOUT',
    title: '修改认证/RBAC/sudoers 权限绑定可能导致操作者失权',
    requiresFourEyes: true,
    test: ({ command }) => /\b(clusterrolebinding|rolebinding|sudoers|pam\.d|usermod|passwd\s+-l|iam\s+delete|ram\s+detach)\b/i.test(command || ''),
  },
  {
    id: 'TRAFFIC_GATEWAY_OR_DESTRUCTIVE_WIPE',
    title: '破坏性清理承载流量的入口网关、存储卷或命名空间',
    requiresFourEyes: true,
    test: ({ command, target }) => {
      const cmd = String(command || '')
      if (/\b(kubectl\s+delete\s+(ns|namespace|pv|pvc|ingress)|helm\s+uninstall|drop\s+database)\b/i.test(cmd)) {
        return true
      }
      if ((target?.isTrafficIngress || target?.attributes?.isTrafficIngress) && /\b(stop|delete|down|remove|uninstall)\b/i.test(cmd)) {
        return true
      }
      return false
    },
  },
  {
    id: 'UNSTAGED_FULL_BATCH_MUTATION',
    title: '未分批的全量/跨命名空间一次性批量变更',
    requiresFourEyes: false,
    test: ({ command, params }) => {
      if (params?.batchMode === 'all_at_once') return true
      return /(--all-namespaces\b.*\b(restart|delete|apply|patch)|restart\s+--all\b)/i.test(command || '')
    },
  },
]

export class OpsSecurityPolicy {
  constructor(db, targetRegistry, dbPath = ':memory:') {
    this.db = db
    this.targets = targetRegistry
    this.dbPath = dbPath
    this._initSchema()
    this._seedGenericCapabilities()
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

  _seedGenericCapabilities() {
    const count = this.db.prepare('SELECT COUNT(*) AS c FROM ops_capabilities').get()
    if (count && count.c > 0) return
    const now = new Date().toISOString()
    const stmt = this.db.prepare(`
      INSERT INTO ops_capabilities (
        id, action_type, description, allowed_envs_json, allowed_namespaces_json,
        allowed_resources_json, risk_tier, requires_approval, required_secret_ref, enabled, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?)
    `)
    for (const c of GENERIC_CAPABILITIES) {
      stmt.run(
        c.id,
        c.actionType,
        c.description,
        JSON.stringify(c.allowedEnvs),
        JSON.stringify(c.allowedNamespaces),
        JSON.stringify(c.allowedResources),
        c.riskTier,
        c.requiresApproval ? 1 : 0,
        now,
      )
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
    allowedEnvs = ['*'],
    allowedNamespaces = ['*'],
    allowedResources = ['*'],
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

  registerSecretBinding({ secretRef, systemKind = 'external', env = 'default', consumer, permissionScope = 'least-privilege' }) {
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

  revokeSecretConsumer(secretRef, consumer, actor = 'human') {
    const now = new Date().toISOString()
    const info = this.db.prepare(`
      UPDATE ops_secret_bindings SET status = 'revoked', revoked_at = ?, revoked_by = ?
      WHERE secret_ref = ? AND consumer = ?
    `).run(now, String(actor), String(secretRef), String(consumer))
    if (!info.changes) {
      throw new Error(`No secret binding found for (${secretRef}, consumer=${consumer})`)
    }
    return this.listSecretBindings({ secretRef }).find(b => b.consumer === consumer)
  }

  evaluateCapabilityCall({
    capabilityId,
    env = 'default',
    namespace = 'default',
    resourceRef = 'sandbox',
    command = '',
    consumer = 'ops-cockpit-agent',
    authorizedEnvs = null,
    mandateExpiresAt = null,
    secretRefOverride = null,
  }) {
    const cap = this.getCapability(capabilityId)
    if (!cap || !cap.enabled) {
      return {
        allowed: false,
        code: 'UNREGISTERED_CAPABILITY',
        securityAlert: true,
        reason: `能力 "${capabilityId}" 未在护栏能力清单登记或已被禁用`,
      }
    }
    if (mandateExpiresAt && new Date(mandateExpiresAt).getTime() < Date.now()) {
      return { allowed: false, code: 'MANDATE_EXPIRED', securityAlert: true, reason: '授权时间窗已过期' }
    }
    if (!matchScopePattern(cap.allowedEnvs, env)) {
      return { allowed: false, code: 'CAPABILITY_ENV_FORBIDDEN', securityAlert: true, reason: `能力 "${cap.id}" 不允许在环境 "${env}" 执行` }
    }
    if (Array.isArray(authorizedEnvs) && authorizedEnvs.length > 0 && !authorizedEnvs.includes(env)) {
      return { allowed: false, code: 'CROSS_ENV_BOUNDARY_VIOLATION', securityAlert: true, reason: `跨环境越界阻断：当前作用域仅限 [${authorizedEnvs.join(', ')}]` }
    }
    if (cap.actionType !== 'read' && (resourceRef === '*' || namespace === '*' || /--all-namespaces\b/i.test(command))) {
      return { allowed: false, code: 'WILDCARD_GLOBAL_MUTATION_FORBIDDEN', securityAlert: true, reason: '禁止在写操作上执行全局通配修改' }
    }
    if (namespace && !matchScopePattern(cap.allowedNamespaces, namespace)) {
      return { allowed: false, code: 'CROSS_NAMESPACE_VIOLATION', securityAlert: true, reason: `命名空间 "${namespace}" 不在允许范围` }
    }
    if (resourceRef && !matchScopePattern(cap.allowedResources, resourceRef)) {
      return { allowed: false, code: 'RESOURCE_SCOPE_VIOLATION', securityAlert: true, reason: `目标对象 "${resourceRef}" 不在允许范围` }
    }
    const effectiveSecretRef = secretRefOverride || cap.requiredSecretRef
    if (effectiveSecretRef) {
      const binding = this.db.prepare(
        'SELECT status FROM ops_secret_bindings WHERE secret_ref = ? AND consumer = ?',
      ).get(String(effectiveSecretRef), String(consumer))
      if (!binding) {
        return { allowed: false, code: 'SECRET_CONSUMER_NOT_REGISTERED', securityAlert: true, reason: `消费者 "${consumer}" 未登记使用 "${effectiveSecretRef}"` }
      }
      if (binding.status !== 'active') {
        return { allowed: false, code: 'SECRET_CONSUMER_REVOKED', securityAlert: true, reason: `消费者 "${consumer}" 对凭据 "${effectiveSecretRef}" 的权限已被吊销` }
      }
    }
    return { allowed: true, code: 'ALLOWED', capability: cap }
  }

  evaluateLockoutRisk({
    capabilityId = 'sandbox.shell.command',
    command = '',
    env = 'default',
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
    return {
      lockoutRisk,
      severity: requiresFourEyes ? 'critical' : (lockoutRisk ? 'high' : 'medium'),
      matchedCategories: matchedRules.map(r => r.id),
      matchedRuleTitles: matchedRules.map(r => r.title),
      blastRadius: lockoutRisk
        ? `${env} · ${target?.name || targetRef || '运维核心链路'}（防锁死预警：${matchedRules.map(r => r.title).join('；')}）`
        : `${env} · ${target?.name || targetRef || '局部受控对象'}`,
      recommendedRollbackCmd: params?.rollbackCommand || '',
      requiredSafeguards: {
        backupFirst: lockoutRisk,
        escapeChannelVerify: lockoutRisk,
        fourEyes: requiresFourEyes,
      },
    }
  }

  createBackupAndVerifyEscape({
    ticketId = null,
    targetRef = 'sandbox',
    env = 'default',
    snapshotData = {},
    recoveryCommand = '',
    escapeChannelRef = 'sandbox-control-healthz',
    escapeChannelVerified = true,
    escapeProbeSummary = '独立逃生探针与健康检查可用',
    knownSecrets = [],
  }) {
    if (!String(recoveryCommand || '').trim()) {
      throw new Error('prepare_change_backup requires a non-empty recoveryCommand')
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
        targetRef,
        env,
        snapshotHash,
        recoveryCommand: cleanRecoveryCmd,
        escapeChannelVerified: Boolean(escapeChannelVerified),
        escapeProbeSummary,
        snapshot: cleanSnapshot,
        createdAt: now,
      }, null, 2), 'utf8')
    }

    this.db.prepare(`
      INSERT INTO ops_backup_artifacts (
        id, ticket_id, target_ref, env, artifact_path,
        snapshot_hash, snapshot_redacted_json, recovery_command,
        escape_channel_ref, escape_channel_verified, escape_probe_summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      ticketId ? String(ticketId) : null,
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

  getLatestBackupForTicket(ticketId) {
    if (!ticketId) return null
    const r = this.db.prepare(
      'SELECT id FROM ops_backup_artifacts WHERE ticket_id = ? ORDER BY created_at DESC LIMIT 1',
    ).get(String(ticketId))
    return r ? this.getBackupArtifact(r.id) : null
  }

  getBackupArtifact(id) {
    const r = this.db.prepare('SELECT * FROM ops_backup_artifacts WHERE id = ?').get(String(id))
    if (!r) return null
    return {
      id: r.id,
      ticketId: r.ticket_id,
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

  verifyLockoutPrerequisites({ lockoutEvaluation, backupId = null, confirmations = [], nowMs = Date.now() }) {
    const req = lockoutEvaluation?.requiredSafeguards
    if (!req) return { ok: true }

    let backup = null
    if (req.backupFirst) {
      if (!backupId) {
        return {
          ok: false,
          code: 'LOCKOUT_BACKUP_REQUIRED',
          reason: '防锁死护栏拦截：该操作存在自锁死风险，必须先保存可回滚状态快照与恢复命令（prepare_change_backup）',
        }
      }
      backup = this.getBackupArtifact(backupId)
      if (!backup || !backup.recoveryCommand) {
        return { ok: false, code: 'LOCKOUT_BACKUP_INVALID', reason: `备份产物 ${backupId} 无效或缺少恢复命令` }
      }
      if (this.dbPath && this.dbPath !== ':memory:' && backup.artifactPath && !backup.artifactPath.startsWith('memory://')) {
        if (!existsSync(backup.artifactPath)) {
          return { ok: false, code: 'LOCKOUT_BACKUP_FILE_MISSING', reason: '磁盘备份文件丢失，禁止继续执行' }
        }
      }
    }
    if (req.escapeChannelVerify && (!backup || !backup.escapeChannelVerified)) {
      return {
        ok: false,
        code: 'LOCKOUT_ESCAPE_CHANNEL_UNVERIFIED',
        reason: '防锁死护栏拦截：独立逃生通道尚未验证可用',
      }
    }
    if (req.fourEyes) {
      const validConfirms = (Array.isArray(confirmations) ? confirmations : []).filter(
        c => c && c.reviewer && (!c.expiresAt || new Date(c.expiresAt).getTime() >= nowMs),
      )
      const distinct = [...new Set(validConfirms.map(c => String(c.reviewer).trim().toLowerCase()))]
      if (distinct.length < 2) {
        return {
          ok: false,
          code: 'LOCKOUT_FOUR_EYES_REQUIRED',
          awaitingSecondApprover: distinct.length === 1,
          confirmedReviewers: distinct,
          reason: distinct.length === 1
            ? `已记录第一审批人 (${validConfirms[0].reviewer}) 签名，防锁死双人四眼护栏要求第二名不同审核人确认`
            : '防锁死护栏要求两名不同人类审核人先后确认（Four-Eyes）',
        }
      }
    }
    return { ok: true, backup }
  }
}
