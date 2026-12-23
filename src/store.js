import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import {
  OpsAuditLedger,
  buildApprovalDisplayDigest,
  redactSensitiveData,
} from './audit-ledger.js'
import { OpsTargetRegistry } from './targets-model.js'
import { OpsSecurityPolicy } from './security-policy.js'

const DEFAULT_SETTINGS = {
  admissionMode: 'observe', // 'off' | 'observe' | 'auto'
  policyVersion: 1,
  patrolEnabled: true,
  patrolIntervalSec: 180,
  // Independent Cockpit Model Selection ("follow DSH default" or pin any configured provider/model)
  cockpitModel: {
    mode: 'default', // 'default' | 'custom'
    provider: '',
    model: '',
    reasoningEffort: '',
  },
  // Independent DSH Workspace directory for human-AI interactive Ops sessions created from Feishu demands
  opsWorkspaceDir: '',
  autoCreateDshSession: true,
  feishu: {
    mode: 'long_connection', // 'long_connection' | 'webhook_callback' | 'custom_bot_only'
    appId: '',
    appSecret: '',
    botName: '',
    botOpenId: '',
    tenantBrand: 'feishu',
    boundOwnerOpenId: '',
    userAccessToken: '',
    userRefreshToken: '',
    userTokenExpiresAt: 0,
    wsEnabled: false,
    scopeConfigured: false,
    verificationToken: '',
    customWebhookUrl: '',
    customWebhookSecret: '',
    defaultChatId: '',
    allowedOpenIds: [],
    allowedChatIds: [],
    demandAutoAdmit: true,
  },
  alertWebhookSecret: '',
  sandboxes: [
    {
      id: 'sandbox-primary',
      name: '主运维沙箱节点 (Container/VM)',
      kind: 'container',
      endpointUrl: 'http://127.0.0.1:18790',
      sharedSecret: '',
      enabled: true,
      tags: ['prod-observer', 'linux'],
    },
  ],
}

const INITIAL_COCKPIT_SPEC = {
  title: '主动运维态势驾驶舱',
  subtitle: '由运维 Agent 自主定义、态势感知并随故障复盘持续进化',
  widgets: [
    {
      id: 'w-cpu-load',
      kind: 'metric',
      title: 'CPU 1m 负载率',
      metricKey: 'cpu.load_pct',
      unit: '%',
      warnThreshold: 75,
      critThreshold: 90,
      description: '单核归一化 1 分钟平均负载百分比',
      lockedByHuman: false,
      definedBy: 'system-seed',
    },
    {
      id: 'w-mem-pct',
      kind: 'metric',
      title: '沙箱内存占用率',
      metricKey: 'mem.used_pct',
      unit: '%',
      warnThreshold: 80,
      critThreshold: 92,
      description: '自动识别容器 cgroup memory.max 或 VM 物理内存上限',
      lockedByHuman: false,
      definedBy: 'system-seed',
    },
    {
      id: 'w-disk-root',
      kind: 'metric',
      title: '根分区磁盘使用率',
      metricKey: 'disk.root_used_pct',
      unit: '%',
      warnThreshold: 80,
      critThreshold: 90,
      description: '根挂载点空间水位监控',
      lockedByHuman: false,
      definedBy: 'system-seed',
    },
    {
      id: 'w-net-listen',
      kind: 'metric',
      title: '活跃监听端口数',
      metricKey: 'net.listening_sockets',
      unit: '个',
      warnThreshold: 60,
      critThreshold: 120,
      description: 'TCP/UDP 监听 Socket 总数，异常暴涨常提示异常端口暴露',
      lockedByHuman: false,
      definedBy: 'system-seed',
    },
  ],
  probes: [
    {
      id: 'probe.tmp_files',
      name: '/tmp 顶层条目计数探针',
      command: 'du -sh /tmp',
      extractor: 'line_count',
      definedBy: 'system-seed',
    },
  ],
  quickActions: [
    {
      id: 'qa-full-patrol',
      label: '执行全量静默健康巡检',
      prompt: '对所有启用的沙箱节点执行一次主动健康巡检，仅在异常时预警。',
    },
    {
      id: 'qa-disk-triage',
      label: '磁盘与日志空间根因排查',
      prompt: '排查根分区与 /tmp、/var/log 空间占用情况，并根据排障结论评估是否需要进化驾驶舱监控指标。',
    },
  ],
}

export function resolveDefaultDbPath() {
  const base = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(base, 'storages', 'feishu-ops-cockpit.sqlite')
}

/**
 * Single-Writer SQLite Engine implementing:
 * - Transactional Outbox (`effects` table committed atomically with `tickets` & `approvals`)
 * - Versioned Self-Evolving Cockpit store (`cockpit_revisions`) with human locks & 1-click rollback
 * - Human-Agent Continual Learning (`env_facts`, `learning_cases`, `runbooks`)
 * - Immutable Security Audit Ledger (`audit_logs`)
 */
export class OpsCockpitStore {
  constructor(dbPath = resolveDefaultDbPath()) {
    this.dbPath = dbPath
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true })
    }
    this.db = new DatabaseSync(dbPath)
    this.db.exec('PRAGMA journal_mode = WAL;')
    this.db.exec('PRAGMA synchronous = NORMAL;')
    this.latestSnapshots = new Map()
    this.metricHistory = new Map() // sandboxId -> Array<MetricPoint> (ring buffer of last 28 points for sparklines)
    this._initSchema()
    this._seedDefaults()
    this.auditLedger = new OpsAuditLedger(this.db, dbPath, () => this.collectKnownSecrets())
    this.targets = new OpsTargetRegistry(this.db, () => this.collectKnownSecrets())
    this.securityPolicy = new OpsSecurityPolicy(this.db, this.targets, dbPath)
  }

  recordMetricHistoryPoint(sandboxId, metrics) {
    if (!sandboxId || !metrics) return
    const list = this.metricHistory.get(sandboxId) || []
    list.push({
      at: new Date().toISOString(),
      latencyMs: Number(metrics['golden.rtt_ms'] ?? metrics['golden.latency_ms'] ?? 0),
      trafficConns: Number(metrics['golden.traffic_conns'] ?? 0),
      listeningSockets: Number(metrics['net.listening_sockets'] ?? 0),
      rxKbps: Number(metrics['golden.traffic_rx_kbps'] ?? 0),
      txKbps: Number(metrics['golden.traffic_tx_kbps'] ?? 0),
      errors: Number(metrics['golden.error_signals'] ?? 0),
      saturationPct: Number(metrics['golden.saturation_pct'] ?? 0),
      cpuPct: Number(metrics['cpu.load_pct'] ?? 0),
      memPct: Number(metrics['mem.used_pct'] ?? 0),
      diskPct: Number(metrics['disk.root_used_pct'] ?? 0),
    })
    if (list.length > 28) list.splice(0, list.length - 28)
    this.metricHistory.set(sandboxId, list)
  }

  getMetricHistory(sandboxId) {
    return this.metricHistory.get(sandboxId) || []
  }

  collectKnownSecrets() {
    try {
      const s = this.getSettings({ maskSecrets: false })
      return [
        s.alertWebhookSecret,
        s.feishu?.appSecret,
        s.feishu?.userAccessToken,
        s.feishu?.userRefreshToken,
        s.feishu?.customWebhookSecret,
        s.feishu?.verificationToken,
        ...(s.sandboxes || []).map(sb => sb.sharedSecret),
      ].filter(v => typeof v === 'string' && v.trim().length >= 6)
    } catch {
      return []
    }
  }

  _ensureColumn(table, column, definition) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all()
    if (!cols.some(c => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`)
    }
  }

  _initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS kv_store (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cockpit_revisions (
        version INTEGER PRIMARY KEY,
        actor TEXT NOT NULL,
        rationale TEXT NOT NULL,
        spec_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tickets (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        request_strength TEXT NOT NULL,
        admission_mode TEXT NOT NULL,
        status TEXT NOT NULL,
        sandbox_id TEXT NOT NULL,
        title TEXT NOT NULL,
        sender_id TEXT,
        chat_id TEXT,
        mandate_json TEXT NOT NULL,
        observed_payload_json TEXT,
        diagnosis_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS effects (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY,
        ticket_id TEXT,
        task_id TEXT,
        step_id TEXT,
        sandbox_id TEXT NOT NULL,
        env TEXT NOT NULL DEFAULT 'sandbox-local',
        capability_id TEXT NOT NULL DEFAULT 'sandbox.shell.command',
        target_ref TEXT NOT NULL DEFAULT '',
        command TEXT NOT NULL,
        risk_tier TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL,
        require_four_eyes INTEGER NOT NULL DEFAULT 0,
        backup_id TEXT,
        lockout_risk INTEGER NOT NULL DEFAULT 0,
        blast_radius TEXT NOT NULL DEFAULT '',
        rollback_plan TEXT NOT NULL DEFAULT '',
        display_digest_sha256 TEXT NOT NULL DEFAULT '',
        display_summary_json TEXT,
        confirmations_json TEXT NOT NULL DEFAULT '[]',
        snapshot_diff_json TEXT,
        reviewer TEXT,
        review_comment TEXT,
        execution_result_json TEXT,
        created_at TEXT NOT NULL,
        decided_at TEXT
      );

      CREATE TABLE IF NOT EXISTS ops_clarifications (
        id TEXT PRIMARY KEY,
        ticket_id TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        original_text TEXT NOT NULL,
        demand_order_json TEXT NOT NULL,
        feishu_message_id TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ops_clarify_lookup ON ops_clarifications (chat_id, sender_id, status);

      CREATE TABLE IF NOT EXISTS env_facts (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        rule_text TEXT NOT NULL,
        taught_by TEXT NOT NULL,
        verified INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS learning_cases (
        id TEXT PRIMARY KEY,
        symptom TEXT NOT NULL,
        root_cause TEXT NOT NULL,
        human_correction TEXT NOT NULL,
        source TEXT NOT NULL,
        hit_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS runbooks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        trigger_pattern TEXT NOT NULL,
        diagnostic_commands_json TEXT NOT NULL,
        remediation_command TEXT,
        status TEXT NOT NULL,
        author TEXT NOT NULL,
        success_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        detail_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS token_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        ticket_id TEXT,
        provider TEXT,
        model TEXT,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        cache_read_tokens INTEGER NOT NULL DEFAULT 0,
        cache_write_tokens INTEGER NOT NULL DEFAULT 0,
        reasoning_tokens INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        credits REAL NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS feishu_messages (
        id TEXT PRIMARY KEY,
        message_id TEXT NOT NULL DEFAULT '',
        reply_to_id TEXT NOT NULL DEFAULT '',
        chat_id TEXT NOT NULL,
        chat_type TEXT NOT NULL DEFAULT 'group',
        direction TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        msg_type TEXT NOT NULL DEFAULT 'text',
        content_text TEXT NOT NULL,
        image_keys_json TEXT NOT NULL DEFAULT '[]',
        agent_action TEXT NOT NULL DEFAULT 'observed',
        ticket_id TEXT,
        dsh_session_id TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_feishu_msgs_created ON feishu_messages (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_feishu_msgs_chat ON feishu_messages (chat_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS feishu_chat_targets (
        target_key TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL DEFAULT '',
        chat_type TEXT NOT NULL DEFAULT 'group',
        name TEXT NOT NULL DEFAULT '',
        user_open_id TEXT NOT NULL DEFAULT '',
        avatar_url TEXT NOT NULL DEFAULT '',
        monitored INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'sync',
        last_message_preview TEXT NOT NULL DEFAULT '',
        last_active_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_feishu_targets_monitored ON feishu_chat_targets (monitored DESC, updated_at DESC);

      CREATE TABLE IF NOT EXISTS suspended_agent_runs (
        approval_id TEXT PRIMARY KEY,
        ticket_id TEXT NOT NULL,
        sandbox_id TEXT NOT NULL,
        chat_id TEXT NOT NULL DEFAULT '',
        progress_message_id TEXT NOT NULL DEFAULT '',
        selection_json TEXT NOT NULL,
        system_prompt TEXT NOT NULL,
        messages_json TEXT NOT NULL,
        pending_call_json TEXT NOT NULL,
        executed_steps_json TEXT NOT NULL,
        backup_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_token_usage_created_at ON token_usage (created_at);
    `)

    // Idempotent column migrations for existing SQLite databases
    this._ensureColumn('tickets', 'dsh_session_id', 'TEXT')
    this._ensureColumn('tickets', 'dsh_workspace_path', 'TEXT')
    this._ensureColumn('tickets', 'feishu_reply_message_id', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('tickets', 'feishu_source_message_id', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('tickets', 'chat_name', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('tickets', 'chat_type', "TEXT NOT NULL DEFAULT 'group'")
    this._ensureColumn('tickets', 'requester_name', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('tickets', 'chat_turns_json', 'TEXT')
    this._ensureColumn('tickets', 'solution_plan_json', 'TEXT')
    this._ensureColumn('tickets', 'execution_summary_json', 'TEXT')
    this._ensureColumn('tickets', 'accepted_by', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('tickets', 'accepted_at', 'TEXT')
    this._ensureColumn('tickets', 'executed_by', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('tickets', 'archived_at', 'TEXT')
    this._ensureColumn('tickets', 'pending_confirmation_json', 'TEXT')
    this._ensureColumn('feishu_chat_targets', 'subtitle', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('approvals', 'task_id', 'TEXT')
    this._ensureColumn('approvals', 'step_id', 'TEXT')
    this._ensureColumn('approvals', 'env', "TEXT NOT NULL DEFAULT 'sandbox-local'")
    this._ensureColumn('approvals', 'capability_id', "TEXT NOT NULL DEFAULT 'sandbox.shell.command'")
    this._ensureColumn('approvals', 'target_ref', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('approvals', 'require_four_eyes', 'INTEGER NOT NULL DEFAULT 0')
    this._ensureColumn('approvals', 'backup_id', 'TEXT')
    this._ensureColumn('approvals', 'lockout_risk', 'INTEGER NOT NULL DEFAULT 0')
    this._ensureColumn('approvals', 'blast_radius', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('approvals', 'rollback_plan', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('approvals', 'display_digest_sha256', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('approvals', 'display_summary_json', 'TEXT')
    this._ensureColumn('approvals', 'confirmations_json', "TEXT NOT NULL DEFAULT '[]'")
    this._ensureColumn('approvals', 'snapshot_diff_json', 'TEXT')
  }

  _inTransaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (err) {
      try { this.db.exec('ROLLBACK') } catch { /* ignore */ }
      throw err
    }
  }

  _seedDefaults() {
    const now = new Date().toISOString()
    const existingSettings = this.db.prepare('SELECT value_json FROM kv_store WHERE key = ?').get('settings')
    if (!existingSettings) {
      this.db.prepare('INSERT INTO kv_store (key, value_json, updated_at) VALUES (?, ?, ?)').run(
        'settings',
        JSON.stringify(DEFAULT_SETTINGS),
        now,
      )
    }

    const latestCockpit = this.db.prepare('SELECT MAX(version) AS v FROM cockpit_revisions').get()
    if (!latestCockpit || latestCockpit.v === null) {
      this.db.prepare(
        'INSERT INTO cockpit_revisions (version, actor, rationale, spec_json, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(
        1,
        'system',
        '初始化默认运维驾驶舱基线视图（CPU、内存、根磁盘、监听端口与 /tmp 探针）',
        JSON.stringify(INITIAL_COCKPIT_SPEC),
        now,
      )
    }

    const factCount = this.db.prepare('SELECT COUNT(*) AS c FROM env_facts').get()
    if (!factCount || factCount.c === 0) {
      this.db.prepare(
        'INSERT INTO env_facts (id, category, rule_text, taught_by, verified, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(
        'fact-seed-01',
        'ops-iron-rule',
        '高危变更前必须先采集 L0 只读快照留存证据；严禁未经人工审批直接重启生产主库或删除业务日志。',
        'system-seed',
        1,
        now,
      )
      this.db.prepare(
        'INSERT INTO runbooks (id, title, trigger_pattern, diagnostic_commands_json, remediation_command, status, author, success_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        'rb-disk-pressure',
        '磁盘高水位与临时目录快速排查 SOP',
        'disk,磁盘,空间,inode,tmp,日志',
        JSON.stringify(['df -h', 'du -sh /tmp']),
        'find /tmp -maxdepth 1 -name "ops-cockpit-cache-*" -mtime +7 -delete',
        'verified',
        'system-seed',
        1,
        now,
        now,
      )
    }
  }

  appendAudit(category, actor, action, detail) {
    const cleanDetail = redactSensitiveData(detail ?? {}, this.collectKnownSecrets())
    const now = new Date().toISOString()
    this.db.prepare(
      'INSERT INTO audit_logs (category, actor, action, detail_json, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(category, actor, action, JSON.stringify(cleanDetail), now)

    if (this.auditLedger) {
      this.auditLedger.append({
        actor: String(actor || 'system'),
        action: `${category}.${action}`,
        target: {
          env: cleanDetail?.env || '',
          kind: category,
          ref: cleanDetail?.targetRef || cleanDetail?.sandboxId || '',
        },
        ticketId: cleanDetail?.ticketId || null,
        taskId: cleanDetail?.taskId || null,
        approvalId: cleanDetail?.approvalId || null,
        params: cleanDetail,
        result: { ok: !String(action).includes('failed') && !String(action).includes('denied') && !String(action).includes('blocked') },
        createdAt: now,
      })
    }
  }

  getSettings({ maskSecrets = false } = {}) {
    const row = this.db.prepare('SELECT value_json FROM kv_store WHERE key = ?').get('settings')
    const parsed = row ? JSON.parse(row.value_json) : structuredClone(DEFAULT_SETTINGS)
    if (!maskSecrets) return parsed
    return {
      ...parsed,
      alertWebhookSecret: parsed.alertWebhookSecret ? '••••••••' : '',
      feishu: {
        ...parsed.feishu,
        appSecret: parsed.feishu?.appSecret ? '••••••••' : '',
        userAccessToken: parsed.feishu?.userAccessToken ? '••••••••' : '',
        userRefreshToken: parsed.feishu?.userRefreshToken ? '••••••••' : '',
        customWebhookSecret: parsed.feishu?.customWebhookSecret ? '••••••••' : '',
      },
      sandboxes: (parsed.sandboxes ?? []).map(s => ({
        ...s,
        sharedSecret: s.sharedSecret ? '••••••••' : '',
      })),
    }
  }

  updateSettings(patch, actor = 'human') {
    return this._inTransaction(() => {
      const current = this.getSettings({ maskSecrets: false })
      const nextPolicyVersion = (patch.admissionMode && patch.admissionMode !== current.admissionMode)
        ? (current.policyVersion || 1) + 1
        : (current.policyVersion || 1)

      const mergedFeishu = { ...current.feishu, ...(patch.feishu ?? {}) }
      if (mergedFeishu.appSecret === '••••••••') mergedFeishu.appSecret = current.feishu.appSecret
      if (mergedFeishu.userAccessToken === '••••••••') mergedFeishu.userAccessToken = current.feishu.userAccessToken
      if (mergedFeishu.userRefreshToken === '••••••••') mergedFeishu.userRefreshToken = current.feishu.userRefreshToken
      if (mergedFeishu.customWebhookSecret === '••••••••') {
        mergedFeishu.customWebhookSecret = current.feishu.customWebhookSecret
      }

      let sandboxes = current.sandboxes
      if (Array.isArray(patch.sandboxes)) {
        const oldById = new Map(current.sandboxes.map(s => [s.id, s]))
        sandboxes = patch.sandboxes.map((s) => {
          const prev = oldById.get(s.id)
          return {
            ...s,
            sharedSecret: s.sharedSecret === '••••••••' && prev ? prev.sharedSecret : s.sharedSecret,
          }
        })
      }

      const next = {
        ...current,
        ...patch,
        policyVersion: nextPolicyVersion,
        alertWebhookSecret: patch.alertWebhookSecret === '••••••••'
          ? current.alertWebhookSecret
          : (patch.alertWebhookSecret ?? current.alertWebhookSecret),
        feishu: mergedFeishu,
        sandboxes,
      }
      this.db.prepare('INSERT OR REPLACE INTO kv_store (key, value_json, updated_at) VALUES (?, ?, ?)').run(
        'settings',
        JSON.stringify(next),
        new Date().toISOString(),
      )
      this.appendAudit('config', actor, 'settings_updated', {
        admissionMode: next.admissionMode,
        policyVersion: next.policyVersion,
        sandboxCount: next.sandboxes.length,
        feishuMode: next.feishu.mode,
      })
      return this.getSettings({ maskSecrets: true })
    })
  }

  // ── Self-Evolving Cockpit Store ────────────────────────────────────────────

  getCurrentCockpit() {
    const row = this.db.prepare(
      'SELECT version, actor, rationale, spec_json, created_at FROM cockpit_revisions ORDER BY version DESC LIMIT 1',
    ).get()
    return {
      version: row.version,
      actor: row.actor,
      rationale: row.rationale,
      createdAt: row.created_at,
      spec: JSON.parse(row.spec_json),
    }
  }

  listCockpitHistory(limit = 20) {
    return this.db.prepare(
      'SELECT version, actor, rationale, created_at FROM cockpit_revisions ORDER BY version DESC LIMIT ?',
    ).all(limit)
  }

  evolveCockpit({ actor = 'agent', rationale, operations = [] }) {
    if (!rationale || typeof rationale !== 'string' || !rationale.trim()) {
      throw new Error('Cockpit evolution requires a non-empty rationale.')
    }
    if (!Array.isArray(operations) || operations.length === 0) {
      throw new Error('Cockpit evolution requires at least one operation.')
    }

    return this._inTransaction(() => {
      const current = this.getCurrentCockpit()
      const spec = structuredClone(current.spec)
      spec.widgets = Array.isArray(spec.widgets) ? spec.widgets : []
      spec.probes = Array.isArray(spec.probes) ? spec.probes : []
      spec.quickActions = Array.isArray(spec.quickActions) ? spec.quickActions : []

      for (const op of operations) {
        if (op.kind === 'set_header') {
          if (op.title) spec.title = String(op.title).slice(0, 80)
          if (op.subtitle) spec.subtitle = String(op.subtitle).slice(0, 160)
        } else if (op.kind === 'upsert_widget') {
          const w = op.widget
          if (!w || !w.id || !w.title || !w.metricKey) {
            throw new Error('upsert_widget requires widget.id, widget.title, and widget.metricKey')
          }
          const idx = spec.widgets.findIndex(item => item.id === w.id)
          if (idx >= 0 && spec.widgets[idx].lockedByHuman && actor === 'agent') {
            throw new Error(`Widget "${w.id}" is locked by human operator and cannot be overwritten by agent.`)
          }
          const normalized = {
            id: String(w.id),
            kind: w.kind || 'metric',
            title: String(w.title),
            metricKey: String(w.metricKey),
            unit: w.unit ?? '',
            warnThreshold: typeof w.warnThreshold === 'number' ? w.warnThreshold : null,
            critThreshold: typeof w.critThreshold === 'number' ? w.critThreshold : null,
            description: String(w.description ?? ''),
            lockedByHuman: idx >= 0 ? Boolean(spec.widgets[idx].lockedByHuman) : false,
            definedBy: actor,
          }
          if (idx >= 0) spec.widgets[idx] = normalized
          else spec.widgets.push(normalized)
        } else if (op.kind === 'remove_widget') {
          const existing = spec.widgets.find(item => item.id === op.widgetId)
          if (existing?.lockedByHuman && actor === 'agent') {
            throw new Error(`Widget "${op.widgetId}" is locked by human operator and cannot be removed by agent.`)
          }
          spec.widgets = spec.widgets.filter(item => item.id !== op.widgetId)
        } else if (op.kind === 'toggle_lock_widget') {
          if (actor !== 'human') {
            throw new Error('Only human operators may lock or unlock cockpit widgets.')
          }
          const target = spec.widgets.find(item => item.id === op.widgetId)
          if (!target) throw new Error(`Widget "${op.widgetId}" not found.`)
          target.lockedByHuman = Boolean(op.locked)
        } else if (op.kind === 'upsert_probe') {
          const p = op.probe
          if (!p || !p.id || !p.command) throw new Error('upsert_probe requires probe.id and probe.command')
          const idx = spec.probes.findIndex(item => item.id === p.id)
          const normalized = {
            id: String(p.id),
            name: String(p.name || p.id),
            command: String(p.command).trim(),
            extractor: p.extractor || 'first_number',
            definedBy: actor,
          }
          if (idx >= 0) spec.probes[idx] = normalized
          else spec.probes.push(normalized)
        } else if (op.kind === 'remove_probe') {
          spec.probes = spec.probes.filter(item => item.id !== op.probeId)
        } else if (op.kind === 'upsert_quick_action') {
          const qa = op.quickAction
          if (!qa || !qa.id || !qa.label || !qa.prompt) {
            throw new Error('upsert_quick_action requires id, label, and prompt')
          }
          const idx = spec.quickActions.findIndex(item => item.id === qa.id)
          if (idx >= 0) spec.quickActions[idx] = { ...qa }
          else spec.quickActions.push({ ...qa })
        } else {
          throw new Error(`Unsupported cockpit operation kind: ${String(op.kind)}`)
        }
      }

      const nextVersion = current.version + 1
      const now = new Date().toISOString()
      this.db.prepare(
        'INSERT INTO cockpit_revisions (version, actor, rationale, spec_json, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(nextVersion, actor, rationale.trim(), JSON.stringify(spec), now)

      this.appendAudit('cockpit', actor, 'cockpit_evolved', {
        fromVersion: current.version,
        toVersion: nextVersion,
        rationale: rationale.trim(),
        operationCount: operations.length,
      })

      return this.getCurrentCockpit()
    })
  }

  rollbackCockpit(targetVersion, actor = 'human') {
    if (actor !== 'human') throw new Error('Rollback to an earlier cockpit revision is restricted to human operators.')
    return this._inTransaction(() => {
      const target = this.db.prepare(
        'SELECT version, spec_json FROM cockpit_revisions WHERE version = ?',
      ).get(Number(targetVersion))
      if (!target) throw new Error(`Cockpit revision v${targetVersion} does not exist.`)
      const current = this.getCurrentCockpit()
      const nextVersion = current.version + 1
      const rationale = `人工回滚驾驶舱配置至历史版本 v${target.version}`
      this.db.prepare(
        'INSERT INTO cockpit_revisions (version, actor, rationale, spec_json, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(nextVersion, actor, rationale, target.spec_json, new Date().toISOString())
      this.appendAudit('cockpit', actor, 'cockpit_rolled_back', {
        fromVersion: current.version,
        restoredVersion: target.version,
        newHeadVersion: nextVersion,
      })
      return this.getCurrentCockpit()
    })
  }

  // ── Super-agent Admission Matrix, Tickets & Transactional Outbox ───────────

  admitTrigger({
    source,
    senderId = '',
    chatId = '',
    isExplicitMention = false,
    sandboxId = '',
    title,
    observedPayload,
    demandOrder = null,
    existingTicketId = '',
  }) {
    return this._inTransaction(() => {
      const settings = this.getSettings({ maskSecrets: false })
      const mode = settings.admissionMode || 'observe'
      const requestStrength = isExplicitMention ? 'explicit' : 'inferred'
      const now = new Date().toISOString()

      // Whitelist check if configured for Feishu triggers
      if (source === 'feishu') {
        const allowedUsers = settings.feishu?.allowedOpenIds ?? []
        const allowedChats = settings.feishu?.allowedChatIds ?? []
        if (allowedUsers.length > 0 && senderId && !allowedUsers.includes(senderId)) {
          this.appendAudit('admission', senderId, 'denied_sender_not_whitelisted', { source, chatId, title })
          return { admitted: false, decision: 'denied_whitelist', reason: 'Sender is not in allowedOpenIds.' }
        }
        if (allowedChats.length > 0 && chatId && !allowedChats.includes(chatId)) {
          this.appendAudit('admission', chatId, 'denied_chat_not_whitelisted', { source, senderId, title })
          return { admitted: false, decision: 'denied_chat_whitelist', reason: 'Chat is not in allowedChatIds.' }
        }
      }

      const targetSandbox = settings.sandboxes.find(s => s.enabled && (!sandboxId || s.id === sandboxId))
        || settings.sandboxes[0]
      if (!targetSandbox) {
        return { admitted: false, decision: 'no_sandbox', reason: 'No enabled sandbox node configured.' }
      }

      if (requestStrength === 'inferred' && mode === 'off') {
        this.appendAudit('admission', source, 'ignored_inferred_mode_off', { title })
        return { admitted: false, decision: 'ignored_mode_off', reason: 'Inferred triggers are disabled in off mode.' }
      }

      const readOnlyInquiryOnly = Boolean(demandOrder && demandOrder.impact === 'read_only' && ['inspect', 'confirm_ownership', 'provide_info'].includes(demandOrder.intent))
      const authorizedEnvs = Array.isArray(demandOrder?.environment) && demandOrder.environment.length > 0
        ? demandOrder.environment
        : null

      const ticketId = existingTicketId || `tkt-${randomUUID().slice(0, 8)}`
      const mandate = {
        mandateId: `mnd-${randomUUID().slice(0, 8)}`,
        policyVersion: settings.policyVersion || 1,
        requestStrength,
        admissionMode: mode,
        allowedAutoTier: readOnlyInquiryOnly
          ? 'L0_READONLY'
          : (mode === 'auto' ? 'L1_WITH_VERIFIED_RUNBOOK' : 'L0_READONLY'),
        readOnlyInquiryOnly,
        authorizedEnvs,
        issuedAt: now,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      }

      const cleanPayload = redactSensitiveData(
        demandOrder ? { ...(observedPayload ?? {}), demandOrder } : (observedPayload ?? {}),
        this.collectKnownSecrets(),
      )

      // In `observe` mode, inferred events record "would_accept" in Cockpit without running disruptive actions or spamming Feishu!
      if (requestStrength === 'inferred' && mode === 'observe') {
        this.db.prepare(`
          INSERT OR REPLACE INTO tickets (
            id, source, request_strength, admission_mode, status, sandbox_id, title,
            sender_id, chat_id, mandate_json, observed_payload_json, diagnosis_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          ticketId,
          source,
          requestStrength,
          mode,
          'observed_would_accept',
          targetSandbox.id,
          String(title).slice(0, 200),
          senderId,
          chatId,
          JSON.stringify(mandate),
          JSON.stringify(cleanPayload),
          JSON.stringify({ note: '处于 observe 观察模式：已记录主动触发候选（would accept），未执行沙箱排障与群打扰。' }),
          now,
          now,
        )
        this.appendAudit('admission', source, 'observe_would_accept', { ticketId, title })
        return { admitted: false, observeRecorded: true, decision: 'would_accept', ticketId, mandate }
      }

      // Admitted! Atomically write Ticket AND Effects row in the exact same SQLite transaction
      this.db.prepare(`
        INSERT OR REPLACE INTO tickets (
          id, source, request_strength, admission_mode, status, sandbox_id, title,
          sender_id, chat_id, mandate_json, observed_payload_json, diagnosis_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        ticketId,
        source,
        requestStrength,
        mode,
        'queued',
        targetSandbox.id,
        String(title).slice(0, 200),
        senderId,
        chatId,
        JSON.stringify(mandate),
        JSON.stringify(cleanPayload),
        null,
        now,
        now,
      )

      const shouldQueueOutboxDiagnosis = !demandOrder?.skipDefaultDiagnosisOutbox
      let effectId = null
      if (shouldQueueOutboxDiagnosis) {
        effectId = `eff-${randomUUID().slice(0, 8)}`
        this.db.prepare(`
          INSERT INTO effects (id, kind, payload_json, status, attempts, created_at, updated_at)
          VALUES (?, ?, ?, 'pending', 0, ?, ?)
        `).run(
          effectId,
          'dispatch_sandbox_diagnosis',
          JSON.stringify({ ticketId, sandboxId: targetSandbox.id }),
          now,
          now,
        )
      }

      if (this.auditLedger) {
        this.auditLedger.append({
          actor: { type: 'system', id: source, name: source },
          action: 'ticket.created',
          target: { env: authorizedEnvs?.[0] || 'sandbox-local', kind: 'ticket', ref: targetSandbox.id },
          ticketId,
          params: { requestStrength, mode, mandate },
          result: { ok: true, summary: String(title).slice(0, 140) },
          createdAt: now,
        })
      }

      this.appendAudit('admission', source, 'ticket_admitted', { ticketId, effectId, requestStrength, mode })
      return { admitted: true, decision: 'accepted', ticketId, effectId, sandboxId: targetSandbox.id, mandate }
    })
  }

  createClarificationTicket({
    source = 'feishu',
    senderId = '',
    chatId = '',
    sandboxId = '',
    title,
    originalText,
    demandOrder,
    feishuMessageId = '',
    ttlMs = 30 * 60 * 1000,
  }) {
    return this._inTransaction(() => {
      const settings = this.getSettings({ maskSecrets: false })
      const targetSandbox = settings.sandboxes.find(s => s.enabled && (!sandboxId || s.id === sandboxId))
        || settings.sandboxes[0]
      const ticketId = `tkt-${randomUUID().slice(0, 8)}`
      const clarifyId = `clr-${randomUUID().slice(0, 8)}`
      const now = new Date().toISOString()
      const expiresAt = new Date(Date.now() + ttlMs).toISOString()
      const mandate = {
        mandateId: `mnd-${randomUUID().slice(0, 8)}`,
        policyVersion: settings.policyVersion || 1,
        requestStrength: 'explicit',
        admissionMode: settings.admissionMode || 'observe',
        allowedAutoTier: 'NONE_AWAITING_CLARIFICATION',
        issuedAt: now,
        expiresAt,
      }
      const cleanOrder = redactSensitiveData(demandOrder ?? {}, this.collectKnownSecrets())

      this.db.prepare(`
        INSERT INTO tickets (
          id, source, request_strength, admission_mode, status, sandbox_id, title,
          sender_id, chat_id, mandate_json, observed_payload_json, diagnosis_json, created_at, updated_at
        ) VALUES (?, ?, 'explicit', ?, 'awaiting_clarification', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        ticketId,
        source,
        settings.admissionMode || 'observe',
        targetSandbox?.id || 'sandbox-primary',
        String(title || originalText).slice(0, 200),
        senderId,
        chatId,
        JSON.stringify(mandate),
        JSON.stringify({ observed_text: originalText, demandOrder: cleanOrder, feishuMessageId }),
        JSON.stringify({
          stage: 'awaiting_clarification',
          missing: cleanOrder.missing || [],
          clarifyQuestion: cleanOrder.clarifyQuestion || '',
        }),
        now,
        now,
      )

      this.db.prepare(`
        INSERT INTO ops_clarifications (
          id, ticket_id, chat_id, sender_id, original_text, demand_order_json,
          feishu_message_id, status, expires_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
      `).run(
        clarifyId,
        ticketId,
        chatId,
        senderId,
        redactSensitiveData(String(originalText), this.collectKnownSecrets()),
        JSON.stringify(cleanOrder),
        String(feishuMessageId || ''),
        expiresAt,
        now,
        now,
      )

      this.auditLedger?.append({
        actor: { type: 'system', id: 'demand-clarifier', name: 'DemandClarifier' },
        action: 'ticket.awaiting_clarification',
        target: { env: cleanOrder.environment?.[0] || '', kind: 'clarification', ref: ticketId },
        ticketId,
        params: { missing: cleanOrder.missing, clarifyQuestion: cleanOrder.clarifyQuestion },
        result: { ok: true, summary: 'Paused for human clarification before executing' },
        createdAt: now,
      })

      return { ticketId, clarifyId, expiresAt }
    })
  }

  bindClarificationCardMessage(clarifyId, feishuMessageId) {
    if (!clarifyId || !feishuMessageId) return
    this.db.prepare('UPDATE ops_clarifications SET feishu_message_id = ?, updated_at = ? WHERE id = ?')
      .run(String(feishuMessageId), new Date().toISOString(), String(clarifyId))
  }

  findPendingClarification({ chatId = '', senderId = '', replyToMessageId = '' }) {
    const nowIso = new Date().toISOString()
    if (replyToMessageId) {
      const byMsg = this.db.prepare(`
        SELECT * FROM ops_clarifications
        WHERE feishu_message_id = ? AND status = 'pending' AND expires_at > ?
        ORDER BY created_at DESC LIMIT 1
      `).get(String(replyToMessageId), nowIso)
      if (byMsg) {
        return {
          id: byMsg.id,
          ticketId: byMsg.ticket_id,
          chatId: byMsg.chat_id,
          senderId: byMsg.sender_id,
          originalText: byMsg.original_text,
          demandOrder: JSON.parse(byMsg.demand_order_json),
        }
      }
    }
    if (chatId && senderId) {
      const bySender = this.db.prepare(`
        SELECT * FROM ops_clarifications
        WHERE chat_id = ? AND sender_id = ? AND status = 'pending' AND expires_at > ?
        ORDER BY created_at DESC LIMIT 1
      `).get(String(chatId), String(senderId), nowIso)
      if (bySender) {
        return {
          id: bySender.id,
          ticketId: bySender.ticket_id,
          chatId: bySender.chat_id,
          senderId: bySender.sender_id,
          originalText: bySender.original_text,
          demandOrder: JSON.parse(bySender.demand_order_json),
        }
      }
    }
    return null
  }

  markClarificationResolved(clarifyId) {
    this.db.prepare(`UPDATE ops_clarifications SET status = 'resolved', updated_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), String(clarifyId))
  }

  claimPendingEffects(limit = 5) {
    return this._inTransaction(() => {
      const rows = this.db.prepare(
        `SELECT id, kind, payload_json, attempts FROM effects WHERE status = 'pending' ORDER BY created_at ASC LIMIT ?`,
      ).all(limit)
      const now = new Date().toISOString()
      for (const r of rows) {
        this.db.prepare(
          `UPDATE effects SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ?`,
        ).run(now, r.id)
      }
      return rows.map(r => ({
        id: r.id,
        kind: r.kind,
        attempts: r.attempts + 1,
        payload: JSON.parse(r.payload_json),
      }))
    })
  }

  completeEffect(id, error = null) {
    const now = new Date().toISOString()
    if (!error) {
      this.db.prepare(`UPDATE effects SET status = 'done', updated_at = ? WHERE id = ?`).run(now, id)
    } else {
      this.db.prepare(`UPDATE effects SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`).run(
        String(error).slice(0, 500),
        now,
        id,
      )
    }
  }

  updateTicketDiagnosis(ticketId, status, diagnosis) {
    const now = new Date().toISOString()
    this.db.prepare(
      `UPDATE tickets SET status = ?, diagnosis_json = ?, updated_at = ? WHERE id = ?`,
    ).run(status, JSON.stringify(diagnosis ?? {}), now, ticketId)
  }

  bindTicketDshSession(ticketId, { dshSessionId, dshWorkspacePath = '' }) {
    if (!ticketId || !dshSessionId) return
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE tickets SET dsh_session_id = ?, dsh_workspace_path = ?, updated_at = ? WHERE id = ?
    `).run(String(dshSessionId), String(dshWorkspacePath || ''), now, String(ticketId))
    this.db.prepare(`
      UPDATE feishu_messages SET dsh_session_id = ? WHERE ticket_id = ?
    `).run(String(dshSessionId), String(ticketId))
  }

  setTicketFeishuReplyMessageId(ticketId, messageId) {
    if (!ticketId || !messageId) return
    this.db.prepare(`
      UPDATE tickets SET feishu_reply_message_id = ?, updated_at = ? WHERE id = ?
    `).run(String(messageId), new Date().toISOString(), String(ticketId))
  }

  appendTicketChatTurn(ticketId, turn, { replaceLastAssistantIfPending = false } = {}) {
    if (!ticketId || !turn) return
    const row = this.db.prepare('SELECT title, observed_payload_json, chat_turns_json, created_at FROM tickets WHERE id = ?').get(String(ticketId))
    if (!row) return
    let turns = row.chat_turns_json ? JSON.parse(row.chat_turns_json) : []
    if (turns.length === 0 && turn.role === 'assistant') {
      const obs = row.observed_payload_json ? JSON.parse(row.observed_payload_json) : null
      turns.push({
        id: `turn-init-${ticketId}`,
        role: 'user',
        text: obs?.observed_text || row.title,
        createdAt: row.created_at,
      })
    }
    const cleanTurn = redactSensitiveData({
      id: turn.id || `turn-${randomUUID().slice(0, 8)}`,
      role: turn.role || 'assistant',
      text: String(turn.text ?? ''),
      reasoningText: String(turn.reasoningText ?? ''),
      toolSteps: Array.isArray(turn.toolSteps) ? turn.toolSteps : [],
      approvalId: turn.approvalId || null,
      model: turn.model || '',
      createdAt: turn.createdAt || new Date().toISOString(),
    }, this.collectKnownSecrets())

    if (replaceLastAssistantIfPending && turns.length > 0 && turns[turns.length - 1].role === 'assistant' && turns[turns.length - 1].approvalId) {
      turns[turns.length - 1] = { ...turns[turns.length - 1], approvalId: null }
    }
    turns.push(cleanTurn)
    this.db.prepare('UPDATE tickets SET chat_turns_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(turns), new Date().toISOString(), String(ticketId))
  }

  /**
   * Strictly maintain ONE living outbound reply card per ticket in `feishu_messages`,
   * so the Feishu Stream shows cleanly: [1. User Demand] -> [2. Living Card evolving to Final Conclusion].
   */
  upsertTicketFeishuReplyStream({
    ticketId,
    messageId = '',
    chatId = 'feishu-group',
    contentText = '',
    cardStatus = 'replied',
    dshSessionId = null,
  }) {
    const cleanText = redactSensitiveData(String(contentText ?? ''), this.collectKnownSecrets()).slice(0, 2000)
    const existing = ticketId
      ? this.db.prepare(`SELECT id, message_id, dsh_session_id FROM feishu_messages WHERE ticket_id = ? AND direction = 'outbound' ORDER BY created_at ASC LIMIT 1`).get(String(ticketId))
      : null

    if (existing) {
      this.db.prepare(`
        UPDATE feishu_messages
        SET message_id = ?, content_text = ?, agent_action = ?, dsh_session_id = ?
        WHERE id = ?
      `).run(
        String(messageId || existing.message_id || ''),
        cleanText,
        String(cardStatus),
        dshSessionId || existing.dsh_session_id || null,
        existing.id,
      )
      return this.getFeishuMessage(existing.id)
    }

    return this.recordFeishuMessage({
      messageId,
      chatId: chatId || 'feishu-group',
      chatType: 'group',
      direction: 'outbound',
      senderId: 'sre-ops-agent',
      senderName: '运维智能体',
      msgType: 'interactive_card',
      contentText: cleanText,
      agentAction: cardStatus,
      ticketId,
      dshSessionId,
    })
  }

  recordFeishuMessage({
    messageId = '',
    replyToId = '',
    chatId = 'default-chat',
    chatType = 'group',
    direction = 'inbound',
    senderId = 'user',
    senderName = '',
    msgType = 'text',
    contentText = '',
    imageKeys = [],
    agentAction = 'observed',
    ticketId = null,
    dshSessionId = null,
  }) {
    const id = `fmsg-${randomUUID().slice(0, 10)}`
    const now = new Date().toISOString()
    const cleanText = redactSensitiveData(String(contentText ?? ''), this.collectKnownSecrets())
    this.db.prepare(`
      INSERT INTO feishu_messages (
        id, message_id, reply_to_id, chat_id, chat_type, direction,
        sender_id, sender_name, msg_type, content_text, image_keys_json,
        agent_action, ticket_id, dsh_session_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(messageId || ''),
      String(replyToId || ''),
      String(chatId || 'default-chat'),
      String(chatType || 'group'),
      String(direction),
      String(senderId),
      String(senderName || senderId),
      String(msgType || 'text'),
      cleanText.slice(0, 2000),
      JSON.stringify(Array.isArray(imageKeys) ? imageKeys : []),
      String(agentAction),
      ticketId ? String(ticketId) : null,
      dshSessionId ? String(dshSessionId) : null,
      now,
    )
    return this.getFeishuMessage(id)
  }

  updateFeishuMessageState(id, { agentAction, ticketId, dshSessionId }) {
    if (!id) return
    const cur = this.getFeishuMessage(id)
    if (!cur) return
    this.db.prepare(`
      UPDATE feishu_messages
      SET agent_action = ?, ticket_id = ?, dsh_session_id = ?
      WHERE id = ?
    `).run(
      agentAction ?? cur.agentAction,
      ticketId !== undefined ? ticketId : cur.ticketId,
      dshSessionId !== undefined ? dshSessionId : cur.dshSessionId,
      id,
    )
  }

  getFeishuMessage(id) {
    const r = this.db.prepare('SELECT * FROM feishu_messages WHERE id = ?').get(String(id))
    if (!r) return null
    return {
      id: r.id,
      messageId: r.message_id,
      replyToId: r.reply_to_id,
      chatId: r.chat_id,
      chatType: r.chat_type,
      direction: r.direction,
      senderId: r.sender_id,
      senderName: r.sender_name,
      msgType: r.msg_type,
      contentText: r.content_text,
      imageKeys: JSON.parse(r.image_keys_json),
      agentAction: r.agent_action,
      ticketId: r.ticket_id,
      dshSessionId: r.dsh_session_id,
      createdAt: r.created_at,
    }
  }

  listFeishuMessages({ chatId = '', limit = 50 } = {}) {
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50))
    const rows = chatId
      ? this.db.prepare('SELECT id FROM feishu_messages WHERE chat_id = ? ORDER BY created_at DESC LIMIT ?').all(String(chatId), safeLimit)
      : this.db.prepare('SELECT id FROM feishu_messages ORDER BY created_at DESC LIMIT ?').all(safeLimit)
    return rows.map(r => this.getFeishuMessage(r.id)).reverse()
  }

  saveSuspendedAgentRun({
    approvalId,
    ticketId,
    sandboxId,
    chatId = '',
    progressMessageId = '',
    selection,
    systemPrompt,
    messages,
    pendingCall,
    executedSteps = [],
    backupId = null,
  }) {
    this.db.prepare(`
      INSERT OR REPLACE INTO suspended_agent_runs (
        approval_id, ticket_id, sandbox_id, chat_id, progress_message_id,
        selection_json, system_prompt, messages_json, pending_call_json,
        executed_steps_json, backup_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(approvalId),
      String(ticketId),
      String(sandboxId),
      String(chatId || ''),
      String(progressMessageId || ''),
      JSON.stringify(selection),
      String(systemPrompt),
      JSON.stringify(messages),
      JSON.stringify(pendingCall),
      JSON.stringify(executedSteps),
      backupId ? String(backupId) : null,
      new Date().toISOString(),
    )
  }

  // ── Feishu Monitored Chat Scope (Checkbox Selection for P2P & Groups) ─────

  upsertFeishuChatTarget({
    targetKey = '',
    chatId = '',
    chatType = 'group',
    name = '',
    subtitle = '',
    userOpenId = '',
    avatarUrl = '',
    monitored = undefined,
    source = 'sync',
    lastMessagePreview = '',
    lastActiveAt = '',
  }) {
    const cleanChatId = String(chatId || '').trim()
    const cleanOpenId = String(userOpenId || '').trim()
    const cleanType = chatType === 'p2p' ? 'p2p' : 'group'
    let key = String(targetKey || '').trim()
    if (!key) {
      key = cleanType === 'p2p' && cleanOpenId
        ? `p2p_user:${cleanOpenId}`
        : `chat:${cleanChatId}`
    }
    if (!key || key === 'chat:' || key === 'p2p_user:') return null

    const now = new Date().toISOString()
    let existing = this.db.prepare('SELECT * FROM feishu_chat_targets WHERE target_key = ?').get(key)
    if (!existing && cleanType === 'p2p' && cleanOpenId) {
      existing = this.db.prepare('SELECT * FROM feishu_chat_targets WHERE target_key = ? OR (chat_type = \'p2p\' AND user_open_id = ?) LIMIT 1')
        .get(`p2p_user:${cleanOpenId}`, cleanOpenId)
    }
    if (!existing && cleanChatId) {
      existing = this.db.prepare('SELECT * FROM feishu_chat_targets WHERE chat_id = ? LIMIT 1').get(cleanChatId)
    }

    if (existing) {
      const nextMonitored = monitored !== undefined ? (monitored ? 1 : 0) : existing.monitored
      const incomingName = String(name || '').trim().slice(0, 120)
      const isExistingPlaceholder = !existing.name
        || existing.name.startsWith('飞书')
        || existing.name.startsWith('私聊 · ou_')
        || existing.name.startsWith('扫码管理员私聊 (')
      const isAuthoritativeSource = source === 'org_directory' || source === 'user_directory' || source === 'group_member' || source === 'api_sync' || source === 'manual'
      const nextName = (incomingName && (isExistingPlaceholder || isAuthoritativeSource))
        ? incomingName
        : (existing.name || incomingName)
      const nextSubtitle = subtitle
        ? String(subtitle).slice(0, 120)
        : (existing.subtitle || '')

      this.db.prepare(`
        UPDATE feishu_chat_targets
        SET chat_id = ?, chat_type = ?, name = ?, subtitle = ?, user_open_id = ?, avatar_url = ?,
            monitored = ?, last_message_preview = ?, last_active_at = ?, updated_at = ?
        WHERE target_key = ?
      `).run(
        cleanChatId || existing.chat_id,
        cleanType || existing.chat_type,
        nextName,
        nextSubtitle,
        cleanOpenId || existing.user_open_id,
        avatarUrl || existing.avatar_url,
        nextMonitored,
        lastMessagePreview ? redactSensitiveData(String(lastMessagePreview), this.collectKnownSecrets()).slice(0, 160) : existing.last_message_preview,
        lastActiveAt || existing.last_active_at,
        now,
        existing.target_key,
      )
      return this.getFeishuChatTarget(existing.target_key)
    }

    const initMonitored = monitored !== undefined ? (monitored ? 1 : 0) : 0
    this.db.prepare(`
      INSERT INTO feishu_chat_targets (
        target_key, chat_id, chat_type, name, subtitle, user_open_id, avatar_url,
        monitored, source, last_message_preview, last_active_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      key,
      cleanChatId,
      cleanType,
      String(name || cleanChatId || cleanOpenId).slice(0, 120),
      String(subtitle || '').slice(0, 120),
      cleanOpenId,
      String(avatarUrl || ''),
      initMonitored,
      String(source || 'sync'),
      lastMessagePreview ? redactSensitiveData(String(lastMessagePreview), this.collectKnownSecrets()).slice(0, 160) : '',
      lastActiveAt || '',
      now,
      now,
    )
    return this.getFeishuChatTarget(key)
  }

  getFeishuChatTarget(targetKey) {
    const r = this.db.prepare('SELECT * FROM feishu_chat_targets WHERE target_key = ?').get(String(targetKey))
    if (!r) return null
    return {
      targetKey: r.target_key,
      chatId: r.chat_id,
      chatType: r.chat_type,
      name: r.name,
      subtitle: r.subtitle || '',
      userOpenId: r.user_open_id,
      avatarUrl: r.avatar_url,
      monitored: Boolean(r.monitored),
      source: r.source,
      lastMessagePreview: r.last_message_preview,
      lastActiveAt: r.last_active_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  listFeishuChatTargets() {
    const rows = this.db.prepare(`
      SELECT target_key FROM feishu_chat_targets
      ORDER BY monitored DESC, chat_type ASC, last_active_at DESC, updated_at DESC
    `).all()
    return rows.map(r => this.getFeishuChatTarget(r.target_key)).filter(Boolean)
  }

  setFeishuChatMonitored(targetKey, monitored) {
    const now = new Date().toISOString()
    this.db.prepare('UPDATE feishu_chat_targets SET monitored = ?, updated_at = ? WHERE target_key = ?')
      .run(monitored ? 1 : 0, now, String(targetKey))
    const curFeishu = this.getSettings({ maskSecrets: false }).feishu || {}
    if (!curFeishu.scopeConfigured) {
      this.updateSettings({ feishu: { ...curFeishu, scopeConfigured: true } }, 'human')
    }
    return this.getFeishuChatTarget(targetKey)
  }

  batchSetFeishuChatsMonitored(items = []) {
    return this._inTransaction(() => {
      const now = new Date().toISOString()
      for (const it of items) {
        if (!it?.targetKey) continue
        this.db.prepare('UPDATE feishu_chat_targets SET monitored = ?, updated_at = ? WHERE target_key = ?')
          .run(it.monitored ? 1 : 0, now, String(it.targetKey))
      }
      const curFeishu = this.getSettings({ maskSecrets: false }).feishu || {}
      if (!curFeishu.scopeConfigured) {
        this.updateSettings({ feishu: { ...curFeishu, scopeConfigured: true } }, 'human')
      }
      return this.listFeishuChatTargets()
    })
  }

  removeFeishuChatTarget(targetKey) {
    this.db.prepare('DELETE FROM feishu_chat_targets WHERE target_key = ?').run(String(targetKey))
  }

  isFeishuChatMonitored({ chatId = '', chatType = 'group', senderOpenId = '' }) {
    const settings = this.getSettings({ maskSecrets: false })
    const feishu = settings.feishu || {}

    if (chatId) {
      const byChat = this.db.prepare('SELECT monitored FROM feishu_chat_targets WHERE chat_id = ? AND monitored = 1 LIMIT 1').get(String(chatId))
      if (byChat) return true
    }
    if (chatType === 'p2p' && senderOpenId) {
      const byUser = this.db.prepare(`SELECT monitored FROM feishu_chat_targets WHERE (target_key = ? OR (chat_type = 'p2p' AND user_open_id = ?)) AND monitored = 1 LIMIT 1`)
        .get(`p2p_user:${senderOpenId}`, String(senderOpenId))
      if (byUser) return true
    }

    // If checkbox scope has been explicitly configured (or any target is checked), enforce strict checkbox whitelist!
    const checkedCount = this.db.prepare('SELECT COUNT(*) AS c FROM feishu_chat_targets WHERE monitored = 1').get()?.c || 0
    if (feishu.scopeConfigured || checkedCount > 0) {
      return false
    }

    // Legacy fallback when checkbox scope hasn't been used yet: check allowedChatIds / allowedOpenIds
    const allowedChats = Array.isArray(feishu.allowedChatIds) ? feishu.allowedChatIds : []
    const allowedUsers = Array.isArray(feishu.allowedOpenIds) ? feishu.allowedOpenIds : []
    if (chatType === 'group' && allowedChats.length > 0 && chatId && allowedChats.includes(chatId)) {
      return true
    }
    if (chatType === 'p2p' && allowedUsers.length > 0 && senderOpenId && allowedUsers.includes(senderOpenId)) {
      return true
    }
    if (allowedChats.length === 0 && allowedUsers.length > 0 && senderOpenId && allowedUsers.includes(senderOpenId)) {
      return true
    }
    return false
  }

  // ── Ops Ticket Full Lifecycle: Pending Review -> Accept -> Plan -> Execute & Archive ──

  createPendingOpsTicket({
    source = 'feishu',
    senderId = '',
    requesterName = '',
    chatId = '',
    chatType = 'group',
    chatName = '',
    feishuSourceMessageId = '',
    sandboxId = '',
    title,
    observedPayload = {},
  }) {
    return this._inTransaction(() => {
      const settings = this.getSettings({ maskSecrets: false })
      const targetSandbox = settings.sandboxes.find(s => s.enabled && (!sandboxId || s.id === sandboxId))
        || settings.sandboxes[0]
      if (!targetSandbox) {
        return { created: false, reason: 'No enabled sandbox node configured.' }
      }

      const ticketId = `tkt-${randomUUID().slice(0, 8)}`
      const now = new Date().toISOString()
      const mandate = {
        mandateId: `mnd-${randomUUID().slice(0, 8)}`,
        policyVersion: settings.policyVersion || 1,
        requestStrength: 'explicit',
        admissionMode: 'human_gated_ticket',
        allowedAutoTier: 'L0_READONLY_AFTER_ACCEPT',
        issuedAt: now,
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      }
      const cleanPayload = redactSensitiveData(observedPayload ?? {}, this.collectKnownSecrets())
      const initialUserText = String(cleanPayload?.observed_text || title || '').trim()
      const initialTurns = [{
        id: `turn-init-${ticketId}`,
        role: 'user',
        text: initialUserText,
        createdAt: now,
      }]

      this.db.prepare(`
        INSERT INTO tickets (
          id, source, request_strength, admission_mode, status, sandbox_id, title,
          sender_id, requester_name, chat_id, chat_type, chat_name, feishu_source_message_id,
          mandate_json, observed_payload_json, diagnosis_json, chat_turns_json, created_at, updated_at
        ) VALUES (?, ?, 'explicit', 'human_gated_ticket', 'pending_review', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        ticketId,
        String(source),
        targetSandbox.id,
        String(title || initialUserText).slice(0, 200),
        String(senderId || ''),
        String(requesterName || senderId || '飞书用户').slice(0, 80),
        String(chatId || ''),
        chatType === 'p2p' ? 'p2p' : 'group',
        String(chatName || (chatType === 'p2p' ? `私聊 · ${requesterName || senderId}` : chatId)).slice(0, 120),
        String(feishuSourceMessageId || ''),
        JSON.stringify(mandate),
        JSON.stringify(cleanPayload),
        JSON.stringify({ stage: 'pending_review', summary: '待人工核实需求并接单' }),
        JSON.stringify(initialTurns),
        now,
        now,
      )

      this.auditLedger?.append({
        actor: { type: 'system', id: source, name: requesterName || senderId || source },
        action: 'ticket.pending_review_created',
        target: { env: 'sandbox-local', kind: 'ops_ticket', ref: ticketId },
        ticketId,
        params: { chatId, chatType, chatName, requesterName },
        result: { ok: true, summary: String(title || initialUserText).slice(0, 140) },
        createdAt: now,
      })

      this.appendAudit('ticket', senderId || source, 'pending_ticket_created', {
        ticketId,
        chatId,
        chatType,
        chatName,
        title: String(title || initialUserText).slice(0, 140),
      })

      return { created: true, ticketId, sandboxId: targetSandbox.id, ticket: this.getTicket(ticketId) }
    })
  }

  updateTicketLifecycle(ticketId, patch = {}) {
    const cur = this.db.prepare('SELECT * FROM tickets WHERE id = ?').get(String(ticketId))
    if (!cur) return null
    const now = new Date().toISOString()
    const knownSecrets = this.collectKnownSecrets()

    const nextStatus = patch.status ?? cur.status
    const nextTitle = patch.title !== undefined ? String(patch.title).slice(0, 200) : cur.title
    const nextDiagnosis = patch.diagnosis !== undefined
      ? JSON.stringify(redactSensitiveData(patch.diagnosis ?? {}, knownSecrets))
      : cur.diagnosis_json
    const nextPlan = patch.solutionPlan !== undefined
      ? (patch.solutionPlan ? JSON.stringify(redactSensitiveData(patch.solutionPlan, knownSecrets)) : null)
      : cur.solution_plan_json
    const nextExec = patch.executionSummary !== undefined
      ? (patch.executionSummary ? JSON.stringify(redactSensitiveData(patch.executionSummary, knownSecrets)) : null)
      : cur.execution_summary_json
    const nextPendingConfirm = patch.pendingConfirmation !== undefined
      ? (patch.pendingConfirmation ? JSON.stringify(redactSensitiveData(patch.pendingConfirmation, knownSecrets)) : null)
      : cur.pending_confirmation_json
    const nextAcceptedBy = patch.acceptedBy !== undefined ? String(patch.acceptedBy || '') : (cur.accepted_by || '')
    const nextAcceptedAt = patch.acceptedAt !== undefined ? patch.acceptedAt : cur.accepted_at
    const nextExecutedBy = patch.executedBy !== undefined ? String(patch.executedBy || '') : (cur.executed_by || '')
    const nextArchivedAt = patch.archivedAt !== undefined ? patch.archivedAt : cur.archived_at

    this.db.prepare(`
      UPDATE tickets
      SET status = ?, title = ?, diagnosis_json = ?, solution_plan_json = ?, execution_summary_json = ?,
          pending_confirmation_json = ?, accepted_by = ?, accepted_at = ?, executed_by = ?, archived_at = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      nextTitle,
      nextDiagnosis,
      nextPlan,
      nextExec,
      nextPendingConfirm,
      nextAcceptedBy,
      nextAcceptedAt,
      nextExecutedBy,
      nextArchivedAt,
      now,
      String(ticketId),
    )
    return this.getTicket(ticketId)
  }

  /**
   * Find an active `awaiting_requester` ticket when the requester replies in Feishu
   * (either quoting the confirmation card / original message, or replying directly in the same chat).
   */
  findAwaitingRequesterTicket({ chatId = '', senderOpenId = '', replyToMessageId = '' }) {
    const waitingRows = this.db.prepare(`
      SELECT id FROM tickets
      WHERE status = 'awaiting_requester'
      ORDER BY updated_at DESC
    `).all()
    if (waitingRows.length === 0) return null
    const waitingTickets = waitingRows.map(r => this.getTicket(r.id)).filter(Boolean)

    if (replyToMessageId) {
      const byReplyMsg = waitingTickets.find(tk => (
        tk.pendingConfirmation?.feishuCardMessageId === replyToMessageId
        || tk.feishuSourceMessageId === replyToMessageId
        || tk.feishuReplyMessageId === replyToMessageId
      ))
      if (byReplyMsg) return byReplyMsg
    }

    if (chatId && senderOpenId) {
      const bySenderInChat = waitingTickets.find(tk => tk.chatId === chatId && tk.senderId === senderOpenId)
      if (bySenderInChat) return bySenderInChat
    }

    if (senderOpenId) {
      const byP2pSender = waitingTickets.find(tk => tk.chatType === 'p2p' && tk.senderId === senderOpenId)
      if (byP2pSender) return byP2pSender
    }
    return null
  }

  consumeSuspendedAgentRun(approvalId) {
    const r = this.db.prepare('SELECT * FROM suspended_agent_runs WHERE approval_id = ?').get(String(approvalId))
    if (!r) return null
    this.db.prepare('DELETE FROM suspended_agent_runs WHERE approval_id = ?').run(String(approvalId))
    return {
      approvalId: r.approval_id,
      ticketId: r.ticket_id,
      sandboxId: r.sandbox_id,
      chatId: r.chat_id,
      progressMessageId: r.progress_message_id,
      selection: JSON.parse(r.selection_json),
      systemPrompt: r.system_prompt,
      messages: JSON.parse(r.messages_json),
      pendingCall: JSON.parse(r.pending_call_json),
      executedSteps: JSON.parse(r.executed_steps_json),
      backupId: r.backup_id,
    }
  }

  getTicket(ticketId) {
    const r = this.db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId)
    if (!r) return null
    const observedPayload = r.observed_payload_json ? JSON.parse(r.observed_payload_json) : null
    const diagnosis = r.diagnosis_json ? JSON.parse(r.diagnosis_json) : null
    const chatTurns = r.chat_turns_json ? JSON.parse(r.chat_turns_json) : null
    const solutionPlan = r.solution_plan_json ? JSON.parse(r.solution_plan_json) : null
    const executionSummary = r.execution_summary_json ? JSON.parse(r.execution_summary_json) : null
    const pendingConfirmation = r.pending_confirmation_json ? JSON.parse(r.pending_confirmation_json) : null
    return {
      id: r.id,
      source: r.source,
      requestStrength: r.request_strength,
      admissionMode: r.admission_mode,
      status: r.status,
      sandboxId: r.sandbox_id,
      title: r.title,
      senderId: r.sender_id,
      requesterName: r.requester_name || r.sender_id || '',
      chatId: r.chat_id,
      chatType: r.chat_type || 'group',
      chatName: r.chat_name || r.chat_id || '',
      feishuSourceMessageId: r.feishu_source_message_id || '',
      feishuReplyMessageId: r.feishu_reply_message_id || '',
      dshSessionId: r.dsh_session_id || null,
      dshWorkspacePath: r.dsh_workspace_path || null,
      mandate: JSON.parse(r.mandate_json),
      observedPayload,
      diagnosis,
      chatTurns,
      solutionPlan,
      executionSummary,
      pendingConfirmation,
      acceptedBy: r.accepted_by || '',
      acceptedAt: r.accepted_at || null,
      executedBy: r.executed_by || '',
      archivedAt: r.archived_at || null,
      tokenUsage: this.getTicketTokenUsage(r.id),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  listTickets(limit = 40) {
    return this.db.prepare('SELECT * FROM tickets ORDER BY updated_at DESC, created_at DESC LIMIT ?').all(limit).map(r => ({
      id: r.id,
      source: r.source,
      requestStrength: r.request_strength,
      admissionMode: r.admission_mode,
      status: r.status,
      sandboxId: r.sandbox_id,
      title: r.title,
      senderId: r.sender_id,
      requesterName: r.requester_name || r.sender_id || '',
      chatId: r.chat_id,
      chatType: r.chat_type || 'group',
      chatName: r.chat_name || r.chat_id || '',
      feishuSourceMessageId: r.feishu_source_message_id || '',
      feishuReplyMessageId: r.feishu_reply_message_id || '',
      dshSessionId: r.dsh_session_id || null,
      dshWorkspacePath: r.dsh_workspace_path || null,
      observedPayload: r.observed_payload_json ? JSON.parse(r.observed_payload_json) : null,
      diagnosis: r.diagnosis_json ? JSON.parse(r.diagnosis_json) : null,
      chatTurns: r.chat_turns_json ? JSON.parse(r.chat_turns_json) : null,
      solutionPlan: r.solution_plan_json ? JSON.parse(r.solution_plan_json) : null,
      executionSummary: r.execution_summary_json ? JSON.parse(r.execution_summary_json) : null,
      pendingConfirmation: r.pending_confirmation_json ? JSON.parse(r.pending_confirmation_json) : null,
      acceptedBy: r.accepted_by || '',
      acceptedAt: r.accepted_at || null,
      executedBy: r.executed_by || '',
      archivedAt: r.archived_at || null,
      tokenUsage: this.getTicketTokenUsage(r.id),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))
  }

  // ── High-Risk Command Approval Queue (with Display Hash & Four-Eyes) ──────

  createApprovalRequest({
    ticketId = null,
    taskId = null,
    stepId = null,
    sandboxId,
    env = 'sandbox-local',
    capabilityId = 'sandbox.shell.command',
    targetRef = '',
    command,
    riskTier,
    reason,
    requireFourEyes = false,
    backupId = null,
    lockoutRisk = false,
    blastRadius = '',
    rollbackPlan = '',
    displayDigestSha256 = '',
    displaySummary = null,
  }) {
    return this._inTransaction(() => {
      const id = `apr-${randomUUID().slice(0, 8)}`
      const now = new Date().toISOString()
      const knownSecrets = this.collectKnownSecrets()
      const lockoutAuto = this.securityPolicy
        ? this.securityPolicy.evaluateLockoutRisk({ capabilityId, command, env, targetRef })
        : { lockoutRisk: false, blastRadius: `${env}/${targetRef || sandboxId}`, recommendedRollbackCmd: '', requiredSafeguards: {} }

      const effectiveLockout = Boolean(lockoutRisk || lockoutAuto.lockoutRisk)
      const effectiveFourEyes = Boolean(requireFourEyes || lockoutAuto.requiredSafeguards?.fourEyes)
      const effectiveBlast = blastRadius || lockoutAuto.blastRadius || `${env}/${targetRef || sandboxId}`
      const effectiveRollback = rollbackPlan || lockoutAuto.recommendedRollbackCmd || '人工从前置快照恢复'

      const computedDigest = buildApprovalDisplayDigest({
        command,
        capabilityId,
        env,
        targetRef: targetRef || sandboxId,
        riskTier,
        blastRadius: effectiveBlast,
        rollbackPlan: effectiveRollback,
        lockoutRisk: effectiveLockout,
        knownSecrets,
      })
      const finalDigest = displayDigestSha256 || computedDigest.displayDigestSha256
      const finalSummary = displaySummary || computedDigest.displaySummary

      this.db.prepare(`
        INSERT INTO approvals (
          id, ticket_id, task_id, step_id, sandbox_id, env, capability_id, target_ref,
          command, risk_tier, reason, status, require_four_eyes, backup_id, lockout_risk,
          blast_radius, rollback_plan, display_digest_sha256, display_summary_json, confirmations_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, '[]', ?)
      `).run(
        id,
        ticketId,
        taskId,
        stepId,
        sandboxId,
        env,
        capabilityId,
        targetRef || sandboxId,
        command.trim(),
        riskTier,
        reason,
        effectiveFourEyes ? 1 : 0,
        backupId,
        effectiveLockout ? 1 : 0,
        effectiveBlast,
        effectiveRollback,
        finalDigest,
        JSON.stringify(finalSummary),
        now,
      )
      if (ticketId) {
        this.db.prepare(`UPDATE tickets SET status = 'awaiting_approval', updated_at = ? WHERE id = ?`).run(now, ticketId)
      }
      this.auditLedger?.append({
        actor: { type: 'model', id: 'ops-agent', name: 'OpsAgent' },
        action: 'approval.requested',
        target: { env, kind: 'approval', ref: targetRef || sandboxId },
        ticketId,
        taskId,
        approvalId: id,
        params: {
          command,
          capabilityId,
          riskTier,
          requireFourEyes: effectiveFourEyes,
          lockoutRisk: effectiveLockout,
          displayDigestSha256: finalDigest,
        },
        result: { ok: true, summary: reason },
        createdAt: now,
      })
      this.appendAudit('security', 'agent', 'approval_requested', {
        approvalId: id,
        ticketId,
        taskId,
        sandboxId,
        command,
        riskTier,
        displayDigestSha256: finalDigest,
      })
      return this.getApproval(id)
    })
  }

  _hydrateApprovalRow(r) {
    if (!r) return null
    return {
      id: r.id,
      ticketId: r.ticket_id,
      taskId: r.task_id,
      stepId: r.step_id,
      sandboxId: r.sandbox_id,
      env: r.env || 'sandbox-local',
      capabilityId: r.capability_id || 'sandbox.shell.command',
      targetRef: r.target_ref || r.sandbox_id,
      command: r.command,
      riskTier: r.risk_tier,
      reason: r.reason,
      status: r.status,
      requireFourEyes: Boolean(r.require_four_eyes),
      backupId: r.backup_id || null,
      lockoutRisk: Boolean(r.lockout_risk),
      blastRadius: r.blast_radius || '',
      rollbackPlan: r.rollback_plan || '',
      displayDigestSha256: r.display_digest_sha256 || '',
      displaySummary: r.display_summary_json ? JSON.parse(r.display_summary_json) : null,
      confirmations: r.confirmations_json ? JSON.parse(r.confirmations_json) : [],
      snapshotDiff: r.snapshot_diff_json ? JSON.parse(r.snapshot_diff_json) : null,
      reviewer: r.reviewer,
      reviewComment: r.review_comment,
      executionResult: r.execution_result_json ? JSON.parse(r.execution_result_json) : null,
      createdAt: r.created_at,
      decidedAt: r.decided_at,
    }
  }

  getApproval(id) {
    const r = this.db.prepare('SELECT * FROM approvals WHERE id = ?').get(id)
    return this._hydrateApprovalRow(r)
  }

  listApprovals(limit = 30) {
    return this.db.prepare('SELECT * FROM approvals ORDER BY created_at DESC LIMIT ?').all(limit)
      .map(r => this._hydrateApprovalRow(r))
  }

  addApprovalConfirmation({ approvalId, reviewer, comment = '', ttlMs = 30 * 60 * 1000 }) {
    return this._inTransaction(() => {
      const apr = this.getApproval(approvalId)
      if (!apr) throw new Error(`Approval ${approvalId} not found`)
      const nowMs = Date.now()
      const nowIso = new Date(nowMs).toISOString()
      const expiresAt = new Date(nowMs + ttlMs).toISOString()
      const normReviewer = String(reviewer || 'human').trim()

      const active = (apr.confirmations || []).filter(c => !c.expiresAt || new Date(c.expiresAt).getTime() > nowMs)
      const withoutSameReviewer = active.filter(c => String(c.reviewer).trim().toLowerCase() !== normReviewer.toLowerCase())
      const nextConfirmations = [
        ...withoutSameReviewer,
        {
          reviewer: normReviewer,
          comment: String(comment || ''),
          confirmedAt: nowIso,
          expiresAt,
          displayDigestSha256: apr.displayDigestSha256,
        },
      ]

      const distinctCount = new Set(nextConfirmations.map(c => c.reviewer.toLowerCase())).size
      const awaitingSecond = apr.requireFourEyes && distinctCount < 2
      const nextStatus = awaitingSecond ? 'awaiting_second_approver' : apr.status

      this.db.prepare(`
        UPDATE approvals SET confirmations_json = ?, status = ? WHERE id = ?
      `).run(JSON.stringify(nextConfirmations), nextStatus, approvalId)

      if (awaitingSecond) {
        this.auditLedger?.append({
          actor: { type: 'human', id: normReviewer, name: normReviewer },
          action: 'approval.first_confirmed',
          target: { env: apr.env, kind: 'approval', ref: apr.targetRef },
          ticketId: apr.ticketId,
          taskId: apr.taskId,
          approvalId,
          params: { displayDigestSha256: apr.displayDigestSha256, comment },
          result: { ok: true, summary: 'First four-eyes confirmation recorded; awaiting distinct second approver' },
          createdAt: nowIso,
        })
      }

      return {
        awaitingSecondApprover: awaitingSecond,
        readyToExecute: !awaitingSecond,
        confirmations: nextConfirmations,
        approval: this.getApproval(approvalId),
      }
    })
  }

  supersedeApproval(approvalId, actor, reason = '') {
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE approvals SET status = 'superseded', reviewer = ?, review_comment = ?, decided_at = ? WHERE id = ?
    `).run(String(actor), String(reason), now, String(approvalId))
  }

  settleApprovalRecord({ approvalId, status, reviewer, reviewComment, executionResult, snapshotDiff = null }) {
    return this._inTransaction(() => {
      const now = new Date().toISOString()
      const knownSecrets = this.collectKnownSecrets()
      const cleanExec = executionResult ? redactSensitiveData(executionResult, knownSecrets) : null
      const cleanDiff = snapshotDiff ? redactSensitiveData(snapshotDiff, knownSecrets) : null
      this.db.prepare(`
        UPDATE approvals
        SET status = ?, reviewer = ?, review_comment = ?, execution_result_json = ?, snapshot_diff_json = ?, decided_at = ?
        WHERE id = ?
      `).run(
        status,
        reviewer,
        reviewComment || '',
        cleanExec ? JSON.stringify(cleanExec) : null,
        cleanDiff ? JSON.stringify(cleanDiff) : null,
        now,
        approvalId,
      )
      const apr = this.getApproval(approvalId)
      if (apr?.ticketId && !apr.taskId) {
        const nextTicketStatus = status === 'approved' ? 'resolved' : 'rejected_by_human'
        this.db.prepare(`UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?`).run(nextTicketStatus, now, apr.ticketId)
      }
      // If human rejected with a comment, automatically distill it into a Case Lesson!
      if (status === 'rejected' && reviewComment && reviewComment.trim().length >= 3) {
        this.recordLearning({
          kind: 'case_lesson',
          symptom: `拦截高危动作提案: ${apr?.command ?? ''}`,
          rootCause: apr?.reason || 'Agent 提议的高危命令被人工驳回',
          humanCorrection: reviewComment.trim(),
          author: reviewer || 'human-reviewer',
        })
      }
      this.auditLedger?.append({
        actor: { type: 'human', id: String(reviewer || 'human'), name: String(reviewer || 'human') },
        action: `approval.${status}`,
        target: { env: apr?.env || 'sandbox-local', kind: 'approval', ref: apr?.targetRef || apr?.sandboxId || '' },
        ticketId: apr?.ticketId || null,
        taskId: apr?.taskId || null,
        approvalId,
        params: {
          command: apr?.command,
          displayDigestSha256: apr?.displayDigestSha256,
          confirmationsCount: apr?.confirmations?.length || 0,
          reviewComment,
        },
        result: { ok: status === 'approved', diffSummary: cleanDiff?.summary || null },
        createdAt: now,
      })
      this.appendAudit('security', reviewer || 'human', `approval_${status}`, {
        approvalId,
        ticketId: apr?.ticketId,
        taskId: apr?.taskId,
        command: apr?.command,
        displayDigestSha256: apr?.displayDigestSha256,
        reviewComment,
      })
      return apr
    })
  }

  // ── Human-Agent Interactive Learning & Growth Engine ───────────────────────

  recordLearning({
    kind,
    category = 'ops-rule',
    ruleText = '',
    symptom = '',
    rootCause = '',
    humanCorrection = '',
    title = '',
    triggerPattern = '',
    diagnosticCommands = [],
    remediationCommand = '',
    author = 'human',
    verified: explicitVerified = false,
  }) {
    const now = new Date().toISOString()
    if (kind === 'env_fact') {
      if (!ruleText.trim()) throw new Error('env_fact requires ruleText')
      const id = `fact-${randomUUID().slice(0, 8)}`
      // Only an out-of-band human action (DSH UI) or a gateway-verified whitelisted
      // Feishu sender may auto-verify a rule.
      const verified = author === 'human' || explicitVerified === true ? 1 : 0
      this.db.prepare(
        'INSERT INTO env_facts (id, category, rule_text, taught_by, verified, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(id, category, ruleText.trim(), author, verified, now)
      this.appendAudit('learning', author, 'env_fact_recorded', { id, verified, ruleText })
      return { kind, id, verified: Boolean(verified) }
    }

    if (kind === 'case_lesson') {
      if (!symptom.trim() || !humanCorrection.trim()) {
        throw new Error('case_lesson requires symptom and humanCorrection')
      }
      const id = `case-${randomUUID().slice(0, 8)}`
      this.db.prepare(
        'INSERT INTO learning_cases (id, symptom, root_cause, human_correction, source, hit_count, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      ).run(id, symptom.trim(), rootCause.trim(), humanCorrection.trim(), author, now)
      this.appendAudit('learning', author, 'case_lesson_recorded', { id, symptom })
      return { kind, id }
    }

    if (kind === 'draft_runbook') {
      if (!title.trim() || !triggerPattern.trim()) {
        throw new Error('draft_runbook requires title and triggerPattern')
      }
      const id = `rb-${randomUUID().slice(0, 8)}`
      const status = author === 'human' ? 'verified' : 'draft'
      this.db.prepare(`
        INSERT INTO runbooks (
          id, title, trigger_pattern, diagnostic_commands_json, remediation_command,
          status, author, success_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        id,
        title.trim(),
        triggerPattern.trim(),
        JSON.stringify(Array.isArray(diagnosticCommands) ? diagnosticCommands : []),
        remediationCommand ? String(remediationCommand).trim() : null,
        status,
        author,
        now,
        now,
      )
      this.appendAudit('learning', author, 'runbook_created', { id, title, status })
      return { kind, id, status }
    }

    throw new Error(`Unknown learning kind: ${String(kind)}`)
  }

  promoteRunbook(runbookId, status = 'verified', actor = 'human') {
    if (actor !== 'human') throw new Error('Only human operators can promote a Runbook to verified.')
    const now = new Date().toISOString()
    this.db.prepare('UPDATE runbooks SET status = ?, updated_at = ? WHERE id = ?').run(status, now, runbookId)
    this.appendAudit('learning', actor, 'runbook_status_changed', { runbookId, status })
    return this.listLearningState()
  }

  verifyEnvFact(factId, verified = true, actor = 'human') {
    if (actor !== 'human') throw new Error('Only human operators can verify environment facts.')
    this.db.prepare('UPDATE env_facts SET verified = ? WHERE id = ?').run(verified ? 1 : 0, factId)
    this.appendAudit('learning', actor, 'env_fact_verified', { factId, verified })
    return this.listLearningState()
  }

  recallMemory(query = '') {
    const q = String(query ?? '').toLowerCase().trim()
    const tokens = q.split(/[\s,;|]+/).filter(t => t.length >= 2)

    const envFacts = this.db.prepare(
      'SELECT id, category, rule_text AS ruleText, taught_by AS taughtBy, verified, created_at AS createdAt FROM env_facts WHERE verified = 1 ORDER BY created_at DESC LIMIT 20',
    ).all()

    const allCases = this.db.prepare(
      'SELECT id, symptom, root_cause AS rootCause, human_correction AS humanCorrection, source, hit_count AS hitCount, created_at AS createdAt FROM learning_cases ORDER BY created_at DESC LIMIT 40',
    ).all()

    const allRunbooks = this.db.prepare(
      `SELECT id, title, trigger_pattern AS triggerPattern, diagnostic_commands_json, remediation_command AS remediationCommand, status, author, success_count AS successCount
       FROM runbooks WHERE status = 'verified' ORDER BY updated_at DESC LIMIT 30`,
    ).all().map(r => ({
      ...r,
      diagnosticCommands: JSON.parse(r.diagnostic_commands_json),
    }))

    if (tokens.length === 0) {
      return { envFacts, cases: allCases.slice(0, 8), runbooks: allRunbooks.slice(0, 8) }
    }

    const scoreText = (text) => {
      const lower = String(text ?? '').toLowerCase()
      return tokens.reduce((acc, tk) => acc + (lower.includes(tk) ? 1 : 0), 0)
    }

    const matchedCases = allCases
      .map(c => ({ ...c, _score: scoreText(`${c.symptom} ${c.rootCause} ${c.humanCorrection}`) }))
      .filter(c => c._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, 6)

    for (const c of matchedCases) {
      this.db.prepare('UPDATE learning_cases SET hit_count = hit_count + 1 WHERE id = ?').run(c.id)
    }

    const matchedRunbooks = allRunbooks
      .map(r => ({ ...r, _score: scoreText(`${r.title} ${r.triggerPattern}`) }))
      .filter(r => r._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, 5)

    return {
      envFacts,
      cases: matchedCases.length > 0 ? matchedCases : allCases.slice(0, 3),
      runbooks: matchedRunbooks.length > 0 ? matchedRunbooks : allRunbooks.slice(0, 3),
    }
  }

  listLearningState() {
    return {
      envFacts: this.db.prepare(
        'SELECT id, category, rule_text AS ruleText, taught_by AS taughtBy, verified, created_at AS createdAt FROM env_facts ORDER BY created_at DESC LIMIT 50',
      ).all().map(f => ({ ...f, verified: Boolean(f.verified) })),
      cases: this.db.prepare(
        'SELECT id, symptom, root_cause AS rootCause, human_correction AS humanCorrection, source, hit_count AS hitCount, created_at AS createdAt FROM learning_cases ORDER BY created_at DESC LIMIT 50',
      ).all(),
      runbooks: this.db.prepare(
        'SELECT id, title, trigger_pattern AS triggerPattern, diagnostic_commands_json, remediation_command AS remediationCommand, status, author, success_count AS successCount, updated_at AS updatedAt FROM runbooks ORDER BY updated_at DESC LIMIT 50',
      ).all().map(r => ({ ...r, diagnosticCommands: JSON.parse(r.diagnostic_commands_json) })),
    }
  }

  listAuditLogs(limit = 40) {
    return this.db.prepare(
      'SELECT seq, category, actor, action, detail_json, created_at AS createdAt FROM audit_logs ORDER BY seq DESC LIMIT ?',
    ).all(limit).map(r => ({
      seq: r.seq,
      category: r.category,
      actor: r.actor,
      action: r.action,
      detail: JSON.parse(r.detail_json),
      createdAt: r.createdAt,
    }))
  }

  // ── Cockpit-Owned Token Usage Ledger (plugin model calls only) ─────────────

  recordTokenUsage({
    kind = 'model',
    ticketId = null,
    provider = '',
    model = '',
    usage = null,
    durationMs = 0,
  }) {
    const u = usage && typeof usage === 'object' ? usage : {}
    const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0)
    const input = n(u.inputTokens)
    const output = n(u.outputTokens)
    const cacheRead = n(u.cacheReadTokens)
    const cacheWrite = n(u.cacheWriteTokens)
    const reasoning = n(u.reasoningTokens)
    const total = n(u.totalTokens) || (input + output + cacheRead + cacheWrite)
    const rawCredits = u.workbuddyCredits ?? u.credits
    const credits = typeof rawCredits === 'number' && Number.isFinite(rawCredits) ? rawCredits : 0
    const createdAt = new Date().toISOString()
    this.db.prepare(`
      INSERT INTO token_usage (
        kind, ticket_id, provider, model, input_tokens, output_tokens,
        cache_read_tokens, cache_write_tokens, reasoning_tokens, total_tokens,
        credits, duration_ms, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(kind), ticketId ? String(ticketId) : null, String(provider || ''), String(model || ''),
      input, output, cacheRead, cacheWrite, reasoning, total, credits,
      Math.max(0, Math.round(Number(durationMs) || 0)), createdAt,
    )
    return { kind, ticketId, provider, model, inputTokens: input, outputTokens: output, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite, reasoningTokens: reasoning, totalTokens: total, credits, createdAt }
  }

  getTicketTokenUsage(ticketId) {
    if (!ticketId) return null
    const totalExpr = 'SUM(CASE WHEN total_tokens > 0 THEN total_tokens ELSE input_tokens + output_tokens + cache_read_tokens + cache_write_tokens END)'
    const row = this.db.prepare(`
      SELECT COUNT(*) AS calls,
        COALESCE(SUM(input_tokens), 0) AS inputTokens,
        COALESCE(SUM(output_tokens), 0) AS outputTokens,
        COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
        COALESCE(${totalExpr}, 0) AS totalTokens,
        COALESCE(SUM(credits), 0) AS credits,
        COALESCE(SUM(duration_ms), 0) AS durationMs
      FROM token_usage WHERE ticket_id = ?
    `).get(String(ticketId))
    if (!row || !row.calls) return null
    return {
      calls: Number(row.calls || 0),
      inputTokens: Number(row.inputTokens || 0),
      outputTokens: Number(row.outputTokens || 0),
      cacheReadTokens: Number(row.cacheReadTokens || 0),
      totalTokens: Number(row.totalTokens || 0),
      credits: Number(Number(row.credits || 0).toFixed(2)),
      durationMs: Number(row.durationMs || 0),
    }
  }

  getTodayTokenUsage(nowMs = Date.now()) {
    const start = new Date(nowMs)
    start.setHours(0, 0, 0, 0)
    const dayStartIso = start.toISOString()
    const dayEndIso = new Date(start.getTime() + 24 * 3600 * 1000).toISOString()
    const totalExpr = 'SUM(CASE WHEN total_tokens > 0 THEN total_tokens ELSE input_tokens + output_tokens + cache_read_tokens + cache_write_tokens END)'
    const agg = this.db.prepare(`
      SELECT COUNT(*) AS events,
        COALESCE(SUM(input_tokens), 0) AS inputTokens,
        COALESCE(SUM(output_tokens), 0) AS outputTokens,
        COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
        COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
        COALESCE(SUM(reasoning_tokens), 0) AS reasoningTokens,
        COALESCE(${totalExpr}, 0) AS totalTokens,
        COALESCE(SUM(credits), 0) AS credits,
        COALESCE(SUM(duration_ms), 0) AS durationMs
      FROM token_usage WHERE created_at >= ? AND created_at < ?
    `).get(dayStartIso, dayEndIso)
    const byKind = this.db.prepare(`
      SELECT kind AS kind, COUNT(*) AS calls,
        COALESCE(SUM(input_tokens), 0) AS inputTokens,
        COALESCE(SUM(output_tokens), 0) AS outputTokens,
        COALESCE(${totalExpr}, 0) AS totalTokens,
        COALESCE(SUM(duration_ms), 0) AS durationMs
      FROM token_usage WHERE created_at >= ? AND created_at < ?
      GROUP BY kind ORDER BY totalTokens DESC
    `).all(dayStartIso, dayEndIso)
    const byModel = this.db.prepare(`
      SELECT provider AS provider, model AS model, COUNT(*) AS calls,
        COALESCE(SUM(input_tokens), 0) AS inputTokens,
        COALESCE(SUM(output_tokens), 0) AS outputTokens,
        COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
        COALESCE(${totalExpr}, 0) AS totalTokens,
        COALESCE(SUM(credits), 0) AS credits
      FROM token_usage WHERE created_at >= ? AND created_at < ?
      GROUP BY provider, model ORDER BY totalTokens DESC
    `).all(dayStartIso, dayEndIso).map(r => ({ ...r, credits: Number(Number(r.credits || 0).toFixed(2)) }))
    const local = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
    return {
      date: local,
      dayStartIso,
      capturedAt: new Date(nowMs).toISOString(),
      scope: 'ops-cockpit-model-calls',
      events: Number(agg.events || 0),
      inputTokens: Number(agg.inputTokens || 0),
      outputTokens: Number(agg.outputTokens || 0),
      cacheReadTokens: Number(agg.cacheReadTokens || 0),
      cacheWriteTokens: Number(agg.cacheWriteTokens || 0),
      reasoningTokens: Number(agg.reasoningTokens || 0),
      totalTokens: Number(agg.totalTokens || 0),
      workbuddyCredits: Number(Number(agg.credits || 0).toFixed(2)),
      durationMs: Number(agg.durationMs || 0),
      byKind,
      byModel,
    }
  }

  close() {
    this.db.close()
  }
}
