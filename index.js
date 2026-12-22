import { OpsCockpitStore } from './src/store.js'
import { OpsCockpitService } from './src/service.js'
import { handleFeishuHttpEvent } from './src/feishu.js'
import { buildOpsTools } from './src/tools.js'

export const name = 'feishu-ops-cockpit'

function readHttpBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > maxBytes) {
        reject(new Error('Body too large'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function writeJson(res, status, data) {
  if (res.destroyed) return
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(data))
}

/**
 * Host entry point for `@local/dsh-feishu-ops-cockpit`.
 */
export async function apply(ctx) {
  const store = new OpsCockpitStore()
  const service = new OpsCockpitService(store, ctx.logger ?? console)
  service.startBackgroundLoops()

  // 0. Bind the DSH host LLM gateway so the cockpit acts as a real model-driven Ops employee.
  // Only availability is probed here; model calls happen per demand/diagnosis and every
  // call's provider-reported usage is written to the cockpit-owned `token_usage` ledger.
  service.attachModelGateway({
    getLlm: () => ctx.get?.('llm') ?? null,
    getSelection: () => ctx.get?.('agentDefaultModel')?.currentSelection?.() ?? null,
  })

  ctx.effect(() => () => {
    service.stopBackgroundLoops()
    store.close()
  }, 'feishu-ops-cockpit: lifecycle')

  // 1. Register Agent Tools for Cockpit self-evolution, Sandbox diagnosis & Continual Learning
  const tools = await buildOpsTools(service)
  ctx.inject(['tools'], (toolCtx) => {
    for (const tool of tools) {
      toolCtx.tools.register(tool)
    }
  })

  // 2. Inject verified Human-Taught Ops Iron-Rules into DSH System Prompt
  ctx.inject(['systemPrompt'], (promptCtx) => {
    if (typeof promptCtx.systemPrompt?.section !== 'function') return
    promptCtx.effect(() => promptCtx.systemPrompt.section({
      name: 'feishu-ops-cockpit:learned-rules',
      order: 9000,
      interpolate: false,
      text: () => {
        const mem = store.recallMemory('')
        const rules = (mem.envFacts ?? []).slice(0, 8).map(f => `- ${f.ruleText}`)
        if (rules.length === 0) return ''
        return [
          '<ops_cockpit_memory>',
          'Feishu Proactive Ops Cockpit is active. Before diagnosing servers/containers, read `ops_cockpit_read` and `ops_memory_recall`.',
          'When you discover new monitoring blind spots or receive human Ops corrections, evolve the cockpit (`ops_cockpit_evolve`) and persist lessons (`ops_learning_record`).',
          'Verified Human Ops Rules:',
          ...rules,
          '</ops_cockpit_memory>',
        ].join('\n')
      },
    }), 'feishu-ops-cockpit: system prompt memory')
  })

  // 3. Register Authenticated Browser UI RPC Channel (`/ops-cockpit/*`)
  ctx.inject(['connection'], (connCtx) => {
    connCtx.connection.rpc.handle('/ops-cockpit', async (endpoint, payload) => {
      try {
        const args = (payload && typeof payload === 'object') ? payload : {}

        if (endpoint === 'overview') {
          return { ok: true, value: await service.getDashboardOverview({ refreshProbes: args.refreshProbes !== false }) }
        }
        if (endpoint === 'save-settings') {
          const saved = store.updateSettings(args.patch || {}, 'human')
          service.rearmPatrolTimer()
          return { ok: true, value: saved }
        }
        if (endpoint === 'run-patrol') {
          const res = await service.runSilentPatrol()
          return { ok: true, value: res }
        }
        if (endpoint === 'dispatch-ticket') {
          const res = await service.submitExternalTrigger({
            source: 'cockpit-ui',
            isExplicitMention: true,
            sandboxId: args.sandboxId || '',
            title: String(args.title || '运维驾驶舱手动发起诊断'),
            observedPayload: { note: args.detail || '' },
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'simulate-alert') {
          const res = await service.submitExternalTrigger({
            source: 'alert-webhook',
            isExplicitMention: false,
            sandboxId: args.sandboxId || '',
            title: String(args.title || 'Alertmanager: HighDiskAndLogUsage (/var/log > 85%)'),
            observedPayload: args.payload || { alertname: 'HighDiskLogGrowth', severity: 'warning' },
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'evolve-cockpit') {
          const updated = store.evolveCockpit({
            actor: 'human',
            rationale: args.rationale || '人工在驾驶舱调整监控面板配置',
            operations: args.operations || [],
          })
          return { ok: true, value: updated }
        }
        if (endpoint === 'rollback-cockpit') {
          const updated = store.rollbackCockpit(args.targetVersion, 'human')
          return { ok: true, value: updated }
        }
        if (endpoint === 'decide-approval') {
          const res = await service.decideApproval({
            approvalId: args.approvalId,
            decision: args.decision,
            reviewer: 'human-cockpit-ui',
            comment: args.comment || '',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'record-learning') {
          const res = store.recordLearning({ ...args, author: 'human' })
          return { ok: true, value: res }
        }
        if (endpoint === 'promote-runbook') {
          const res = store.promoteRunbook(args.runbookId, args.status || 'verified', 'human')
          return { ok: true, value: res }
        }
        if (endpoint === 'verify-fact') {
          const res = store.verifyEnvFact(args.factId, Boolean(args.verified), 'human')
          return { ok: true, value: res }
        }
        if (endpoint === 'targets') {
          if (args.action === 'resolve') {
            return { ok: true, value: store.targets.resolveOpsTarget(args.text || '') }
          }
          if (args.action === 'upsert') {
            return { ok: true, value: store.targets.upsertTarget(args.target || {}) }
          }
          if (args.action === 'snapshot') {
            return {
              ok: true,
              value: store.targets.recordConfigSnapshot({
                targetId: args.targetId,
                snapshotData: args.snapshotData || {},
                capturedBy: 'human-cockpit-ui',
              }),
            }
          }
          if (args.action === 'export-catalog') {
            return { ok: true, value: { markdown: store.targets.exportCatalogMarkdown(), targets: store.targets.listTargets() } }
          }
          return {
            ok: true,
            value: {
              targets: store.targets.listTargets({ env: args.env || '', kind: args.kind || '', query: args.query || '' }),
              facts: store.targets.listTargetFacts({ status: args.factStatus || '', limit: 40 }),
            },
          }
        }
        if (endpoint === 'review-target-fact') {
          const res = store.targets.reviewTargetFact(args.factId, args.decision || 'verify', 'human-cockpit-ui')
          store.auditLedger.append({
            actor: { type: 'human', id: 'human-cockpit-ui', name: 'human-cockpit-ui' },
            action: `learning.target_fact_${args.decision || 'verify'}`,
            target: { env: res.env, kind: res.targetKind, ref: res.targetId || res.subjectName },
            params: { factId: res.id, factKey: res.factKey },
            result: { ok: true, status: res.status },
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'start-workflow') {
          const env = args.env || 'sandbox-local'
          const targetRef = args.targetRef || 'sandbox-primary'
          const admission = store.admitTrigger({
            source: 'cockpit-ui',
            isExplicitMention: true,
            title: args.title || `[编排任务] ${args.templateId} (${targetRef})`,
            observedPayload: { requestedBy: 'human-cockpit-ui', templateId: args.templateId },
            demandOrder: {
              isOpsDemand: true,
              intent: args.templateId === 'tpl-credential-rotation' ? 'rotate_credential' : 'change',
              category: args.templateId === 'tpl-domain-switch' ? 'certificate' : 'security',
              environment: [env],
              targets: [{ kind: 'target', ref: targetRef, name: targetRef }],
              impact: 'reversible',
              skipDefaultDiagnosisOutbox: true,
            },
          })
          const task = await service.orchestrator.startTemplateTask({
            ticketId: admission.ticketId,
            templateId: args.templateId || 'tpl-generic-guarded-change',
            title: args.title || `${args.templateId} · ${targetRef}`,
            env,
            targetRef,
            authorizedEnvs: [env],
            commandOverride: args.command || '',
            params: args.params || {},
          })
          return { ok: true, value: { ticketId: admission.ticketId, task } }
        }
        if (endpoint === 'resume-workflow') {
          const task = await service.orchestrator.advanceTask(args.taskId)
          return { ok: true, value: task }
        }
        if (endpoint === 'intervene-workflow') {
          const task = await service.orchestrator.interveneTask({
            taskId: args.taskId,
            stepId: args.stepId || '',
            action: args.action,
            newCommand: args.newCommand || '',
            newParams: args.newParams || null,
            operator: args.operator || 'human-cockpit-ui',
            comment: args.comment || '',
          })
          return { ok: true, value: task }
        }
        if (endpoint === 'revoke-secret-consumer') {
          const binding = store.securityPolicy.revokeSecretConsumer(args.secretRef, args.consumer, 'human-cockpit-ui')
          store.auditLedger.append({
            actor: { type: 'human', id: 'human-cockpit-ui', name: 'human-cockpit-ui' },
            action: 'security.secret_consumer_revoked',
            target: { env: binding?.env || '', kind: 'secret_ref', ref: args.secretRef },
            params: { secretRef: args.secretRef, consumer: args.consumer },
            result: { ok: true, status: 'revoked' },
          })
          return { ok: true, value: binding }
        }
        if (endpoint === 'audit-query') {
          return {
            ok: true,
            value: {
              chainIntegrity: store.auditLedger.verifyChainIntegrity(),
              events: store.auditLedger.queryEvents(args),
            },
          }
        }
        if (endpoint === 'archive-audit') {
          const dateStr = args.date || new Date().toISOString().slice(0, 10)
          const archived = store.auditLedger.archiveDailyEvents(dateStr)
          const verified = store.auditLedger.crossVerifyArchive(dateStr)
          return { ok: true, value: { archived, verified } }
        }
        if (endpoint === 'export-postmortem') {
          const pm = service.exportPostmortem(args.ticketId)
          return { ok: true, value: pm }
        }
        if (endpoint === 'test-feishu') {
          const res = await service.notifyFeishu({
            headerTitle: '飞书主动运维驾驶舱连通性测试',
            template: 'green',
            lines: [
              '✅ **DSH 飞书主动运维插件连接正常**',
              `当前准入模式：\`${store.getSettings().admissionMode}\` | 驾驶舱版本：\`v${store.getCurrentCockpit().version}\``,
              '可在群内 `@机器人` 发起排障、发送 `/status` 查看态势，或使用 `/teach <规则>` 现场教学。',
            ],
          })
          return { ok: true, value: res }
        }

        return {
          ok: false,
          error: { code: 'ops-cockpit/unknown-method', message: `Unknown RPC method: ${endpoint}`, details: {} },
        }
      } catch (err) {
        return {
          ok: false,
          error: { code: 'ops-cockpit/failed', message: String(err?.message ?? err), details: {} },
        }
      }
    })
  })

  // 4. Register Anonymous External Webhooks on `ctx.webServer` (Feishu Events + Prometheus/Alertmanager Alerts)
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: '/webhooks/feishu-ops/events',
      auth: 'anonymous',
      handler: async (req, res) => {
        if (req.method !== 'POST') return writeJson(res, 405, { error: 'Method Not Allowed' })
        try {
          const raw = await readHttpBody(req)
          const parsed = raw ? JSON.parse(raw) : {}
          const out = await handleFeishuHttpEvent(service, parsed)
          writeJson(res, out.status, out.payload)
        } catch (err) {
          writeJson(res, 400, { error: String(err?.message ?? err) })
        }
      },
    }), 'feishu-ops-cockpit: feishu event webhook')

    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: '/webhooks/feishu-ops/alerts',
      auth: 'anonymous',
      handler: async (req, res) => {
        if (req.method !== 'POST') return writeJson(res, 405, { error: 'Method Not Allowed' })
        try {
          const settings = store.getSettings({ maskSecrets: false })
          const expectedSecret = settings.alertWebhookSecret
          const providedSecret = req.headers['x-ops-alert-token']
            || (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
          if (!expectedSecret || providedSecret !== expectedSecret) {
            store.appendAudit('security', 'alert-webhook', 'invalid_alert_token', {})
            return writeJson(res, 401, { ok: false, error: 'Unauthorized alert webhook token' })
          }
          const raw = await readHttpBody(req)
          const payload = raw ? JSON.parse(raw) : {}
          const firstAlert = Array.isArray(payload.alerts) ? payload.alerts[0] : null
          const title = firstAlert
            ? `[Alertmanager] ${firstAlert.labels?.alertname || 'Alert'}: ${firstAlert.annotations?.summary || firstAlert.annotations?.description || ''}`
            : (payload.title || payload.ruleName || 'External Monitoring Alert')

          const admission = await service.submitExternalTrigger({
            source: 'alert-webhook',
            isExplicitMention: false,
            sandboxId: payload.sandboxId || '',
            title: String(title).slice(0, 180),
            observedPayload: payload,
          })
          writeJson(res, 200, { ok: true, admission })
        } catch (err) {
          writeJson(res, 400, { ok: false, error: String(err?.message ?? err) })
        }
      },
    }), 'feishu-ops-cockpit: alertmanager webhook')
  })
}
