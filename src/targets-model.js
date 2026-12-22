import { randomUUID } from 'node:crypto'
import {
  canonicalJson,
  computeStructuredDiff,
  redactSensitiveData,
  sha256Hex,
} from './audit-ledger.js'

function normalizeMatchToken(s) {
  return String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/([a-z0-9])\s+([\u4e00-\u9fa5])/g, '$1$2')
    .replace(/([\u4e00-\u9fa5])\s+([a-z0-9])/g, '$1$2')
}

/**
 * Organic Environment & Topology Memory distilled by the Ops AI during real conversations
 * and investigations. Starts completely clean with zero hardcoded company/person seeds.
 */
export class OpsTargetRegistry {
  constructor(db, getKnownSecrets = () => []) {
    this.db = db
    this.getKnownSecrets = getKnownSecrets
    this._initSchema()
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
        confidence REAL NOT NULL DEFAULT 0.85,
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
        const hay = normalizeMatchToken(`${t.id} ${t.name} ${t.env} ${(t.aliases || []).join(' ')} ${JSON.stringify(t.attributes)}`)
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
   * Resolve colloquial aliases or service/environment mentions against whatever targets
   * have been organically learned or registered in this deployment.
   */
  resolveOpsTarget(text) {
    const raw = normalizeMatchToken(text)
    if (!raw) return { environments: [], targets: [], matchedAliases: [] }

    const all = this.listTargets()
    const envTargets = all.filter(t => t.kind === 'environment')
    const objTargets = all.filter(t => t.kind !== 'environment')

    const matchedEnvs = new Map()
    const matchedObjects = new Map()
    const matchedAliases = []

    // Longest-match span disambiguation across environment aliases
    const allEnvTerms = []
    for (const envItem of envTargets) {
      const terms = [envItem.id, envItem.id.replace(/^[a-z_]+:/i, ''), envItem.name, ...(envItem.aliases || [])]
        .map(normalizeMatchToken)
        .filter(t => t.length >= 2)
      for (const term of terms) allEnvTerms.push({ term, envItem })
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
      const terms = [
        obj.id,
        obj.id.replace(/^[a-z_]+:/i, ''),
        obj.name,
        ...(obj.aliases || []),
        ...(Array.isArray(obj.attributes?.endpoints) ? obj.attributes.endpoints : []),
        obj.attributes?.domain || '',
      ]
        .map(normalizeMatchToken)
        .filter(t => t.length >= 2)
        .sort((a, b) => b.length - a.length)

      for (const term of terms) {
        let hit = false
        if (/^[a-z0-9_-]{2,4}$/.test(term)) {
          const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          hit = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(raw)
        } else {
          hit = raw.includes(term)
        }
        if (hit) {
          matchedObjects.set(obj.id, obj)
          matchedAliases.push({ alias: term, resolvedId: obj.id, kind: obj.kind, env: obj.env })
          break
        }
      }
    }

    if (matchedEnvs.size === 0 && matchedObjects.size > 0) {
      const inferredEnvs = [...new Set([...matchedObjects.values()].map(o => o.env).filter(Boolean))]
      if (inferredEnvs.length === 1) {
        matchedEnvs.set(inferredEnvs[0], { env: inferredEnvs[0] })
      }
    }

    return {
      environments: [...matchedEnvs.keys()],
      targets: [...matchedObjects.values()],
      matchedAliases,
    }
  }

  /**
   * AI-distilled candidate knowledge recording with automatic conflict protection.
   * Never silently overwrites a verified fact when values disagree.
   */
  recordCandidateFact({
    targetId = null,
    targetKind = 'service',
    env = '',
    subjectName,
    factKey,
    factValue,
    confidence = 0.85,
    evidenceSource = {},
    extractedBy = 'ops-agent',
    autoPromoteIfNew = false,
  }) {
    if (!subjectName || !factKey) {
      throw new Error('recordCandidateFact requires subjectName and factKey')
    }
    const cleanValue = redactSensitiveData(factValue, this.getKnownSecrets())
    const existingTarget = targetId ? this.getTarget(targetId) : null

    let conflictWith = null
    if (existingTarget && factKey !== 'alias') {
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
      env || existingTarget?.env || 'default',
      String(subjectName),
      String(factKey),
      JSON.stringify(cleanValue),
      Number(confidence) || 0.85,
      status,
      conflictWith ? JSON.stringify(conflictWith) : null,
      JSON.stringify(redactSensitiveData(evidenceSource || {}, this.getKnownSecrets())),
      String(extractedBy),
      now,
      now,
    )

    if (!conflictWith && autoPromoteIfNew && !existingTarget) {
      return this.reviewTargetFact(id, 'verify', 'human-confirmed-in-chat')
    }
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
      `SELECT id FROM ops_target_facts ${whereSql} ORDER BY updated_at DESC LIMIT ?`,
    ).all(...args, Math.max(1, Number(limit) || 50)).map(r => this.getTargetFact(r.id))
  }

  reviewTargetFact(factId, decision = 'verify', reviewer = 'human') {
    const fact = this.getTargetFact(factId)
    if (!fact) throw new Error(`Target fact ${factId} not found`)
    const now = new Date().toISOString()

    if (decision === 'reject') {
      this.db.prepare(`UPDATE ops_target_facts SET status = 'rejected', reviewed_by = ?, updated_at = ? WHERE id = ?`)
        .run(String(reviewer), now, fact.id)
      return this.getTargetFact(fact.id)
    }

    const slug = normalizeMatchToken(fact.subjectName).replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-') || 'target'
    const resolvedTargetId = fact.targetId || `${fact.targetKind}:${fact.env || 'default'}/${slug}`
    const existingTarget = this.getTarget(resolvedTargetId)

    if (fact.factKey === 'alias') {
      this.upsertTarget({
        id: resolvedTargetId,
        kind: existingTarget?.kind || fact.targetKind,
        env: existingTarget?.env || fact.env || 'default',
        name: existingTarget?.name || fact.subjectName,
        aliases: [String(fact.factValue)],
        attributes: existingTarget?.attributes || {},
      })
    } else {
      this.upsertTarget({
        id: resolvedTargetId,
        kind: existingTarget?.kind || fact.targetKind,
        env: existingTarget?.env || fact.env || 'default',
        name: existingTarget?.name || fact.subjectName,
        aliases: existingTarget?.aliases || [],
        attributes: {
          ...(existingTarget?.attributes || {}),
          [fact.factKey]: fact.factValue,
        },
      })
    }

    this.db.prepare(`
      UPDATE ops_target_facts SET target_id = ?, status = 'verified', reviewed_by = ?, updated_at = ? WHERE id = ?
    `).run(resolvedTargetId, String(reviewer), now, fact.id)
    return this.getTargetFact(fact.id)
  }

  recordConfigSnapshot({ targetId, snapshotData, capturedBy = 'ops-agent', ticketId = null }) {
    const target = this.getTarget(targetId)
    const env = target?.env || 'default'
    const knownSecrets = this.getKnownSecrets()
    const cleanSnap = redactSensitiveData(snapshotData ?? {}, knownSecrets)
    const configHash = sha256Hex(canonicalJson(cleanSnap))

    const prev = this.getLatestConfigSnapshot(targetId)
    const nextVersion = prev ? prev.version + 1 : 1
    const drift = prev ? computeStructuredDiff(prev.snapshot, cleanSnap, knownSecrets) : null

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
}
