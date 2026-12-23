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
import { DEFAULT_ENGINEER_PROFILE } from './engineer-persona.js'
import { slugifyProjectName } from './project-brain.js'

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

      CREATE TABLE IF NOT EXISTS engineer_growth_events (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL DEFAULT '',
        ticket_id TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        exp_delta INTEGER NOT NULL DEFAULT 10,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_engineer_growth_created ON engineer_growth_events (created_at DESC);

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        env TEXT NOT NULL DEFAULT 'prod',
        owner TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        sandbox_ids_json TEXT NOT NULL DEFAULT '[]',
        feishu_target_keys_json TEXT NOT NULL DEFAULT '[]',
        domains_json TEXT NOT NULL DEFAULT '[]',
        dossier_md TEXT NOT NULL DEFAULT '',
        onboarding_state_json TEXT NOT NULL DEFAULT '{}',
        workspace_dir TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_assets (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        value TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        source TEXT NOT NULL DEFAULT 'manual',
        verified INTEGER NOT NULL DEFAULT 1,
        hit_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_project_assets_proj ON project_assets (project_id, kind);

      CREATE TABLE IF NOT EXISTS project_sops (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        trigger_pattern TEXT NOT NULL DEFAULT '',
        diagnostic_commands_json TEXT NOT NULL DEFAULT '[]',
        remediation_commands_json TEXT NOT NULL DEFAULT '[]',
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'verified',
        hit_count INTEGER NOT NULL DEFAULT 0,
        success_count INTEGER NOT NULL DEFAULT 0,
        author TEXT NOT NULL DEFAULT 'human',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_project_sops_proj ON project_sops (project_id);

      CREATE TABLE IF NOT EXISTS project_redlines (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        rule_text TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'high',
        source TEXT NOT NULL DEFAULT 'human',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_project_redlines_proj ON project_redlines (project_id);

      CREATE TABLE IF NOT EXISTS project_patrols (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        config_json TEXT NOT NULL DEFAULT '{}',
        enabled INTEGER NOT NULL DEFAULT 1,
        interval_sec INTEGER NOT NULL DEFAULT 180,
        last_run_at TEXT,
        last_status TEXT NOT NULL DEFAULT 'pending',
        last_value TEXT NOT NULL DEFAULT '',
        last_detail TEXT NOT NULL DEFAULT '',
        active_ticket_id TEXT NOT NULL DEFAULT '',
        run_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_project_patrols_proj ON project_patrols (project_id, enabled);

      CREATE TABLE IF NOT EXISTS ticket_inductions (
        id TEXT PRIMARY KEY,
        ticket_id TEXT NOT NULL,
        project_id TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        payload_json TEXT NOT NULL DEFAULT '{}',
        conflict_hint TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        applied_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_ticket_inductions_tkt ON ticket_inductions (ticket_id, status);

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
    this._ensureColumn('tickets', 'project_id', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('tickets', 'ticket_type', "TEXT NOT NULL DEFAULT 'incident'")
    this._ensureColumn('tickets', 'priority', "TEXT NOT NULL DEFAULT 'P2'")
    this._ensureColumn('tickets', 'dedup_fingerprint', "TEXT NOT NULL DEFAULT ''")
    this._ensureColumn('tickets', 'dedup_count', 'INTEGER NOT NULL DEFAULT 1')
    this._ensureColumn('tickets', 'requester_verified', 'INTEGER NOT NULL DEFAULT 0')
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

    const existingEngineer = this.db.prepare('SELECT value_json FROM kv_store WHERE key = ?').get('engineer_profile')
    if (!existingEngineer) {
      this.db.prepare('INSERT INTO kv_store (key, value_json, updated_at) VALUES (?, ?, ?)').run(
        'engineer_profile',
        JSON.stringify({ ...DEFAULT_ENGINEER_PROFILE, createdAt: now, updatedAt: now }),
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
    projectId = '',
    ticketType = 'incident',
    priority = 'P2',
    dedupFingerprint = '',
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
      const proj = projectId ? this.getProject(projectId) : null
      const preferredSandboxId = sandboxId || proj?.sandboxIds?.[0] || ''
      const targetSandbox = settings.sandboxes.find(s => s.enabled && (!preferredSandboxId || s.id === preferredSandboxId))
        || settings.sandboxes.find(s => s.enabled)
        || settings.sandboxes[0]
      if (!targetSandbox) {
        return { created: false, reason: 'No enabled sandbox node configured.' }
      }

      if (dedupFingerprint) {
        const existingOpen = this.findOpenTicketByFingerprint(dedupFingerprint)
        if (existingOpen) {
          const nowDedup = new Date().toISOString()
          this.db.prepare('UPDATE tickets SET dedup_count = COALESCE(dedup_count, 1) + 1, updated_at = ? WHERE id = ?')
            .run(nowDedup, existingOpen.id)
          const refreshed = this.getTicket(existingOpen.id)
          return {
            created: false,
            deduplicated: true,
            dedupCount: refreshed?.dedupCount || 2,
            ticketId: existingOpen.id,
            sandboxId: existingOpen.sandboxId,
            ticket: refreshed,
          }
        }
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
          id, source, project_id, ticket_type, priority, dedup_fingerprint,
          request_strength, admission_mode, status, sandbox_id, title,
          sender_id, requester_name, chat_id, chat_type, chat_name, feishu_source_message_id,
          mandate_json, observed_payload_json, diagnosis_json, chat_turns_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'explicit', 'human_gated_ticket', 'pending_review', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        ticketId,
        String(source),
        String(projectId || ''),
        String(ticketType || 'incident'),
        String(priority || 'P2'),
        String(dedupFingerprint || ''),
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
        target: { env: proj?.env || 'sandbox-local', kind: 'ops_ticket', ref: ticketId },
        ticketId,
        params: { projectId, ticketType, priority, chatId, chatType, chatName, requesterName },
        result: { ok: true, summary: String(title || initialUserText).slice(0, 140) },
        createdAt: now,
      })

      this.appendAudit('ticket', senderId || source, 'pending_ticket_created', {
        ticketId,
        projectId,
        ticketType,
        priority,
        chatId,
        chatType,
        chatName,
        title: String(title || initialUserText).slice(0, 140),
      })

      return { created: true, ticketId, sandboxId: targetSandbox.id, ticket: this.getTicket(ticketId) }
    })
  }

  findOpenTicketByFingerprint(fingerprint) {
    const fp = String(fingerprint || '').trim()
    if (!fp) return null
    const row = this.db.prepare(`
      SELECT id FROM tickets
      WHERE dedup_fingerprint = ?
        AND status NOT IN ('archived', 'dismissed', 'resolved', 'silent_ignored')
      ORDER BY updated_at DESC LIMIT 1
    `).get(fp)
    return row ? this.getTicket(row.id) : null
  }

  updateTicketLifecycle(ticketId, patch = {}) {
    const cur = this.db.prepare('SELECT * FROM tickets WHERE id = ?').get(String(ticketId))
    if (!cur) return null
    const now = new Date().toISOString()
    const knownSecrets = this.collectKnownSecrets()

    const nextStatus = patch.status ?? cur.status
    const nextTitle = patch.title !== undefined ? String(patch.title).slice(0, 200) : cur.title
    const nextProjectId = patch.projectId !== undefined ? String(patch.projectId || '') : (cur.project_id || '')
    const nextTicketType = patch.ticketType !== undefined ? String(patch.ticketType || 'incident') : (cur.ticket_type || 'incident')
    const nextPriority = patch.priority !== undefined ? String(patch.priority || 'P2') : (cur.priority || 'P2')
    const nextSandboxId = patch.sandboxId !== undefined && patch.sandboxId ? String(patch.sandboxId) : cur.sandbox_id
    const nextRequesterVerified = patch.requesterVerified !== undefined
      ? (patch.requesterVerified ? 1 : 0)
      : (cur.requester_verified || 0)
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
      SET status = ?, title = ?, project_id = ?, ticket_type = ?, priority = ?, sandbox_id = ?,
          requester_verified = ?, diagnosis_json = ?, solution_plan_json = ?, execution_summary_json = ?,
          pending_confirmation_json = ?, accepted_by = ?, accepted_at = ?, executed_by = ?, archived_at = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      nextTitle,
      nextProjectId,
      nextTicketType,
      nextPriority,
      nextSandboxId,
      nextRequesterVerified,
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
      projectId: r.project_id || '',
      ticketType: r.ticket_type || 'incident',
      priority: r.priority || 'P2',
      dedupFingerprint: r.dedup_fingerprint || '',
      dedupCount: Number(r.dedup_count || 1),
      requesterVerified: Boolean(r.requester_verified),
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
      inductions: this.listTicketInductions(r.id),
      acceptedBy: r.accepted_by || '',
      acceptedAt: r.accepted_at || null,
      executedBy: r.executed_by || '',
      archivedAt: r.archived_at || null,
      tokenUsage: this.getTicketTokenUsage(r.id),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  listTickets(limit = 60) {
    return this.db.prepare('SELECT id FROM tickets ORDER BY updated_at DESC, created_at DESC LIMIT ?')
      .all(limit)
      .map(r => this.getTicket(r.id))
      .filter(Boolean)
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

  // ── V2 Virtual Ops Engineer Persona & Growth Ledger ────────────────────────

  getEngineerProfile() {
    const row = this.db.prepare('SELECT value_json FROM kv_store WHERE key = ?').get('engineer_profile')
    if (!row) return structuredClone(DEFAULT_ENGINEER_PROFILE)
    try {
      return { ...DEFAULT_ENGINEER_PROFILE, ...JSON.parse(row.value_json) }
    } catch {
      return structuredClone(DEFAULT_ENGINEER_PROFILE)
    }
  }

  updateEngineerProfile(patch = {}, actor = 'human') {
    const cur = this.getEngineerProfile()
    const now = new Date().toISOString()
    const next = {
      ...cur,
      ...(patch.name !== undefined ? { name: String(patch.name || '灵枢').trim().slice(0, 32) || '灵枢' } : {}),
      ...(patch.codename !== undefined ? { codename: String(patch.codename || '').trim().slice(0, 32) } : {}),
      ...(patch.roleTitle !== undefined ? { roleTitle: String(patch.roleTitle || '驻场虚拟运维工程师').trim().slice(0, 48) } : {}),
      ...(patch.avatarEmoji !== undefined ? { avatarEmoji: String(patch.avatarEmoji || '🧑‍💻').trim().slice(0, 8) } : {}),
      ...(patch.workingStyle !== undefined ? { workingStyle: String(patch.workingStyle || '').trim().slice(0, 140) } : {}),
      ...(patch.motto !== undefined ? { motto: String(patch.motto || '').trim().slice(0, 200) } : {}),
      ...(patch.autoAskBlindSpots !== undefined ? { autoAskBlindSpots: Boolean(patch.autoAskBlindSpots) } : {}),
      ...(patch.sendAcceptAckDefault !== undefined ? { sendAcceptAckDefault: Boolean(patch.sendAcceptAckDefault) } : {}),
      ...(patch.onboardingCompleted !== undefined ? { onboardingCompleted: Boolean(patch.onboardingCompleted) } : {}),
      updatedAt: now,
    }
    this.db.prepare('INSERT OR REPLACE INTO kv_store (key, value_json, updated_at) VALUES (?, ?, ?)').run(
      'engineer_profile',
      JSON.stringify(next),
      now,
    )
    this.appendAudit('engineer', actor, 'profile_updated', { name: next.name, roleTitle: next.roleTitle })
    return next
  }

  recordEngineerGrowthEvent({
    projectId = '',
    ticketId = '',
    kind = 'milestone',
    title,
    detail = '',
    expDelta = 15,
  }) {
    const id = `egr-${randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    const cleanDetail = redactSensitiveData(String(detail || ''), this.collectKnownSecrets()).slice(0, 300)
    this.db.prepare(`
      INSERT INTO engineer_growth_events (id, project_id, ticket_id, kind, title, detail, exp_delta, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(projectId || ''),
      String(ticketId || ''),
      String(kind || 'milestone'),
      String(title || '成长记录').slice(0, 140),
      cleanDetail,
      Math.max(0, Math.round(Number(expDelta) || 10)),
      now,
    )
    return { id, projectId, ticketId, kind, title, detail: cleanDetail, expDelta, createdAt: now }
  }

  listEngineerGrowthEvents(limit = 30) {
    return this.db.prepare(`
      SELECT id, project_id AS projectId, ticket_id AS ticketId, kind, title, detail, exp_delta AS expDelta, created_at AS createdAt
      FROM engineer_growth_events ORDER BY created_at DESC LIMIT ?
    `).all(Math.max(1, Number(limit) || 30))
  }

  incrementPatrolRunCounter(checkedCount = 1) {
    const row = this.db.prepare('SELECT value_json FROM kv_store WHERE key = ?').get('patrol_stats')
    let cur = { runs: 0, checks: 0 }
    try { if (row) cur = JSON.parse(row.value_json) } catch { /* ignore */ }
    const next = {
      runs: (Number(cur.runs) || 0) + 1,
      checks: (Number(cur.checks) || 0) + Math.max(0, Number(checkedCount) || 0),
      lastAt: new Date().toISOString(),
    }
    this.db.prepare('INSERT OR REPLACE INTO kv_store (key, value_json, updated_at) VALUES (?, ?, ?)').run(
      'patrol_stats',
      JSON.stringify(next),
      next.lastAt,
    )
    return next
  }

  getProjectBrainAggregateCounts() {
    const assetsCount = this.db.prepare('SELECT COUNT(*) AS c FROM project_assets').get()?.c || 0
    const sopsCount = this.db.prepare('SELECT COUNT(*) AS c FROM project_sops').get()?.c || 0
    const redlinesCount = this.db.prepare('SELECT COUNT(*) AS c FROM project_redlines WHERE active = 1').get()?.c || 0
    const patrolsCount = this.db.prepare('SELECT COUNT(*) AS c FROM project_patrols').get()?.c || 0
    const enabledPatrolsCount = this.db.prepare('SELECT COUNT(*) AS c FROM project_patrols WHERE enabled = 1').get()?.c || 0
    const appliedInductionsCount = this.db.prepare(`SELECT COUNT(*) AS c FROM ticket_inductions WHERE status = 'applied'`).get()?.c || 0
    const patrolRow = this.db.prepare('SELECT value_json FROM kv_store WHERE key = ?').get('patrol_stats')
    let patrolRunsCount = 0
    try { if (patrolRow) patrolRunsCount = Number(JSON.parse(patrolRow.value_json)?.runs || 0) } catch { /* ignore */ }
    return {
      assetsCount,
      sopsCount,
      redlinesCount,
      patrolsCount,
      enabledPatrolsCount,
      appliedInductionsCount,
      patrolRunsCount,
    }
  }

  // ── V2 Project Space & Holistic Project Brain CRUD ─────────────────────────

  _hydrateProjectRow(r) {
    if (!r) return null
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description || '',
      env: r.env || 'prod',
      owner: r.owner || '',
      status: r.status || 'active',
      sandboxIds: r.sandbox_ids_json ? JSON.parse(r.sandbox_ids_json) : [],
      feishuTargetKeys: r.feishu_target_keys_json ? JSON.parse(r.feishu_target_keys_json) : [],
      domains: r.domains_json ? JSON.parse(r.domains_json) : [],
      dossierMd: r.dossier_md || '',
      onboardingState: r.onboarding_state_json ? JSON.parse(r.onboarding_state_json) : {},
      workspaceDir: r.workspace_dir || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  getProject(id) {
    if (!id) return null
    const r = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(String(id))
    return this._hydrateProjectRow(r)
  }

  listProjects() {
    return this.db.prepare('SELECT * FROM projects ORDER BY updated_at DESC, created_at ASC')
      .all()
      .map(r => this._hydrateProjectRow(r))
      .filter(Boolean)
  }

  upsertProject(input = {}) {
    return this._inTransaction(() => {
      const now = new Date().toISOString()
      const existing = input.id ? this.getProject(input.id) : null
      const id = existing?.id || input.id || `prj-${randomUUID().slice(0, 8)}`
      const name = String(input.name ?? existing?.name ?? '未命名项目').trim().slice(0, 80) || '未命名项目'
      const slug = String(input.slug || existing?.slug || slugifyProjectName(name, id)).slice(0, 48)
      const description = String(input.description ?? existing?.description ?? '').trim().slice(0, 500)
      const env = String(input.env ?? existing?.env ?? 'prod').trim().slice(0, 32) || 'prod'
      const owner = String(input.owner ?? existing?.owner ?? '').trim().slice(0, 64)
      const status = String(input.status ?? existing?.status ?? 'active').trim()
      const sandboxIds = Array.isArray(input.sandboxIds)
        ? [...new Set(input.sandboxIds.map(s => String(s || '').trim()).filter(Boolean))]
        : (existing?.sandboxIds || [this.getSettings()?.sandboxes?.[0]?.id || 'sandbox-primary'])
      const feishuTargetKeys = Array.isArray(input.feishuTargetKeys)
        ? [...new Set(input.feishuTargetKeys.map(s => String(s || '').trim()).filter(Boolean))]
        : (existing?.feishuTargetKeys || [])
      const domains = Array.isArray(input.domains)
        ? [...new Set(input.domains.map(s => String(s || '').trim()).filter(Boolean))]
        : (existing?.domains || [])
      const knownSecrets = this.collectKnownSecrets()
      const dossierMd = redactSensitiveData(
        String(input.dossierMd ?? existing?.dossierMd ?? ''),
        knownSecrets,
      ).slice(0, 30000)
      const onboardingState = input.onboardingState !== undefined
        ? (input.onboardingState || {})
        : (existing?.onboardingState || {})
      const workspaceDir = String(input.workspaceDir ?? existing?.workspaceDir ?? '')

      if (existing) {
        this.db.prepare(`
          UPDATE projects
          SET slug = ?, name = ?, description = ?, env = ?, owner = ?, status = ?,
              sandbox_ids_json = ?, feishu_target_keys_json = ?, domains_json = ?,
              dossier_md = ?, onboarding_state_json = ?, workspace_dir = ?, updated_at = ?
          WHERE id = ?
        `).run(
          slug, name, description, env, owner, status,
          JSON.stringify(sandboxIds), JSON.stringify(feishuTargetKeys), JSON.stringify(domains),
          dossierMd, JSON.stringify(onboardingState), workspaceDir, now, id,
        )
      } else {
        this.db.prepare(`
          INSERT INTO projects (
            id, slug, name, description, env, owner, status,
            sandbox_ids_json, feishu_target_keys_json, domains_json,
            dossier_md, onboarding_state_json, workspace_dir, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id, slug, name, description, env, owner, status,
          JSON.stringify(sandboxIds), JSON.stringify(feishuTargetKeys), JSON.stringify(domains),
          dossierMd, JSON.stringify(onboardingState), workspaceDir, now, now,
        )
      }

      // Ensure any explicitly attached Feishu chat targets are marked monitored so demands flow in immediately!
      if (feishuTargetKeys.length > 0) {
        for (const key of feishuTargetKeys) {
          const t = this.getFeishuChatTarget(key)
          if (t && !t.monitored) {
            this.setFeishuChatMonitored(key, true)
          }
        }
      }

      // Ensure domains are also present as domain assets
      for (const dom of domains) {
        let hostLabel = dom
        try { hostLabel = new URL(/^https?:\/\//i.test(dom) ? dom : `https://${dom}`).hostname } catch { /* ignore */ }
        if (!this.findProjectAsset(id, 'domain', hostLabel)) {
          this.db.prepare(`
            INSERT INTO project_assets (id, project_id, kind, name, value, metadata_json, source, verified, hit_count, created_at, updated_at)
            VALUES (?, ?, 'domain', ?, ?, '{}', 'project_init', 1, 0, ?, ?)
          `).run(`ast-${randomUUID().slice(0, 8)}`, id, hostLabel, dom, now, now)
        }
      }

      if (owner && !this.findProjectAsset(id, 'contact', '项目负责人')) {
        this.db.prepare(`
          INSERT INTO project_assets (id, project_id, kind, name, value, metadata_json, source, verified, hit_count, created_at, updated_at)
          VALUES (?, ?, 'contact', '项目负责人', ?, '{}', 'project_init', 1, 0, ?, ?)
        `).run(`ast-${randomUUID().slice(0, 8)}`, id, owner, now, now)
      }

      return this.getProject(id)
    })
  }

  updateProjectWorkspaceDir(projectId, workspaceDir) {
    this.db.prepare('UPDATE projects SET workspace_dir = ? WHERE id = ?')
      .run(String(workspaceDir || ''), String(projectId))
  }

  deleteProject(projectId) {
    return this._inTransaction(() => {
      const pid = String(projectId || '')
      this.db.prepare('DELETE FROM project_assets WHERE project_id = ?').run(pid)
      this.db.prepare('DELETE FROM project_sops WHERE project_id = ?').run(pid)
      this.db.prepare('DELETE FROM project_redlines WHERE project_id = ?').run(pid)
      this.db.prepare('DELETE FROM project_patrols WHERE project_id = ?').run(pid)
      this.db.prepare(`UPDATE tickets SET project_id = '' WHERE project_id = ?`).run(pid)
      this.db.prepare('DELETE FROM projects WHERE id = ?').run(pid)
      return { ok: true, deletedId: pid }
    })
  }

  // ── Project Assets (`project_assets`) ──────────────────────────────────────

  _hydrateProjectAsset(r) {
    if (!r) return null
    return {
      id: r.id,
      projectId: r.project_id,
      kind: r.kind,
      name: r.name,
      value: r.value,
      metadata: r.metadata_json ? JSON.parse(r.metadata_json) : {},
      source: r.source,
      verified: Boolean(r.verified),
      hitCount: Number(r.hit_count || 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  findProjectAsset(projectId, kind, name) {
    const r = this.db.prepare(`
      SELECT * FROM project_assets
      WHERE project_id = ? AND kind = ? AND lower(name) = lower(?)
      LIMIT 1
    `).get(String(projectId), String(kind), String(name || '').trim())
    return this._hydrateProjectAsset(r)
  }

  listProjectAssets(projectId) {
    return this.db.prepare('SELECT * FROM project_assets WHERE project_id = ? ORDER BY kind ASC, updated_at DESC')
      .all(String(projectId))
      .map(r => this._hydrateProjectAsset(r))
      .filter(Boolean)
  }

  upsertProjectAsset({
    id = '',
    projectId,
    kind = 'service',
    name,
    value,
    metadata = {},
    source = 'manual',
    verified = true,
  }) {
    if (!projectId) throw new Error('projectId is required for project asset')
    const now = new Date().toISOString()
    const cleanName = String(name || '').trim().slice(0, 100)
    const cleanVal = redactSensitiveData(String(value || '').trim(), this.collectKnownSecrets()).slice(0, 500)
    if (!cleanName || !cleanVal) throw new Error('Asset name and value are required')

    const existing = id
      ? this._hydrateProjectAsset(this.db.prepare('SELECT * FROM project_assets WHERE id = ?').get(String(id)))
      : this.findProjectAsset(projectId, kind, cleanName)

    if (existing) {
      this.db.prepare(`
        UPDATE project_assets
        SET kind = ?, name = ?, value = ?, metadata_json = ?, source = ?, verified = ?, updated_at = ?
        WHERE id = ?
      `).run(
        String(kind),
        cleanName,
        cleanVal,
        JSON.stringify(redactSensitiveData(metadata || {}, this.collectKnownSecrets())),
        String(source || existing.source),
        verified ? 1 : 0,
        now,
        existing.id,
      )
      return this._hydrateProjectAsset(this.db.prepare('SELECT * FROM project_assets WHERE id = ?').get(existing.id))
    }

    const newId = `ast-${randomUUID().slice(0, 8)}`
    this.db.prepare(`
      INSERT INTO project_assets (id, project_id, kind, name, value, metadata_json, source, verified, hit_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      newId,
      String(projectId),
      String(kind),
      cleanName,
      cleanVal,
      JSON.stringify(redactSensitiveData(metadata || {}, this.collectKnownSecrets())),
      String(source || 'manual'),
      verified ? 1 : 0,
      now,
      now,
    )
    return this._hydrateProjectAsset(this.db.prepare('SELECT * FROM project_assets WHERE id = ?').get(newId))
  }

  deleteProjectAsset(assetId) {
    this.db.prepare('DELETE FROM project_assets WHERE id = ?').run(String(assetId))
    return { ok: true }
  }

  // ── Project SOPs (`project_sops`) ──────────────────────────────────────────

  _hydrateProjectSop(r) {
    if (!r) return null
    return {
      id: r.id,
      projectId: r.project_id,
      title: r.title,
      triggerPattern: r.trigger_pattern,
      diagnosticCommands: r.diagnostic_commands_json ? JSON.parse(r.diagnostic_commands_json) : [],
      remediationCommands: r.remediation_commands_json ? JSON.parse(r.remediation_commands_json) : [],
      notes: r.notes || '',
      status: r.status || 'verified',
      hitCount: Number(r.hit_count || 0),
      successCount: Number(r.success_count || 0),
      author: r.author || 'human',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  listProjectSops(projectId) {
    return this.db.prepare('SELECT * FROM project_sops WHERE project_id = ? ORDER BY updated_at DESC')
      .all(String(projectId))
      .map(r => this._hydrateProjectSop(r))
      .filter(Boolean)
  }

  upsertProjectSop({
    id = '',
    projectId,
    title,
    triggerPattern = '',
    diagnosticCommands = [],
    remediationCommands = [],
    notes = '',
    status = 'verified',
    author = 'human',
  }) {
    if (!projectId) throw new Error('projectId is required for SOP')
    const cleanTitle = String(title || '').trim().slice(0, 120)
    if (!cleanTitle) throw new Error('SOP title is required')
    const now = new Date().toISOString()

    const existing = id
      ? this.db.prepare('SELECT * FROM project_sops WHERE id = ?').get(String(id))
      : this.db.prepare('SELECT * FROM project_sops WHERE project_id = ? AND lower(title) = lower(?) LIMIT 1').get(String(projectId), cleanTitle)

    if (existing) {
      this.db.prepare(`
        UPDATE project_sops
        SET title = ?, trigger_pattern = ?, diagnostic_commands_json = ?, remediation_commands_json = ?,
            notes = ?, status = ?, updated_at = ?
        WHERE id = ?
      `).run(
        cleanTitle,
        String(triggerPattern || cleanTitle).slice(0, 200),
        JSON.stringify(Array.isArray(diagnosticCommands) ? diagnosticCommands.filter(Boolean) : []),
        JSON.stringify(Array.isArray(remediationCommands) ? remediationCommands.filter(Boolean) : []),
        String(notes || '').slice(0, 1000),
        String(status || 'verified'),
        now,
        existing.id,
      )
      return this._hydrateProjectSop(this.db.prepare('SELECT * FROM project_sops WHERE id = ?').get(existing.id))
    }

    const newId = `sop-${randomUUID().slice(0, 8)}`
    this.db.prepare(`
      INSERT INTO project_sops (
        id, project_id, title, trigger_pattern, diagnostic_commands_json, remediation_commands_json,
        notes, status, hit_count, success_count, author, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)
    `).run(
      newId,
      String(projectId),
      cleanTitle,
      String(triggerPattern || cleanTitle).slice(0, 200),
      JSON.stringify(Array.isArray(diagnosticCommands) ? diagnosticCommands.filter(Boolean) : []),
      JSON.stringify(Array.isArray(remediationCommands) ? remediationCommands.filter(Boolean) : []),
      String(notes || '').slice(0, 1000),
      String(status || 'verified'),
      String(author || 'human'),
      now,
      now,
    )
    return this._hydrateProjectSop(this.db.prepare('SELECT * FROM project_sops WHERE id = ?').get(newId))
  }

  deleteProjectSop(sopId) {
    this.db.prepare('DELETE FROM project_sops WHERE id = ?').run(String(sopId))
    return { ok: true }
  }

  matchProjectSops(projectId, queryText = '') {
    if (!projectId) return []
    const sops = this.listProjectSops(projectId)
    const lower = String(queryText || '').toLowerCase()
    if (!lower) return sops.slice(0, 4)
    const scored = sops.map((s) => {
      const tokens = `${s.title},${s.triggerPattern}`.toLowerCase().split(/[\s,，;|/]+/).filter(t => t.length >= 2)
      const score = tokens.reduce((acc, tk) => acc + (lower.includes(tk) ? 1 : 0), 0)
      return { sop: s, score }
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score)
    return scored.slice(0, 4).map(x => x.sop)
  }

  // ── Project Redlines (`project_redlines`) ──────────────────────────────────

  listProjectRedlines(projectId) {
    return this.db.prepare('SELECT * FROM project_redlines WHERE project_id = ? AND active = 1 ORDER BY updated_at DESC')
      .all(String(projectId))
      .map(r => ({
        id: r.id,
        projectId: r.project_id,
        ruleText: r.rule_text,
        severity: r.severity || 'high',
        source: r.source || 'human',
        active: Boolean(r.active),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }))
  }

  upsertProjectRedline({
    id = '',
    projectId,
    ruleText,
    severity = 'high',
    source = 'human',
  }) {
    if (!projectId) throw new Error('projectId is required for redline')
    const cleanRule = String(ruleText || '').trim().slice(0, 320)
    if (!cleanRule) throw new Error('Redline ruleText is required')
    const now = new Date().toISOString()

    const existing = id
      ? this.db.prepare('SELECT * FROM project_redlines WHERE id = ?').get(String(id))
      : this.db.prepare('SELECT * FROM project_redlines WHERE project_id = ? AND lower(rule_text) = lower(?) LIMIT 1').get(String(projectId), cleanRule)

    if (existing) {
      this.db.prepare('UPDATE project_redlines SET rule_text = ?, severity = ?, active = 1, updated_at = ? WHERE id = ?')
        .run(cleanRule, String(severity || 'high'), now, existing.id)
      return this.listProjectRedlines(projectId).find(r => r.id === existing.id)
    }

    const newId = `rdl-${randomUUID().slice(0, 8)}`
    this.db.prepare(`
      INSERT INTO project_redlines (id, project_id, rule_text, severity, source, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run(newId, String(projectId), cleanRule, String(severity || 'high'), String(source || 'human'), now, now)
    return this.listProjectRedlines(projectId).find(r => r.id === newId)
  }

  deleteProjectRedline(redlineId) {
    this.db.prepare('DELETE FROM project_redlines WHERE id = ?').run(String(redlineId))
    return { ok: true }
  }

  // ── Project Continuous Patrols (`project_patrols`) ─────────────────────────

  _hydrateProjectPatrol(r) {
    if (!r) return null
    return {
      id: r.id,
      projectId: r.project_id,
      name: r.name,
      kind: r.kind,
      config: r.config_json ? JSON.parse(r.config_json) : {},
      enabled: Boolean(r.enabled),
      intervalSec: Number(r.interval_sec || 180),
      lastRunAt: r.last_run_at || null,
      lastStatus: r.last_status || 'pending',
      lastValue: r.last_value || '',
      lastDetail: r.last_detail || '',
      activeTicketId: r.active_ticket_id || '',
      runCount: Number(r.run_count || 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  getProjectPatrol(id) {
    const r = this.db.prepare('SELECT * FROM project_patrols WHERE id = ?').get(String(id))
    return this._hydrateProjectPatrol(r)
  }

  listProjectPatrols({ projectId = '', onlyEnabled = false } = {}) {
    let sql = 'SELECT * FROM project_patrols WHERE 1=1'
    const params = []
    if (projectId) {
      sql += ' AND project_id = ?'
      params.push(String(projectId))
    }
    if (onlyEnabled) {
      sql += ' AND enabled = 1'
    }
    sql += ' ORDER BY updated_at DESC'
    return this.db.prepare(sql).all(...params).map(r => this._hydrateProjectPatrol(r)).filter(Boolean)
  }

  upsertProjectPatrol({
    id = '',
    projectId = '',
    name,
    kind = 'http_url',
    config = {},
    enabled = true,
    intervalSec = 180,
  }) {
    const cleanName = String(name || '').trim().slice(0, 120)
    if (!cleanName) throw new Error('Patrol name is required')
    const now = new Date().toISOString()

    let existing = id
      ? this.db.prepare('SELECT * FROM project_patrols WHERE id = ?').get(String(id))
      : this.db.prepare('SELECT * FROM project_patrols WHERE project_id = ? AND lower(name) = lower(?) LIMIT 1').get(String(projectId || ''), cleanName)

    if (!existing && projectId) {
      const sameProjPatrols = this.listProjectPatrols({ projectId })
      if (kind === 'http_url' && config?.url) {
        const matchByUrl = sameProjPatrols.find(p => p.kind === 'http_url' && p.config?.url === config.url)
        if (matchByUrl) existing = this.db.prepare('SELECT * FROM project_patrols WHERE id = ?').get(matchByUrl.id)
      } else if (kind === 'sandbox_metric' && config?.metricKey) {
        const matchByMetric = sameProjPatrols.find(p => p.kind === 'sandbox_metric' && p.config?.metricKey === config.metricKey && (p.config?.sandboxId || '') === (config.sandboxId || ''))
        if (matchByMetric) existing = this.db.prepare('SELECT * FROM project_patrols WHERE id = ?').get(matchByMetric.id)
      }
    }

    if (existing) {
      this.db.prepare(`
        UPDATE project_patrols
        SET project_id = ?, name = ?, kind = ?, config_json = ?, enabled = ?, interval_sec = ?, updated_at = ?
        WHERE id = ?
      `).run(
        String(projectId ?? existing.project_id),
        cleanName,
        String(kind || existing.kind),
        JSON.stringify(config || {}),
        enabled ? 1 : 0,
        Math.max(30, Number(intervalSec) || 180),
        now,
        existing.id,
      )
      return this.getProjectPatrol(existing.id)
    }

    const newId = `ptl-${randomUUID().slice(0, 8)}`
    this.db.prepare(`
      INSERT INTO project_patrols (
        id, project_id, name, kind, config_json, enabled, interval_sec,
        last_status, last_value, last_detail, active_ticket_id, run_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', '', '', '', 0, ?, ?)
    `).run(
      newId,
      String(projectId || ''),
      cleanName,
      String(kind || 'http_url'),
      JSON.stringify(config || {}),
      enabled ? 1 : 0,
      Math.max(30, Number(intervalSec) || 180),
      now,
      now,
    )
    return this.getProjectPatrol(newId)
  }

  updateProjectPatrolRuntime(patrolId, { lastStatus, lastValue = '', lastDetail = '', activeTicketId = '' }) {
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE project_patrols
      SET last_run_at = ?, last_status = ?, last_value = ?, last_detail = ?,
          active_ticket_id = ?, run_count = run_count + 1, updated_at = ?
      WHERE id = ?
    `).run(
      now,
      String(lastStatus || 'healthy'),
      String(lastValue || '').slice(0, 80),
      redactSensitiveData(String(lastDetail || ''), this.collectKnownSecrets()).slice(0, 300),
      String(activeTicketId || ''),
      now,
      String(patrolId),
    )
    return this.getProjectPatrol(patrolId)
  }

  deleteProjectPatrol(patrolId) {
    this.db.prepare('DELETE FROM project_patrols WHERE id = ?').run(String(patrolId))
    return { ok: true }
  }

  getProjectFullBundle(projectId) {
    const project = this.getProject(projectId)
    if (!project) return null
    return {
      project,
      assets: this.listProjectAssets(project.id),
      sops: this.listProjectSops(project.id),
      redlines: this.listProjectRedlines(project.id),
      patrols: this.listProjectPatrols({ projectId: project.id }),
    }
  }

  // ── Execution-Time Ticket Knowledge Inductions (`ticket_inductions`) ───────

  _hydrateTicketInduction(r) {
    if (!r) return null
    return {
      id: r.id,
      ticketId: r.ticket_id,
      projectId: r.project_id || '',
      kind: r.kind,
      title: r.title,
      summary: r.summary || '',
      payload: r.payload_json ? JSON.parse(r.payload_json) : {},
      conflictHint: r.conflict_hint || '',
      status: r.status || 'pending',
      createdAt: r.created_at,
      appliedAt: r.applied_at || null,
    }
  }

  getTicketInduction(id) {
    const r = this.db.prepare('SELECT * FROM ticket_inductions WHERE id = ?').get(String(id))
    return this._hydrateTicketInduction(r)
  }

  listTicketInductions(ticketId) {
    if (!ticketId) return []
    return this.db.prepare('SELECT * FROM ticket_inductions WHERE ticket_id = ? ORDER BY created_at ASC')
      .all(String(ticketId))
      .map(r => this._hydrateTicketInduction(r))
      .filter(Boolean)
  }

  stageTicketInduction({
    ticketId,
    projectId = '',
    kind = 'asset',
    title,
    summary = '',
    payload = {},
  }) {
    if (!ticketId) throw new Error('ticketId is required to stage induction')
    const cleanTitle = String(title || '').trim().slice(0, 120)
    if (!cleanTitle) throw new Error('Induction title is required')

    const ticket = this.db.prepare('SELECT project_id FROM tickets WHERE id = ?').get(String(ticketId))
    const effProjectId = String(projectId || ticket?.project_id || '')

    // Deduplicate identical title + kind on the same ticket
    const existing = this.db.prepare(`
      SELECT * FROM ticket_inductions
      WHERE ticket_id = ? AND kind = ? AND lower(title) = lower(?)
      LIMIT 1
    `).get(String(ticketId), String(kind), cleanTitle)

    const knownSecrets = this.collectKnownSecrets()
    const cleanSummary = redactSensitiveData(String(summary || ''), knownSecrets).slice(0, 400)
    const cleanPayload = redactSensitiveData(payload || {}, knownSecrets)

    // Detect if an asset induction updates an existing project asset value!
    let conflictHint = ''
    if (kind === 'asset' && effProjectId && cleanPayload.name) {
      const prevAsset = this.findProjectAsset(effProjectId, cleanPayload.assetKind || 'service', cleanPayload.name)
      if (prevAsset && prevAsset.value && cleanPayload.value && prevAsset.value !== cleanPayload.value) {
        conflictHint = `原记录为「${prevAsset.value.slice(0, 60)}」，确认后将更新为最新实测值`
      }
    }

    const now = new Date().toISOString()
    if (existing) {
      this.db.prepare(`
        UPDATE ticket_inductions
        SET project_id = ?, summary = ?, payload_json = ?, conflict_hint = ?
        WHERE id = ?
      `).run(effProjectId, cleanSummary, JSON.stringify(cleanPayload), conflictHint, existing.id)
      return this.getTicketInduction(existing.id)
    }

    const id = `ind-${randomUUID().slice(0, 8)}`
    this.db.prepare(`
      INSERT INTO ticket_inductions (
        id, ticket_id, project_id, kind, title, summary, payload_json, conflict_hint, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(
      id,
      String(ticketId),
      effProjectId,
      String(kind),
      cleanTitle,
      cleanSummary,
      JSON.stringify(cleanPayload),
      conflictHint,
      now,
    )
    return this.getTicketInduction(id)
  }

  markTicketInductionStatus(inductionId, status = 'applied', projectId = '') {
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE ticket_inductions
      SET status = ?, project_id = CASE WHEN ? != '' THEN ? ELSE project_id END, applied_at = ?
      WHERE id = ?
    `).run(String(status), String(projectId || ''), String(projectId || ''), status === 'applied' ? now : null, String(inductionId))
    return this.getTicketInduction(inductionId)
  }

  close() {
    this.db.close()
  }
}
