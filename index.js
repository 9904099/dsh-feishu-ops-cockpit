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

  // 0. Bind the DSH host LLM & Multimodal Attachment gateway plus Workspace/Session controllers
  //    so the Ops Cockpit can freely select models, inspect Feishu images natively, and spawn
  //    dedicated independent-directory DSH Conversations for human SRE collaboration.
  service.attachModelGateway({
    getLlm: () => ctx.get?.('llm') ?? null,
    getSelection: () => ctx.get?.('agentDefaultModel')?.currentSelection?.() ?? null,
    getAttachments: () => ctx.get?.('attachments') ?? null,
  })
  service.attachDshControllers({
    getWorkspaceController: () => ctx.get?.('workspaceController') ?? null,
    getSessionController: () => ctx.get?.('sessionController') ?? null,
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

  // 2. Inject Virtual Ops Engineer Project Memory & Verified Redlines into DSH System Prompt
  ctx.inject(['systemPrompt'], (promptCtx) => {
    if (typeof promptCtx.systemPrompt?.section !== 'function') return
    promptCtx.effect(() => promptCtx.systemPrompt.section({
      name: 'feishu-ops-cockpit:learned-rules',
      order: 9000,
      interpolate: false,
      text: () => {
        const engineer = store.getEngineerProfile()
        const projects = store.listProjects()
        const mem = store.recallMemory('')
        const projectRedlines = projects.flatMap(p => store.listProjectRedlines(p.id).map(r => `- [${p.name}] ${r.ruleText}`))
        const rules = [...projectRedlines, ...(mem.envFacts ?? []).map(f => `- ${f.ruleText}`)].slice(0, 10)
        if (rules.length === 0 && projects.length === 0) return ''
        return [
          '<ops_cockpit_memory>',
          `Virtual Ops Engineer "${engineer.name}" (${engineer.roleTitle}) is active across ${projects.length} project(s): ${projects.map(p => `${p.name}[${p.id}]`).join(', ') || 'none yet'}.`,
          'Before diagnosing or modifying servers/containers, inspect project memory via `ops_project_manage` and `ops_memory_recall`.',
          'When you discover new project topology, SOPs, or human Ops corrections, persist them via `ops_project_manage` (mode="induct") or `ops_learning_record`.',
          ...(rules.length > 0 ? ['Verified Project & Ops Redlines:', ...rules] : []),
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
          void service.feishuConnector.reconcileWsConnection().catch(() => {})
          return { ok: true, value: saved }
        }
        if (endpoint === 'feishu-qr-start') {
          const res = await service.feishuConnector.startQrBinding({
            botName: args.botName || 'DSH 运维工单智能体',
            existingAppId: args.existingAppId || '',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'feishu-qr-status') {
          return { ok: true, value: service.feishuConnector.getQrBindingStatus() }
        }
        if (endpoint === 'feishu-qr-cancel') {
          return { ok: true, value: service.feishuConnector.cancelQrBinding() }
        }
        if (endpoint === 'feishu-user-oauth-start') {
          return { ok: true, value: await service.feishuConnector.startUserDirectoryAuth() }
        }
        if (endpoint === 'feishu-user-oauth-cancel') {
          return { ok: true, value: service.feishuConnector.cancelUserDirectoryAuth() }
        }
        if (endpoint === 'feishu-search-users') {
          return { ok: true, value: await service.feishuConnector.searchFeishuUsers(args.keyword || '') }
        }
        if (endpoint === 'feishu-sync-chats') {
          return { ok: true, value: await service.feishuConnector.syncDiscoverableChats() }
        }
        if (endpoint === 'feishu-toggle-monitor') {
          if (Array.isArray(args.items)) {
            return { ok: true, value: store.batchSetFeishuChatsMonitored(args.items) }
          }
          const updated = store.setFeishuChatMonitored(args.targetKey, Boolean(args.monitored))
          return { ok: true, value: updated }
        }
        if (endpoint === 'feishu-add-target') {
          const rawId = String(args.id || '').trim()
          if (!rawId) throw new Error('请输入飞书群 Chat ID (oc_...) 或用户 OpenID (ou_...)')
          const chatType = args.chatType === 'p2p' || rawId.startsWith('ou_') ? 'p2p' : 'group'
          const target = store.upsertFeishuChatTarget({
            targetKey: chatType === 'p2p' && rawId.startsWith('ou_') ? `p2p_user:${rawId}` : `chat:${rawId}`,
            chatId: rawId.startsWith('oc_') ? rawId : '',
            chatType,
            userOpenId: rawId.startsWith('ou_') ? rawId : '',
            name: String(args.name || '').trim() || (chatType === 'p2p' ? `私聊 · ${rawId}` : `飞书群 · ${rawId}`),
            monitored: args.monitored !== false,
            source: 'manual',
          })
          store.setFeishuChatMonitored(target.targetKey, args.monitored !== false)
          return { ok: true, value: store.listFeishuChatTargets() }
        }
        if (endpoint === 'accept-ticket') {
          const res = await service.acceptTicket({
            ticketId: args.ticketId,
            projectId: args.projectId,
            ticketType: args.ticketType,
            priority: args.priority,
            sendAcceptAck: args.sendAcceptAck,
            operatorNote: args.operatorNote || '',
            title: args.title || '',
            reviewer: 'human-cockpit-ui',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'confirm-execute-ticket') {
          const res = await service.confirmExecuteTicket({
            ticketId: args.ticketId,
            customReplyText: args.customReplyText || '',
            customCommands: Array.isArray(args.customCommands) ? args.customCommands : null,
            keepInteractive: Boolean(args.keepInteractive),
            applyInductionIds: args.applyInductionIds,
            operator: 'human-cockpit-ui',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'reopen-ticket') {
          const res = await service.reopenTicket({
            ticketId: args.ticketId,
            actorName: args.actorName || '值班运维',
            actorId: 'human-cockpit-ui',
            reason: args.reason || '运维工作台重开继续处理',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'ticket-requester-feedback') {
          if (args.feedback === 'resolved') {
            const res = await service.acknowledgeTicketResolved({
              ticketId: args.ticketId,
              responderName: args.responderName || '需求方',
              responderOpenId: 'cockpit-preview',
            })
            return { ok: true, value: res }
          }
          if (args.feedback === 'confirm_choice') {
            const res = await service.handleRequesterConfirmationReply({
              ticketId: args.ticketId,
              responderName: args.responderName || '需求方',
              choiceLabel: args.choiceLabel || '确认继续执行',
              freeText: args.freeText || '',
            })
            return { ok: true, value: res }
          }
          throw new Error(`Unsupported feedback action: ${args.feedback}`)
        }
        if (endpoint === 'ticket-update-meta') {
          const updated = store.updateTicketLifecycle(args.ticketId, {
            ...(args.projectId !== undefined ? { projectId: args.projectId } : {}),
            ...(args.ticketType !== undefined ? { ticketType: args.ticketType } : {}),
            ...(args.priority !== undefined ? { priority: args.priority } : {}),
            ...(args.title !== undefined ? { title: args.title } : {}),
            ...(args.sandboxId !== undefined ? { sandboxId: args.sandboxId } : {}),
          })
          return { ok: true, value: updated }
        }
        if (endpoint === 'ticket-create') {
          const res = await service.createManualOpsTicket({
            title: args.title,
            detail: args.detail || '',
            projectId: args.projectId || '',
            ticketType: args.ticketType || '',
            priority: args.priority || '',
            sandboxId: args.sandboxId || '',
            autoAccept: Boolean(args.autoAccept),
            operator: 'human-cockpit-ui',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'ticket-induction-stage') {
          const res = store.stageTicketInduction({
            ticketId: args.ticketId,
            projectId: args.projectId || '',
            kind: args.kind || 'dossier_note',
            title: args.title,
            summary: args.summary || '',
            payload: args.payload || {},
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'ticket-induction-apply') {
          const res = service.applyTicketInductionItems({
            ticketId: args.ticketId,
            inductionIds: Array.isArray(args.inductionIds) ? args.inductionIds : null,
            projectId: args.projectId || '',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'ticket-induction-dismiss') {
          const res = service.dismissTicketInduction({ inductionId: args.inductionId })
          return { ok: true, value: res }
        }
        if (endpoint === 'ticket-to-patrol') {
          const res = service.convertTicketToPatrol({
            ticketId: args.ticketId,
            name: args.name || '',
            kind: args.kind || '',
            url: args.url || '',
            command: args.command || '',
            intervalSec: args.intervalSec || 180,
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'engineer-profile-save') {
          const res = service.saveEngineerProfile(args.patch || {})
          return { ok: true, value: res }
        }
        if (endpoint === 'project-guided-chat') {
          const res = await service.runGuidedOnboardingChat({
            projectId: args.projectId || '',
            userText: args.userText || '',
            engineerName: args.engineerName || '',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'project-upsert') {
          const res = service.upsertProjectWithSync(args.project || args)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-delete') {
          const res = store.deleteProject(args.projectId)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-auto-scan') {
          const res = await service.scanProjectEnvironment({
            projectId: args.projectId,
            sandboxId: args.sandboxId || '',
            extraDomains: Array.isArray(args.extraDomains) ? args.extraDomains : [],
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'project-import-docs') {
          const res = await service.importProjectDocs({
            projectId: args.projectId,
            rawText: args.rawText || '',
            sourceLabel: args.sourceLabel || 'manual_import',
            localDirPath: args.localDirPath || '',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'project-asset-upsert') {
          const res = store.upsertProjectAsset(args)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-asset-delete') {
          const res = store.deleteProjectAsset(args.assetId)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-sop-upsert') {
          const res = store.upsertProjectSop(args)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-sop-delete') {
          const res = store.deleteProjectSop(args.sopId)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-redline-upsert') {
          const res = store.upsertProjectRedline(args)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-redline-delete') {
          const res = store.deleteProjectRedline(args.redlineId)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-patrol-upsert') {
          const res = store.upsertProjectPatrol(args)
          return { ok: true, value: res }
        }
        if (endpoint === 'project-patrol-delete') {
          const res = store.deleteProjectPatrol(args.patrolId)
          return { ok: true, value: res }
        }
        if (endpoint === 'send-requester-confirmation') {
          const res = await service.sendRequesterConfirmation({
            ticketId: args.ticketId,
            question: args.question || '',
            options: Array.isArray(args.options) ? args.options : [],
            operator: 'human-cockpit-ui',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'dismiss-ticket') {
          const res = service.dismissTicket({
            ticketId: args.ticketId,
            reason: args.reason || '',
            operator: 'human-cockpit-ui',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'run-patrol') {
          const res = await service.runSilentPatrol({ projectId: args.projectId || '' })
          return { ok: true, value: res }
        }
        if (endpoint === 'dispatch-ticket') {
          const res = await service.submitExternalTrigger({
            source: 'cockpit-ui',
            isExplicitMention: true,
            sandboxId: args.sandboxId || '',
            title: String(args.title || '运维驾驶舱手动发起诊断'),
            observedPayload: { observed_text: String(args.title || ''), note: args.detail || '' },
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'chat-workbench') {
          const res = await service.chatInWorkbench({
            ticketId: args.ticketId || '',
            text: args.text || '',
            sandboxId: args.sandboxId || '',
            projectId: args.projectId || '',
          })
          return { ok: true, value: res }
        }
        if (endpoint === 'simulate-alert') {
          const res = await service.ingestAlertWebhookTicket({
            sandboxId: args.sandboxId || '',
            projectId: args.projectId || '',
            title: String(args.title || 'Alertmanager: HighDiskAndLogUsage (/var/log > 85%)'),
            payload: args.payload || { alertname: 'HighDiskLogGrowth', severity: 'warning' },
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
        if (endpoint === 'select-cockpit-model') {
          const cockpitModel = {
            mode: args.mode === 'custom' && args.provider && args.model ? 'custom' : 'default',
            provider: String(args.provider || ''),
            model: String(args.model || ''),
            reasoningEffort: String(args.reasoningEffort || ''),
          }
          store.updateSettings({ cockpitModel }, 'human')
          return { ok: true, value: await service.modelOps.listAvailableModels() }
        }
        if (endpoint === 'open-dsh-ops-session') {
          if (args.feishuRecordId) {
            const res = await service.dshBridge.createSessionFromFeishuMessage(args.feishuRecordId, service)
            return { ok: true, value: res }
          }
          if (args.ticketId) {
            const res = await service.dshBridge.ensureSessionForTicket(args.ticketId, { seedPrompt: true })
            return { ok: true, value: { ticketId: args.ticketId, ...res } }
          }
          throw new Error('ticketId or feishuRecordId is required')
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

          const intake = await service.ingestAlertWebhookTicket({
            sandboxId: payload.sandboxId || '',
            projectId: payload.projectId || '',
            title: String(title).slice(0, 180),
            payload,
          })
          writeJson(res, 200, { ok: true, intake, admission: { admitted: intake.created, ticketId: intake.ticketId, deduplicated: Boolean(intake.deduplicated) } })
        } catch (err) {
          writeJson(res, 400, { ok: false, error: String(err?.message ?? err) })
        }
      },
    }), 'feishu-ops-cockpit: alertmanager webhook')
  })
}
