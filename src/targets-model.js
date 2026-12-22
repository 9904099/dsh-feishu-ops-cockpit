import { randomUUID } from 'node:crypto'
import {
  canonicalJson,
  computeStructuredDiff,
  redactSensitiveData,
  sha256Hex,
} from './audit-ledger.js'

const SEED_TARGETS = [
  // 1. Environments
  {
    id: 'env:prod-aliyun',
    kind: 'environment',
    env: 'prod-aliyun',
    name: '阿里云生产环境 (ACK)',
    aliases: ['aliyunprod', '阿里云生产', '阿里云prod', 'prod-aliyun', 'tier0-prod-ack', '生产ack', '阿里云生产后端'],
    attributes: {
      provider: 'aliyun',
      region: 'cn-hangzhou',
      account: 'aliyun-prod-main',
      cluster: 'ack-tier0-prod',
      kubeContext: 'ack-tier0-prod-ctx',
      tier: 'production',
      owner: 'sre-core',
    },
  },
  {
    id: 'env:prod-aws',
    kind: 'environment',
    env: 'prod-aws',
    name: 'AWS 生产环境 (EKS)',
    aliases: ['awsprod', 'aws生产', 'prod-aws', 'eks-prod', 'tier0-prod-eks', '海外生产'],
    attributes: {
      provider: 'aws',
      region: 'us-west-2',
      account: 'aws-prod-01',
      cluster: 'eks-tier0-prod',
      kubeContext: 'eks-tier0-prod-ctx',
      tier: 'production',
      owner: 'sre-core',
    },
  },
  {
    id: 'env:dev',
    kind: 'environment',
    env: 'dev',
    name: '开发与集成测试环境 (Dev)',
    aliases: ['dev', '开发环境', 'tier0-dev', 'eks-dev', 'aws test', 'ack-dev', '阿里云测试环境'],
    attributes: {
      provider: 'hybrid',
      region: 'cn-hangzhou / us-west-2',
      cluster: 'ack-dev / eks-dev',
      kubeContext: 'tier0-dev-ctx',
      tier: 'development',
      owner: 'platform-dev',
    },
  },
  {
    id: 'env:test',
    kind: 'environment',
    env: 'test',
    name: '预发测试环境 (Test/Staging)',
    aliases: ['test', '测试环境', 'staging', '预发', '预发环境'],
    attributes: {
      provider: 'aliyun',
      region: 'cn-hangzhou',
      cluster: 'ack-staging',
      kubeContext: 'ack-staging-ctx',
      tier: 'staging',
      owner: 'qa-platform',
    },
  },
  {
    id: 'env:sandbox-local',
    kind: 'environment',
    env: 'sandbox-local',
    name: '隔离运维沙箱环境',
    aliases: ['sandbox', '沙箱', '本地沙箱', '隔离沙箱', 'sandbox-local', 'sandbox-primary', 'sandbox-e2e-01'],
    attributes: {
      provider: 'local-sandbox',
      region: 'local',
      cluster: 'isolated-sandbox',
      tier: 'sandbox',
      owner: 'ops-cockpit',
    },
  },

  // 2. Services & Components
  {
    id: 'svc:prod-aliyun/jenkins',
    kind: 'service',
    env: 'prod-aliyun',
    name: 'Jenkins 构建服务与节点池',
    aliases: ['jenkins', 'jenkins节点', '构建容器', '构建节点', 'ci节点'],
    attributes: {
      serviceKind: 'ci-cd',
      namespace: 'cicd',
      jenkinsJob: 'tier0-backend-build',
      repos: ['org/tier0-backend'],
      imageRepos: ['acr.cn-hangzhou.aliyuncs.com/tier0/builder'],
      builderMemoryLimit: '10Gi',
      owner: '付佳诚',
      requesterContacts: ['杨磊', '刘艳秋'],
    },
  },
  {
    id: 'svc:prod-aliyun/token-gateway',
    kind: 'service',
    env: 'prod-aliyun',
    name: 'Token Gateway 核心流量网关',
    aliases: ['token-gateway', 'token-gateway.default.svc.cluster.local:8090', '核心网关', '业务网关'],
    attributes: {
      serviceKind: 'gateway',
      namespace: 'default',
      endpoints: ['token-gateway.default.svc.cluster.local:8090'],
      domainRefs: ['dom:prod-aliyun/api-gateway'],
      isTrafficIngress: true,
      replicas: 2,
      owner: '杨磊',
    },
  },
  {
    id: 'svc:sandbox-local/nginx',
    kind: 'service',
    env: 'sandbox-local',
    name: 'Nginx 边缘反向代理',
    aliases: ['nginx', 'nginx网关', 'edge-nginx'],
    attributes: {
      serviceKind: 'gateway',
      namespace: 'system',
      endpoints: ['127.0.0.1:80'],
      isTrafficIngress: true,
      owner: 'sre-core',
    },
  },
  {
    id: 'svc:prod-aliyun/sec-anchor',
    kind: 'service',
    env: 'prod-aliyun',
    name: 'Sec & Anchor 安全锚点联动服务组',
    aliases: ['sec', 'anchor', 'sec服务', 'anchor服务'],
    attributes: {
      serviceKind: 'security-service',
      namespace: 'security',
      dependencies: [
        { from: 'anchor', to: 'sec', type: 'runtime', notes: '凭据轮换联动重启顺序：必须先重启 sec 验证健康后再重启 anchor' },
      ],
      secretRefs: ['sec:prod-aliyun/sec-anchor-interservice-key'],
      owner: '施安妮',
    },
  },
  {
    id: 'svc:prod-aliyun/rds-tenant-db',
    kind: 'service',
    env: 'prod-aliyun',
    name: '生产 RDS 与多租户业务数据库',
    aliases: ['rds', '租户库', '数据库', 'tenant-db', 'mysql-rds'],
    attributes: {
      serviceKind: 'database',
      namespace: 'data',
      networkPolicy: 'K8s 业务 Pod 仅限应用 ServiceAccount 通过白名单连接，默认运维只读 Pod 无直接 DDL/DML SQL 执行权限',
      owner: '姚治盟',
    },
  },

  // 3. Domain & Certificate
  {
    id: 'dom:prod-aliyun/api-gateway',
    kind: 'domain',
    env: 'prod-aliyun',
    name: '生产 API 主域名与 TLS 证书',
    aliases: ['api主域名', '网关域名', '网关证书', 'api.ops.example.com'],
    attributes: {
      domain: 'api.ops.example.com',
      routeSource: 'ingress-nginx + aliyun-cdn',
      certRef: 'sec:prod-aliyun/api-tls-cert',
      expiresAt: '2027-03-15T00:00:00Z',
      isTrafficIngress: true,
      owner: '梁雨晴',
    },
  },

  // 4. SecretRefs (zero plaintext! strictly URI references + consumer ACL + self-credential marker)
  {
    id: 'sec:prod-aliyun/ops-agent-ram-ak',
    kind: 'secret_ref',
    env: 'prod-aliyun',
    name: '运维虚拟员工自身 RAM/Kubeconfig 主身份凭据',
    aliases: ['运维自身ak', '当前运维ak', 'agent自身凭据', 'ops-agent-ak', '主kubeconfig'],
    attributes: {
      secretKind: 'aliyun-ram-ak',
      ref: 'secret://prod-aliyun/ops-agent-ram-ak',
      consumers: ['ops-cockpit-agent'],
      isAgentSelfCredential: true,
      escapeSecretRef: 'secret://prod-aliyun/breakglass-console-ro',
      owner: 'sre-security',
    },
  },
  {
    id: 'sec:prod-aliyun/oss-config-key',
    kind: 'secret_ref',
    env: 'prod-aliyun',
    name: '后端 OSS 对象存储访问密钥',
    aliases: ['oss配置密钥', 'oss密钥', 'oss key', 'oss-ak'],
    attributes: {
      secretKind: 'aliyun-oss-ak',
      ref: 'secret://prod-aliyun/oss-config-key',
      consumers: ['tier0-backend', 'archive-worker'],
      isAgentSelfCredential: false,
      owner: '刘艳秋',
    },
  },
  {
    id: 'sec:prod-aliyun/sec-anchor-interservice-key',
    kind: 'secret_ref',
    env: 'prod-aliyun',
    name: 'Sec/Anchor 服务间通信签名密钥',
    aliases: ['sec密钥', 'anchor密钥', '服务间密钥'],
    attributes: {
      secretKind: 'service-hmac-key',
      ref: 'secret://prod-aliyun/sec-anchor-interservice-key',
      consumers: ['sec', 'anchor'],
      isAgentSelfCredential: false,
      linkedRestartOrder: ['sec', 'anchor'],
      owner: '施安妮',
    },
  },
]

function normalizeMatchToken(s) {
  return String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/([a-z0-9])\s+([\u4e00-\u9fa5])/g, '$1$2')
    .replace(/([\u4e00-\u9fa5])\s+([a-z0-9])/g, '$1$2')
}

export class OpsTargetRegistry {
  constructor(db, getKnownSecrets = () => []) {
    this.db = db
    this.getKnownSecrets = getKnownSecrets
    this._initSchema()
    this._seedDefaults()
  }

  _initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ops_targets (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        env TEXT NOT NULL,
        name TEXT NOT NULL,
        aliases_json TEXT NOT NULL,
        attributes_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ops_targets_env_kind ON ops_targets (env, kind);

      CREATE TABLE IF NOT EXISTS ops_target_facts (
        id TEXT PRIMARY KEY,
        target_id TEXT,
        target_kind TEXT NOT NULL,
        env TEXT NOT NULL DEFAULT '',
        subject_name TEXT NOT NULL,
        fact_key TEXT NOT NULL,
        fact_value_json TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 0.8,
        status TEXT NOT NULL,
        conflict_with_json TEXT,
        evidence_source_json TEXT NOT NULL,
        extracted_by TEXT NOT NULL,
        reviewed_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ops_target_facts_status ON ops_target_facts (status);
      CREATE INDEX IF NOT EXISTS idx_ops_target_facts_target ON ops_target_facts (target_id, fact_key);

      CREATE TABLE IF NOT EXISTS ops_config_snapshots (
        id TEXT PRIMARY KEY,
        target_id TEXT NOT NULL,
        env TEXT NOT NULL,
        version INTEGER NOT NULL,
        config_hash TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        drift_from_prev_json TEXT,
        access_narrowed INTEGER NOT NULL DEFAULT 0,
        captured_by TEXT NOT NULL,
        ticket_id TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ops_cfg_snap_target_ver ON ops_config_snapshots (target_id, version DESC);
    `)
  }

  _seedDefaults() {
    const countRow = this.db.prepare('SELECT COUNT(*) AS c FROM ops_targets').get()
    if (countRow && countRow.c > 0) return

    const now = new Date().toISOString()
    const stmt = this.db.prepare(`
      INSERT INTO ops_targets (id, kind, env, name, aliases_json, attributes_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    for (const item of SEED_TARGETS) {
      stmt.run(
        item.id,
        item.kind,
        item.env,
        item.name,
        JSON.stringify(item.aliases || []),
        JSON.stringify(redactSensitiveData(item.attributes || {}, this.getKnownSecrets())),
        now,
        now,
      )
    }
  }

  _hydrateTarget(r) {
    if (!r) return null
    return {
      id: r.id,
      kind: r.kind,
      env: r.env,
      name: r.name,
      aliases: JSON.parse(r.aliases_json),
      attributes: JSON.parse(r.attributes_json),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  getTarget(id) {
    const r = this.db.prepare('SELECT * FROM ops_targets WHERE id = ?').get(String(id))
    return this._hydrateTarget(r)
  }

  listTargets({ env = '', kind = '', query = '' } = {}) {
    const clauses = []
    const args = []
    if (env) { clauses.push('env = ?'); args.push(String(env)) }
    if (kind) { clauses.push('kind = ?'); args.push(String(kind)) }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
    let list = this.db.prepare(`SELECT * FROM ops_targets ${whereSql} ORDER BY kind ASC, env ASC, id ASC`).all(...args)
      .map(r => this._hydrateTarget(r))

    const q = normalizeMatchToken(query)
    if (q) {
      list = list.filter((t) => {
        const hay = `${t.id} ${t.name} ${t.env} ${(t.aliases || []).join(' ')} ${JSON.stringify(t.attributes)}`.toLowerCase()
        return hay.includes(q)
      })
    }
    return list
  }

  upsertTarget({ id, kind, env, name, aliases = [], attributes = {} }) {
    if (!id || !kind || !env || !name) {
      throw new Error('upsertTarget requires id, kind, env, and name')
    }
    const existing = this.getTarget(id)
    const now = new Date().toISOString()
    const mergedAliases = [...new Set([...(existing?.aliases || []), ...(aliases || [])].map(s => String(s).trim()).filter(Boolean))]
    const cleanAttrs = redactSensitiveData({ ...(existing?.attributes || {}), ...(attributes || {}) }, this.getKnownSecrets())

    if (existing) {
      this.db.prepare(`
        UPDATE ops_targets SET kind = ?, env = ?, name = ?, aliases_json = ?, attributes_json = ?, updated_at = ?
        WHERE id = ?
      `).run(kind, env, name, JSON.stringify(mergedAliases), JSON.stringify(cleanAttrs), now, id)
    } else {
      this.db.prepare(`
        INSERT INTO ops_targets (id, kind, env, name, aliases_json, attributes_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, kind, env, name, JSON.stringify(mergedAliases), JSON.stringify(cleanAttrs), now, now)
    }
    return this.getTarget(id)
  }

  /**
   * Resolve colloquial text / abbreviations ("aliyunprod", "tier0-dev", "oss配置密钥", etc.)
   * into canonical Environments & Ops Targets (Issue #10 -> #4 & #6).
   */
  resolveOpsTarget(text) {
    const raw = normalizeMatchToken(text)
    if (!raw) {
      return {
        environments: [],
        targets: [],
        matchedAliases: [],
        ambiguousEnvironment: false,
        confidence: 0,
        missing: ['运维目标与环境'],
      }
    }

    const all = this.listTargets()
    const envTargets = all.filter(t => t.kind === 'environment')
    const objTargets = all.filter(t => t.kind !== 'environment')

    const matchedEnvs = new Map()
    const matchedObjects = new Map()
    const matchedAliases = []

    const matchCandidateTerms = (target) => {
      const terms = [
        target.id,
        target.id.replace(/^[a-z_]+:/i, ''),
        target.name,
        ...(target.aliases || []),
        ...(Array.isArray(target.attributes?.endpoints) ? target.attributes.endpoints : []),
        target.attributes?.domain || '',
      ]
        .map(normalizeMatchToken)
        .filter(t => t.length >= 2)
        .sort((a, b) => b.length - a.length)

      for (const term of terms) {
        // Short ASCII tokens like "dev" or "sec" require non-alphanumeric boundary so "device" or "second" won't misfire
        if (/^[a-z0-9_-]{2,4}$/.test(term)) {
          const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          const boundaryRe = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i')
          if (boundaryRe.test(raw)) return term
        } else if (raw.includes(term)) {
          return term
        }
      }
      return null
    }

    // Longest-match span disambiguation across all environment aliases so compound aliases
    // like "aws test" or "阿里云测试环境" (mapped to `dev`) don't also trigger substring "test" / "测试环境"
    const allEnvTerms = []
    for (const envItem of envTargets) {
      const terms = [
        envItem.id,
        envItem.id.replace(/^[a-z_]+:/i, ''),
        envItem.name,
        ...(envItem.aliases || []),
      ]
        .map(normalizeMatchToken)
        .filter(t => t.length >= 2)
      for (const term of terms) {
        allEnvTerms.push({ term, envItem })
      }
    }
    allEnvTerms.sort((a, b) => b.term.length - a.term.length)

    let maskedEnvText = raw
    for (const { term, envItem } of allEnvTerms) {
      if (/^[a-z0-9_-]{2,4}$/.test(term)) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const boundaryRe = new RegExp(`(^|[^a-z0-9])(${escaped})(?=$|[^a-z0-9])`, 'i')
        if (boundaryRe.test(maskedEnvText)) {
          if (!matchedEnvs.has(envItem.env)) {
            matchedEnvs.set(envItem.env, envItem)
            matchedAliases.push({ alias: term, resolvedId: envItem.id, kind: 'environment', env: envItem.env })
          }
          maskedEnvText = maskedEnvText.replace(boundaryRe, '$1 ')
        }
      } else if (maskedEnvText.includes(term)) {
        if (!matchedEnvs.has(envItem.env)) {
          matchedEnvs.set(envItem.env, envItem)
          matchedAliases.push({ alias: term, resolvedId: envItem.id, kind: 'environment', env: envItem.env })
        }
        maskedEnvText = maskedEnvText.split(term).join(' ')
      }
    }

    for (const obj of objTargets) {
      const hit = matchCandidateTerms(obj)
      if (hit) {
        matchedObjects.set(obj.id, obj)
        matchedAliases.push({ alias: hit, resolvedId: obj.id, kind: obj.kind, env: obj.env })
      }
    }

    // Infer environment from unambiguous matched target when user omitted env name
    if (matchedEnvs.size === 0 && matchedObjects.size > 0) {
      const inferredEnvs = [...new Set([...matchedObjects.values()].map(o => o.env).filter(Boolean))]
      if (inferredEnvs.length === 1) {
        const envObj = envTargets.find(e => e.env === inferredEnvs[0])
        if (envObj) matchedEnvs.set(envObj.env, envObj)
      }
    }

    // Check generic "生产" / "prod" mention without Aliyun vs AWS disambiguation
    let ambiguousEnvironment = false
    const missing = []
    const mentionsGenericProd = /(生产|线上|\bprod\b)/i.test(raw)
    if (mentionsGenericProd && matchedEnvs.size === 0) {
      ambiguousEnvironment = true
      missing.push('具体生产环境（阿里云生产 prod-aliyun 还是 AWS 生产 prod-aws）')
    }

    const environments = [...matchedEnvs.keys()]
    const targets = [...matchedObjects.values()].map(t => ({
      id: t.id,
      kind: t.kind,
      ref: t.id,
      env: t.env,
      name: t.name,
      owner: t.attributes?.owner || '',
      isAgentSelfCredential: Boolean(t.attributes?.isAgentSelfCredential),
      isTrafficIngress: Boolean(t.attributes?.isTrafficIngress),
      secretRef: t.kind === 'secret_ref' ? t.attributes?.ref : null,
      linkedRestartOrder: t.attributes?.linkedRestartOrder || null,
    }))

    const confidence = environments.length > 0 && targets.length > 0
      ? 0.95
      : (environments.length > 0 || targets.length > 0 ? 0.78 : 0.3)

    return {
      environments,
      targets,
      matchedAliases,
      ambiguousEnvironment,
      confidence,
      missing,
    }
  }

  /**
   * Record a candidate fact into `ops_target_facts` without overwriting verified facts.
   * Automatically flags `status = 'conflict'` when a verified fact or target attribute disagrees!
   */
  recordCandidateFact({
    targetId = null,
    targetKind = 'service',
    env = '',
    subjectName,
    factKey,
    factValue,
    confidence = 0.82,
    evidenceSource = {},
    extractedBy = 'model-extractor',
  }) {
    if (!subjectName || !factKey) {
      throw new Error('recordCandidateFact requires subjectName and factKey')
    }
    const cleanValue = redactSensitiveData(factValue, this.getKnownSecrets())
    const existingTarget = targetId ? this.getTarget(targetId) : null

    let conflictWith = null
    if (existingTarget) {
      if (factKey === 'alias') {
        // Adding a new alias is additive, not a conflict unless another target in same kind claims exact same alias
        const collision = this.listTargets({ kind: existingTarget.kind }).find(
          other => other.id !== existingTarget.id
            && (other.aliases || []).some(a => normalizeMatchToken(a) === normalizeMatchToken(String(cleanValue))),
        )
        if (collision) {
          conflictWith = {
            source: 'existing_target_alias',
            conflictingTargetId: collision.id,
            existingValue: cleanValue,
          }
        }
      } else {
        const currentAttrVal = existingTarget.attributes?.[factKey]
        if (
          currentAttrVal !== undefined
          && currentAttrVal !== null
          && canonicalJson(currentAttrVal) !== canonicalJson(cleanValue)
        ) {
          conflictWith = {
            source: 'verified_target_attribute',
            targetId: existingTarget.id,
            factKey,
            existingValue: currentAttrVal,
          }
        }
      }
    }

    if (!conflictWith && targetId) {
      const verifiedFact = this.db.prepare(
        `SELECT id, fact_value_json FROM ops_target_facts WHERE target_id = ? AND fact_key = ? AND status = 'verified' ORDER BY updated_at DESC LIMIT 1`,
      ).get(targetId, factKey)
      if (verifiedFact) {
        const prevVal = JSON.parse(verifiedFact.fact_value_json)
        if (canonicalJson(prevVal) !== canonicalJson(cleanValue)) {
          conflictWith = {
            source: 'verified_fact_record',
            factId: verifiedFact.id,
            existingValue: prevVal,
          }
        }
      }
    }

    const id = `tfact-${randomUUID().slice(0, 8)}`
    const status = conflictWith ? 'conflict' : 'candidate'
    const now = new Date().toISOString()

    this.db.prepare(`
      INSERT INTO ops_target_facts (
        id, target_id, target_kind, env, subject_name, fact_key, fact_value_json,
        confidence, status, conflict_with_json, evidence_source_json,
        extracted_by, reviewed_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `).run(
      id,
      targetId,
      targetKind,
      env || existingTarget?.env || '',
      String(subjectName),
      String(factKey),
      JSON.stringify(cleanValue),
      Number(confidence) || 0.8,
      status,
      conflictWith ? JSON.stringify(conflictWith) : null,
      JSON.stringify(redactSensitiveData(evidenceSource || {}, this.getKnownSecrets())),
      String(extractedBy),
      now,
      now,
    )

    return this.getTargetFact(id)
  }

  getTargetFact(factId) {
    const r = this.db.prepare('SELECT * FROM ops_target_facts WHERE id = ?').get(String(factId))
    if (!r) return null
    return {
      id: r.id,
      targetId: r.target_id,
      targetKind: r.target_kind,
      env: r.env,
      subjectName: r.subject_name,
      factKey: r.fact_key,
      factValue: JSON.parse(r.fact_value_json),
      confidence: r.confidence,
      status: r.status,
      conflictWith: r.conflict_with_json ? JSON.parse(r.conflict_with_json) : null,
      evidenceSource: JSON.parse(r.evidence_source_json),
      extractedBy: r.extracted_by,
      reviewedBy: r.reviewed_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  listTargetFacts({ status = '', targetId = '', limit = 50 } = {}) {
    const clauses = []
    const args = []
    if (status) { clauses.push('status = ?'); args.push(String(status)) }
    if (targetId) { clauses.push('target_id = ?'); args.push(String(targetId)) }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
    return this.db.prepare(
      `SELECT * FROM ops_target_facts ${whereSql} ORDER BY updated_at DESC LIMIT ?`,
    ).all(...args, Math.max(1, Number(limit) || 50)).map(r => this.getTargetFact(r.id))
  }

  /**
   * HUMAN-ONLY promotion or rejection of candidate/conflicting target facts.
   */
  reviewTargetFact(factId, decision = 'verify', reviewer = 'human') {
    if (!String(reviewer).startsWith('human') && !String(reviewer).startsWith('feishu:')) {
      throw new Error('Only human operators may promote or reject candidate target facts.')
    }
    const fact = this.getTargetFact(factId)
    if (!fact) throw new Error(`Target fact ${factId} not found`)

    const now = new Date().toISOString()
    if (decision === 'reject') {
      this.db.prepare(`UPDATE ops_target_facts SET status = 'rejected', reviewed_by = ?, updated_at = ? WHERE id = ?`)
        .run(reviewer, now, fact.id)
      return this.getTargetFact(fact.id)
    }

    if (decision !== 'verify') {
      throw new Error(`Invalid fact review decision: ${decision}`)
    }

    const resolvedTargetId = fact.targetId || `${fact.targetKind.slice(0, 3)}:${fact.env || 'sandbox-local'}/${normalizeMatchToken(fact.subjectName).replace(/[^a-z0-9_-]+/g, '-')}`
    const existingTarget = this.getTarget(resolvedTargetId)

    if (fact.factKey === 'alias') {
      this.upsertTarget({
        id: resolvedTargetId,
        kind: existingTarget?.kind || fact.targetKind,
        env: existingTarget?.env || fact.env || 'sandbox-local',
        name: existingTarget?.name || fact.subjectName,
        aliases: [String(fact.factValue)],
        attributes: existingTarget?.attributes || {},
      })
    } else {
      this.upsertTarget({
        id: resolvedTargetId,
        kind: existingTarget?.kind || fact.targetKind,
        env: existingTarget?.env || fact.env || 'sandbox-local',
        name: existingTarget?.name || fact.subjectName,
        aliases: existingTarget?.aliases || [],
        attributes: {
          ...(existingTarget?.attributes || {}),
          [fact.factKey]: fact.factValue,
        },
      })
    }

    this.db.prepare(`
      UPDATE ops_target_facts
      SET target_id = ?, status = 'verified', reviewed_by = ?, updated_at = ?
      WHERE id = ?
    `).run(resolvedTargetId, reviewer, now, fact.id)

    return this.getTargetFact(fact.id)
  }

  /**
   * Automatically extract candidate knowledge facts from an inbound demand/ticket (Issue #10).
   */
  extractFactsFromDemandText({ text, resolved, ticketId = '', messageId = '' }) {
    const raw = String(text ?? '').trim()
    if (!raw) return []
    const created = []
    const primaryTarget = resolved?.targets?.[0] || null
    const primaryEnv = resolved?.environments?.[0] || primaryTarget?.env || ''
    const evidenceSource = {
      ticketId,
      messageId,
      excerpt: raw.slice(0, 180),
    }

    // 1. Owner assertion pattern: "负责人是XXX" / "owner是XXX" / "归XXX负责"
    const ownerMatch = raw.match(/(?:负责人|owner|归属人?)(?:是|为|:|：)\s*([\u4e00-\u9fa5A-Za-z0-9_-]{2,16})/i)
    if (ownerMatch && primaryTarget) {
      created.push(this.recordCandidateFact({
        targetId: primaryTarget.id,
        targetKind: primaryTarget.kind,
        env: primaryEnv,
        subjectName: primaryTarget.name,
        factKey: 'owner',
        factValue: ownerMatch[1],
        confidence: 0.88,
        evidenceSource,
        extractedBy: 'demand-pattern-extractor',
      }))
    }

    // 2. Memory/resource quota pattern: "构建容器 10g 内存" / "内存改到 16Gi"
    const memMatch = raw.match(/(\d+\s*(?:g|gb|gi|m|mb|mi))\s*内存|内存[^\d]{0,6}(\d+\s*(?:g|gb|gi|m|mb|mi))/i)
    if (memMatch && primaryTarget) {
      const memVal = (memMatch[1] || memMatch[2]).toUpperCase().replace(/\s+/g, '')
      created.push(this.recordCandidateFact({
        targetId: primaryTarget.id,
        targetKind: primaryTarget.kind,
        env: primaryEnv,
        subjectName: primaryTarget.name,
        factKey: 'observedMemorySpec',
        factValue: memVal,
        confidence: 0.8,
        evidenceSource,
        extractedBy: 'demand-pattern-extractor',
      }))
    }

    // 3. Alias mapping pattern: "XXX 也就是 YYY" / "XXX（简称 YYY）"
    const aliasMatch = raw.match(/([a-zA-Z0-9._-]{3,32})\s*(?:也就是|即|简称|别名是)\s*([\u4e00-\u9fa5A-Za-z0-9._-]{2,24})/i)
    if (aliasMatch && primaryTarget) {
      created.push(this.recordCandidateFact({
        targetId: primaryTarget.id,
        targetKind: primaryTarget.kind,
        env: primaryEnv,
        subjectName: primaryTarget.name,
        factKey: 'alias',
        factValue: aliasMatch[1],
        confidence: 0.84,
        evidenceSource,
        extractedBy: 'demand-pattern-extractor',
      }))
    }

    return created
  }

  /**
   * Versioned configuration snapshot & drift detector (Issue #10 -> feeds #6 Lockout Guard & #8 Diff).
   */
  recordConfigSnapshot({
    targetId,
    snapshotData,
    capturedBy = 'system',
    ticketId = null,
  }) {
    const target = this.getTarget(targetId)
    const env = target?.env || 'sandbox-local'
    const knownSecrets = this.getKnownSecrets()
    const cleanSnap = redactSensitiveData(snapshotData ?? {}, knownSecrets)
    const configHash = sha256Hex(canonicalJson(cleanSnap))

    const prev = this.getLatestConfigSnapshot(targetId)
    const nextVersion = prev ? prev.version + 1 : 1
    const drift = prev ? computeStructuredDiff(prev.snapshot, cleanSnap, knownSecrets) : null

    // Detect if access / whitelist / replicas / endpoints narrowed compared to previous snapshot
    let accessNarrowed = false
    if (prev && drift?.hasChanges) {
      const prevIps = Array.isArray(prev.snapshot?.allowedCidrs) ? prev.snapshot.allowedCidrs : []
      const nextIps = Array.isArray(cleanSnap?.allowedCidrs) ? cleanSnap.allowedCidrs : []
      if (prevIps.length > 0 && nextIps.length < prevIps.length) accessNarrowed = true
      if (prevIps.includes('0.0.0.0/0') && !nextIps.includes('0.0.0.0/0')) accessNarrowed = true
      if (typeof prev.snapshot?.replicas === 'number' && typeof cleanSnap?.replicas === 'number' && cleanSnap.replicas === 0 && prev.snapshot.replicas > 0) {
        accessNarrowed = true
      }
    }

    const id = `csnap-${randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    this.db.prepare(`
      INSERT INTO ops_config_snapshots (
        id, target_id, env, version, config_hash, snapshot_json,
        drift_from_prev_json, access_narrowed, captured_by, ticket_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(targetId),
      env,
      nextVersion,
      configHash,
      JSON.stringify(cleanSnap),
      drift ? JSON.stringify(drift) : null,
      accessNarrowed ? 1 : 0,
      String(capturedBy),
      ticketId ? String(ticketId) : null,
      now,
    )

    return this.getConfigSnapshotById(id)
  }

  getConfigSnapshotById(id) {
    const r = this.db.prepare('SELECT * FROM ops_config_snapshots WHERE id = ?').get(String(id))
    if (!r) return null
    return {
      id: r.id,
      targetId: r.target_id,
      env: r.env,
      version: r.version,
      configHash: r.config_hash,
      snapshot: JSON.parse(r.snapshot_json),
      drift: r.drift_from_prev_json ? JSON.parse(r.drift_from_prev_json) : null,
      accessNarrowed: Boolean(r.access_narrowed),
      capturedBy: r.captured_by,
      ticketId: r.ticket_id,
      createdAt: r.created_at,
    }
  }

  getLatestConfigSnapshot(targetId) {
    const r = this.db.prepare(
      'SELECT id FROM ops_config_snapshots WHERE target_id = ? ORDER BY version DESC LIMIT 1',
    ).get(String(targetId))
    return r ? this.getConfigSnapshotById(r.id) : null
  }

  listConfigSnapshots(targetId, limit = 10) {
    return this.db.prepare(
      'SELECT id FROM ops_config_snapshots WHERE target_id = ? ORDER BY version DESC LIMIT ?',
    ).all(String(targetId), Math.max(1, Number(limit) || 10)).map(r => this.getConfigSnapshotById(r.id))
  }

  exportCatalogMarkdown() {
    const targets = this.listTargets()
    const lines = [
      '# 运维目标与环境统一资产模型导出 (Ops Target & Environment Catalog)',
      '',
      `> 导出时间：${new Date().toISOString()} · 对象总数：${targets.length}`,
      '',
    ]
    const byEnv = new Map()
    for (const t of targets) {
      if (!byEnv.has(t.env)) byEnv.set(t.env, [])
      byEnv.get(t.env).push(t)
    }
    for (const [env, items] of byEnv.entries()) {
      lines.push(`## 环境：\`${env}\``)
      for (const item of items) {
        lines.push(`- **[${item.kind}] \`${item.id}\`** — ${item.name}`)
        if (item.aliases.length > 0) lines.push(`  - 别名：${item.aliases.map(a => `\`${a}\``).join(', ')}`)
        if (item.attributes?.owner) lines.push(`  - 负责人 (Owner)：\`${item.attributes.owner}\``)
        if (item.attributes?.ref) lines.push(`  - 凭据引用：\`${item.attributes.ref}\` (消费者: ${(item.attributes.consumers || []).join(', ')})`)
      }
      lines.push('')
    }
    return lines.join('\n')
  }
}
