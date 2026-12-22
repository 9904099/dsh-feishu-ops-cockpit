import { randomUUID } from 'node:crypto'
import {
  buildApprovalDisplayDigest,
  canonicalJson,
  computeStructuredDiff,
  redactSensitiveData,
  sha256Hex,
} from './audit-ledger.js'
import { createApprovalGrantToken } from './sandbox-client.js'

export function computeStepIdempotencyKey({ taskId, stepIndex, capabilityId, targetRef, command, params }) {
  return sha256Hex(canonicalJson({
    taskId: String(taskId),
    stepIndex: Number(stepIndex),
    capabilityId: String(capabilityId),
    targetRef: String(targetRef),
    command: String(command).trim(),
    params: params ?? {},
  }))
}

/**
 * Build concrete step specs from the two mandatory production templates
 * (`tpl-credential-rotation`, `tpl-domain-switch`) or generic guarded change (`tpl-generic-guarded-change`).
 */
export function buildTemplateStepSpecs({
  templateId,
  env = 'sandbox-local',
  targetRef = 'sandbox-primary',
  targetObj = null,
  commandOverride = '',
  params = {},
  securityPolicy,
}) {
  const targetName = targetObj?.name || targetRef
  const consumers = targetObj?.attributes?.linkedRestartOrder
    || targetObj?.attributes?.consumers
    || ['primary-consumer']
  const namespace = targetObj?.attributes?.namespace || params?.namespace || 'default'

  const evalStepLockout = (capabilityId, command, stepParams = {}) => securityPolicy.evaluateLockoutRisk({
    capabilityId,
    command,
    env,
    targetRef,
    params: { ...params, ...stepParams },
  })

  if (templateId === 'tpl-credential-rotation') {
    const stageCmd = params.stageCommand || `echo "staged-secondary-secret:${targetRef}:v-next"`
    const rolloutCmd = params.rolloutCommand || `echo "ordered-rollout:${consumers.join('->')}"`
    const verifyCmd = params.verifyCommand || 'uptime'
    const retireCmd = params.retireCommand || `echo "retired-legacy-secret:${targetRef}:v-prev"`
    const recoveryCmd = params.rollbackCommand || `echo "rollback-restore-secret:${targetRef}:v-prev"`

    const stageLockout = evalStepLockout('credential.rotate', stageCmd)
    const retireLockout = evalStepLockout('credential.rotate', retireCmd)

    return [
      {
        stepIndex: 1,
        name: `前置备份与逃生通道探活 (${targetName})`,
        phase: 'prepare',
        capabilityId: 'sandbox.l0.inspect',
        env,
        namespace,
        targetRef,
        command: 'uptime',
        params: { role: 'backup_and_escape_probe', recoveryCommand: recoveryCmd },
        riskTier: 'L0_READONLY',
        lockoutEval: { lockoutRisk: false, requiredSafeguards: {} },
        dependsOn: [],
        verifyCommand: '',
        rollbackCommand: '',
        gateType: 'none',
      },
      {
        stepIndex: 2,
        name: '签发并注入新副凭据（新旧双活并存，禁直接覆盖）',
        phase: 'apply',
        capabilityId: 'credential.rotate',
        env,
        namespace,
        targetRef,
        command: stageCmd,
        params: { stage: 'add_secondary_key', consumers },
        riskTier: stageLockout.requiredSafeguards?.fourEyes ? 'L3_CRITICAL' : 'L2_HIGH_RISK',
        lockoutEval: stageLockout,
        dependsOn: [1],
        verifyCommand: '',
        rollbackCommand: recoveryCmd,
        gateType: stageLockout.requiredSafeguards?.fourEyes ? 'four_eyes' : 'single_human',
      },
      {
        stepIndex: 3,
        name: `按拓扑依赖顺序灰度联动加载 (${consumers.join(' → ')})`,
        phase: 'apply',
        capabilityId: 'service.restart',
        env,
        namespace,
        targetRef,
        command: rolloutCmd,
        params: { orderedConsumers: consumers, batchMode: 'staged_one_by_one' },
        riskTier: 'L2_HIGH_RISK',
        lockoutEval: evalStepLockout('service.restart', rolloutCmd, { batchMode: 'staged_one_by_one' }),
        dependsOn: [2],
        verifyCommand: '',
        rollbackCommand: recoveryCmd,
        gateType: 'none',
      },
      {
        stepIndex: 4,
        name: '自动探活验证新凭据生效与下游健康度（失败自动回滚）',
        phase: 'verify',
        capabilityId: 'sandbox.l0.inspect',
        env,
        namespace,
        targetRef,
        command: verifyCmd,
        params: { verifyTarget: targetRef },
        riskTier: 'L0_READONLY',
        lockoutEval: { lockoutRisk: false, requiredSafeguards: {} },
        dependsOn: [3],
        verifyCommand: verifyCmd,
        rollbackCommand: recoveryCmd,
        gateType: 'none',
      },
      {
        stepIndex: 5,
        name: '门禁确认退役并吊销旧凭据版本',
        phase: 'cleanup',
        capabilityId: 'credential.rotate',
        env,
        namespace,
        targetRef,
        command: retireCmd,
        params: { stage: 'retire_legacy_key' },
        riskTier: retireLockout.requiredSafeguards?.fourEyes ? 'L3_CRITICAL' : 'L2_HIGH_RISK',
        lockoutEval: retireLockout,
        dependsOn: [4],
        verifyCommand: verifyCmd,
        rollbackCommand: recoveryCmd,
        gateType: retireLockout.requiredSafeguards?.fourEyes ? 'four_eyes' : 'single_human',
      },
    ]
  }

  if (templateId === 'tpl-domain-switch') {
    const domainName = targetObj?.attributes?.domain || params.domain || targetName
    const canaryCmd = params.canaryCommand || `echo "provision-new-ingress-cert:${domainName}"`
    const verifyNewCmd = params.verifyCommand || 'uptime'
    const cutoverCmd = params.cutoverCommand || `echo "switch-dns-upstream:${domainName}"`
    const retireRouteCmd = params.retireCommand || `echo "retire-legacy-ingress:${domainName}"`
    const rollbackRouteCmd = params.rollbackCommand || `echo "rollback-dns-upstream:${domainName}"`

    const cutoverLockout = evalStepLockout('domain.route.switch', cutoverCmd)

    return [
      {
        stepIndex: 1,
        name: `备份当前 DNS/Ingress 路由与证书快照 (${domainName})`,
        phase: 'prepare',
        capabilityId: 'sandbox.l0.inspect',
        env,
        namespace,
        targetRef,
        command: 'uptime',
        params: { role: 'backup_and_escape_probe', recoveryCommand: rollbackRouteCmd },
        riskTier: 'L0_READONLY',
        lockoutEval: { lockoutRisk: false, requiredSafeguards: {} },
        dependsOn: [],
        verifyCommand: '',
        rollbackCommand: '',
        gateType: 'none',
      },
      {
        stepIndex: 2,
        name: '建新入口与挂载新 TLS 证书（旧入口保持在线）',
        phase: 'apply',
        capabilityId: 'domain.route.switch',
        env,
        namespace,
        targetRef,
        command: canaryCmd,
        params: { stage: 'create_canary_route', domain: domainName },
        riskTier: 'L2_HIGH_RISK',
        lockoutEval: { lockoutRisk: false, requiredSafeguards: { backupFirst: true } },
        dependsOn: [1],
        verifyCommand: '',
        rollbackCommand: rollbackRouteCmd,
        gateType: 'single_human',
      },
      {
        stepIndex: 3,
        name: '自动探活验证新入口连通性与证书有效期',
        phase: 'verify',
        capabilityId: 'sandbox.l0.inspect',
        env,
        namespace,
        targetRef,
        command: verifyNewCmd,
        params: { stage: 'verify_canary_route' },
        riskTier: 'L0_READONLY',
        lockoutEval: { lockoutRisk: false, requiredSafeguards: {} },
        dependsOn: [2],
        verifyCommand: verifyNewCmd,
        rollbackCommand: rollbackRouteCmd,
        gateType: 'none',
      },
      {
        stepIndex: 4,
        name: '切换域名解析流量至新入口（带失联/探活失败自动回滚）',
        phase: 'apply',
        capabilityId: 'domain.route.switch',
        env,
        namespace,
        targetRef,
        command: cutoverCmd,
        params: { stage: 'cutover_dns_traffic', domain: domainName },
        riskTier: cutoverLockout.requiredSafeguards?.fourEyes ? 'L3_CRITICAL' : 'L2_HIGH_RISK',
        lockoutEval: cutoverLockout,
        dependsOn: [3],
        verifyCommand: verifyNewCmd,
        rollbackCommand: rollbackRouteCmd,
        gateType: cutoverLockout.requiredSafeguards?.fourEyes ? 'four_eyes' : 'single_human',
      },
      {
        stepIndex: 5,
        name: '观察确认稳定后退役旧入口路由',
        phase: 'cleanup',
        capabilityId: 'domain.route.switch',
        env,
        namespace,
        targetRef,
        command: retireRouteCmd,
        params: { stage: 'retire_old_route', domain: domainName },
        riskTier: 'L2_HIGH_RISK',
        lockoutEval: { lockoutRisk: false, requiredSafeguards: {} },
        dependsOn: [4],
        verifyCommand: verifyNewCmd,
        rollbackCommand: rollbackRouteCmd,
        gateType: 'single_human',
      },
    ]
  }

  // Default: `tpl-generic-guarded-change` (prepare -> apply -> verify)
  const applyCap = params.capabilityId || 'sandbox.shell.command'
  const applyCmd = commandOverride || params.command || `echo "apply-guarded-change:${targetRef}"`
  const verifyCmd = params.verifyCommand || 'uptime'
  const rollbackCmd = params.rollbackCommand || `echo "rollback-guarded-change:${targetRef}"`
  const lockout = evalStepLockout(applyCap, applyCmd)

  return [
    {
      stepIndex: 1,
      name: `采集变更前状态快照与逃生预案 (${targetName})`,
      phase: 'prepare',
      capabilityId: 'sandbox.l0.inspect',
      env,
      namespace,
      targetRef,
      command: 'uptime',
      params: { role: 'backup_and_escape_probe', recoveryCommand: rollbackCmd },
      riskTier: 'L0_READONLY',
      lockoutEval: { lockoutRisk: false, requiredSafeguards: {} },
      dependsOn: [],
      verifyCommand: '',
      rollbackCommand: '',
      gateType: 'none',
    },
    {
      stepIndex: 2,
      name: `执行受控变更 (${applyCap})`,
      phase: 'apply',
      capabilityId: applyCap,
      env,
      namespace,
      targetRef,
      command: applyCmd,
      params,
      riskTier: lockout.requiredSafeguards?.fourEyes ? 'L3_CRITICAL' : 'L2_HIGH_RISK',
      lockoutEval: lockout,
      dependsOn: [1],
      verifyCommand: '',
      rollbackCommand: rollbackCmd,
      gateType: lockout.requiredSafeguards?.fourEyes ? 'four_eyes' : 'single_human',
    },
    {
      stepIndex: 3,
      name: '变更后自动校验与快照 Diff 归档',
      phase: 'verify',
      capabilityId: 'sandbox.l0.inspect',
      env,
      namespace,
      targetRef,
      command: verifyCmd,
      params: {},
      riskTier: 'L0_READONLY',
      lockoutEval: { lockoutRisk: false, requiredSafeguards: {} },
      dependsOn: [2],
      verifyCommand: verifyCmd,
      rollbackCommand: rollbackCmd,
      gateType: 'none',
    },
  ]
}

export class OpsWorkflowStore {
  constructor(db) {
    this.db = db
    this._initSchema()
  }

  _initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ops_tasks (
        id TEXT PRIMARY KEY,
        ticket_id TEXT,
        template_id TEXT NOT NULL,
        title TEXT NOT NULL,
        env TEXT NOT NULL,
        target_ref TEXT NOT NULL,
        authorized_envs_json TEXT NOT NULL,
        status TEXT NOT NULL,
        demand_order_json TEXT,
        current_step_index INTEGER NOT NULL DEFAULT 1,
        checkpoint_json TEXT NOT NULL,
        taken_over_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ops_tasks_ticket ON ops_tasks (ticket_id);

      CREATE TABLE IF NOT EXISTS ops_task_steps (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        step_index INTEGER NOT NULL,
        name TEXT NOT NULL,
        phase TEXT NOT NULL,
        capability_id TEXT NOT NULL,
        env TEXT NOT NULL,
        namespace TEXT NOT NULL DEFAULT 'default',
        target_ref TEXT NOT NULL,
        command TEXT NOT NULL,
        params_json TEXT NOT NULL,
        risk_tier TEXT NOT NULL,
        lockout_eval_json TEXT NOT NULL,
        depends_on_json TEXT NOT NULL,
        verify_command TEXT,
        rollback_command TEXT,
        gate_type TEXT NOT NULL,
        approval_id TEXT,
        backup_id TEXT,
        idempotency_key TEXT NOT NULL,
        status TEXT NOT NULL,
        before_snapshot_json TEXT,
        after_snapshot_json TEXT,
        snapshot_diff_json TEXT,
        execution_result_json TEXT,
        checkpoint_at TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ops_task_steps_task ON ops_task_steps (task_id, step_index ASC);

      CREATE TABLE IF NOT EXISTS ops_step_receipts (
        idempotency_key TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        step_id TEXT NOT NULL,
        executed_at TEXT NOT NULL,
        result_json TEXT NOT NULL
      );
    `)
  }

  createTask({
    ticketId = null,
    templateId = 'tpl-generic-guarded-change',
    title,
    env = 'sandbox-local',
    targetRef = 'sandbox-primary',
    authorizedEnvs = null,
    demandOrder = null,
    stepSpecs = [],
  }) {
    const taskId = `tsk-${randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    const authEnvs = Array.isArray(authorizedEnvs) && authorizedEnvs.length > 0 ? authorizedEnvs : [env]

    this.db.prepare(`
      INSERT INTO ops_tasks (
        id, ticket_id, template_id, title, env, target_ref, authorized_envs_json,
        status, demand_order_json, current_step_index, checkpoint_json, taken_over_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?, 1, ?, NULL, ?, ?)
    `).run(
      taskId,
      ticketId ? String(ticketId) : null,
      String(templateId),
      String(title).slice(0, 200),
      String(env),
      String(targetRef),
      JSON.stringify(authEnvs),
      demandOrder ? JSON.stringify(demandOrder) : null,
      JSON.stringify({ lastCompletedStepIndex: 0, updatedAt: now }),
      now,
      now,
    )

    const insertStep = this.db.prepare(`
      INSERT INTO ops_task_steps (
        id, task_id, step_index, name, phase, capability_id, env, namespace, target_ref,
        command, params_json, risk_tier, lockout_eval_json, depends_on_json,
        verify_command, rollback_command, gate_type, approval_id, backup_id,
        idempotency_key, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)
    `)

    for (const s of stepSpecs) {
      const stepId = `stp-${randomUUID().slice(0, 8)}`
      const idemKey = computeStepIdempotencyKey({
        taskId,
        stepIndex: s.stepIndex,
        capabilityId: s.capabilityId,
        targetRef: s.targetRef,
        command: s.command,
        params: s.params,
      })
      insertStep.run(
        stepId,
        taskId,
        s.stepIndex,
        s.name,
        s.phase,
        s.capabilityId,
        s.env || env,
        s.namespace || 'default',
        s.targetRef || targetRef,
        s.command,
        JSON.stringify(s.params ?? {}),
        s.riskTier,
        JSON.stringify(s.lockoutEval ?? {}),
        JSON.stringify(s.dependsOn ?? []),
        s.verifyCommand || '',
        s.rollbackCommand || '',
        s.gateType || 'none',
        idemKey,
        s.stepIndex === 1 ? 'ready' : 'pending',
        now,
      )
    }

    return this.getTask(taskId)
  }

  _hydrateStep(r) {
    if (!r) return null
    return {
      id: r.id,
      taskId: r.task_id,
      stepIndex: r.step_index,
      name: r.name,
      phase: r.phase,
      capabilityId: r.capability_id,
      env: r.env,
      namespace: r.namespace,
      targetRef: r.target_ref,
      command: r.command,
      params: JSON.parse(r.params_json),
      riskTier: r.risk_tier,
      lockoutEval: JSON.parse(r.lockout_eval_json),
      dependsOn: JSON.parse(r.depends_on_json),
      verifyCommand: r.verify_command,
      rollbackCommand: r.rollback_command,
      gateType: r.gate_type,
      approvalId: r.approval_id,
      backupId: r.backup_id,
      idempotencyKey: r.idempotency_key,
      status: r.status,
      beforeSnapshot: r.before_snapshot_json ? JSON.parse(r.before_snapshot_json) : null,
      afterSnapshot: r.after_snapshot_json ? JSON.parse(r.after_snapshot_json) : null,
      snapshotDiff: r.snapshot_diff_json ? JSON.parse(r.snapshot_diff_json) : null,
      executionResult: r.execution_result_json ? JSON.parse(r.execution_result_json) : null,
      checkpointAt: r.checkpoint_at,
      updatedAt: r.updated_at,
    }
  }

  getStep(stepId) {
    const r = this.db.prepare('SELECT * FROM ops_task_steps WHERE id = ?').get(String(stepId))
    return this._hydrateStep(r)
  }

  getTask(taskId) {
    const r = this.db.prepare('SELECT * FROM ops_tasks WHERE id = ?').get(String(taskId))
    if (!r) return null
    const steps = this.db.prepare('SELECT * FROM ops_task_steps WHERE task_id = ? ORDER BY step_index ASC').all(r.id)
      .map(s => this._hydrateStep(s))
    return {
      id: r.id,
      ticketId: r.ticket_id,
      templateId: r.template_id,
      title: r.title,
      env: r.env,
      targetRef: r.target_ref,
      authorizedEnvs: JSON.parse(r.authorized_envs_json),
      status: r.status,
      demandOrder: r.demand_order_json ? JSON.parse(r.demand_order_json) : null,
      currentStepIndex: r.current_step_index,
      checkpoint: JSON.parse(r.checkpoint_json),
      takenOverBy: r.taken_over_by,
      steps,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }
  }

  getTaskByTicketId(ticketId) {
    const r = this.db.prepare('SELECT id FROM ops_tasks WHERE ticket_id = ? ORDER BY created_at DESC LIMIT 1').get(String(ticketId))
    return r ? this.getTask(r.id) : null
  }

  listTasks(limit = 25) {
    return this.db.prepare('SELECT id FROM ops_tasks ORDER BY created_at DESC LIMIT ?').all(Math.max(1, Number(limit) || 25))
      .map(r => this.getTask(r.id))
  }

  updateTaskState(taskId, { status, currentStepIndex, checkpoint, takenOverBy }) {
    const cur = this.getTask(taskId)
    if (!cur) return null
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE ops_tasks
      SET status = ?, current_step_index = ?, checkpoint_json = ?, taken_over_by = ?, updated_at = ?
      WHERE id = ?
    `).run(
      status ?? cur.status,
      currentStepIndex ?? cur.currentStepIndex,
      JSON.stringify(checkpoint ?? cur.checkpoint),
      takenOverBy !== undefined ? takenOverBy : cur.takenOverBy,
      now,
      taskId,
    )
    return this.getTask(taskId)
  }

  updateStep(stepId, patch) {
    const cur = this.getStep(stepId)
    if (!cur) return null
    const now = new Date().toISOString()
    this.db.prepare(`
      UPDATE ops_task_steps
      SET command = ?, params_json = ?, env = ?, namespace = ?, target_ref = ?,
          capability_id = ?, risk_tier = ?, lockout_eval_json = ?, gate_type = ?,
          approval_id = ?, backup_id = ?, idempotency_key = ?, status = ?,
          before_snapshot_json = ?, after_snapshot_json = ?, snapshot_diff_json = ?,
          execution_result_json = ?, checkpoint_at = ?, updated_at = ?
      WHERE id = ?
    `).run(
      patch.command ?? cur.command,
      JSON.stringify(patch.params ?? cur.params),
      patch.env ?? cur.env,
      patch.namespace ?? cur.namespace,
      patch.targetRef ?? cur.targetRef,
      patch.capabilityId ?? cur.capabilityId,
      patch.riskTier ?? cur.riskTier,
      JSON.stringify(patch.lockoutEval ?? cur.lockoutEval),
      patch.gateType ?? cur.gateType,
      patch.approvalId !== undefined ? patch.approvalId : cur.approvalId,
      patch.backupId !== undefined ? patch.backupId : cur.backupId,
      patch.idempotencyKey ?? cur.idempotencyKey,
      patch.status ?? cur.status,
      patch.beforeSnapshot !== undefined ? (patch.beforeSnapshot ? JSON.stringify(patch.beforeSnapshot) : null) : (cur.beforeSnapshot ? JSON.stringify(cur.beforeSnapshot) : null),
      patch.afterSnapshot !== undefined ? (patch.afterSnapshot ? JSON.stringify(patch.afterSnapshot) : null) : (cur.afterSnapshot ? JSON.stringify(cur.afterSnapshot) : null),
      patch.snapshotDiff !== undefined ? (patch.snapshotDiff ? JSON.stringify(patch.snapshotDiff) : null) : (cur.snapshotDiff ? JSON.stringify(cur.snapshotDiff) : null),
      patch.executionResult !== undefined ? (patch.executionResult ? JSON.stringify(patch.executionResult) : null) : (cur.executionResult ? JSON.stringify(cur.executionResult) : null),
      patch.checkpointAt !== undefined ? patch.checkpointAt : cur.checkpointAt,
      now,
      stepId,
    )
    return this.getStep(stepId)
  }

  getReceipt(idempotencyKey) {
    const r = this.db.prepare('SELECT * FROM ops_step_receipts WHERE idempotency_key = ?').get(String(idempotencyKey))
    if (!r) return null
    return {
      idempotencyKey: r.idempotency_key,
      taskId: r.task_id,
      stepId: r.step_id,
      executedAt: r.executed_at,
      result: JSON.parse(r.result_json),
    }
  }

  saveReceipt({ idempotencyKey, taskId, stepId, result }) {
    const now = new Date().toISOString()
    this.db.prepare(`
      INSERT OR REPLACE INTO ops_step_receipts (idempotency_key, task_id, step_id, executed_at, result_json)
      VALUES (?, ?, ?, ?, ?)
    `).run(String(idempotencyKey), String(taskId), String(stepId), now, JSON.stringify(result ?? {}))
  }
}

/**
 * Multi-step Orchestration Engine with Stage Gates, Lockout Guard, Idempotent Checkpoint Resume,
 * Before/After Snapshot Diffs, Automatic Failure Rollback, and Human Intervention (Issues #5, #6, #7, #8, #11).
 */
export class OpsWorkflowOrchestrator {
  constructor({ store, service }) {
    this.store = store
    this.service = service
  }

  async _captureTargetAndSandboxSnapshot(client, targetRef, stepTag) {
    let sandboxMetrics = null
    if (client) {
      try {
        const probeRes = await client.collectProbes([])
        if (probeRes.ok && probeRes.snapshot) {
          sandboxMetrics = probeRes.snapshot.metrics
        }
      } catch { /* best effort */ }
    }
    const targetObj = this.store.targets.getTarget(targetRef)
    const latestCfg = this.store.targets.getLatestConfigSnapshot(targetRef)
    return {
      stepTag,
      capturedAt: new Date().toISOString(),
      targetRef,
      targetAttributes: targetObj?.attributes || null,
      configVersion: latestCfg?.version || 0,
      configHash: latestCfg?.configHash || null,
      sandboxMetrics,
    }
  }

  /**
   * Create and start a multi-step orchestrated task.
   */
  async startTemplateTask({
    ticketId = null,
    templateId = 'tpl-generic-guarded-change',
    title,
    env = 'sandbox-local',
    targetRef = 'sandbox-primary',
    authorizedEnvs = null,
    demandOrder = null,
    commandOverride = '',
    params = {},
  }) {
    const targetObj = this.store.targets.getTarget(targetRef)
    const stepSpecs = buildTemplateStepSpecs({
      templateId,
      env,
      targetRef,
      targetObj,
      commandOverride,
      params,
      securityPolicy: this.store.securityPolicy,
    })

    const task = this.store.workflows.createTask({
      ticketId,
      templateId,
      title: title || `${templateId}: ${targetRef}`,
      env,
      targetRef,
      authorizedEnvs: authorizedEnvs || [env],
      demandOrder,
      stepSpecs,
    })

    this.store.auditLedger.append({
      actor: { type: 'system', id: 'workflow-orchestrator', name: 'OpsWorkflowOrchestrator' },
      action: 'task.created',
      target: { env, kind: targetObj?.kind || 'target', ref: targetRef },
      ticketId,
      taskId: task.id,
      params: { templateId, stepCount: task.steps.length },
      result: { ok: true, summary: `Created ${task.steps.length}-step workflow ${task.id}` },
    })

    return this.advanceTask(task.id)
  }

  /**
   * Advance or resume a task from its last persisted checkpoint without repeating completed side-effects.
   */
  async advanceTask(taskId) {
    let task = this.store.workflows.getTask(taskId)
    if (!task) throw new Error(`Workflow task ${taskId} not found`)
    if (task.status === 'taken_over' || task.status === 'completed' || task.status === 'rolled_back' || task.status === 'failed') {
      return task
    }

    const ticket = task.ticketId ? this.store.getTicket(task.ticketId) : null
    const client = this.service._getSandboxClientById(ticket?.sandboxId || '')
    const knownSecrets = this.store.collectKnownSecrets()
    let activeBackupId = task.steps.find(s => s.backupId)?.backupId || null

    for (const rawStep of task.steps) {
      const step = this.store.workflows.getStep(rawStep.id)
      if (step.status === 'done' || step.status === 'skipped') {
        if (step.backupId) activeBackupId = step.backupId
        continue
      }

      // Check dependencies
      const depsDone = (step.dependsOn || []).every((depIdx) => {
        const depStep = this.store.workflows.getTask(taskId).steps.find(s => s.stepIndex === depIdx)
        return depStep && (depStep.status === 'done' || depStep.status === 'skipped')
      })
      if (!depsDone) break

      // 1. Idempotency check BEFORE any side effect or duplicate execution (crash-recovery safe!)
      const existingReceipt = this.store.workflows.getReceipt(step.idempotencyKey)
      if (existingReceipt) {
        this.store.workflows.updateStep(step.id, {
          status: 'done',
          executionResult: { ...existingReceipt.result, recoveredFromIdempotencyReceipt: true },
          checkpointAt: existingReceipt.executedAt,
        })
        this.store.workflows.updateTaskState(taskId, {
          status: 'running',
          currentStepIndex: step.stepIndex + 1,
          checkpoint: {
            lastCompletedStepIndex: step.stepIndex,
            lastStepId: step.id,
            recoveredFromReceipt: true,
            updatedAt: new Date().toISOString(),
          },
        })
        continue
      }

      // 2. Issue #5 Least-Privilege Capability & Scope Check
      const capCheck = this.store.securityPolicy.evaluateCapabilityCall({
        capabilityId: step.capabilityId,
        env: step.env,
        namespace: step.namespace,
        resourceRef: step.targetRef,
        command: step.command,
        consumer: 'ops-cockpit-agent',
        authorizedEnvs: task.authorizedEnvs,
        mandateExpiresAt: ticket?.mandate?.expiresAt || null,
      })

      if (!capCheck.allowed) {
        this.store.workflows.updateStep(step.id, {
          status: 'failed',
          executionResult: { ok: false, blockedByPolicy: true, code: capCheck.code, reason: capCheck.reason },
        })
        this.store.workflows.updateTaskState(taskId, { status: 'failed', currentStepIndex: step.stepIndex })
        if (ticket) this.store.updateTicketDiagnosis(ticket.id, 'failed', { ...(ticket.diagnosis || {}), policyBlock: capCheck })
        this.store.auditLedger.append({
          actor: { type: 'system', id: 'security-policy', name: 'OpsSecurityPolicy' },
          action: 'security.capability_blocked',
          target: { env: step.env, kind: 'capability', ref: step.targetRef },
          ticketId: task.ticketId,
          taskId,
          params: { stepId: step.id, capabilityId: step.capabilityId, namespace: step.namespace, command: step.command },
          result: { ok: false, code: capCheck.code, summary: capCheck.reason },
        })
        return this.store.workflows.getTask(taskId)
      }

      // 3. Stage Gate & Non-Repudiable Approval Check
      let approvalRecord = step.approvalId ? this.store.getApproval(step.approvalId) : null
      if (step.gateType !== 'none') {
        if (!approvalRecord) {
          const digest = buildApprovalDisplayDigest({
            command: step.command,
            capabilityId: step.capabilityId,
            env: step.env,
            targetRef: step.targetRef,
            params: step.params,
            riskTier: step.riskTier,
            blastRadius: step.lockoutEval?.blastRadius || `${step.env}/${step.targetRef}`,
            rollbackPlan: step.rollbackCommand || step.lockoutEval?.recommendedRollbackCmd || '',
            lockoutRisk: Boolean(step.lockoutEval?.lockoutRisk),
            knownSecrets,
          })

          approvalRecord = this.store.createApprovalRequest({
            ticketId: task.ticketId,
            taskId: task.id,
            stepId: step.id,
            sandboxId: client?.id || 'sandbox-primary',
            env: step.env,
            capabilityId: step.capabilityId,
            targetRef: step.targetRef,
            command: step.command,
            riskTier: step.riskTier,
            reason: `[Task ${task.id} · Step ${step.stepIndex}/${task.steps.length}] ${step.name}`,
            requireFourEyes: step.gateType === 'four_eyes',
            backupId: activeBackupId,
            lockoutRisk: Boolean(step.lockoutEval?.lockoutRisk),
            blastRadius: digest.displaySummary.blastRadius,
            rollbackPlan: digest.displaySummary.rollbackPlan,
            displayDigestSha256: digest.displayDigestSha256,
            displaySummary: digest.displaySummary,
          })

          this.store.workflows.updateStep(step.id, {
            approvalId: approvalRecord.id,
            backupId: activeBackupId,
            status: 'waiting_human',
          })
          this.store.workflows.updateTaskState(taskId, {
            status: 'waiting_human',
            currentStepIndex: step.stepIndex,
          })
          await this.service.notifyStageGateApprovalCard(task, this.store.workflows.getStep(step.id), approvalRecord)
          return this.store.workflows.getTask(taskId)
        }

        if (approvalRecord.status === 'pending' || approvalRecord.status === 'awaiting_second_approver') {
          this.store.workflows.updateStep(step.id, { status: 'waiting_human' })
          this.store.workflows.updateTaskState(taskId, { status: 'waiting_human', currentStepIndex: step.stepIndex })
          return this.store.workflows.getTask(taskId)
        }

        if (approvalRecord.status === 'rejected') {
          this.store.workflows.updateStep(step.id, {
            status: 'failed',
            executionResult: { ok: false, rejectedByHuman: true, reviewer: approvalRecord.reviewer, comment: approvalRecord.reviewComment },
          })
          this.store.workflows.updateTaskState(taskId, { status: 'failed', currentStepIndex: step.stepIndex })
          return this.store.workflows.getTask(taskId)
        }
      }

      // 4. Issue #6 Lockout Guard Hard Pre-Flight Check before executing mutating steps
      if (step.phase === 'apply' || step.phase === 'cleanup') {
        const lockoutPreCheck = this.store.securityPolicy.verifyLockoutPrerequisites({
          lockoutEvaluation: step.lockoutEval,
          backupId: activeBackupId || step.backupId,
          confirmations: approvalRecord?.confirmations || [],
        })
        if (!lockoutPreCheck.ok) {
          this.store.workflows.updateStep(step.id, {
            status: lockoutPreCheck.awaitingSecondApprover ? 'waiting_human' : 'failed',
            executionResult: { ok: false, blockedByLockoutGuard: true, ...lockoutPreCheck },
          })
          this.store.workflows.updateTaskState(taskId, {
            status: lockoutPreCheck.awaitingSecondApprover ? 'waiting_human' : 'failed',
            currentStepIndex: step.stepIndex,
          })
          this.store.auditLedger.append({
            actor: { type: 'system', id: 'lockout-guard', name: 'LockoutGuard' },
            action: 'security.lockout_guard_blocked',
            target: { env: step.env, kind: 'step', ref: step.targetRef },
            ticketId: task.ticketId,
            taskId,
            approvalId: approvalRecord?.id || null,
            params: { stepId: step.id, code: lockoutPreCheck.code },
            result: { ok: false, summary: lockoutPreCheck.reason },
          })
          return this.store.workflows.getTask(taskId)
        }
      }

      // 5. Execute Step (with Before/After Snapshots, Idempotent Backup on Prepare, and Auto-Rollback on Failure!)
      this.store.workflows.updateStep(step.id, { status: 'running' })
      const beforeSnapshot = await this._captureTargetAndSandboxSnapshot(client, step.targetRef, `before:step-${step.stepIndex}`)

      // Prepare step creates idempotent BackupArtifact + Escape Channel verification
      if (step.phase === 'prepare' && step.params?.role === 'backup_and_escape_probe') {
        let escapeOk = true
        let escapeSummary = '带外逃生通道与沙箱健康探针验证通过'
        if (client) {
          try {
            const h = await client.checkHealth()
            escapeOk = Boolean(h?.ok)
          } catch (err) {
            escapeOk = false
            escapeSummary = `逃生探针连接失败: ${String(err?.message ?? err)}`
          }
        }
        const backup = this.store.securityPolicy.createBackupAndVerifyEscape({
          ticketId: task.ticketId,
          taskId: task.id,
          stepId: step.id,
          targetRef: step.targetRef,
          env: step.env,
          snapshotData: beforeSnapshot,
          recoveryCommand: step.params.recoveryCommand || `restore:${step.targetRef}`,
          escapeChannelVerified: escapeOk,
          escapeProbeSummary: escapeSummary,
          knownSecrets,
        })
        activeBackupId = backup.id
        if (!escapeOk) {
          this.store.workflows.updateStep(step.id, {
            backupId: backup.id,
            beforeSnapshot,
            status: 'failed',
            executionResult: { ok: false, reason: escapeSummary },
          })
          this.store.workflows.updateTaskState(taskId, { status: 'failed', currentStepIndex: step.stepIndex })
          return this.store.workflows.getTask(taskId)
        }
      }

      let execOutcome = { ok: true, stdout: '', exitCode: 0 }
      if (client && step.command) {
        let grant = null
        const upstreamApprovedStep = !approvalRecord
          ? this.store.workflows.getTask(taskId).steps
              .filter(s => s.stepIndex < step.stepIndex && s.approvalId)
              .map(s => this.store.getApproval(s.approvalId))
              .find(a => a && a.status === 'approved')
          : null
        const effectiveApproval = (approvalRecord && approvalRecord.status === 'approved')
          ? approvalRecord
          : upstreamApprovedStep

        if (effectiveApproval) {
          grant = createApprovalGrantToken(client.sharedSecret, {
            approvalId: `${effectiveApproval.id}:step-${step.stepIndex}`,
            command: step.command,
            sandboxId: client.id,
            env: step.env,
            capabilityId: step.capabilityId,
            targetRef: step.targetRef,
            displayDigestSha256: effectiveApproval.displayDigestSha256 || '',
            version: 'V2',
          })
        }

        if (step.lockoutEval?.lockoutRisk && step.rollbackCommand && step.phase === 'apply') {
          const guardedRes = await client.executeGuardedApply({
            guardId: `grd-${step.id}`,
            command: step.command,
            verifyCommand: step.verifyCommand || '',
            rollbackCommand: step.rollbackCommand,
            rollbackDeadlineMs: 15000,
            approvalGrant: grant,
          })
          if (guardedRes.ok) {
            await client.confirmGuardedApply(`grd-${step.id}`)
            execOutcome = {
              ok: true,
              guardedDeadManSwitch: 'confirmed_committed',
              stdout: guardedRes.applyExecution?.stdout ?? '',
              exitCode: guardedRes.applyExecution?.exitCode ?? 0,
            }
          } else {
            execOutcome = {
              ok: false,
              autoRolledBackBySandbox: Boolean(guardedRes.autoRolledBack),
              stdout: guardedRes.applyExecution?.stdout ?? '',
              stderr: guardedRes.applyExecution?.stderr || guardedRes.message || 'guarded apply failed',
              rollbackExecution: guardedRes.rollbackExecution || null,
              exitCode: guardedRes.applyExecution?.exitCode ?? 1,
            }
          }
        } else {
          const cmdRes = await client.executeCommand(step.command, { approvalGrant: grant })
          execOutcome = {
            ok: Boolean(cmdRes.ok) && (cmdRes.execution?.exitCode ?? 0) === 0,
            stdout: cmdRes.execution?.stdout ?? '',
            stderr: cmdRes.execution?.stderr || cmdRes.message || '',
            exitCode: cmdRes.execution?.exitCode ?? (cmdRes.ok ? 0 : 1),
          }
        }
      }

      // Run explicit post-step verifyCommand if defined and not already run in guardedApply
      if (execOutcome.ok && step.verifyCommand && client && !execOutcome.guardedDeadManSwitch) {
        this.store.workflows.updateStep(step.id, { status: 'verifying' })
        const vRes = await client.executeCommand(step.verifyCommand)
        const vOk = Boolean(vRes.ok) && (vRes.execution?.exitCode ?? 1) === 0
        this.store.auditLedger.append({
          actor: { type: 'system', id: 'workflow-verifier', name: 'StepVerifier' },
          action: 'verify.completed',
          target: { env: step.env, kind: 'step', ref: step.targetRef },
          ticketId: task.ticketId,
          taskId,
          params: { stepId: step.id, verifyCommand: step.verifyCommand },
          result: { ok: vOk, exitCode: vRes.execution?.exitCode ?? 1, summary: redactSensitiveData(vRes.execution?.stdout || vRes.message || '', knownSecrets) },
        })
        if (!vOk) {
          execOutcome = {
            ok: false,
            verifyFailed: true,
            stderr: `Post-step verification failed: ${vRes.execution?.stderr || vRes.execution?.stdout || vRes.message || 'non-zero exit'}`,
            exitCode: vRes.execution?.exitCode ?? 1,
          }
        }
      }

      // Automatic Rollback on apply/verify failure!
      if (!execOutcome.ok) {
        const rbReceipts = await this._rollbackCompletedSteps(taskId, step, client, execOutcome)
        const afterFailSnap = await this._captureTargetAndSandboxSnapshot(client, step.targetRef, `after-rollback:step-${step.stepIndex}`)
        const failDiff = computeStructuredDiff(beforeSnapshot, afterFailSnap, knownSecrets)
        this.store.workflows.updateStep(step.id, {
          backupId: activeBackupId,
          status: 'rolled_back',
          beforeSnapshot,
          afterSnapshot: afterFailSnap,
          snapshotDiff: failDiff,
          executionResult: { ...execOutcome, rollbackReceipts: rbReceipts },
        })
        this.store.workflows.updateTaskState(taskId, {
          status: 'rolled_back',
          currentStepIndex: step.stepIndex,
        })
        if (ticket) {
          this.store.updateTicketDiagnosis(ticket.id, 'rolled_back', {
            ...(ticket.diagnosis || {}),
            taskId,
            rolledBackAtStep: step.stepIndex,
            rollbackReceipts: rbReceipts,
          })
        }
        return this.store.workflows.getTask(taskId)
      }

      // Capture after-snapshot & update simulated config version for state-changing apply steps
      if (step.phase === 'apply' || step.phase === 'cleanup') {
        this.store.targets.recordConfigSnapshot({
          targetId: step.targetRef,
          snapshotData: {
            lastAppliedStep: step.name,
            capabilityId: step.capabilityId,
            params: step.params,
            appliedOutputPreview: String(execOutcome.stdout || '').slice(0, 200),
          },
          capturedBy: `workflow:${task.id}`,
          ticketId: task.ticketId,
        })
      }

      const afterSnapshot = await this._captureTargetAndSandboxSnapshot(client, step.targetRef, `after:step-${step.stepIndex}`)
      const snapshotDiff = computeStructuredDiff(beforeSnapshot, afterSnapshot, knownSecrets)
      const now = new Date().toISOString()
      const cleanResult = redactSensitiveData(execOutcome, knownSecrets)

      this.store.workflows.saveReceipt({
        idempotencyKey: step.idempotencyKey,
        taskId: task.id,
        stepId: step.id,
        result: cleanResult,
      })

      this.store.workflows.updateStep(step.id, {
        backupId: activeBackupId,
        status: 'done',
        beforeSnapshot,
        afterSnapshot,
        snapshotDiff,
        executionResult: cleanResult,
        checkpointAt: now,
      })

      this.store.workflows.updateTaskState(taskId, {
        status: 'running',
        currentStepIndex: step.stepIndex + 1,
        checkpoint: {
          lastCompletedStepIndex: step.stepIndex,
          lastStepId: step.id,
          backupId: activeBackupId,
          updatedAt: now,
        },
      })

      this.store.auditLedger.append({
        actor: { type: 'system', id: 'workflow-orchestrator', name: 'OpsWorkflowOrchestrator' },
        action: 'action.executed',
        target: { env: step.env, kind: 'step', ref: step.targetRef },
        ticketId: task.ticketId,
        taskId: task.id,
        approvalId: approvalRecord?.id || null,
        params: { stepIndex: step.stepIndex, stepId: step.id, capabilityId: step.capabilityId, command: step.command },
        result: { ok: true, exitCode: cleanResult.exitCode, diffSummary: snapshotDiff.summary },
        evidenceRefs: activeBackupId ? [`backup:${activeBackupId}`] : [],
      })
    }

    // All steps completed!
    task = this.store.workflows.updateTaskState(taskId, {
      status: 'completed',
      checkpoint: {
        lastCompletedStepIndex: task.steps.length,
        completedAt: new Date().toISOString(),
      },
    })
    if (ticket) {
      this.store.updateTicketDiagnosis(ticket.id, 'resolved', {
        ...(ticket.diagnosis || {}),
        taskId: task.id,
        workflowStatus: 'completed',
        completedSteps: task.steps.length,
      })
    }
    return task
  }

  async _rollbackCompletedSteps(taskId, failedStep, client, failureReason) {
    const task = this.store.workflows.getTask(taskId)
    const candidates = [
      failedStep,
      ...task.steps.filter(s => s.stepIndex < failedStep.stepIndex && s.status === 'done' && s.phase === 'apply').reverse(),
    ]
    const seenCmds = new Set()
    const receipts = []

    for (const st of candidates) {
      const rbCmd = String(st.rollbackCommand || '').trim()
      if (!rbCmd || seenCmds.has(rbCmd)) continue
      if (st.id === failedStep.id && failureReason?.autoRolledBackBySandbox) {
        receipts.push({ stepId: st.id, command: rbCmd, ok: true, note: 'auto_rolled_back_by_sandbox_deadman_switch' })
        seenCmds.add(rbCmd)
        continue
      }
      seenCmds.add(rbCmd)
      let res = { ok: true, stdout: 'dry-rollback' }
      if (client) {
        // Check if rollback command is L0; if L1/L2, mint emergency system rollback grant bound to rollback audit
        const cls = await client.classifyCommand(rbCmd)
        let grant = null
        if (cls?.classification?.tier && cls.classification.tier !== 'L0_READONLY' && cls.classification.tier !== 'L3_FORBIDDEN') {
          grant = createApprovalGrantToken(client.sharedSecret, {
            approvalId: `rb-grant-${st.id}`,
            command: rbCmd,
            sandboxId: client.id,
            env: st.env,
            capabilityId: st.capabilityId,
            targetRef: st.targetRef,
            version: 'V2',
          })
        }
        const exec = await client.executeCommand(rbCmd, { approvalGrant: grant })
        res = { ok: Boolean(exec.ok), stdout: exec.execution?.stdout ?? '', exitCode: exec.execution?.exitCode ?? 0 }
      }
      receipts.push({ stepId: st.id, command: rbCmd, ...res })
      this.store.auditLedger.append({
        actor: { type: 'system', id: 'lockout-rollback', name: 'AutoRollbackEngine' },
        action: 'rollback.executed',
        target: { env: st.env, kind: 'step', ref: st.targetRef },
        ticketId: task.ticketId,
        taskId: task.id,
        params: { failedStepId: failedStep.id, rolledBackStepId: st.id, rollbackCommand: rbCmd },
        result: { ok: res.ok, summary: res.stdout || 'rollback executed' },
      })
    }
    return receipts
  }

  /**
   * HUMAN-ONLY Intervention on a workflow task/step: `takeover` | `modify_params` | `skip` | `rollback` (Issue #7).
   */
  async interveneTask({
    taskId,
    stepId = '',
    action,
    newCommand = '',
    newParams = null,
    operator = 'human-ui',
    comment = '',
  }) {
    const task = this.store.workflows.getTask(taskId)
    if (!task) throw new Error(`Task ${taskId} not found`)
    const step = stepId
      ? this.store.workflows.getStep(stepId)
      : task.steps.find(s => s.stepIndex === task.currentStepIndex) || task.steps[0]

    if (action === 'takeover') {
      const updated = this.store.workflows.updateTaskState(taskId, {
        status: 'taken_over',
        takenOverBy: operator,
      })
      this.store.auditLedger.append({
        actor: { type: 'human', id: operator, name: operator },
        action: 'task.human_takeover',
        target: { env: task.env, kind: 'task', ref: task.targetRef },
        ticketId: task.ticketId,
        taskId,
        params: { stepId: step?.id || null, comment },
        result: { ok: true, summary: `Task taken over by ${operator}` },
      })
      return updated
    }

    if (action === 'skip') {
      if (!step) throw new Error('Target step required for skip')
      this.store.workflows.updateStep(step.id, {
        status: 'skipped',
        executionResult: { skippedByHuman: true, operator, comment },
      })
      this.store.auditLedger.append({
        actor: { type: 'human', id: operator, name: operator },
        action: 'task.step_skipped',
        target: { env: step.env, kind: 'step', ref: step.targetRef },
        ticketId: task.ticketId,
        taskId,
        params: { stepId: step.id, stepIndex: step.stepIndex, comment },
        result: { ok: true, summary: `Step ${step.stepIndex} skipped by ${operator}` },
      })
      this.store.workflows.updateTaskState(taskId, { status: 'running' })
      return this.advanceTask(taskId)
    }

    if (action === 'modify_params') {
      if (!step) throw new Error('Target step required for modify_params')
      const updatedCmd = newCommand ? String(newCommand).trim() : step.command
      const updatedParams = newParams && typeof newParams === 'object' ? { ...step.params, ...newParams } : step.params
      const updatedEnv = updatedParams.env || step.env
      const updatedTarget = updatedParams.targetRef || step.targetRef

      // Re-evaluate Lockout Risk & Gate requirements under the new parameters!
      const newLockout = this.store.securityPolicy.evaluateLockoutRisk({
        capabilityId: step.capabilityId,
        command: updatedCmd,
        env: updatedEnv,
        targetRef: updatedTarget,
        params: updatedParams,
      })
      const newRiskTier = newLockout.requiredSafeguards?.fourEyes
        ? 'L3_CRITICAL'
        : (step.riskTier === 'L0_READONLY' && !newCommand ? 'L0_READONLY' : 'L2_HIGH_RISK')
      const newGateType = newLockout.requiredSafeguards?.fourEyes
        ? 'four_eyes'
        : (newRiskTier === 'L0_READONLY' ? 'none' : 'single_human')
      const newIdemKey = computeStepIdempotencyKey({
        taskId,
        stepIndex: step.stepIndex,
        capabilityId: step.capabilityId,
        targetRef: updatedTarget,
        command: updatedCmd,
        params: updatedParams,
      })

      // Invalidate any stale pending approval on this step so fresh risk & digest must be approved
      if (step.approvalId) {
        const oldApr = this.store.getApproval(step.approvalId)
        if (oldApr && (oldApr.status === 'pending' || oldApr.status === 'awaiting_second_approver')) {
          this.store.supersedeApproval(oldApr.id, operator, `Superseded by human parameter edit: ${comment}`)
        }
      }

      this.store.workflows.updateStep(step.id, {
        command: updatedCmd,
        params: updatedParams,
        env: updatedEnv,
        targetRef: updatedTarget,
        riskTier: newRiskTier,
        lockoutEval: newLockout,
        gateType: newGateType,
        approvalId: null,
        idempotencyKey: newIdemKey,
        status: 'ready',
      })

      this.store.auditLedger.append({
        actor: { type: 'human', id: operator, name: operator },
        action: 'task.step_params_modified',
        target: { env: updatedEnv, kind: 'step', ref: updatedTarget },
        ticketId: task.ticketId,
        taskId,
        params: { stepId: step.id, updatedCmd, updatedParams, newRiskTier, newGateType, comment },
        result: { ok: true, summary: `Step parameters modified & risk re-evaluated (${newRiskTier} / ${newGateType})` },
      })

      this.store.workflows.updateTaskState(taskId, { status: 'running', takenOverBy: null })
      return this.advanceTask(taskId)
    }

    if (action === 'rollback') {
      const ticket = task.ticketId ? this.store.getTicket(task.ticketId) : null
      const client = this.service._getSandboxClientById(ticket?.sandboxId || '')
      const targetStep = step || task.steps[task.steps.length - 1]
      const receipts = await this._rollbackCompletedSteps(taskId, targetStep, client, { manualRollback: true, operator, comment })
      if (step) {
        this.store.workflows.updateStep(step.id, {
          status: 'rolled_back',
          executionResult: { manualRollbackBy: operator, comment, receipts },
        })
      }
      const updated = this.store.workflows.updateTaskState(taskId, { status: 'rolled_back' })
      if (ticket) {
        this.store.updateTicketDiagnosis(ticket.id, 'rolled_back', {
          ...(ticket.diagnosis || {}),
          manualRollbackBy: operator,
          rollbackReceipts: receipts,
        })
      }
      return updated
    }

    throw new Error(`Unsupported workflow intervention action: ${action}`)
  }
}
