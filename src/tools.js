/**
 * Model-facing tools and dynamic system-prompt memory injection for DSH Agents.
 *
 * Allows any Agent inside DSH to:
 * 1. Read & use the live Ops Cockpit (`ops_cockpit_read`)
 * 2. Define & evolve Cockpit widgets, thresholds, and custom L0 sandbox probes (`ops_cockpit_evolve`)
 * 3. Diagnose isolated VM/Container sandboxes safely (`ops_sandbox_diagnose`)
 * 4. Recall & record human-taught Ops lessons, iron-rules, and SOP Runbooks (`ops_memory_recall`, `ops_learning_record`)
 * 5. Send structured reports to Feishu (`ops_feishu_notify`)
 */

async function loadDefineTool() {
  try {
    const mod = await import('@deepseek-ai/dsh-tools')
    if (typeof mod.defineTool === 'function') return mod.defineTool
  } catch {
    // Fallback for standalone unit test harnesses outside DSH installation
  }
  return def => def
}

export async function buildOpsTools(service) {
  const defineTool = await loadDefineTool()

  const cockpitReadTool = defineTool({
    name: 'ops_cockpit_read',
    description: 'Read the current Ops Cockpit layout specification, live telemetry snapshots from isolated Container/VM sandboxes, active threshold breaches, and evolution history.',
    parameters: {
      refreshProbes: {
        type: 'boolean',
        description: 'Collect fresh telemetry from all enabled sandboxes before reading (defaults to true).',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const overview = await service.getDashboardOverview({
        refreshProbes: args.refreshProbes !== false,
      })
      return JSON.stringify({
        cockpitVersion: overview.cockpit.version,
        cockpitSpec: overview.cockpit.spec,
        recentRevisions: overview.cockpitHistory.slice(0, 5),
        activeModel: overview.modelCatalog?.activeSelection || null,
        opsWorkspaceDir: overview.opsWorkspaceDir,
        sandboxes: overview.sandboxStates,
        activeIncidentsCount: overview.activeIncidentsCount,
        pendingApprovalsCount: overview.pendingApprovalsCount,
        admissionMode: overview.settings.admissionMode,
        recentFeishuChatStream: (overview.feishuMessages || []).slice(-10),
        distilledTargetsCount: (overview.targets || []).length,
        auditChainStatus: overview.auditChainStatus,
        tokenUsageToday: overview.tokenUsageToday,
      }, null, 2)
    },
  })

  const cockpitEvolveTool = defineTool({
    name: 'ops_cockpit_evolve',
    description: 'Define, update, or evolve the Ops Cockpit layout: add/modify metric widgets, bind custom L0 read-only sandbox probes, adjust alert thresholds, or add quick actions. Widgets locked by humans cannot be overwritten.',
    parameters: {
      rationale: {
        type: 'string',
        required: true,
        description: 'Concise engineering explanation of why the cockpit is being evolved (recorded in revision history).',
      },
      action: {
        type: 'string',
        required: true,
        description: 'Operation kind: "upsert_widget", "remove_widget", "upsert_probe", "remove_probe", "upsert_quick_action", or "set_header".',
      },
      widgetId: {
        type: 'string',
        description: 'Unique widget identifier (required for upsert_widget and remove_widget).',
      },
      title: {
        type: 'string',
        description: 'Display title for the widget, probe, or cockpit header.',
      },
      subtitle: {
        type: 'string',
        description: 'Cockpit subtitle when action is "set_header", or widget description.',
      },
      metricKey: {
        type: 'string',
        description: 'Built-in metric key (e.g. "disk.root_inode_pct", "cpu.load_pct", "mem.used_pct") or custom probe ID (e.g. "probe.nginx_conns").',
      },
      unit: {
        type: 'string',
        description: 'Measurement unit shown beside the value (e.g. "%", "MB", "个", "lines").',
      },
      warnThreshold: {
        type: 'number',
        description: 'Warning threshold number for proactive patrol.',
      },
      critThreshold: {
        type: 'number',
        description: 'Critical threshold number for proactive patrol.',
      },
      probeCommand: {
        type: 'string',
        description: 'L0 read-only shell command when action is "upsert_probe" (validated strictly against sandbox L0 guard).',
      },
      extractor: {
        type: 'string',
        description: 'Value extractor for upsert_probe: "first_number" or "line_count".',
      },
      quickActionPrompt: {
        type: 'string',
        description: 'Prompt text when action is "upsert_quick_action".',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const ops = []
      if (args.action === 'set_header') {
        ops.push({ kind: 'set_header', title: args.title, subtitle: args.subtitle })
      } else if (args.action === 'upsert_widget') {
        if (args.probeCommand && args.metricKey) {
          ops.push({
            kind: 'upsert_probe',
            probe: {
              id: args.metricKey,
              name: args.title || args.metricKey,
              command: args.probeCommand,
              extractor: args.extractor || 'first_number',
            },
          })
        }
        ops.push({
          kind: 'upsert_widget',
          widget: {
            id: args.widgetId,
            kind: 'metric',
            title: args.title,
            metricKey: args.metricKey,
            unit: args.unit || '',
            warnThreshold: args.warnThreshold,
            critThreshold: args.critThreshold,
            description: args.subtitle || args.rationale,
          },
        })
      } else if (args.action === 'remove_widget') {
        ops.push({ kind: 'remove_widget', widgetId: args.widgetId })
      } else if (args.action === 'upsert_probe') {
        ops.push({
          kind: 'upsert_probe',
          probe: {
            id: args.metricKey || args.widgetId,
            name: args.title || args.metricKey,
            command: args.probeCommand,
            extractor: args.extractor || 'first_number',
          },
        })
      } else if (args.action === 'remove_probe') {
        ops.push({ kind: 'remove_probe', probeId: args.metricKey || args.widgetId })
      } else if (args.action === 'upsert_quick_action') {
        ops.push({
          kind: 'upsert_quick_action',
          quickAction: {
            id: args.widgetId || `qa-${Date.now()}`,
            label: args.title,
            prompt: args.quickActionPrompt,
          },
        })
      } else {
        throw new Error(`Unsupported action "${args.action}"`)
      }

      const updated = service.store.evolveCockpit({
        actor: 'agent',
        rationale: args.rationale,
        operations: ops,
      })
      return JSON.stringify({
        ok: true,
        newVersion: updated.version,
        rationale: updated.rationale,
        widgetCount: updated.spec.widgets.length,
        probeCount: updated.spec.probes.length,
      }, null, 2)
    },
  })

  const sandboxDiagnoseTool = defineTool({
    name: 'ops_sandbox_diagnose',
    description: 'Execute a diagnostic command or trigger an autonomous diagnosis run on an isolated Container/VM sandbox. L0 read-only commands execute immediately; L1/L2 mutating commands are gated behind human approval; L3 destructive commands are blocked.',
    parameters: {
      mode: {
        type: 'string',
        required: true,
        description: '"command" to run or propose a specific command, or "autonomous" to ask the sandbox agent to run a full multi-probe diagnosis.',
      },
      sandboxId: {
        type: 'string',
        description: 'Target sandbox ID (defaults to the primary enabled sandbox).',
      },
      command: {
        type: 'string',
        description: 'Shell command when mode is "command".',
      },
      reason: {
        type: 'string',
        description: 'Why this command or diagnosis is needed (shown to human reviewers if L2 approval is required).',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      if (args.mode === 'command') {
        if (!args.command) throw new Error('command is required when mode="command"')
        const res = await service.runOrProposeSandboxCommand({
          sandboxId: args.sandboxId || '',
          command: args.command,
          reason: args.reason || '',
          actor: 'dsh-agent',
        })
        return JSON.stringify(res, null, 2)
      }
      if (args.mode === 'autonomous') {
        const admission = await service.submitExternalTrigger({
          source: 'dsh-chat',
          isExplicitMention: true,
          sandboxId: args.sandboxId || '',
          title: args.reason || 'DSH 会话发起沙箱自主排障',
          observedPayload: { requestedBy: 'dsh-agent' },
        })
        const ticket = admission.ticketId ? service.store.getTicket(admission.ticketId) : null
        return JSON.stringify({ admission, ticket }, null, 2)
      }
      throw new Error(`Unsupported mode "${args.mode}"`)
    },
  })

  const memoryRecallTool = defineTool({
    name: 'ops_memory_recall',
    description: 'Search human-taught Ops iron-rules, past incident corrections, and verified SOP Runbooks before diagnosing an issue.',
    parameters: {
      query: {
        type: 'string',
        required: true,
        description: 'Symptom keywords, service names, or alert summary to match against past lessons.',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const recalled = service.store.recallMemory(args.query)
      return JSON.stringify(recalled, null, 2)
    },
  })

  const learningRecordTool = defineTool({
    name: 'ops_learning_record',
    description: 'Record human corrections, environment constraints, or distilled SOP Runbooks during interactive DSH troubleshooting so the Ops Agent continually improves.',
    parameters: {
      kind: {
        type: 'string',
        required: true,
        description: '"env_fact" (environment constraint/iron-rule), "case_lesson" (symptom + human correction), or "draft_runbook" (reusable diagnostic & remediation SOP draft for human verification).',
      },
      ruleText: {
        type: 'string',
        description: 'Constraint or topology fact when kind="env_fact".',
      },
      symptom: {
        type: 'string',
        description: 'Incident symptom when kind="case_lesson".',
      },
      rootCause: {
        type: 'string',
        description: 'Verified root cause when kind="case_lesson".',
      },
      humanCorrection: {
        type: 'string',
        description: 'What the human corrected or taught when kind="case_lesson".',
      },
      title: {
        type: 'string',
        description: 'SOP Runbook title when kind="draft_runbook".',
      },
      triggerPattern: {
        type: 'string',
        description: 'Comma-separated trigger keywords when kind="draft_runbook".',
      },
      diagnosticCommands: {
        type: 'array',
        items: { type: 'string' },
        description: 'Read-only L0 diagnostic commands for the draft Runbook.',
      },
      remediationCommand: {
        type: 'string',
        description: 'Optional remediation command for the draft Runbook.',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const saved = service.store.recordLearning({
        kind: args.kind,
        category: 'agent-distilled',
        ruleText: args.ruleText || '',
        symptom: args.symptom || '',
        rootCause: args.rootCause || '',
        humanCorrection: args.humanCorrection || '',
        title: args.title || '',
        triggerPattern: args.triggerPattern || '',
        diagnosticCommands: args.diagnosticCommands || [],
        remediationCommand: args.remediationCommand || '',
        author: 'dsh-agent',
      })
      return JSON.stringify({
        ok: true,
        saved,
        note: args.kind === 'draft_runbook'
          ? 'SOP Runbook saved as draft; human operator can promote it to verified in the Ops Cockpit Learning tab.'
          : 'Lesson persisted into Ops continual learning memory.',
      }, null, 2)
    },
  })

  const feishuNotifyTool = defineTool({
    name: 'ops_feishu_notify',
    description: 'Send a concise proactive Ops card report or human decision request to the configured Feishu group.',
    parameters: {
      title: {
        type: 'string',
        required: true,
        description: 'Card header title.',
      },
      severity: {
        type: 'string',
        description: '"info", "warning", or "critical" (controls card color).',
      },
      markdownBody: {
        type: 'string',
        required: true,
        description: 'Concise Feishu markdown summary respecting human attention budget.',
      },
      chatId: {
        type: 'string',
        description: 'Optional override Feishu chat_id.',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const template = args.severity === 'critical' ? 'red' : (args.severity === 'warning' ? 'orange' : 'blue')
      const res = await service.notifyFeishu({
        headerTitle: args.title,
        template,
        chatId: args.chatId || '',
        lines: [args.markdownBody],
      })
      return JSON.stringify(res, null, 2)
    },
  })

  const targetQueryTool = defineTool({
    name: 'ops_target_query',
    description: 'Query the unified Ops Target & Environment Model (Issue #10): resolve colloquial aliases (e.g. "aliyunprod", "tier0-dev"), inspect services/domains/SecretRefs/owners/dependencies, list config snapshots & drift, or record candidate target facts for human verification.',
    parameters: {
      mode: {
        type: 'string',
        required: true,
        description: '"resolve" (resolve free-form text aliases), "list" (list targets by env/kind/query), "snapshots" (inspect config snapshots & drift for targetId), or "propose_fact" (submit a candidate fact with evidence for human verification).',
      },
      query: {
        type: 'string',
        description: 'Free-form text for mode="resolve" or search keyword for mode="list".',
      },
      env: {
        type: 'string',
        description: 'Environment filter (e.g. "prod-aliyun", "prod-aws", "dev", "sandbox-local").',
      },
      kind: {
        type: 'string',
        description: 'Target kind ("environment", "service", "host", "domain", "config_item", "secret_ref").',
      },
      targetId: {
        type: 'string',
        description: 'Target ID for mode="snapshots" or mode="propose_fact".',
      },
      subjectName: {
        type: 'string',
        description: 'Target subject name when mode="propose_fact".',
      },
      factKey: {
        type: 'string',
        description: 'Attribute key (e.g. "owner", "alias", "builderMemoryLimit", "dependency") when mode="propose_fact".',
      },
      factValue: {
        type: 'string',
        description: 'Proposed attribute value when mode="propose_fact".',
      },
      evidenceExcerpt: {
        type: 'string',
        description: 'Evidence excerpt or ticket reference supporting the candidate fact.',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      if (args.mode === 'resolve') {
        const resolved = service.store.targets.resolveOpsTarget(args.query || '')
        const details = resolved.targets.map(t => service.store.targets.getTarget(t.id)).filter(Boolean)
        return JSON.stringify({ resolved, details }, null, 2)
      }
      if (args.mode === 'list') {
        const targets = service.store.targets.listTargets({
          env: args.env || '',
          kind: args.kind || '',
          query: args.query || '',
        })
        const pendingFacts = service.store.targets.listTargetFacts({ limit: 20 })
        return JSON.stringify({ targets, recentFacts: pendingFacts }, null, 2)
      }
      if (args.mode === 'snapshots') {
        if (!args.targetId) throw new Error('targetId is required when mode="snapshots"')
        return JSON.stringify({
          target: service.store.targets.getTarget(args.targetId),
          snapshots: service.store.targets.listConfigSnapshots(args.targetId, 10),
        }, null, 2)
      }
      if (args.mode === 'propose_fact') {
        const recorded = service.store.targets.recordCandidateFact({
          targetId: args.targetId || null,
          targetKind: args.kind || 'service',
          env: args.env || '',
          subjectName: args.subjectName || args.targetId || 'unknown',
          factKey: args.factKey,
          factValue: args.factValue,
          confidence: 0.85,
          evidenceSource: { excerpt: args.evidenceExcerpt || '' },
          extractedBy: 'dsh-agent',
        })
        return JSON.stringify({ ok: true, fact: recorded }, null, 2)
      }
      throw new Error(`Unsupported ops_target_query mode "${args.mode}"`)
    },
  })

  const auditQueryTool = defineTool({
    name: 'ops_audit_query',
    description: 'Read-only lifecycle audit, hash-chain integrity, workflow status, and postmortem query tool (Issues #7, #8, #11). Supports filtering append-only audit events by time/env/service/operator/ticket, verifying hash-chain integrity, and exporting full postmortem reports.',
    parameters: {
      mode: {
        type: 'string',
        required: true,
        description: '"events" (search lifecycle events), "verify_chain" (verify SHA-256 hash chain), or "postmortem" (export full postmortem for ticketId).',
      },
      ticketId: {
        type: 'string',
        description: 'Ticket ID filter (required for mode="postmortem").',
      },
      env: {
        type: 'string',
        description: 'Environment filter.',
      },
      service: {
        type: 'string',
        description: 'Service or targetRef substring filter.',
      },
      actorId: {
        type: 'string',
        description: 'Actor/operator ID filter.',
      },
      action: {
        type: 'string',
        description: 'Action prefix filter (e.g. "demand.", "approval.", "action.", "rollback.").',
      },
      from: {
        type: 'string',
        description: 'ISO start timestamp filter.',
      },
      to: {
        type: 'string',
        description: 'ISO end timestamp filter.',
      },
      limit: {
        type: 'number',
        description: 'Max events to return (defaults to 50).',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      if (args.mode === 'verify_chain') {
        return JSON.stringify(service.store.auditLedger.verifyChainIntegrity(), null, 2)
      }
      if (args.mode === 'postmortem') {
        if (!args.ticketId) throw new Error('ticketId is required when mode="postmortem"')
        const pm = service.exportPostmortem(args.ticketId)
        return JSON.stringify({
          ticketId: args.ticketId,
          secretScan: pm.secretScan,
          jsonPath: pm.jsonPath,
          markdownPath: pm.markdownPath,
          bundle: pm.bundle,
        }, null, 2)
      }
      if (args.mode === 'events') {
        const events = service.store.auditLedger.queryEvents({
          from: args.from || '',
          to: args.to || '',
          env: args.env || '',
          service: args.service || '',
          actorId: args.actorId || '',
          action: args.action || '',
          ticketId: args.ticketId || '',
          taskId: args.taskId || '',
          limit: args.limit || 50,
        })
        return JSON.stringify({
          chainIntegrity: service.store.auditLedger.verifyChainIntegrity(),
          count: events.length,
          events,
        }, null, 2)
      }
      throw new Error(`Unsupported ops_audit_query mode "${args.mode}"`)
    },
  })

  const projectManageTool = defineTool({
    name: 'ops_project_manage',
    description: 'Read, onboard, import documentation into, or induct operational facts/SOPs/redlines/patrols into the Virtual Ops Engineer Project Brain ("了解项目的一切").',
    parameters: {
      mode: {
        type: 'string',
        required: true,
        description: '"list" (list all projects & Virtual Ops Engineer growth stats), "read" (read full 8-dimension memory & OPS.md of projectId), "import_docs" (digest Markdown/architecture notes into projectId), or "induct" (record an asset, SOP, redline, or patrol into projectId).',
      },
      projectId: {
        type: 'string',
        description: 'Project ID (defaults to first project if omitted on read/induct).',
      },
      rawText: {
        type: 'string',
        description: 'Markdown or project notes text when mode="import_docs".',
      },
      inductKind: {
        type: 'string',
        description: 'When mode="induct": "asset" | "sop" | "redline" | "patrol".',
      },
      assetKind: {
        type: 'string',
        description: 'When inductKind="asset": "domain" | "service" | "host" | "path" | "config" | "log_path" | "contact".',
      },
      name: {
        type: 'string',
        description: 'Asset name, SOP title, or Patrol name when mode="induct".',
      },
      value: {
        type: 'string',
        description: 'Asset value, Redline ruleText, SOP triggerPattern, or Patrol URL/command when mode="induct".',
      },
      diagnosticCommands: {
        type: 'array',
        items: { type: 'string' },
        description: 'Read-only diagnostic commands when inductKind="sop".',
      },
      remediationCommands: {
        type: 'array',
        items: { type: 'string' },
        description: 'Remediation commands when inductKind="sop".',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      if (args.mode === 'list') {
        const overview = await service.getDashboardOverview({ refreshProbes: false })
        return JSON.stringify({
          engineer: overview.engineer,
          projects: (overview.projects || []).map(p => ({
            id: p.id,
            name: p.name,
            env: p.env,
            owner: p.owner,
            mastery: p.mastery,
            openTicketsCount: p.openTicketsCount,
          })),
        }, null, 2)
      }
      const effProjectId = args.projectId || service.store.listProjects()[0]?.id || ''
      if (!effProjectId) {
        return JSON.stringify({ ok: false, error: '当前尚未初始化任何运维项目，请先在工作台通过虚拟工程师引导创建项目。' })
      }
      if (args.mode === 'read') {
        const overview = await service.getDashboardOverview({ refreshProbes: false })
        const proj = (overview.projects || []).find(p => p.id === effProjectId)
        return JSON.stringify({ ok: true, project: proj }, null, 2)
      }
      if (args.mode === 'import_docs') {
        const res = await service.importProjectDocs({
          projectId: effProjectId,
          rawText: args.rawText || '',
          sourceLabel: 'dsh-agent',
        })
        return JSON.stringify(res, null, 2)
      }
      if (args.mode === 'induct') {
        if (args.inductKind === 'redline') {
          const r = service.store.upsertProjectRedline({
            projectId: effProjectId,
            ruleText: args.value || args.name || '',
            source: 'dsh-agent',
          })
          return JSON.stringify({ ok: true, redline: r }, null, 2)
        }
        if (args.inductKind === 'sop') {
          const s = service.store.upsertProjectSop({
            projectId: effProjectId,
            title: args.name || 'Agent 归纳 SOP',
            triggerPattern: args.value || args.name || '',
            diagnosticCommands: args.diagnosticCommands || [],
            remediationCommands: args.remediationCommands || [],
            author: 'dsh-agent',
          })
          return JSON.stringify({ ok: true, sop: s }, null, 2)
        }
        if (args.inductKind === 'patrol') {
          const val = String(args.value || '').trim()
          const isHttp = /^https?:\/\//i.test(val)
          const p = service.store.upsertProjectPatrol({
            projectId: effProjectId,
            name: args.name || `持续巡检 · ${val.slice(0, 24)}`,
            kind: isHttp ? 'http_url' : 'sandbox_command',
            config: isHttp ? { url: val } : { command: val || 'df -h' },
            enabled: true,
          })
          return JSON.stringify({ ok: true, patrol: p }, null, 2)
        }
        const a = service.store.upsertProjectAsset({
          projectId: effProjectId,
          kind: args.assetKind || 'service',
          name: args.name || 'project-fact',
          value: args.value || '',
          source: 'dsh-agent',
        })
        return JSON.stringify({ ok: true, asset: a }, null, 2)
      }
      throw new Error(`Unsupported ops_project_manage mode "${args.mode}"`)
    },
  })

  return [
    projectManageTool,
    cockpitReadTool,
    cockpitEvolveTool,
    sandboxDiagnoseTool,
    memoryRecallTool,
    learningRecordTool,
    feishuNotifyTool,
    targetQueryTool,
    auditQueryTool,
  ]
}
