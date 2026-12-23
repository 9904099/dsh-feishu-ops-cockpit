/**
 * Continuous Project Operations & Patrol Watchdog Engine (`持续运维巡检守护引擎`).
 *
 * Executes per-project scheduled health patrols:
 * 1. `http_url`: DNS + HTTP/HTTPS redirect-following probe with browser-compatible User-Agent,
 *    latency threshold, expected status check, and title extraction;
 * 2. `sandbox_metric`: Checks live sandbox telemetry (`disk.root_used_pct`, `mem.used_pct`,
 *    `cpu.load_pct`, `errors.zombie_procs`, etc.) against warning/critical thresholds;
 * 3. `sandbox_command`: Runs strictly L0 read-only shell checks on the project's bound sandbox
 *    and evaluates exitCode / numeric threshold / regex assertion.
 *
 * When an anomaly breaches threshold:
 * - Deduplicates by `patrol:<patrolId>` fingerprint against any open project ticket (zero alert storms!);
 * - Enriches existing open patrol ticket or opens a new Project-Bound Ops Ticket carrying matched SOPs.
 */

import { lookup } from 'node:dns/promises'

export async function probeHttpUrlForOps(rawUrl, {
  timeoutMs = 8000,
  expectedStatus = 0,
  warnLatencyMs = 2500,
  critLatencyMs = 6000,
} = {}) {
  const urlStr = String(rawUrl || '').trim()
  if (!/^https?:\/\//i.test(urlStr)) {
    return {
      ok: false,
      level: 'critical',
      url: urlStr,
      error: 'URL 必须以 http:// 或 https:// 开头',
    }
  }

  let parsedUrl
  try {
    parsedUrl = new URL(urlStr)
  } catch (err) {
    return { ok: false, level: 'critical', url: urlStr, error: `URL 格式无效: ${String(err?.message ?? err)}` }
  }
  if (/^(169\.254\.169\.254|100\.100\.100\.200|metadata\.google\.internal)$/i.test(parsedUrl.hostname)) {
    return { ok: false, level: 'critical', url: urlStr, error: '云元数据地址已被安全护栏拦截 (SSRF Guard)' }
  }

  const startedAt = Date.now()
  let dnsAddresses = []
  try {
    const resolved = await lookup(parsedUrl.hostname, { all: true })
    dnsAddresses = resolved.map(r => r.address).slice(0, 6)
  } catch (dnsErr) {
    return {
      ok: false,
      level: 'critical',
      url: urlStr,
      hostname: parsedUrl.hostname,
      dnsError: String(dnsErr?.message ?? dnsErr),
      totalMs: Date.now() - startedAt,
      summary: `DNS 解析失败 (${parsedUrl.hostname}): ${String(dnsErr?.message ?? dnsErr)}`,
    }
  }

  const hops = []
  let currentUrl = urlStr
  let finalStatus = 0
  let finalServer = ''
  let contentType = ''
  let pageTitle = ''

  try {
    for (let hop = 0; hop < 5; hop++) {
      const hopStart = Date.now()
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; DSH-VirtualSRE/2.0; +https://github.com/9904099/dsh-feishu-ops-cockpit)',
          accept: 'text/html,application/json,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(Math.max(1500, Math.min(15000, Number(timeoutMs) || 8000))),
      })
      const hopMs = Date.now() - hopStart
      const loc = res.headers.get('location') || ''
      finalStatus = res.status
      finalServer = res.headers.get('server') || res.headers.get('via') || ''
      contentType = res.headers.get('content-type') || ''
      hops.push({ url: currentUrl, status: res.status, location: loc, durationMs: hopMs })

      if (res.status >= 300 && res.status < 400 && loc) {
        currentUrl = new URL(loc, currentUrl).toString()
        try { await res.body?.cancel() } catch { /* ignore */ }
        continue
      }

      if (/text\/html|application\/json|text\/plain/i.test(contentType)) {
        const snippet = (await res.text()).slice(0, 4096)
        const titleMatch = snippet.match(/<title[^>]*>([^<]{1,120})<\/title>/i)
        if (titleMatch) pageTitle = titleMatch[1].replace(/\s+/g, ' ').trim()
      } else {
        try { await res.body?.cancel() } catch { /* ignore */ }
      }
      break
    }
  } catch (fetchErr) {
    const totalMs = Date.now() - startedAt
    return {
      ok: false,
      level: 'critical',
      url: urlStr,
      hostname: parsedUrl.hostname,
      dnsAddresses,
      hops,
      totalMs,
      error: String(fetchErr?.message ?? fetchErr),
      summary: `请求异常 (${urlStr}): ${String(fetchErr?.message ?? fetchErr)}`,
    }
  }

  const totalMs = Date.now() - startedAt
  const statusMatches = expectedStatus > 0
    ? finalStatus === Number(expectedStatus)
    : (finalStatus >= 200 && finalStatus < 400)

  let level = 'healthy'
  if (!statusMatches || finalStatus >= 500 || finalStatus === 0) {
    level = 'critical'
  } else if (finalStatus >= 400 || (critLatencyMs && totalMs >= critLatencyMs)) {
    level = !statusMatches ? 'critical' : 'warning'
  } else if (warnLatencyMs && totalMs >= warnLatencyMs) {
    level = 'warning'
  }

  const redirectNote = hops.length > 1 ? ` (经 ${hops.length - 1} 次跳转 → ${currentUrl})` : ''
  const summary = statusMatches
    ? `HTTP ${finalStatus} 正常 · 耗时 ${totalMs}ms${redirectNote}${pageTitle ? ` · "${pageTitle}"` : ''}`
    : `HTTP ${finalStatus} 异常${expectedStatus ? ` (期望 ${expectedStatus})` : ''} · 耗时 ${totalMs}ms${redirectNote}`

  return {
    ok: statusMatches,
    level,
    url: urlStr,
    finalUrl: currentUrl,
    hostname: parsedUrl.hostname,
    dnsAddresses,
    finalStatus,
    server: finalServer,
    contentType,
    pageTitle,
    hops,
    totalMs,
    summary,
  }
}

/**
 * Evaluate a single Project Patrol rule and return `{ status, value, detail, breached, level }`.
 */
export async function evaluateSinglePatrol({ patrol, service, sandboxSnapshotsById }) {
  const cfg = patrol.config || {}

  if (patrol.kind === 'http_url') {
    const res = await probeHttpUrlForOps(cfg.url, {
      timeoutMs: cfg.timeoutMs || 8000,
      expectedStatus: cfg.expectedStatus || 0,
      warnLatencyMs: cfg.warnLatencyMs || 3000,
      critLatencyMs: cfg.critLatencyMs || 7000,
    })
    const breached = res.level === 'critical' || res.level === 'warning'
    return {
      status: res.level || (res.ok ? 'healthy' : 'critical'),
      value: res.finalStatus ? `HTTP ${res.finalStatus} (${res.totalMs}ms)` : `ERR (${res.totalMs || 0}ms)`,
      detail: res.summary || res.error || '',
      breached,
      level: res.level || 'critical',
      raw: res,
    }
  }

  if (patrol.kind === 'sandbox_metric') {
    const project = patrol.projectId ? service.store.getProject(patrol.projectId) : null
    const sandboxId = cfg.sandboxId || project?.sandboxIds?.[0] || service.store.getSettings()?.sandboxes?.[0]?.id || ''
    const state = sandboxSnapshotsById.get(sandboxId)
    if (!state || !state.online || !state.snapshot) {
      return {
        status: 'warning',
        value: '离线',
        detail: `关联沙箱节点 ${sandboxId || '未指定'} 当前离线或无快照`,
        breached: Boolean(cfg.alertOnOffline),
        level: 'warning',
      }
    }
    const metricKey = String(cfg.metricKey || 'disk.root_used_pct')
    const rawVal = state.snapshot.metrics?.[metricKey] ?? state.snapshot.customProbes?.[metricKey]?.value
    const numVal = typeof rawVal === 'number' ? rawVal : Number(rawVal)
    if (!Number.isFinite(numVal)) {
      return {
        status: 'healthy',
        value: 'N/A',
        detail: `指标 ${metricKey} 暂无数值`,
        breached: false,
        level: 'healthy',
      }
    }
    const unit = cfg.unit || (metricKey.endsWith('_pct') ? '%' : '')
    const crit = typeof cfg.critThreshold === 'number' ? cfg.critThreshold : null
    const warn = typeof cfg.warnThreshold === 'number' ? cfg.warnThreshold : null

    if (crit !== null && numVal >= crit) {
      return {
        status: 'critical',
        value: `${numVal}${unit}`,
        detail: `${patrol.name}: 当前 ${numVal}${unit} >= 严重阈值 ${crit}${unit}`,
        breached: true,
        level: 'critical',
      }
    }
    if (warn !== null && numVal >= warn) {
      return {
        status: 'warning',
        value: `${numVal}${unit}`,
        detail: `${patrol.name}: 当前 ${numVal}${unit} >= 预警阈值 ${warn}${unit}`,
        breached: true,
        level: 'warning',
      }
    }
    return {
      status: 'healthy',
      value: `${numVal}${unit}`,
      detail: `指标正常 (${numVal}${unit}${warn !== null ? ` < ${warn}${unit}` : ''})`,
      breached: false,
      level: 'healthy',
    }
  }

  if (patrol.kind === 'sandbox_command') {
    const project = patrol.projectId ? service.store.getProject(patrol.projectId) : null
    const sandboxId = cfg.sandboxId || project?.sandboxIds?.[0] || ''
    const client = service._getSandboxClientById(sandboxId)
    if (!client) {
      return {
        status: 'warning',
        value: '无节点',
        detail: '未找到可用的执行沙箱节点',
        breached: false,
        level: 'warning',
      }
    }
    const command = String(cfg.command || '').trim()
    if (!command) {
      return { status: 'healthy', value: '空命令', detail: '未配置巡检命令', breached: false, level: 'healthy' }
    }
    const cls = await client.classifyCommand(command).catch(() => null)
    if (cls?.classification?.tier !== 'L0_READONLY') {
      return {
        status: 'warning',
        value: '拦截',
        detail: `持续巡检仅允许 L0 只读命令 (当前分类: ${cls?.classification?.tier || '未知'})`,
        breached: false,
        level: 'warning',
      }
    }
    const execRes = await client.executeCommand(command, { timeoutMs: 8000 }).catch(err => ({
      ok: false,
      message: String(err?.message ?? err),
    }))
    const exitCode = execRes.execution?.exitCode ?? (execRes.ok ? 0 : 1)
    const stdout = String(execRes.execution?.stdout || execRes.execution?.stderr || execRes.message || '').trim()
    let breached = !execRes.ok || exitCode !== 0
    let level = breached ? 'critical' : 'healthy'
    let valueLabel = `exit=${exitCode}`

    if (!breached && typeof cfg.warnThreshold === 'number') {
      const match = stdout.match(/-?\d+(?:\.\d+)?/)
      if (match) {
        const num = Number(match[0])
        valueLabel = `${num}${cfg.unit || ''}`
        if (typeof cfg.critThreshold === 'number' && num >= cfg.critThreshold) {
          breached = true
          level = 'critical'
        } else if (num >= cfg.warnThreshold) {
          breached = true
          level = 'warning'
        }
      }
    }
    if (!breached && cfg.expectContains && !stdout.includes(String(cfg.expectContains))) {
      breached = true
      level = 'warning'
    }

    return {
      status: level,
      value: valueLabel,
      detail: stdout.slice(0, 180) || (breached ? '命令检查未通过' : '只读巡检通过'),
      breached,
      level,
    }
  }

  return {
    status: 'healthy',
    value: 'OK',
    detail: '已完成巡检',
    breached: false,
    level: 'healthy',
  }
}

/**
 * Run all enabled Continuous Patrol Watchdogs (optionally scoped to `projectId`),
 * update patrol statuses, and create/enrich deduplicated project Ops Tickets on breach.
 */
export async function runProjectPatrols({ service, projectId = '' }) {
  const store = service.store
  const states = await service.refreshSandboxProbes()
  const sandboxSnapshotsById = new Map(states.map(s => [s.id, s]))

  const patrols = store.listProjectPatrols({ projectId, onlyEnabled: true })
  const results = []
  const breaches = []
  const openedTickets = []

  for (const patrol of patrols) {
    const evalOut = await evaluateSinglePatrol({ patrol, service, sandboxSnapshotsById })
    let activeTicketId = patrol.activeTicketId || ''

    if (evalOut.breached) {
      const fingerprint = `patrol:${patrol.id}`
      const existingOpen = store.findOpenTicketByFingerprint(fingerprint)
      const project = patrol.projectId ? store.getProject(patrol.projectId) : null
      const matchedSops = patrol.projectId ? store.matchProjectSops(patrol.projectId, `${patrol.name} ${evalOut.detail}`) : []

      if (existingOpen) {
        activeTicketId = existingOpen.id
        store.db.prepare('UPDATE tickets SET dedup_count = COALESCE(dedup_count, 1) + 1, updated_at = ? WHERE id = ?')
          .run(new Date().toISOString(), existingOpen.id)
        store.appendTicketChatTurn(existingOpen.id, {
          role: 'assistant',
          text: `持续巡检复检仍处于${evalOut.level === 'critical' ? '严重' : '预警'}状态：${evalOut.detail}（当前值：\`${evalOut.value}\`）`,
        })
      } else {
        const sopHint = matchedSops.length > 0
          ? `\n推荐关联项目 SOP：${matchedSops.map(s => `《${s.title}》`).join('、')}`
          : ''
        const created = store.createPendingOpsTicket({
          source: 'patrol',
          projectId: patrol.projectId || '',
          ticketType: 'patrol',
          priority: evalOut.level === 'critical' ? 'P1' : 'P2',
          dedupFingerprint: fingerprint,
          requesterName: `${store.getEngineerProfile().name} · 持续巡检守护`,
          chatType: 'group',
          chatName: project ? `持续巡检 · ${project.name}` : '持续巡检守护',
          sandboxId: project?.sandboxIds?.[0] || '',
          title: `[持续巡检预警] ${project ? `${project.name} · ` : ''}${patrol.name} (${evalOut.value})`,
          observedPayload: {
            observed_text: `持续运维巡检项「${patrol.name}」触发${evalOut.level === 'critical' ? '严重' : '预警'}阈值：\n${evalOut.detail}${sopHint}`,
            patrolId: patrol.id,
            patrolKind: patrol.kind,
            level: evalOut.level,
            value: evalOut.value,
            matchedSopIds: matchedSops.map(s => s.id),
          },
        })
        if (created.created) {
          activeTicketId = created.ticketId
          openedTickets.push(created.ticket)
        }
      }

      breaches.push({
        patrolId: patrol.id,
        projectId: patrol.projectId,
        name: patrol.name,
        level: evalOut.level,
        value: evalOut.value,
        detail: evalOut.detail,
        ticketId: activeTicketId,
      })
    } else if (activeTicketId) {
      const existing = store.getTicket(activeTicketId)
      if (!existing || ['archived', 'dismissed', 'resolved'].includes(existing.status)) {
        activeTicketId = ''
      }
    }

    const updatedPatrol = store.updateProjectPatrolRuntime(patrol.id, {
      lastStatus: evalOut.status,
      lastValue: evalOut.value,
      lastDetail: evalOut.detail,
      activeTicketId,
    })
    results.push(updatedPatrol)
  }

  store.incrementPatrolRunCounter(patrols.length)
  return {
    healthy: breaches.length === 0,
    checkedPatrols: patrols.length,
    breaches,
    openedTickets,
    patrols: results,
  }
}
