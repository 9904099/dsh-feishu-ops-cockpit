import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { redactSensitiveData } from './audit-ledger.js'

/**
 * Bridges Feishu Ops demands and Cockpit incidents into real interactive DSH Conversations
 * backed by a dedicated, isolated Operations Working Directory (`ops-workspace`), so human
 * SREs can jump directly from the Monitoring Cockpit into a live DSH session and collaborate
 * with the AI without polluting any software development workspace.
 */
export class OpsDshSessionBridge {
  constructor({ store, modelOps, logger = console }) {
    this.store = store
    this.modelOps = modelOps
    this.logger = logger
    this.controllers = null
    this._cachedWorkspaceId = null
    this._cachedWorkspacePath = ''
  }

  attachControllers(controllers) {
    this.controllers = controllers
  }

  resolveOpsWorkspaceDir() {
    const configured = this.store.getSettings?.({ maskSecrets: false })?.opsWorkspaceDir
    if (typeof configured === 'string' && configured.trim()) {
      return configured.trim()
    }
    if (this.store.dbPath && this.store.dbPath !== ':memory:') {
      return join(dirname(this.store.dbPath), 'ops-workspace')
    }
    const base = process.env.DSH_HOME || join(homedir(), '.dsh')
    return join(base, 'ops-workspaces', 'feishu-ops')
  }

  _writeIncidentWorkspaceBrief(workspaceDir, ticket, extraContext = '') {
    try {
      const incidentsDir = join(workspaceDir, 'incidents')
      mkdirSync(incidentsDir, { recursive: true })

      // Ensure an AGENTS.md / README.md exists in the isolated Ops workspace so any DSH session opened here knows its role
      const readmePath = join(workspaceDir, 'OPS_WORKSPACE.md')
      writeFileSync(readmePath, [
        '# 飞书运维独立协同工作区 (Isolated SRE Ops Workspace)',
        '',
        '本目录是 **飞书主动运维驾驶舱 (`dsh-feishu-ops-cockpit`)** 的独立工作目录，与业务研发代码库完全隔离。',
        '- `incidents/<ticketId>.md`：每条从飞书或监控告警转入的运维现场上下文、黄金四大指标快照与智能体初筛记录；',
        '- 在本工作区打开的 DSH 会话可直接调用 `ops_cockpit_read`、`ops_sandbox_diagnose`、`ops_target_query`、`ops_audit_query`、`ops_cockpit_evolve` 等原生工具与人类 SRE 协同排障。',
      ].join('\n'), 'utf8')

      const knownSecrets = this.store.collectKnownSecrets?.() || []
      const latestSnap = this.store.latestSnapshots.get(ticket.sandboxId)?.snapshot || null
      const briefPath = join(incidentsDir, `${ticket.id}.md`)
      const lines = [
        `# 运维协同现场单 — \`${ticket.id}\``,
        '',
        `- **创建时间**：${ticket.createdAt}`,
        `- **来源渠道**：\`${ticket.source}\` (发送人: \`${ticket.senderId || 'system'}\`, 群聊: \`${ticket.chatId || '-'}\`)`,
        `- **目标沙箱**：\`${ticket.sandboxId}\``,
        `- **当前状态**：\`${ticket.status}\``,
        '',
        '## 1. 原始飞书诉求 / 告警内容',
        `> ${redactSensitiveData(ticket.observedPayload?.observed_text || ticket.title, knownSecrets)}`,
        '',
        latestSnap?.metrics ? [
          '## 2. 现场黄金四大指标快照 (Four Golden Signals)',
          `- **延迟 (Latency)**：探针响应 \`${latestSnap.metrics['golden.latency_ms'] ?? '-'} ms\` / 控制面 RTT \`${latestSnap.metrics['golden.rtt_ms'] ?? '-'} ms\``,
          `- **流量 (Traffic)**：活跃 TCP 连接 \`${latestSnap.metrics['golden.traffic_conns'] ?? 0}\` / 监听端口 \`${latestSnap.metrics['net.listening_sockets'] ?? 0}\` / RX \`${latestSnap.metrics['golden.traffic_rx_kbps'] ?? 0} KB/s\` / TX \`${latestSnap.metrics['golden.traffic_tx_kbps'] ?? 0} KB/s\``,
          `- **错误 (Errors)**：异常信号 \`${latestSnap.metrics['golden.error_signals'] ?? 0}\` (僵尸进程 \`${latestSnap.metrics['errors.zombie_procs'] ?? 0}\` / 失败探针 \`${latestSnap.metrics['errors.failed_probes'] ?? 0}\`)`,
          `- **饱和度 (Saturation)**：峰值 \`${latestSnap.metrics['golden.saturation_pct'] ?? '-'}%\` (CPU \`${latestSnap.metrics['cpu.load_pct']}%\` · 内存 \`${latestSnap.metrics['mem.used_pct']}%\` · 根磁盘 \`${latestSnap.metrics['disk.root_used_pct']}%\` · Inode \`${latestSnap.metrics['disk.root_inode_pct']}%\`)`,
          '',
        ].join('\n') : '',
        ticket.diagnosis?.rootCause ? [
          '## 3. 运维智能体初筛结论',
          redactSensitiveData(ticket.diagnosis.rootCause, knownSecrets),
          '',
        ].join('\n') : '',
        extraContext ? `## 4. 近期飞书群对话上下文\n${redactSensitiveData(extraContext, knownSecrets)}\n` : '',
      ].filter(Boolean).join('\n')

      writeFileSync(briefPath, lines, 'utf8')
      return briefPath
    } catch (err) {
      this.logger.warn?.(`[feishu-ops-cockpit] failed to write ops workspace brief: ${String(err?.message ?? err)}`)
      return null
    }
  }

  async ensureOpsWorkspace() {
    const workspaceDir = this.resolveOpsWorkspaceDir()
    mkdirSync(workspaceDir, { recursive: true })

    const wsCtrl = this.controllers?.getWorkspaceController?.() ?? null
    if (!wsCtrl || typeof wsCtrl.create !== 'function') {
      return { workspaceId: null, workspacePath: workspaceDir, hostIntegrated: false }
    }

    if (this._cachedWorkspaceId && this._cachedWorkspacePath === workspaceDir) {
      return { workspaceId: this._cachedWorkspaceId, workspacePath: workspaceDir, hostIntegrated: true }
    }

    try {
      const created = await wsCtrl.create({ path: workspaceDir })
      const workspaceId = created?.workspace?.workspaceId || created?.workspace?.id || null
      if (workspaceId && created?.created && typeof wsCtrl.rename === 'function') {
        await wsCtrl.rename({ workspaceId, title: '飞书运维工作台 (Ops)' }).catch(() => {})
      }
      this._cachedWorkspaceId = workspaceId
      this._cachedWorkspacePath = workspaceDir
      return { workspaceId, workspacePath: workspaceDir, hostIntegrated: Boolean(workspaceId) }
    } catch (err) {
      this.logger.warn?.(`[feishu-ops-cockpit] workspaceController.create fallback: ${String(err?.message ?? err)}`)
      return { workspaceId: null, workspacePath: workspaceDir, hostIntegrated: false }
    }
  }

  /**
   * Create or reuse a real DSH Conversation bound to the independent Ops working directory
   * for a given ticket, applying the Cockpit's chosen model and seeding context.
   */
  async ensureSessionForTicket(ticketId, { seedPrompt = true, forceCreate = false } = {}) {
    const ticket = typeof ticketId === 'string' ? this.store.getTicket(ticketId) : ticketId
    if (!ticket) throw new Error('Ticket not found for DSH session creation')

    const ws = await this.ensureOpsWorkspace()
    const recentMsgs = this.store.listFeishuMessages({ chatId: ticket.chatId || '', limit: 10 })
    const chatContext = recentMsgs.map(m => `[${String(m.createdAt || '').slice(11, 19)}] ${m.senderName}: ${m.contentText}`).join('\n')
    const briefPath = this._writeIncidentWorkspaceBrief(ws.workspacePath, ticket, chatContext)

    if (ticket.dshSessionId && !forceCreate) {
      return {
        sessionId: ticket.dshSessionId,
        workspaceId: ws.workspaceId,
        workspacePath: ws.workspacePath,
        briefPath,
        reused: true,
      }
    }

    const sessCtrl = this.controllers?.getSessionController?.() ?? null
    if (!sessCtrl || typeof sessCtrl.create !== 'function') {
      // Standalone / non-host fallback: workspace directory & incident brief are still prepared on disk
      return {
        sessionId: null,
        workspaceId: ws.workspaceId,
        workspacePath: ws.workspacePath,
        briefPath,
        hostSessionAvailable: false,
      }
    }

    const createReq = ws.workspaceId ? { workspaceId: ws.workspaceId } : { cwd: ws.workspacePath }
    const created = await sessCtrl.create(createReq)
    const sessionId = created?.sessionId
    if (!sessionId) throw new Error('DSH sessionController.create returned no sessionId')

    const cleanTitle = `[飞书运维] ${String(ticket.title || ticket.id).replace(/\s+/g, ' ').slice(0, 46)}`
    if (typeof sessCtrl.rename === 'function') {
      await sessCtrl.rename({ sessionId, title: cleanTitle }).catch(() => {})
    }

    // Apply Cockpit's custom selected model onto this DSH Ops Session if configured
    const chosen = this.modelOps?.resolveSelection?.()
    if (chosen?.provider && chosen?.model && chosen.source === 'cockpit-custom' && typeof sessCtrl.selectModel === 'function') {
      await sessCtrl.selectModel({
        sessionId,
        provider: chosen.provider,
        model: chosen.model,
        ...(chosen.reasoningEffort ? { reasoningEffort: chosen.reasoningEffort } : {}),
      }).catch(() => {})
    }

    this.store.bindTicketDshSession(ticket.id, {
      dshSessionId: sessionId,
      dshWorkspacePath: ws.workspacePath,
    })

    if (seedPrompt) {
      const promptText = [
        `这是来自飞书的运维协同需求（工单 \`${ticket.id}\`，独立工作目录：\`${ws.workspacePath}\`）：`,
        `> ${ticket.observedPayload?.observed_text || ticket.title}`,
        briefPath ? `\n现场黄金四大指标快照与群对话上下文已写入本工作区文件 \`incidents/${ticket.id}.md\`。` : '',
        ticket.diagnosis?.rootCause ? `\n后台初筛进展：\n${ticket.diagnosis.rootCause.slice(0, 600)}` : '',
        '\n请先读取现场上下文与沙箱实时状态（可使用 `ops_cockpit_read` / `ops_sandbox_diagnose`），准备与人类运维工程师协同处置。',
      ].filter(Boolean).join('\n')

      try {
        if (typeof sessCtrl.prompt === 'function') {
          const ac = new AbortController()
          await sessCtrl.prompt({
            sessionId,
            requestId: `ops-req-${randomUUID()}`,
            mode: 'queue',
            content: [{ type: 'text', text: promptText }],
          }, ac.signal)
        }
      } catch (err) {
        this.logger.warn?.(`[feishu-ops-cockpit] initial session prompt seed skipped: ${String(err?.message ?? err)}`)
      }
    }

    this.store.auditLedger.append({
      actor: { type: 'system', id: 'dsh-session-bridge', name: 'OpsDshSessionBridge' },
      action: 'session.dsh_created',
      target: { env: 'dsh-workspace', kind: 'session', ref: sessionId },
      ticketId: ticket.id,
      params: { workspacePath: ws.workspacePath, workspaceId: ws.workspaceId, title: cleanTitle },
      result: { ok: true, summary: `Bound DSH session ${sessionId} in isolated ops workspace` },
    })

    return {
      sessionId,
      workspaceId: ws.workspaceId,
      workspacePath: ws.workspacePath,
      briefPath,
      reused: false,
      hostSessionAvailable: true,
    }
  }

  /**
   * Promote ANY raw message from the Cockpit's Live Feishu Group Stream into an active Ops Ticket
   * and open a dedicated DSH Conversation in the independent Ops working directory!
   */
  async createSessionFromFeishuMessage(feishuRecordId, service) {
    const msg = this.store.getFeishuMessage(feishuRecordId)
    if (!msg) throw new Error(`Feishu message ${feishuRecordId} not found`)

    let ticketId = msg.ticketId
    if (!ticketId) {
      const admission = await service.submitExternalTrigger({
        source: 'feishu',
        senderId: msg.senderId,
        chatId: msg.chatId,
        isExplicitMention: true,
        title: msg.contentText.slice(0, 140) || '飞书群对话转入协同运维',
        observedPayload: {
          observed_text: msg.contentText,
          feishuMessageId: msg.messageId,
          promotedFromStreamByHuman: true,
        },
      })
      ticketId = admission.ticketId
      this.store.updateFeishuMessageState(msg.id, {
        agentAction: 'investigating',
        ticketId,
      })
    }

    const sessionInfo = await this.ensureSessionForTicket(ticketId, { seedPrompt: true })
    if (sessionInfo.sessionId) {
      this.store.updateFeishuMessageState(msg.id, {
        ticketId,
        dshSessionId: sessionInfo.sessionId,
      })
    }
    return { ticketId, ...sessionInfo }
  }
}
