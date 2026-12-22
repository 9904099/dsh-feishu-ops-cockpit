import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const GENESIS_HASH = '0'.repeat(64)

export function sha256Hex(input) {
  return createHash('sha256').update(String(input)).digest('hex')
}

export function canonicalJson(value) {
  if (value === null || value === undefined) return 'null'
  if (typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map(v => canonicalJson(v)).join(',')}]`
  }
  const keys = Object.keys(value).sort()
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`
}

function secretRefTag(rawSecret) {
  return `[SECRET-REF:sha256:${sha256Hex(rawSecret).slice(0, 12)}]`
}

const SENSITIVE_OBJECT_KEY_RE = /^(password|passwd|pwd|secret|app_?secret|shared_?secret|custom_?webhook_?secret|alert_?webhook_?secret|api_?key|access_?key_?secret|secret_?access_?key|private_?key|verification_?token|access_?token|refresh_?token|auth_?token|bearer_?token|client_?key_?data|kubeconfig_?raw)$/i

const INLINE_SECRET_PATTERNS = [
  {
    name: 'pem_private_key',
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replace: match => secretRefTag(match),
  },
  {
    name: 'aws_access_key',
    re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    replace: match => secretRefTag(match),
  },
  {
    name: 'aliyun_access_key',
    re: /\bLTAI[a-zA-Z0-9]{12,24}\b/g,
    replace: match => secretRefTag(match),
  },
  {
    name: 'prefixed_api_token',
    re: /\b(?:sk|ghp|gho|ghu|ghs|xoxb|xoxp|pat)-[A-Za-z0-9_-]{12,}\b/g,
    replace: match => secretRefTag(match),
  },
  {
    name: 'github_classic_pat',
    re: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b/g,
    replace: match => secretRefTag(match),
  },
  {
    name: 'bearer_header',
    re: /\b(Bearer\s+)([A-Za-z0-9._~+/=-]{12,})/gi,
    replace: (_m, prefix, tok) => `${prefix}${secretRefTag(tok)}`,
  },
  {
    name: 'kv_inline_secret',
    re: /(^|[\s"',;({])(password|passwd|secret|api_key|apikey|app_secret|access_key_secret|secret_access_key|private_key|auth_token|SANDBOX_SHARED_SECRET|DEEPSEEK_API_KEY|client-key-data)(\s*[:=]\s*["']?)([^\s"',;}{]{6,})(["']?)/gi,
    replace: (full, lead, key, sep, val, tail) => {
      if (isAlreadyRedactedString(val)) return full
      return `${lead}${key}${sep}${secretRefTag(val)}${tail}`
    },
  },
]

function isAlreadyRedactedString(str) {
  return str.startsWith('secret://') || str.startsWith('sec:') || str.startsWith('[SECRET-REF:') || str === '••••••••'
}

export function redactString(raw, knownSecrets = []) {
  let out = String(raw ?? '')
  if (!out) return out
  for (const ks of knownSecrets) {
    if (typeof ks === 'string' && ks.length >= 6 && !isAlreadyRedactedString(ks) && out.includes(ks)) {
      out = out.split(ks).join(secretRefTag(ks))
    }
  }
  for (const rule of INLINE_SECRET_PATTERNS) {
    out = out.replace(rule.re, rule.replace)
  }
  return out
}

/**
 * Deeply scrub any plaintext credentials, tokens, keys, or known secrets into
 * non-reversible `[SECRET-REF:sha256:<12hex>]` references while preserving `secret://...` URIs.
 */
export function redactSensitiveData(value, knownSecrets = [], depth = 0) {
  if (depth > 12 || value === null || value === undefined) return value
  if (typeof value === 'string') return redactString(value, knownSecrets)
  if (typeof value !== 'object') return value
  if (Array.isArray(value)) {
    return value.map(item => redactSensitiveData(item, knownSecrets, depth + 1))
  }
  const out = {}
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'string' && v.trim() && SENSITIVE_OBJECT_KEY_RE.test(k)) {
      out[k] = isAlreadyRedactedString(v.trim()) ? v.trim() : secretRefTag(v.trim())
    } else {
      out[k] = redactSensitiveData(v, knownSecrets, depth + 1)
    }
  }
  return out
}

/**
 * Verify that an evidence bundle, audit payload, or postmortem export contains zero plaintext credentials.
 */
export function scanForPlaintextSecrets(value, knownSecrets = []) {
  const findings = []

  const walk = (node, pathStr, depth) => {
    if (depth > 12 || node === null || node === undefined) return
    if (typeof node === 'string') {
      for (const ks of knownSecrets) {
        if (typeof ks === 'string' && ks.length >= 6 && !isAlreadyRedactedString(ks) && node.includes(ks)) {
          findings.push(`${pathStr}: matched registered plaintext secret`)
        }
      }
      if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(node)) findings.push(`${pathStr}: pem_private_key`)
      if (/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/.test(node)) findings.push(`${pathStr}: aws_access_key`)
      if (/\bLTAI[a-zA-Z0-9]{12,24}\b/.test(node)) findings.push(`${pathStr}: aliyun_access_key`)
      if (/\b(?:sk|ghp|gho|ghu|ghs|xoxb|xoxp|pat)-[A-Za-z0-9_-]{12,}\b/.test(node)) findings.push(`${pathStr}: prefixed_api_token`)
      if (/\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b/.test(node)) findings.push(`${pathStr}: github_classic_pat`)
      if (/\bBearer\s+(?!\[SECRET-REF:)[A-Za-z0-9._~+/=-]{12,}/i.test(node)) findings.push(`${pathStr}: bearer_header`)
      const kvRe = /(?:^|[\s"',;({])(password|passwd|secret|api_key|apikey|app_secret|access_key_secret|secret_access_key|private_key|auth_token|SANDBOX_SHARED_SECRET|DEEPSEEK_API_KEY|client-key-data)\s*[:=]\s*["']?([^\s"',;}{]{6,})/gi
      let kvMatch
      while ((kvMatch = kvRe.exec(node)) !== null) {
        if (!isAlreadyRedactedString(kvMatch[2])) {
          findings.push(`${pathStr}: inline_${kvMatch[1].toLowerCase()}`)
        }
      }
      return
    }
    if (Array.isArray(node)) {
      node.forEach((item, idx) => walk(item, `${pathStr}[${idx}]`, depth + 1))
      return
    }
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        const subPath = pathStr ? `${pathStr}.${k}` : k
        if (typeof v === 'string' && v.trim() && SENSITIVE_OBJECT_KEY_RE.test(k) && !isAlreadyRedactedString(v.trim())) {
          findings.push(`${subPath}: unredacted_sensitive_field`)
        } else {
          walk(v, subPath, depth + 1)
        }
      }
    }
  }

  walk(value, 'root', 0)
  return { clean: findings.length === 0, findings }
}

function flattenForDiff(obj, prefix = '', out = {}, depth = 0) {
  if (depth > 6 || obj === null || obj === undefined) {
    if (prefix) out[prefix] = obj ?? null
    return out
  }
  if (typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) out[prefix] = Array.isArray(obj) ? JSON.stringify(obj) : obj
    return out
  }
  const entries = Object.entries(obj)
  if (entries.length === 0 && prefix) {
    out[prefix] = '{}'
    return out
  }
  for (const [k, v] of entries) {
    const nextKey = prefix ? `${prefix}.${k}` : k
    flattenForDiff(v, nextKey, out, depth + 1)
  }
  return out
}

/**
 * Compute a structured before/after snapshot diff for L1/L2/L3 state changes (Issue #8).
 */
export function computeStructuredDiff(beforeSnapshot, afterSnapshot, knownSecrets = []) {
  const cleanBefore = redactSensitiveData(beforeSnapshot ?? {}, knownSecrets)
  const cleanAfter = redactSensitiveData(afterSnapshot ?? {}, knownSecrets)
  const flatBefore = flattenForDiff(cleanBefore)
  const flatAfter = flattenForDiff(cleanAfter)

  const allKeys = [...new Set([...Object.keys(flatBefore), ...Object.keys(flatAfter)])].sort()
  const added = []
  const removed = []
  const changed = []
  let unchangedCount = 0

  for (const key of allKeys) {
    if (key.endsWith('capturedAt') || key.endsWith('timestamp')) continue
    const hasB = Object.prototype.hasOwnProperty.call(flatBefore, key)
    const hasA = Object.prototype.hasOwnProperty.call(flatAfter, key)
    if (!hasB && hasA) {
      added.push({ path: key, after: flatAfter[key] })
    } else if (hasB && !hasA) {
      removed.push({ path: key, before: flatBefore[key] })
    } else if (JSON.stringify(flatBefore[key]) !== JSON.stringify(flatAfter[key])) {
      changed.push({ path: key, before: flatBefore[key], after: flatAfter[key] })
    } else {
      unchangedCount++
    }
  }

  const hasChanges = added.length > 0 || removed.length > 0 || changed.length > 0
  return {
    hasChanges,
    added,
    removed,
    changed,
    unchangedCount,
    beforeHash: sha256Hex(canonicalJson(cleanBefore)),
    afterHash: sha256Hex(canonicalJson(cleanAfter)),
    summary: hasChanges
      ? `新增 ${added.length} 项 / 修改 ${changed.length} 项 / 移除 ${removed.length} 项（未变 ${unchangedCount} 项）`
      : `执行前后关键状态一致（${unchangedCount} 项无漂移）`,
  }
}

/**
 * Compute non-repudiable digest of everything displayed to an approver (Issue #8 & #5).
 */
export function buildApprovalDisplayDigest({
  command = '',
  capabilityId = '',
  env = '',
  targetRef = '',
  params = {},
  riskTier = 'L2_HIGH_RISK',
  blastRadius = '',
  rollbackPlan = '',
  lockoutRisk = false,
  knownSecrets = [],
}) {
  const redactedParams = redactSensitiveData(params ?? {}, knownSecrets)
  const redactedCommand = redactString(command, knownSecrets).trim()
  const canonicalPayload = {
    capabilityId: String(capabilityId || 'sandbox.shell'),
    env: String(env || 'sandbox-local'),
    targetRef: String(targetRef || 'sandbox'),
    command: redactedCommand,
    params: redactedParams,
    riskTier: String(riskTier || 'L2_HIGH_RISK'),
    blastRadius: String(blastRadius || '单沙箱/目标组件'),
    rollbackPlan: redactString(rollbackPlan || '无自动回滚指令（需人工恢复）', knownSecrets),
    lockoutRisk: Boolean(lockoutRisk),
  }
  const commandAndParamsHash = sha256Hex(canonicalJson({
    capabilityId: canonicalPayload.capabilityId,
    env: canonicalPayload.env,
    targetRef: canonicalPayload.targetRef,
    command: canonicalPayload.command,
    params: canonicalPayload.params,
  }))
  const displayDigestSha256 = sha256Hex(canonicalJson(canonicalPayload))
  return {
    displaySummary: canonicalPayload,
    commandAndParamsHash,
    displayDigestSha256,
  }
}

/**
 * Append-only, hash-chained lifecycle event stream (`ops_audit_events`) + daily immutable JSONL archive (Issue #11).
 */
export class OpsAuditLedger {
  constructor(db, dbPath = ':memory:', getKnownSecrets = () => []) {
    this.db = db
    this.dbPath = dbPath
    this.getKnownSecrets = getKnownSecrets
    this._initSchema()
  }

  _initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ops_audit_events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT UNIQUE NOT NULL,
        created_at TEXT NOT NULL,
        actor_type TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        action TEXT NOT NULL,
        env TEXT NOT NULL DEFAULT '',
        target_kind TEXT NOT NULL DEFAULT '',
        target_ref TEXT NOT NULL DEFAULT '',
        ticket_id TEXT,
        task_id TEXT,
        approval_id TEXT,
        params_hash TEXT NOT NULL,
        params_redacted_json TEXT NOT NULL,
        result_json TEXT NOT NULL,
        evidence_refs_json TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        hash TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ops_audit_ticket ON ops_audit_events (ticket_id);
      CREATE INDEX IF NOT EXISTS idx_ops_audit_task ON ops_audit_events (task_id);
      CREATE INDEX IF NOT EXISTS idx_ops_audit_action ON ops_audit_events (action);
      CREATE INDEX IF NOT EXISTS idx_ops_audit_env_target ON ops_audit_events (env, target_ref);
      CREATE INDEX IF NOT EXISTS idx_ops_audit_created ON ops_audit_events (created_at);

      CREATE TRIGGER IF NOT EXISTS trg_ops_audit_no_update
      BEFORE UPDATE ON ops_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'ops_audit_events is append-only and immutable');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_ops_audit_no_delete
      BEFORE DELETE ON ops_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'ops_audit_events is append-only and immutable');
      END;
    `)
  }

  _computeEventHash({
    prevHash,
    eventId,
    createdAt,
    actorType,
    actorId,
    actorName,
    action,
    env,
    targetKind,
    targetRef,
    ticketId,
    taskId,
    approvalId,
    paramsHash,
    paramsRedactedJson,
    resultJson,
    evidenceRefsJson,
  }) {
    return sha256Hex(canonicalJson({
      prevHash,
      eventId,
      createdAt,
      actorType,
      actorId,
      actorName,
      action,
      env,
      targetKind,
      targetRef,
      ticketId: ticketId || null,
      taskId: taskId || null,
      approvalId: approvalId || null,
      paramsHash,
      paramsRedactedJson,
      resultJson,
      evidenceRefsJson,
    }))
  }

  append({
    actor = { type: 'system', id: 'system', name: 'system' },
    action,
    target = {},
    ticketId = null,
    taskId = null,
    approvalId = null,
    params = {},
    result = { ok: true, summary: '' },
    evidenceRefs = [],
    createdAt = new Date().toISOString(),
  }) {
    const knownSecrets = this.getKnownSecrets() || []
    const normalizedActor = typeof actor === 'string'
      ? {
          type: actor.startsWith('human') || actor.startsWith('feishu:') ? 'human' : (actor.includes('model') || actor.includes('agent') ? 'model' : 'system'),
          id: actor,
          name: actor,
        }
      : {
          type: String(actor.type || 'system'),
          id: String(actor.id || 'system'),
          name: String(actor.name || actor.id || 'system'),
        }

    const redactedParams = redactSensitiveData(params ?? {}, knownSecrets)
    const redactedResult = redactSensitiveData(result ?? { ok: true }, knownSecrets)
    const cleanEvidenceRefs = redactSensitiveData(Array.isArray(evidenceRefs) ? evidenceRefs : [], knownSecrets)

    const paramsRedactedJson = canonicalJson(redactedParams)
    const resultJson = canonicalJson(redactedResult)
    const evidenceRefsJson = canonicalJson(cleanEvidenceRefs)
    const paramsHash = sha256Hex(paramsRedactedJson)

    const lastRow = this.db.prepare('SELECT seq, hash FROM ops_audit_events ORDER BY seq DESC LIMIT 1').get()
    const prevHash = lastRow?.hash || GENESIS_HASH
    const eventId = `evt-${randomUUID()}`

    const env = String(target?.env || '')
    const targetKind = String(target?.kind || '')
    const targetRef = String(target?.ref || target?.service || target?.host || '')

    const hash = this._computeEventHash({
      prevHash,
      eventId,
      createdAt,
      actorType: normalizedActor.type,
      actorId: normalizedActor.id,
      actorName: normalizedActor.name,
      action: String(action),
      env,
      targetKind,
      targetRef,
      ticketId: ticketId ? String(ticketId) : null,
      taskId: taskId ? String(taskId) : null,
      approvalId: approvalId ? String(approvalId) : null,
      paramsHash,
      paramsRedactedJson,
      resultJson,
      evidenceRefsJson,
    })

    const info = this.db.prepare(`
      INSERT INTO ops_audit_events (
        event_id, created_at, actor_type, actor_id, actor_name, action,
        env, target_kind, target_ref, ticket_id, task_id, approval_id,
        params_hash, params_redacted_json, result_json, evidence_refs_json,
        prev_hash, hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      eventId,
      createdAt,
      normalizedActor.type,
      normalizedActor.id,
      normalizedActor.name,
      String(action),
      env,
      targetKind,
      targetRef,
      ticketId ? String(ticketId) : null,
      taskId ? String(taskId) : null,
      approvalId ? String(approvalId) : null,
      paramsHash,
      paramsRedactedJson,
      resultJson,
      evidenceRefsJson,
      prevHash,
      hash,
    )

    return {
      seq: Number(info.lastInsertRowid),
      eventId,
      createdAt,
      actor: normalizedActor,
      action: String(action),
      target: { env, kind: targetKind, ref: targetRef },
      ticketId,
      taskId,
      approvalId,
      paramsHash,
      prevHash,
      hash,
    }
  }

  _hydrateRow(r) {
    return {
      seq: r.seq,
      eventId: r.event_id,
      createdAt: r.created_at,
      actor: { type: r.actor_type, id: r.actor_id, name: r.actor_name },
      action: r.action,
      target: { env: r.env, kind: r.target_kind, ref: r.target_ref },
      ticketId: r.ticket_id,
      taskId: r.task_id,
      approvalId: r.approval_id,
      paramsHash: r.params_hash,
      params: JSON.parse(r.params_redacted_json),
      result: JSON.parse(r.result_json),
      evidenceRefs: JSON.parse(r.evidence_refs_json),
      prevHash: r.prev_hash,
      hash: r.hash,
    }
  }

  /**
   * Verify cryptographic continuity of the entire `ops_audit_events` hash chain.
   */
  verifyChainIntegrity() {
    const rows = this.db.prepare('SELECT * FROM ops_audit_events ORDER BY seq ASC').all()
    let expectedPrev = GENESIS_HASH
    let expectedSeq = 1
    for (const r of rows) {
      if (r.seq !== expectedSeq) {
        return {
          valid: false,
          totalEvents: rows.length,
          headHash: rows[rows.length - 1]?.hash || GENESIS_HASH,
          brokenAtSeq: r.seq,
          reason: `Sequence gap detected: expected seq ${expectedSeq}, found ${r.seq}`,
        }
      }
      if (r.prev_hash !== expectedPrev) {
        return {
          valid: false,
          totalEvents: rows.length,
          headHash: rows[rows.length - 1]?.hash || GENESIS_HASH,
          brokenAtSeq: r.seq,
          reason: `prev_hash mismatch at seq ${r.seq}`,
        }
      }
      const recomputed = this._computeEventHash({
        prevHash: r.prev_hash,
        eventId: r.event_id,
        createdAt: r.created_at,
        actorType: r.actor_type,
        actorId: r.actor_id,
        actorName: r.actor_name,
        action: r.action,
        env: r.env,
        targetKind: r.target_kind,
        targetRef: r.target_ref,
        ticketId: r.ticket_id,
        taskId: r.task_id,
        approvalId: r.approval_id,
        paramsHash: r.params_hash,
        paramsRedactedJson: r.params_redacted_json,
        resultJson: r.result_json,
        evidenceRefsJson: r.evidence_refs_json,
      })
      if (recomputed !== r.hash) {
        return {
          valid: false,
          totalEvents: rows.length,
          headHash: rows[rows.length - 1]?.hash || GENESIS_HASH,
          brokenAtSeq: r.seq,
          reason: `Event payload hash mismatch at seq ${r.seq}`,
        }
      }
      expectedPrev = r.hash
      expectedSeq++
    }
    return {
      valid: true,
      totalEvents: rows.length,
      headHash: expectedPrev,
      brokenAtSeq: null,
      reason: null,
    }
  }

  queryEvents({
    from = '',
    to = '',
    env = '',
    targetRef = '',
    service = '',
    actorId = '',
    action = '',
    ticketId = '',
    taskId = '',
    approvalId = '',
    limit = 100,
  } = {}) {
    const clauses = []
    const args = []
    if (from) { clauses.push('created_at >= ?'); args.push(String(from)) }
    if (to) { clauses.push('created_at <= ?'); args.push(String(to)) }
    if (env) { clauses.push('env = ?'); args.push(String(env)) }
    const targetFilter = targetRef || service
    if (targetFilter) { clauses.push('target_ref LIKE ?'); args.push(`%${targetFilter}%`) }
    if (actorId) { clauses.push('actor_id LIKE ?'); args.push(`%${actorId}%`) }
    if (action) { clauses.push('action LIKE ?'); args.push(`${action}%`) }
    if (ticketId) { clauses.push('ticket_id = ?'); args.push(String(ticketId)) }
    if (taskId) { clauses.push('task_id = ?'); args.push(String(taskId)) }
    if (approvalId) { clauses.push('approval_id = ?'); args.push(String(approvalId)) }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
    const safeLimit = Math.max(1, Math.min(1000, Number(limit) || 100))
    const rows = this.db.prepare(
      `SELECT * FROM ops_audit_events ${whereSql} ORDER BY seq DESC LIMIT ?`,
    ).all(...args, safeLimit)
    return rows.map(r => this._hydrateRow(r))
  }

  _archiveDir() {
    if (!this.dbPath || this.dbPath === ':memory:') return null
    const dir = join(dirname(this.dbPath), 'ops-audit-archive')
    mkdirSync(dir, { recursive: true })
    return dir
  }

  /**
   * Archive a day's append-only audit events into an immutable JSONL file + SHA-256 manifest (Issue #11).
   */
  archiveDailyEvents(dateStr = new Date().toISOString().slice(0, 10)) {
    const dir = this._archiveDir()
    if (!dir) throw new Error('Daily archive requires a file-backed SQLite dbPath')

    const dayPrefix = String(dateStr).slice(0, 10)
    const rows = this.db.prepare(
      'SELECT * FROM ops_audit_events WHERE substr(created_at, 1, 10) = ? ORDER BY seq ASC',
    ).all(dayPrefix)

    const lines = rows.map(r => canonicalJson(this._hydrateRow(r)))
    const jsonlContent = lines.length > 0 ? `${lines.join('\n')}\n` : ''
    const fileSha256 = sha256Hex(jsonlContent)

    const jsonlPath = join(dir, `ops-audit-${dayPrefix}.jsonl`)
    const manifestPath = join(dir, `ops-audit-${dayPrefix}.sha256.json`)
    const manifest = {
      date: dayPrefix,
      archivedAt: new Date().toISOString(),
      retentionDaysMin: 365,
      eventCount: rows.length,
      firstSeq: rows[0]?.seq ?? null,
      lastSeq: rows[rows.length - 1]?.seq ?? null,
      firstPrevHash: rows[0]?.prev_hash ?? null,
      lastHash: rows[rows.length - 1]?.hash ?? null,
      jsonlFile: `ops-audit-${dayPrefix}.jsonl`,
      jsonlSha256: fileSha256,
    }

    writeFileSync(jsonlPath, jsonlContent, 'utf8')
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
    return { ok: true, jsonlPath, manifestPath, manifest }
  }

  /**
   * Cross-verify the on-disk daily JSONL archive against its SHA-256 manifest AND live SQLite rows.
   */
  crossVerifyArchive(dateStr = new Date().toISOString().slice(0, 10)) {
    const dir = this._archiveDir()
    if (!dir) return { valid: false, reason: 'In-memory database has no archive directory' }

    const dayPrefix = String(dateStr).slice(0, 10)
    const jsonlPath = join(dir, `ops-audit-${dayPrefix}.jsonl`)
    const manifestPath = join(dir, `ops-audit-${dayPrefix}.sha256.json`)
    if (!existsSync(jsonlPath) || !existsSync(manifestPath)) {
      return { valid: false, reason: `Archive files for ${dayPrefix} not found` }
    }

    const jsonlContent = readFileSync(jsonlPath, 'utf8')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const actualFileSha = sha256Hex(jsonlContent)
    if (actualFileSha !== manifest.jsonlSha256) {
      return { valid: false, reason: 'Archived JSONL file SHA-256 does not match manifest' }
    }

    const archivedEvents = jsonlContent.trim()
      ? jsonlContent.trim().split('\n').map(line => JSON.parse(line))
      : []
    if (archivedEvents.length !== manifest.eventCount) {
      return { valid: false, reason: 'Archived event count mismatch with manifest' }
    }

    const dbRows = this.db.prepare(
      'SELECT seq, event_id, prev_hash, hash FROM ops_audit_events WHERE substr(created_at, 1, 10) = ? ORDER BY seq ASC',
    ).all(dayPrefix)

    if (dbRows.length < archivedEvents.length) {
      return { valid: false, reason: 'SQLite has fewer events than the immutable archive (possible row deletion)' }
    }

    for (let i = 0; i < archivedEvents.length; i++) {
      const arch = archivedEvents[i]
      const live = dbRows[i]
      if (arch.seq !== live.seq || arch.eventId !== live.event_id || arch.hash !== live.hash || arch.prevHash !== live.prev_hash) {
        return {
          valid: false,
          reason: `Cross-verification mismatch at seq ${arch.seq} between archive and SQLite`,
        }
      }
    }

    return {
      valid: true,
      date: dayPrefix,
      archivedCount: archivedEvents.length,
      liveCountForDay: dbRows.length,
      jsonlSha256: actualFileSha,
    }
  }
}

/**
 * One-click full-lifecycle postmortem & audit export for a ticket (Issues #8 & #11):
 * Original Demand -> Structured Demand Order -> Task/Steps Plan & Outputs -> Before/After Snapshot Diffs ->
 * Non-repudiable Approvals (with displayDigestSha256 & four-eyes) -> Audit Event Chain -> Secret Scan Verification.
 */
export function exportTicketPostmortem(store, ticketId) {
  const ticket = store.getTicket(ticketId)
  if (!ticket) throw new Error(`Ticket ${ticketId} not found`)

  const knownSecrets = store.collectKnownSecrets?.() || []
  const task = store.workflows?.getTaskByTicketId?.(ticketId) ?? null
  const approvals = store.listApprovals(100).filter(a => a.ticketId === ticketId || (task && a.taskId === task.id))
  const lifecycleEvents = store.auditLedger.queryEvents({ ticketId, limit: 500 }).reverse()
  const chainCheck = store.auditLedger.verifyChainIntegrity()

  const rawBundle = {
    exportedAt: new Date().toISOString(),
    ticketId: ticket.id,
    finalStatus: ticket.status,
    originalRequest: {
      source: ticket.source,
      title: ticket.title,
      senderId: ticket.senderId || '',
      chatId: ticket.chatId || '',
      feishuMessageId: ticket.observedPayload?.feishuMessageId || '',
      observedText: ticket.observedPayload?.observed_text || ticket.title,
      createdAt: ticket.createdAt,
    },
    structuredDemandOrder: ticket.observedPayload?.demandOrder || ticket.diagnosis?.demandOrder || null,
    mandate: ticket.mandate,
    diagnosisSummary: ticket.diagnosis
      ? {
          engineMode: ticket.diagnosis.engineMode,
          model: ticket.diagnosis.model || null,
          severity: ticket.diagnosis.severity,
          summary: ticket.diagnosis.summary,
          rootCause: ticket.diagnosis.rootCause,
          executedSteps: ticket.diagnosis.executedSteps || [],
          evidenceFile: ticket.diagnosis.evidenceFile || null,
        }
      : null,
    orchestrationTask: task
      ? {
          taskId: task.id,
          templateId: task.templateId,
          env: task.env,
          status: task.status,
          steps: (task.steps || []).map(s => ({
            stepIndex: s.stepIndex,
            id: s.id,
            name: s.name,
            phase: s.phase,
            capabilityId: s.capabilityId,
            targetRef: s.targetRef,
            command: s.command,
            riskTier: s.riskTier,
            status: s.status,
            idempotencyKey: s.idempotencyKey,
            snapshotDiff: s.snapshotDiff,
            beforeSnapshot: s.beforeSnapshot,
            afterSnapshot: s.afterSnapshot,
            executionResult: s.executionResult,
          })),
        }
      : null,
    approvals: approvals.map(a => ({
      approvalId: a.id,
      stepId: a.stepId || null,
      command: a.command,
      capabilityId: a.capabilityId || 'sandbox.shell',
      env: a.env || 'sandbox-local',
      targetRef: a.targetRef || a.sandboxId,
      riskTier: a.riskTier,
      status: a.status,
      displayDigestSha256: a.displayDigestSha256 || null,
      displaySummary: a.displaySummary || null,
      requireFourEyes: Boolean(a.requireFourEyes),
      confirmations: a.confirmations || [],
      reviewer: a.reviewer,
      reviewComment: a.reviewComment,
      createdAt: a.createdAt,
      decidedAt: a.decidedAt,
    })),
    tokenUsage: ticket.tokenUsage,
    lifecycleAuditChain: {
      chainIntegrityValid: chainCheck.valid,
      headHash: chainCheck.headHash,
      eventCount: lifecycleEvents.length,
      events: lifecycleEvents,
    },
  }

  const bundle = redactSensitiveData(rawBundle, knownSecrets)
  const secretScan = scanForPlaintextSecrets(bundle, knownSecrets)
  bundle.compliance = {
    secretLeakScanClean: secretScan.clean,
    secretLeakFindings: secretScan.findings,
  }

  const mdLines = [
    `# 运维执行与审计事后复盘报告 — \`${ticket.id}\``,
    '',
    `- **导出时间**：${bundle.exportedAt}`,
    `- **最终状态**：\`${bundle.finalStatus}\``,
    `- **来源与请求人**：\`${bundle.originalRequest.source}\` / \`${bundle.originalRequest.senderId || 'system'}\` (会话 \`${bundle.originalRequest.chatId || '-'}\`)`,
    bundle.originalRequest.feishuMessageId ? `- **飞书原消息 ID**：\`${bundle.originalRequest.feishuMessageId}\`` : null,
    `- **哈希链完整性校验**：${chainCheck.valid ? '✅ VALID' : '❌ BROKEN'} (\`head=${chainCheck.headHash.slice(0, 16)}…\`)`,
    `- **敏感凭据零明文扫描**：${secretScan.clean ? '✅ CLEAN (无明文凭据残留)' : `❌ 检出 ${secretScan.findings.length} 处疑似凭据`}`,
    '',
    '## 1. 需求原话与结构化需求单',
    `> ${bundle.originalRequest.observedText}`,
    '',
    bundle.structuredDemandOrder
      ? [
          `- **意图 / 类别**：\`${bundle.structuredDemandOrder.intent}\` / \`${bundle.structuredDemandOrder.category}\``,
          `- **目标环境**：\`${(bundle.structuredDemandOrder.environment || []).join(', ') || '未指定'}\``,
          `- **运维对象**：\`${(bundle.structuredDemandOrder.targets || []).map(t => `${t.kind}:${t.ref}`).join(', ') || '默认沙箱'}\``,
          `- **影响与风险**：\`${bundle.structuredDemandOrder.impact}\` · 风险 \`${bundle.structuredDemandOrder.risk?.level || 'low'}\` · 防锁死 \`lockoutRisk=${Boolean(bundle.structuredDemandOrder.risk?.lockoutRisk)}\``,
        ].join('\n')
      : '- 未附结构化需求单（外部告警或直接工单触发）',
    '',
    '## 2. 诊断结论与只读取证',
    bundle.diagnosisSummary
      ? `- **根因结论**：${bundle.diagnosisSummary.rootCause || bundle.diagnosisSummary.summary}\n- **取证步数**：${bundle.diagnosisSummary.executedSteps.length} 步`
      : '- 无独立诊断阶段记录',
    '',
    '## 3. 多步执行编排与前后快照 Diff',
  ].filter(v => v !== null)

  if (bundle.orchestrationTask?.steps?.length) {
    for (const st of bundle.orchestrationTask.steps) {
      mdLines.push(`### Step ${st.stepIndex}: ${st.name} (\`${st.phase}\` · \`${st.status}\`)`)
      mdLines.push(`- **能力 / 目标 / 风险**：\`${st.capabilityId}\` → \`${st.targetRef}\` (\`${st.riskTier}\`)`)
      mdLines.push(`- **执行指令**：\`${st.command}\``)
      if (st.snapshotDiff) {
        mdLines.push(`- **前后快照 Diff**：${st.snapshotDiff.summary} (\`before=${String(st.snapshotDiff.beforeHash || '').slice(0, 10)}\` → \`after=${String(st.snapshotDiff.afterHash || '').slice(0, 10)}\`)`)
        for (const ch of (st.snapshotDiff.changed || []).slice(0, 8)) {
          mdLines.push(`  - \`${ch.path}\`: \`${JSON.stringify(ch.before)}\` → \`${JSON.stringify(ch.after)}\``)
        }
      }
      mdLines.push('')
    }
  } else {
    mdLines.push('- 本工单为只读闭环或单步诊断，无多步变更任务。', '')
  }

  mdLines.push('## 4. 不可抵赖审批记录')
  if (bundle.approvals.length > 0) {
    for (const a of bundle.approvals) {
      mdLines.push(
        `- **审批单 \`${a.approvalId}\`** (\`${a.status}\`) · 展示摘要哈希 \`${a.displayDigestSha256 || 'n/a'}\` · 审核人 \`${a.reviewer || '-'}\` · 四眼确认数 \`${a.confirmations.length}\``,
      )
    }
  } else {
    mdLines.push('- 无高危人工审批记录。')
  }

  mdLines.push('', `## 5. 全生命周期审计事件链（共 ${lifecycleEvents.length} 条）`)
  for (const ev of lifecycleEvents) {
    mdLines.push(`- \`#${ev.seq}\` [${ev.createdAt}] **${ev.action}** by \`${ev.actor.id}\` (\`hash=${ev.hash.slice(0, 12)}…\`)`)
  }

  const markdown = mdLines.join('\n')
  let jsonPath = null
  let markdownPath = null
  if (store.dbPath && store.dbPath !== ':memory:') {
    const dir = join(dirname(store.dbPath), 'ops-postmortems')
    mkdirSync(dir, { recursive: true })
    jsonPath = join(dir, `${ticket.id}.json`)
    markdownPath = join(dir, `${ticket.id}.md`)
    writeFileSync(jsonPath, JSON.stringify(bundle, null, 2), 'utf8')
    writeFileSync(markdownPath, markdown, 'utf8')
  }

  return {
    bundle,
    markdown,
    jsonPath,
    markdownPath,
    secretScan,
  }
}
