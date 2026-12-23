/**
 * Holistic Project Brain & Guided Onboarding Engine (`项目全景大脑与引导式建档引擎`).
 *
 * Powers:
 * 1. Guided Project Initialization (`guidedOnboardingChat`, `parseNaturalProjectInput`)
 * 2. 1-Click Read-Only Sandbox Auto-Discovery (`runProjectSandboxAutoDiscovery`)
 * 3. Project Documentation & Directory Digest (`digestProjectDocs` — LLM + deterministic hybrid)
 * 4. Smart Ticket-to-Project Auto-Routing & Triage (`autoMatchProjectForIntake`, `classifyTicketTypeAndPriority`)
 * 5. `<project_brain>` Context Assembly for Ticket Troubleshooting (`assembleProjectBrainPrompt`)
 * 6. Execution-Time Knowledge Induction Merging & Living `OPS.md` Sync (`applyTicketInductions`, `syncProjectDossierFile`)
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { callModel, extractJsonObject } from './model-client.js'
import { evaluateProjectMastery } from './engineer-persona.js'
import { probeHttpUrlForOps } from './patrol-engine.js'
import { redactSensitiveData } from './audit-ledger.js'

export function slugifyProjectName(name, fallbackId = 'proj') {
  const raw = String(name || '').trim().toLowerCase()
  const ascii = raw
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
  return ascii || fallbackId
}

/**
 * Extract structured project facts deterministically from free-form Chinese/Markdown text.
 * Works instantly even without an external LLM, and complements LLM extraction when available.
 */
export function parseNaturalProjectInput(rawText = '') {
  const text = String(rawText || '').trim()
  if (!text) {
    return {
      name: '',
      env: '',
      owner: '',
      description: '',
      domains: [],
      paths: [],
      services: [],
      redlines: [],
      sops: [],
    }
  }

  // 1. Project Name
  let name = ''
  const h1Match = text.match(/^#\s+([^\n#]{2,48})/m)
  const namedMatch = text.match(/(?:项目(?:名称|名)?|系统(?:名称)?|接管(?:项目)?|业务名称)\s*[:：是为叫]?\s*[「“"']?([^\n,，。;；「」“”"']{2,36})[」”"']?/i)
  if (namedMatch) name = namedMatch[1].trim()
  else if (h1Match) name = h1Match[1].replace(/\s*(?:运维手册|架构文档|README|OPS\.md).*$/i, '').trim()

  // 2. Environment
  let env = ''
  if (/(生产环境|线上|现网|\bprod(?:uction)?\b)/i.test(text)) env = 'prod'
  else if (/(预发|灰度|\bstaging\b|\buat\b)/i.test(text)) env = 'staging'
  else if (/(测试环境|开发环境|\bdev\b|\btest\b)/i.test(text)) env = 'dev'

  // 3. Owner / Contact
  let owner = ''
  const ownerMatch = text.match(/(?:负责人|Owner|对接人|维护人|值班人)\s*[:：是为]\s*([^\s,，。;；\n]{2,24})/i)
  if (ownerMatch) owner = ownerMatch[1].trim()

  // 4. URLs & Domains
  const urlMatches = text.match(/https?:\/\/[a-zA-Z0-9._~:/?#[\]@!$&'()*+,;=-]+/g) || []
  const bareDomainMatches = text.match(/\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|cn|net|org|io|dev|app|ai|cloud|internal|local)\b/gi) || []
  const domainSet = new Set()
  for (const u of urlMatches) {
    domainSet.add(u.replace(/[.,;，。；)）\]】]+$/, ''))
  }
  for (const d of bareDomainMatches) {
    const clean = d.toLowerCase()
    if (/\.(js|mjs|ts|json|yml|yaml|md|log|conf|ini|service|sh)$/i.test(clean)) continue
    if (![...domainSet].some(u => u.toLowerCase().includes(clean))) {
      domainSet.add(`https://${clean}`)
    }
  }

  // 5. Unix File & Directory Paths
  const pathMatches = text.match(/(?:^|[\s`"'(:：，,])(\/(?:var|etc|opt|data|srv|app|usr\/local|home|root|tmp|mnt)[a-zA-Z0-9._/-]*)/gm) || []
  const pathSet = new Set()
  for (const rawP of pathMatches) {
    const p = rawP.replace(/^[\s`"'(:：，,]+/, '').replace(/[.,;，。；`'")）\]】]+$/, '')
    if (p.length >= 4) pathSet.add(p)
  }

  // 6. Common Services / Tech Stack mentions
  const KNOWN_SERVICES = ['nginx', 'openresty', 'envoy', 'traefik', 'caddy', 'docker', 'containerd', 'kubernetes', 'k8s', 'redis', 'mysql', 'postgres', 'postgresql', 'mongodb', 'kafka', 'rabbitmq', 'elasticsearch', 'clickhouse', 'prometheus', 'grafana', 'node', 'pm2', 'systemd', 'java', 'springboot', 'python', 'gunicorn', 'golang']
  const serviceSet = new Set()
  const lower = text.toLowerCase()
  for (const svc of KNOWN_SERVICES) {
    const re = new RegExp(`\\b${svc}\\b`, 'i')
    if (re.test(lower)) serviceSet.add(svc)
  }

  // 7. Operational Redlines (操作禁忌/红线)
  const redlines = []
  for (const line of text.split('\n')) {
    const cleanLine = line.replace(/^[-*•>\d.)\s]+/, '').trim()
    if (cleanLine.length >= 6 && /(严禁|禁止|切勿|绝不|不可直接|不能删|不要动|不得擅自|红线[:：]|禁忌[:：])/.test(cleanLine)) {
      redlines.push(cleanLine.slice(0, 220))
    }
  }

  // 8. SOP blocks from Markdown headings + fenced code blocks
  const sops = []
  const sections = text.split(/^#{2,3}\s+/m)
  for (const sec of sections.slice(1)) {
    const firstNl = sec.indexOf('\n')
    if (firstNl < 0) continue
    const heading = sec.slice(0, firstNl).trim()
    const body = sec.slice(firstNl + 1)
    if (!/(SOP|排障|排查|恢复|应急|预案|处理步骤|清理|重启|runbook)/i.test(heading)) continue
    const codeBlocks = [...body.matchAll(/```(?:bash|sh|shell)?\n([\s\S]*?)```/g)].map(m => m[1].trim())
    const cmds = codeBlocks
      .flatMap(b => b.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')))
      .slice(0, 6)
    if (cmds.length > 0 || body.trim().length > 20) {
      sops.push({
        title: heading.slice(0, 80),
        triggerPattern: heading.replace(/[^\w\u4e00-\u9fa5]+/g, ',').replace(/^,+|,+$/g, ''),
        diagnosticCommands: cmds.slice(0, 3),
        remediationCommands: cmds.slice(3, 5),
        notes: body.replace(/```[\s\S]*?```/g, '').trim().slice(0, 300),
      })
    }
  }

  const firstSentences = text
    .split('\n')
    .map(l => l.replace(/^[#>*-\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, 2)
    .join('；')
    .slice(0, 220)

  return {
    name,
    env,
    owner,
    description: firstSentences,
    domains: [...domainSet].slice(0, 10),
    paths: [...pathSet].slice(0, 15),
    services: [...serviceSet].slice(0, 12),
    redlines: [...new Set(redlines)].slice(0, 10),
    sops: sops.slice(0, 6),
  }
}

/**
 * Sync the project's holistic living memory to `<opsWorkspaceDir>/projects/<slug>/OPS.md`
 * so both humans and isolated DSH deep-collaboration sessions always read the freshest truth.
 */
export function syncProjectDossierFile(store, projectId, baseWorkspaceDir = '') {
  const bundle = store.getProjectFullBundle(projectId)
  if (!bundle?.project) return null
  const { project, assets, sops, redlines, patrols } = bundle
  const mastery = evaluateProjectMastery(bundle)
  const engineer = store.getEngineerProfile()

  const rootDir = baseWorkspaceDir || project.workspaceDir || ''
  if (!rootDir || store.dbPath === ':memory:') return null

  try {
    const projDir = join(rootDir, 'projects', project.slug || slugifyProjectName(project.name, project.id))
    mkdirSync(join(projDir, 'incidents'), { recursive: true })
    const opsMdPath = join(projDir, 'OPS.md')

    const knownSecrets = store.collectKnownSecrets?.() || []
    const groupAssets = (kinds) => assets.filter(a => kinds.includes(a.kind))

    const mdLines = [
      `# ${project.name} — 项目全景运维档案 (OPS.md)`,
      '',
      `> 由驻场虚拟运维工程师 **${engineer.name} (${engineer.roleTitle})** 持续维护与归纳演进`,
      `> - **项目标识**：\`${project.id}\` (\`${project.env || 'prod'}\`)`,
      `> - **项目负责人**：${project.owner || '待补充'}`,
      `> - **项目熟悉度**：**${mastery.score}% (${mastery.masteryStage})**`,
      `> - **绑定执行节点**：${(project.sandboxIds || []).join(', ') || '默认沙箱'}`,
      `> - **最后更新时间**：${new Date().toISOString()}`,
      '',
      '## 1. 业务定位与架构说明',
      project.description ? `${project.description}\n` : '',
      project.dossierMd ? project.dossierMd.trim() : '_暂无补充架构文档，可在工作台导入或在工单排障中自动归纳。_',
      '',
      '## 2. 入口域名与核心接口',
      ...(groupAssets(['domain', 'endpoint']).length > 0
        ? groupAssets(['domain', 'endpoint']).map(a => `- **${a.name}**：\`${a.value}\`${a.metadata?.note ? ` — ${a.metadata.note}` : ''}`)
        : ['_暂未登记入口域名_']),
      '',
      '## 3. 主机、容器与服务拓扑',
      ...(groupAssets(['host', 'service', 'container', 'database', 'dependency']).length > 0
        ? groupAssets(['host', 'service', 'container', 'database', 'dependency']).map(a => `- **[${a.kind}] ${a.name}**：${a.value}`)
        : ['_暂未登记服务拓扑_']),
      '',
      '## 4. 关键部署、配置与日志路径',
      ...(groupAssets(['path', 'config', 'log_path', 'backup_path']).length > 0
        ? groupAssets(['path', 'config', 'log_path', 'backup_path']).map(a => `- **${a.name}**：\`${a.value}\``)
        : ['_暂未登记关键路径_']),
      '',
      '## 5. 运维红线与操作禁忌 (必须严格遵守)',
      ...(redlines.length > 0
        ? redlines.map(r => `- 🚫 **[${r.severity || 'high'}]** ${r.ruleText}`)
        : ['_暂无项目特殊红线（默认遵循平台 L0~L3 安全护栏）_']),
      '',
      '## 6. 标准排障与恢复 SOP',
      ...(sops.length > 0
        ? sops.map(s => [
            `### ${s.title}`,
            `- **触发特征**：${s.triggerPattern}`,
            s.diagnosticCommands?.length ? `- **只读排查**：${s.diagnosticCommands.map(c => `\`${c}\``).join(' ; ')}` : '',
            s.remediationCommands?.length ? `- **处置动作**：${s.remediationCommands.map(c => `\`${c}\``).join(' ; ')}` : '',
            s.notes ? `- **要点说明**：${s.notes}` : '',
          ].filter(Boolean).join('\n'))
        : ['_暂无专属 SOP，虚拟工程师将在工单实战中持续提炼_']),
      '',
      '## 7. 7×24 持续运维巡检守护项',
      ...(patrols.length > 0
        ? patrols.map(p => `- ${p.enabled ? '🟢' : '⚪'} **${p.name}** (\`${p.kind}\`) — 最近状态: \`${p.lastStatus || 'pending'}\` ${p.lastValue ? `(${p.lastValue})` : ''}`)
        : ['_暂未配置持续巡检规则_']),
      '',
      mastery.blindSpots.length > 0 ? [
        '## 8. 虚拟工程师当前待补齐的认知盲区',
        ...mastery.blindSpots.map(b => `- ❓ ${b}`),
      ].join('\n') : '',
    ].filter(Boolean).join('\n')

    writeFileSync(opsMdPath, redactSensitiveData(mdLines, knownSecrets), 'utf8')
    if (project.workspaceDir !== projDir) {
      store.updateProjectWorkspaceDir(project.id, projDir)
    }
    return { projDir, opsMdPath }
  } catch {
    return null
  }
}

/**
 * 1-Click Read-Only Sandbox Auto-Discovery (`上机只读自动摸底探查`).
 * Uses strictly L0-whitelisted diagnostic commands + HTTP domain probes to map out
 * the target project's real OS, binaries/services, listening ports, directories, disk mounts, and domains!
 */
export async function runProjectSandboxAutoDiscovery({
  store,
  project,
  client,
  extraDomains = [],
  baseWorkspaceDir = '',
}) {
  if (!project) throw new Error('目标项目不存在')
  if (!client) throw new Error('未找到可用的执行沙箱或主机节点')

  const discoveredAssets = []
  const findings = []

  // 1. Collect base sandbox telemetry probes
  const probeRes = await client.collectProbes([]).catch(() => ({ ok: false }))
  if (probeRes?.ok && probeRes.snapshot) {
    const rt = probeRes.snapshot.runtime || {}
    const m = probeRes.snapshot.metrics || {}
    const hostSummary = [
      rt.platform ? `${rt.platform}/${rt.arch || ''}` : 'Linux',
      rt.hostname ? `主机名 ${rt.hostname}` : '',
      m['disk.root_used_pct'] !== undefined ? `根磁盘已用 ${m['disk.root_used_pct']}%` : '',
      m['mem.used_pct'] !== undefined ? `内存已用 ${m['mem.used_pct']}%` : '',
    ].filter(Boolean).join(' · ')

    discoveredAssets.push(store.upsertProjectAsset({
      projectId: project.id,
      kind: 'host',
      name: client.name || client.id,
      value: `${client.kind || 'container'} (${client.endpointUrl}) · ${hostSummary}`,
      metadata: { sandboxId: client.id, metrics: m, runtime: rt },
      source: 'auto_scan',
    }))
    findings.push(`🖥 **节点基线 (${client.name})**：${hostSummary}`)
  }

  // 2. Kernel / OS summary (`uname -srm`)
  const unameRes = await client.executeCommand('uname -srm').catch(() => null)
  const unameOut = String(unameRes?.execution?.stdout || '').trim()
  if (unameRes?.ok && unameOut) {
    findings.push(`🐧 **内核版本**：${unameOut}`)
  }

  // 3. Installed core runtime/service binaries (`which ...`)
  const whichRes = await client.executeCommand('which nginx docker redis-server mysql psql node python3 systemctl curl').catch(() => null)
  const installedBins = String(whichRes?.execution?.stdout || '')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.startsWith('/'))
  if (installedBins.length > 0) {
    const binNames = installedBins.map(p => p.split('/').pop())
    discoveredAssets.push(store.upsertProjectAsset({
      projectId: project.id,
      kind: 'service',
      name: '环境已安装组件栈',
      value: binNames.join(', '),
      metadata: { paths: installedBins },
      source: 'auto_scan',
    }))
    findings.push(`🧩 **检测到组件工具栈**：${binNames.join('、')}`)
  }

  // 4. Listening sockets (`ss -tulnp`) or top processes (`ps aux --sort=-%mem | head -n 12`)
  const ssRes = await client.executeCommand('ss -tulnp').catch(() => null)
  const ssLines = String(ssRes?.execution?.stdout || '')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('Netid'))
  if (ssLines.length > 0) {
    const portTokens = []
    for (const line of ssLines.slice(0, 12)) {
      const cols = line.split(/\s+/)
      const localAddr = cols[4] || ''
      const procInfo = cols[6] || ''
      if (localAddr) portTokens.push(`${localAddr}${procInfo ? ` (${procInfo.replace(/users:\(\("([^"]+)".*/, '$1')})` : ''}`)
    }
    if (portTokens.length > 0) {
      discoveredAssets.push(store.upsertProjectAsset({
        projectId: project.id,
        kind: 'service',
        name: '活跃监听端口拓扑',
        value: portTokens.slice(0, 8).join(' ; '),
        source: 'auto_scan',
      }))
      findings.push(`🔌 **活跃监听端口**：${portTokens.slice(0, 6).join('、')}`)
    }
  }

  const psRes = await client.executeCommand('ps aux --sort=-%mem | head -n 10').catch(() => null)
  const psLines = String(psRes?.execution?.stdout || '')
    .split('\n')
    .slice(1)
    .map(l => l.trim().split(/\s+/).slice(10).join(' ').slice(0, 48))
    .filter(Boolean)
  if (psLines.length > 0) {
    discoveredAssets.push(store.upsertProjectAsset({
      projectId: project.id,
      kind: 'service',
      name: '主要活跃进程样本',
      value: [...new Set(psLines)].slice(0, 6).join(' | '),
      source: 'auto_scan',
    }))
  }

  // 5. Key directories check (`ls /var/log`, `ls /app`, `df -h`)
  for (const dirPath of ['/var/log', '/app', '/etc/nginx']) {
    const lsRes = await client.executeCommand(`ls ${dirPath}`).catch(() => null)
    const entries = String(lsRes?.execution?.stdout || '').split(/\s+/).map(s => s.trim()).filter(Boolean)
    if (lsRes?.ok && lsRes?.execution?.exitCode === 0 && entries.length > 0) {
      discoveredAssets.push(store.upsertProjectAsset({
        projectId: project.id,
        kind: dirPath.includes('log') ? 'log_path' : 'path',
        name: `目录 ${dirPath}`,
        value: `${dirPath} (含 ${entries.slice(0, 6).join(', ')}${entries.length > 6 ? ' 等' : ''})`,
        source: 'auto_scan',
      }))
      findings.push(`📂 **发现目录 ${dirPath}**：包含 ${entries.slice(0, 6).join('、')}`)
    }
  }

  // 6. Probe project domains / URLs if present
  const allDomains = [...new Set([...(project.domains || []), ...(extraDomains || [])])]
    .map(d => String(d || '').trim())
    .filter(Boolean)
    .map(d => /^https?:\/\//i.test(d) ? d : `https://${d}`)

  const suggestedPatrols = []
  for (const url of allDomains.slice(0, 5)) {
    const httpProbe = await probeHttpUrlForOps(url, { timeoutMs: 7000 })
    const redirectChain = (httpProbe.hops || []).length > 1
      ? ` → 跳转至 ${httpProbe.finalUrl}`
      : ''
    discoveredAssets.push(store.upsertProjectAsset({
      projectId: project.id,
      kind: 'domain',
      name: httpProbe.hostname || url,
      value: `${url}${redirectChain} (${httpProbe.ok ? `HTTP ${httpProbe.finalStatus}, ${httpProbe.totalMs}ms` : (httpProbe.error || `HTTP ${httpProbe.finalStatus}`)})`,
      metadata: {
        finalUrl: httpProbe.finalUrl,
        dnsAddresses: httpProbe.dnsAddresses,
        server: httpProbe.server,
        pageTitle: httpProbe.pageTitle,
      },
      source: 'auto_scan',
    }))
    findings.push(`🌐 **入口域名探测 (${url})**：${httpProbe.summary || httpProbe.error}`)

    // Ensure a Continuous HTTP Patrol exists for this project domain!
    const patrol = store.upsertProjectPatrol({
      projectId: project.id,
      name: `核心域名可用性守护 (${httpProbe.hostname || url})`,
      kind: 'http_url',
      config: {
        url,
        warnLatencyMs: 3500,
        critLatencyMs: 7500,
      },
      enabled: true,
      intervalSec: 180,
    })
    suggestedPatrols.push(patrol)
  }

  // Ensure baseline Disk & Memory Continuous Patrols exist for this project's sandbox
  const diskPatrol = store.upsertProjectPatrol({
    projectId: project.id,
    name: `${project.name} · 根分区磁盘水位守护`,
    kind: 'sandbox_metric',
    config: {
      sandboxId: client.id,
      metricKey: 'disk.root_used_pct',
      unit: '%',
      warnThreshold: 82,
      critThreshold: 92,
    },
    enabled: true,
    intervalSec: 180,
  })
  const memPatrol = store.upsertProjectPatrol({
    projectId: project.id,
    name: `${project.name} · 内存饱和度水位守护`,
    kind: 'sandbox_metric',
    config: {
      sandboxId: client.id,
      metricKey: 'mem.used_pct',
      unit: '%',
      warnThreshold: 85,
      critThreshold: 94,
    },
    enabled: true,
    intervalSec: 180,
  })
  suggestedPatrols.push(diskPatrol, memPatrol)

  // Append discovery digest into project dossier if not yet recorded
  const scanSection = [
    `### 环境自动摸底记录 (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`,
    ...findings.map(f => `- ${f}`),
  ].join('\n')
  const prevDossier = String(project.dossierMd || '').trim()
  const updatedDossier = prevDossier
    ? `${prevDossier.replace(/### 环境自动摸底记录[\s\S]*?(?=\n### |\n## |$)/, '').trim()}\n\n${scanSection}`
    : scanSection

  store.upsertProject({
    ...project,
    sandboxIds: [...new Set([...(project.sandboxIds || []), client.id])],
    domains: allDomains.length > 0 ? allDomains : project.domains,
    dossierMd: updatedDossier,
  })

  store.recordEngineerGrowthEvent({
    projectId: project.id,
    kind: 'environment_scan',
    title: `完成项目「${project.name}」上机只读摸底探查`,
    detail: `自动识别 ${discoveredAssets.length} 项主机/服务/目录/域名拓扑，并建立 ${suggestedPatrols.length} 项持续巡检守护`,
    expDelta: 45,
  })

  syncProjectDossierFile(store, project.id, baseWorkspaceDir)
  const bundle = store.getProjectFullBundle(project.id)
  const mastery = evaluateProjectMastery(bundle)

  const engineerName = store.getEngineerProfile().name || '灵枢'
  const narrative = [
    `我已经登录 **${client.name}** 完成了对项目 **「${project.name}」** 的只读摸底探查，目前已将该项目的熟悉度提升至 **${mastery.score}%**：`,
    ...findings.map(f => `• ${f}`),
    suggestedPatrols.length > 0
      ? `• 🛡️ 已同步为该项目配置 **${suggestedPatrols.length} 项 7×24 持续运维巡检规则**（异常将自动防抖生成项目工单）。`
      : '',
  ].filter(Boolean).join('\n')

  const hostAsset = bundle.assets.find(a => a.kind === 'host')
  const stackAsset = bundle.assets.find(a => a.kind === 'service' && a.name.includes('组件'))
  const domainAsset = bundle.assets.find(a => a.kind === 'domain')
  const firstRedline = bundle.redlines[0]
  const discoveryGrid = [
    { icon: 'server', label: '节点基线', value: hostAsset?.value || `${client.name} 在线` },
    { icon: 'box', label: '检测到组件栈', value: stackAsset?.value || '已采集活跃进程与端口拓扑' },
    { icon: 'globe', label: '域名链路探测', value: domainAsset?.value || '暂未配置公网域名' },
    { icon: 'ban', label: '已牢记红线', value: firstRedline?.ruleText || '默认遵循 L0~L3 正交安全护栏' },
  ]

  return {
    ok: true,
    engineerName,
    narrative,
    findings,
    discoveryGrid,
    expGained: 45,
    discoveredAssetsCount: discoveredAssets.length,
    patrolsConfiguredCount: suggestedPatrols.length,
    mastery,
    projectBundle: bundle,
  }
}

function collectMarkdownFilesFromLocalDir(localDirPath, allowedRoots = []) {
  const cleanDir = String(localDirPath || '').trim()
  if (!cleanDir) return []
  const resolvedDir = resolve(cleanDir)

  // Security boundary check: restrict local doc scanning to permitted workspace roots
  if (allowedRoots.length > 0) {
    const allowed = allowedRoots.some(root => {
      if (!root) return false
      const r = resolve(root)
      return resolvedDir === r || resolvedDir.startsWith(`${r}/`)
    })
    if (!allowed) {
      throw new Error(`目录 ${cleanDir} 不在当前授权工作区范围内（仅允许读取工作区目录下的项目文档）`)
    }
  }
  if (!existsSync(resolvedDir) || !statSync(resolvedDir).isDirectory()) {
    throw new Error(`目录不存在或不可读: ${cleanDir}`)
  }

  const collected = []
  const visit = (dir, depth = 0) => {
    if (depth > 2 || collected.length >= 10) return
    const entries = readdirSync(dir, { withFileTypes: true })
    for (const ent of entries) {
      if (collected.length >= 10) break
      if (ent.name.startsWith('.') || ent.name === 'node_modules') continue
      const full = join(dir, ent.name)
      if (ent.isDirectory()) {
        if (['docs', 'doc', 'runbooks', 'ops', 'deploy'].includes(ent.name.toLowerCase()) || depth === 0) {
          visit(full, depth + 1)
        }
      } else if (/\.(md|txt|ya?ml)$/i.test(ent.name)) {
        try {
          const st = statSync(full)
          if (st.size > 0 && st.size <= 128 * 1024) {
            collected.push({
              name: full.slice(resolvedDir.length + 1) || ent.name,
              content: readFileSync(full, 'utf8'),
            })
          }
        } catch { /* ignore unreadable file */ }
      }
    }
  }
  visit(resolvedDir, 0)
  return collected
}

/**
 * Import & Digest Project Documentation / Architecture Notes / Local Directory (`项目信息导入与归纳`).
 * Combines LLM semantic digestion (when available) with deterministic parser extraction so it is
 * both deeply intelligent and 100% deterministic in offline/air-gapped environments.
 */
export async function digestProjectDocs({
  store,
  modelOps = null,
  projectId,
  rawText = '',
  sourceLabel = 'manual_import',
  localDirPath = '',
  allowedRoots = [],
  baseWorkspaceDir = '',
}) {
  const project = store.getProject(projectId)
  if (!project) throw new Error(`项目 ${projectId} 不存在`)

  let combinedText = String(rawText || '').trim()
  const importedFiles = []
  if (localDirPath && String(localDirPath).trim()) {
    const files = collectMarkdownFilesFromLocalDir(localDirPath, allowedRoots)
    for (const f of files) {
      importedFiles.push(f.name)
      combinedText += `\n\n# [文件: ${f.name}]\n${f.content.slice(0, 12000)}`
    }
  }
  combinedText = combinedText.trim()
  if (!combinedText) {
    throw new Error('请输入要导入的项目文档/资料内容，或提供包含 Markdown/YAML 文档的有效目录路径')
  }

  // 1. Deterministic structural extraction baseline
  const det = parseNaturalProjectInput(combinedText)

  // 2. Optional LLM semantic digestion when gateway is online
  let llmExtracted = null
  const llm = modelOps?.gateway?.getLlm?.() ?? null
  const selection = modelOps?.resolveSelection?.() ?? null
  if (llm && selection?.provider && selection?.model) {
    try {
      const startedAt = Date.now()
      const res = await callModel({
        llm,
        selection,
        maxTokens: 1400,
        timeoutMs: 35000,
        system: [
          '你是资深驻场虚拟运维工程师的项目知识消化引擎。请从用户导入的项目文档中提炼结构化运维记忆，仅输出严格 JSON 对象：',
          '{',
          '  "architectureSummary": "150字以内的项目业务定位与核心架构摘要",',
          '  "owner": "负责人姓名（未提及则空字符串）",',
          '  "assets": [{"kind":"domain|service|host|path|config|log_path|contact|dependency", "name":"资产简称", "value":"具体地址/路径/说明"}],',
          '  "redlines": ["必须严格遵守的操作红线或禁忌"],',
          '  "sops": [{"title":"SOP标题", "triggerPattern":"逗号分隔触发词", "diagnosticCommands":["只读排查命令"], "remediationCommands":["修复命令"], "notes":"注意事项"}]',
          '}',
        ].join('\n'),
        messages: [{
          id: `digest-${Date.now()}`,
          role: 'user',
          content: [{ type: 'text', text: `目标项目：${project.name}\n导入资料内容：\n${combinedText.slice(0, 14000)}` }],
        }],
        onUsage: (usage, meta) => {
          store.recordTokenUsage({
            kind: 'project_digest',
            provider: selection.provider,
            model: selection.model,
            usage,
            durationMs: meta?.durationMs ?? (Date.now() - startedAt),
          })
        },
      })
      const rawOut = res.blocks.filter(b => b.type === 'text').map(b => b.text).join('\n')
      llmExtracted = extractJsonObject(rawOut)
    } catch {
      // Fallback cleanly to deterministic extraction
      llmExtracted = null
    }
  }

  const savedAssets = []
  const conflicts = []
  const savedSops = []
  const savedRedlines = []

  const recordAsset = (kind, name, value) => {
    const cleanName = String(name || '').trim().slice(0, 80)
    const cleanVal = String(value || '').trim().slice(0, 300)
    if (!cleanName || !cleanVal) return
    const existing = store.findProjectAsset(project.id, kind, cleanName)
    if (existing && existing.value && existing.value !== cleanVal) {
      conflicts.push({ kind, name: cleanName, previousValue: existing.value, newValue: cleanVal })
    }
    savedAssets.push(store.upsertProjectAsset({
      projectId: project.id,
      kind,
      name: cleanName,
      value: cleanVal,
      source: sourceLabel,
    }))
  }

  // Merge deterministic + LLM assets
  for (const d of det.domains) {
    let hostLabel = d
    try { hostLabel = new URL(d).hostname } catch { /* keep */ }
    recordAsset('domain', hostLabel, d)
  }
  for (const p of det.paths) {
    const isLog = /log/i.test(p)
    const isCfg = /etc|conf|config|\.yml|\.yaml|\.json/i.test(p)
    recordAsset(isLog ? 'log_path' : (isCfg ? 'config' : 'path'), p, p)
  }
  for (const svc of det.services) {
    recordAsset('service', svc, `项目依赖服务组件: ${svc}`)
  }
  if (Array.isArray(llmExtracted?.assets)) {
    for (const a of llmExtracted.assets.slice(0, 25)) {
      if (a?.name && a?.value) {
        recordAsset(a.kind || 'service', a.name, a.value)
      }
    }
  }

  // Merge redlines
  const mergedRedlines = [...new Set([
    ...det.redlines,
    ...(Array.isArray(llmExtracted?.redlines) ? llmExtracted.redlines.map(r => String(r || '').trim()) : []),
  ])].filter(Boolean)

  for (const ruleText of mergedRedlines.slice(0, 12)) {
    savedRedlines.push(store.upsertProjectRedline({
      projectId: project.id,
      ruleText,
      severity: 'high',
      source: sourceLabel,
    }))
  }

  // Merge SOPs
  const mergedSops = [
    ...(Array.isArray(llmExtracted?.sops) ? llmExtracted.sops : []),
    ...det.sops,
  ]
  const seenSopTitles = new Set()
  for (const sop of mergedSops.slice(0, 8)) {
    const title = String(sop?.title || '').trim()
    if (!title || seenSopTitles.has(title.toLowerCase())) continue
    seenSopTitles.add(title.toLowerCase())
    savedSops.push(store.upsertProjectSop({
      projectId: project.id,
      title,
      triggerPattern: String(sop.triggerPattern || title),
      diagnosticCommands: Array.isArray(sop.diagnosticCommands) ? sop.diagnosticCommands : [],
      remediationCommands: Array.isArray(sop.remediationCommands) ? sop.remediationCommands : [],
      notes: String(sop.notes || ''),
      status: 'verified',
      author: sourceLabel,
    }))
  }

  // Update project dossier & metadata
  const archSummary = String(llmExtracted?.architectureSummary || det.description || '').trim()
  const nextOwner = String(project.owner || llmExtracted?.owner || det.owner || '').trim()
  const nextDomains = [...new Set([...(project.domains || []), ...det.domains])]

  const importHeader = `### 导入资料归纳 (${importedFiles.length > 0 ? importedFiles.join(', ') : sourceLabel} · ${new Date().toISOString().slice(0, 10)})`
  const importExcerpt = archSummary
    ? `${importHeader}\n${archSummary}\n\n${combinedText.slice(0, 3200)}`
    : `${importHeader}\n${combinedText.slice(0, 3500)}`
  const nextDossier = project.dossierMd
    ? `${project.dossierMd.trim()}\n\n${importExcerpt}`
    : importExcerpt

  store.upsertProject({
    ...project,
    owner: nextOwner,
    description: project.description || archSummary.slice(0, 220),
    domains: nextDomains,
    dossierMd: nextDossier.slice(0, 24000),
  })

  // Auto-create HTTP patrols for any newly imported domains if none exist yet
  const existingPatrolUrls = new Set(
    store.listProjectPatrols({ projectId: project.id }).map(p => p.config?.url).filter(Boolean),
  )
  for (const url of det.domains.slice(0, 4)) {
    if (!existingPatrolUrls.has(url)) {
      let hostLabel = url
      try { hostLabel = new URL(url).hostname } catch { /* ignore */ }
      store.upsertProjectPatrol({
        projectId: project.id,
        name: `域名探活守护 (${hostLabel})`,
        kind: 'http_url',
        config: { url, warnLatencyMs: 3500, critLatencyMs: 7500 },
        enabled: true,
        intervalSec: 180,
      })
    }
  }

  store.recordEngineerGrowthEvent({
    projectId: project.id,
    kind: 'knowledge_import',
    title: `消化吸收项目「${project.name}」资料文档`,
    detail: `归纳资产 ${savedAssets.length} 项、SOP ${savedSops.length} 套、运维红线 ${savedRedlines.length} 条${conflicts.length > 0 ? `（更新变更 ${conflicts.length} 处）` : ''}`,
    expDelta: 35 + savedSops.length * 10 + savedRedlines.length * 5,
  })

  syncProjectDossierFile(store, project.id, baseWorkspaceDir)
  const bundle = store.getProjectFullBundle(project.id)
  const mastery = evaluateProjectMastery(bundle)

  return {
    ok: true,
    importedFiles,
    assetsCount: savedAssets.length,
    sopsCount: savedSops.length,
    redlinesCount: savedRedlines.length,
    conflicts,
    mastery,
    projectBundle: bundle,
  }
}

/**
 * Conversational Guided Onboarding Assistant (`初始化对话式引导创建项目`).
 * Lets the user talk naturally to the Virtual Ops Engineer during project initialization
 * to create or enrich the target project step-by-step.
 */
export async function guidedOnboardingChat({
  store,
  modelOps = null,
  projectId = '',
  userText = '',
  engineerNameOverride = '',
  baseWorkspaceDir = '',
}) {
  const cleanText = String(userText || '').trim()
  if (!cleanText) throw new Error('请输入项目介绍或回复内容')

  if (engineerNameOverride && String(engineerNameOverride).trim()) {
    store.updateEngineerProfile({ name: String(engineerNameOverride).trim() })
  }
  const engineer = store.getEngineerProfile()
  const parsed = parseNaturalProjectInput(cleanText)

  let project = projectId ? store.getProject(projectId) : null
  let createdNew = false
  if (!project) {
    const inferredName = parsed.name || cleanText.split(/[,，。；;\n]/)[0].trim().slice(0, 28) || '核心业务项目'
    const defaultSandbox = store.getSettings()?.sandboxes?.[0]?.id || 'sandbox-primary'
    project = store.upsertProject({
      name: inferredName,
      env: parsed.env || 'prod',
      owner: parsed.owner || '',
      description: parsed.description || cleanText.slice(0, 200),
      domains: parsed.domains,
      sandboxIds: [defaultSandbox],
      feishuTargetKeys: store.listFeishuChatTargets().filter(t => t.monitored).map(t => t.targetKey),
      dossierMd: `### 立项交接原始说明\n${cleanText}`,
    })
    createdNew = true
    store.recordEngineerGrowthEvent({
      projectId: project.id,
      kind: 'project_onboarded',
      title: `正式接管目标运维项目「${project.name}」`,
      detail: `通过引导式交接建立项目空间 (${project.env})`,
      expDelta: 50,
    })
  }

  // Digest any structured facts/domains/paths/redlines/SOPs present in the user's message
  const digestOut = await digestProjectDocs({
    store,
    modelOps,
    projectId: project.id,
    rawText: cleanText,
    sourceLabel: 'guided_onboarding',
    baseWorkspaceDir,
  })

  const bundle = digestOut.projectBundle
  const mastery = digestOut.mastery
  const topBlindSpots = mastery.blindSpots.slice(0, 2)

  const replyLines = [
    createdNew
      ? `收到！我是 **${engineer.name}**，已为你创建并接管目标项目 **「${bundle.project.name}」**（环境：\`${bundle.project.env}\`）。`
      : `已将你补充的信息归纳进 **「${bundle.project.name}」** 的全景记忆库！`,
    `• 当前我对这个项目的整体熟悉度已达 **${mastery.score}% (${mastery.masteryStage})**——本次提取了 **${digestOut.assetsCount} 项资产拓扑**、**${digestOut.redlinesCount} 条操作红线** 与 **${digestOut.sopsCount} 套 SOP**。`,
    topBlindSpots.length > 0
      ? `• 接下来为了让我了解项目的一切，建议我们继续补齐：\n${topBlindSpots.map(b => `  - ${b}`).join('\n')}\n你可以直接点击 **「🔍 上机只读摸底探查」**，或者继续打字告诉我！`
      : '• 核心维度已经非常完备！你可以随时点击 **「完成交接进入工单工作台」** 开始持续运维。',
  ]

  const domainAsset = bundle.assets.find(a => a.kind === 'domain')
  const pathAssets = bundle.assets.filter(a => ['path', 'log_path', 'config'].includes(a.kind))
  const firstRedline = bundle.redlines[0]
  const discoveryGrid = [
    { icon: 'box', label: '项目定位', value: `${bundle.project.name} (${bundle.project.env}) · 负责人: ${bundle.project.owner || '待填'}` },
    { icon: 'globe', label: '入口域名', value: domainAsset?.value || '待补充或上机摸底' },
    { icon: 'folder', label: '关键路径', value: pathAssets.map(a => a.name).slice(0, 3).join(', ') || '待上机自动探查' },
    { icon: 'ban', label: '已牢记红线', value: firstRedline?.ruleText || '待导入或补充项目操作禁忌' },
  ]
  const expGained = (createdNew ? 50 : 0) + 35 + digestOut.sopsCount * 10 + digestOut.redlinesCount * 5

  return {
    ok: true,
    createdNew,
    projectId: bundle.project.id,
    engineerReply: replyLines.join('\n'),
    discoveryGrid,
    expGained,
    mastery,
    projectBundle: bundle,
  }
}

/**
 * Automatically match an inbound demand (Feishu DM/Group, Alertmanager Webhook, Manual) to its owning Project!
 */
export function autoMatchProjectForIntake(store, {
  chatId = '',
  chatType = 'group',
  senderOpenId = '',
  text = '',
  explicitProjectId = '',
} = {}) {
  if (explicitProjectId) {
    const explicit = store.getProject(explicitProjectId)
    if (explicit) return explicit
  }

  const projects = store.listProjects()
  if (projects.length === 0) return null

  // 1. Direct Feishu monitored chat/user binding match
  const chatKey = chatId ? `chat:${chatId}` : ''
  const userKey = chatType === 'p2p' && senderOpenId ? `p2p_user:${senderOpenId}` : ''
  for (const proj of projects) {
    const keys = Array.isArray(proj.feishuTargetKeys) ? proj.feishuTargetKeys : []
    if ((chatKey && keys.includes(chatKey)) || (userKey && keys.includes(userKey)) || (chatId && keys.includes(chatId))) {
      return proj
    }
  }

  // 2. Content match against project name, slug, domains, or registered assets
  const lower = String(text || '').toLowerCase()
  if (lower) {
    let bestProj = null
    let bestScore = 0
    for (const proj of projects) {
      let score = 0
      if (proj.name && lower.includes(proj.name.toLowerCase())) score += 5
      if (proj.slug && proj.slug.length >= 3 && lower.includes(proj.slug.toLowerCase())) score += 3
      for (const dom of proj.domains || []) {
        const cleanDom = String(dom).replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase()
        if (cleanDom && lower.includes(cleanDom)) score += 6
      }
      const assets = store.listProjectAssets(proj.id)
      for (const a of assets) {
        if (a.name && a.name.length >= 3 && lower.includes(a.name.toLowerCase())) score += 2
        if (a.kind === 'domain' && a.value && lower.includes(a.value.replace(/^https?:\/\//i, '').toLowerCase())) score += 5
      }
      if (score > bestScore) {
        bestScore = score
        bestProj = proj
      }
    }
    if (bestProj && bestScore > 0) return bestProj
  }

  // 3. Single active project default
  if (projects.length === 1) return projects[0]
  return null
}

/**
 * Classify ticket type (`incident` | `change` | `request` | `inquiry` | `patrol`) and priority (`P1`..`P3`).
 */
export function classifyTicketTypeAndPriority(text = '', source = 'feishu') {
  if (source === 'patrol') return { ticketType: 'patrol', priority: 'P2' }
  if (source === 'alert-webhook') {
    const isCrit = /(critical|p0|p1|宕机|不可用|雪崩)/i.test(text)
    return { ticketType: 'incident', priority: isCrit ? 'P1' : 'P2' }
  }
  const s = String(text || '')
  let priority = 'P2'
  if (/(严重|宕机|全站|不可用|502|504|雪崩|锁死|紧急|p0|p1)/i.test(s)) priority = 'P1'
  else if (/(咨询|请问|谁负责|在哪|怎么配|帮忙看下配置)/i.test(s)) priority = 'P3'

  let ticketType = 'incident'
  if (/(故障|报错|异常|超时|打不开|挂了|满|高水位|告警|500|502|504|403|oom)/i.test(s)) {
    ticketType = 'incident'
  } else if (/(重启|清理|扩容|缩容|发布|升级|回滚|修改|变更|删除|切换|开启|关闭)/i.test(s)) {
    ticketType = 'change'
  } else if (/(申请|开通|授权|导出|捞取|提供|备份一份)/i.test(s)) {
    ticketType = 'request'
  } else if (/(正常吗|是否可用|状态|在哪个目录|谁负责|多少|看下|查下)/i.test(s)) {
    ticketType = 'inquiry'
  }
  return { ticketType, priority }
}

/**
 * Assemble the rich `<project_brain>` context block for the Virtual Ops Engineer when handling a ticket.
 */
export function assembleProjectBrainPrompt(store, projectId, queryText = '') {
  if (!projectId) {
    const allProjects = store.listProjects()
    if (allProjects.length === 0) {
      return '<project_brain>\n当前尚未绑定具体运维项目；若在排障中识别到明确业务系统信息，可调用 stage_project_induction 记录归纳候选项。\n</project_brain>'
    }
    return `<project_brain>\n当前工单暂未归属特定项目（系统已有项目：${allProjects.map(p => `${p.name}[${p.id}]`).join('、')}）。\n</project_brain>`
  }

  const bundle = store.getProjectFullBundle(projectId)
  if (!bundle?.project) return ''
  const { project, assets, sops, redlines, patrols } = bundle
  const mastery = evaluateProjectMastery(bundle)
  const matchedSops = store.matchProjectSops(projectId, queryText)
  const activeSops = matchedSops.length > 0 ? matchedSops : sops.slice(0, 4)

  const lines = [
    `<project_brain project_id="${project.id}" project_name="${project.name}" env="${project.env}" mastery="${mastery.score}%">`,
    `【所属项目全景记忆：${project.name} (${project.env}) · 负责人: ${project.owner || '未登记'} · 熟悉度 ${mastery.score}%】`,
    project.description ? `业务定位：${project.description}` : '',
    project.dossierMd ? `架构与运维档案摘要：\n${project.dossierMd.slice(0, 2200)}` : '',
    assets.length > 0 ? [
      '已知项目拓扑与资产清单：',
      ...assets.slice(0, 24).map(a => `- [${a.kind}] ${a.name}: ${a.value}`),
    ].join('\n') : '已知项目拓扑与资产清单：暂无记录',
    redlines.length > 0 ? [
      '🚫 项目专属运维红线（制定方案与执行时严禁违反）：',
      ...redlines.map(r => `- ${r.ruleText}`),
    ].join('\n') : '',
    activeSops.length > 0 ? [
      '⚡ 关联标准 SOP 剧本（优先参考复用）：',
      ...activeSops.map(s => `- 《${s.title}》(触发: ${s.triggerPattern}) | 排查: ${(s.diagnosticCommands || []).join(' ; ') || '无'} | 修复: ${(s.remediationCommands || []).join(' ; ') || '无'} ${s.notes ? `| 要点: ${s.notes}` : ''}`),
    ].join('\n') : '',
    patrols.length > 0 ? [
      '🛡️ 已配置的持续巡检守护项：',
      ...patrols.slice(0, 8).map(p => `- ${p.name} [${p.kind}] 最近状态=${p.lastStatus || 'pending'} ${p.lastValue || ''}`),
    ].join('\n') : '',
    mastery.blindSpots.length > 0 ? [
      '❓ 当前待补齐的项目认知盲区（若本单排查中发现相关线索，请调用 stage_project_induction 归纳补齐）：',
      ...mastery.blindSpots.slice(0, 4).map(b => `- ${b}`),
    ].join('\n') : '',
    '</project_brain>',
  ].filter(Boolean)

  return lines.join('\n')
}

/**
 * Commit selected `ticket_inductions` from a ticket into the permanent Project Brain (`了解项目的一切`).
 */
export function applyTicketInductions({
  store,
  ticketId,
  inductionIds = null,
  projectIdOverride = '',
  actor = 'human-sre',
  baseWorkspaceDir = '',
}) {
  const allInductions = store.listTicketInductions(ticketId)
  const pending = allInductions.filter(item => item.status === 'pending')
  const targetList = Array.isArray(inductionIds)
    ? pending.filter(item => inductionIds.includes(item.id))
    : pending

  const ticket = store.getTicket(ticketId)
  let targetProjectId = projectIdOverride || ticket?.projectId || ''
  if (!targetProjectId) {
    const firstProj = store.listProjects()[0]
    if (firstProj) targetProjectId = firstProj.id
  }
  if (!targetProjectId && targetList.length > 0) {
    // Auto-create a default project if the user confirms inductions before creating any project!
    const createdProj = store.upsertProject({
      name: '默认持续运维项目',
      env: 'prod',
      description: '由工单执行期知识归纳自动初始化的运维项目空间',
      sandboxIds: [ticket?.sandboxId || 'sandbox-primary'],
    })
    targetProjectId = createdProj.id
    if (ticket) {
      store.updateTicketLifecycle(ticket.id, { projectId: targetProjectId })
    }
  }

  const applied = []
  for (const ind of targetList) {
    const p = ind.payload || {}
    const projId = projectIdOverride || ind.projectId || targetProjectId
    if (!projId) continue

    if (ind.kind === 'asset') {
      store.upsertProjectAsset({
        projectId: projId,
        kind: p.assetKind || 'service',
        name: p.name || ind.title,
        value: p.value || ind.summary,
        metadata: { fromTicketId: ticketId },
        source: `ticket:${ticketId}`,
      })
    } else if (ind.kind === 'dossier_note') {
      const proj = store.getProject(projId)
      if (proj) {
        const noteBlock = `### 工单归纳补充 (${ticketId} · ${ind.title})\n${p.content || ind.summary}`
        store.upsertProject({
          ...proj,
          dossierMd: proj.dossierMd ? `${proj.dossierMd.trim()}\n\n${noteBlock}` : noteBlock,
        })
      }
    } else if (ind.kind === 'sop') {
      store.upsertProjectSop({
        projectId: projId,
        title: p.title || ind.title,
        triggerPattern: p.triggerPattern || ind.title,
        diagnosticCommands: Array.isArray(p.diagnosticCommands) ? p.diagnosticCommands : [],
        remediationCommands: Array.isArray(p.remediationCommands) ? p.remediationCommands : [],
        notes: p.notes || ind.summary,
        status: 'verified',
        author: `ticket:${ticketId}`,
      })
    } else if (ind.kind === 'redline') {
      store.upsertProjectRedline({
        projectId: projId,
        ruleText: p.ruleText || ind.summary || ind.title,
        severity: p.severity || 'high',
        source: `ticket:${ticketId}`,
      })
      // Also mirror verified redline into global `env_facts` for DSH system prompt memory
      store.recordLearning({
        kind: 'env_fact',
        category: `project:${projId}`,
        ruleText: p.ruleText || ind.summary || ind.title,
        author: 'human',
        verified: true,
      })
    } else if (ind.kind === 'patrol') {
      store.upsertProjectPatrol({
        projectId: projId,
        name: p.name || ind.title,
        kind: p.patrolKind || (p.url ? 'http_url' : 'sandbox_command'),
        config: p.config || (p.url ? { url: p.url, warnLatencyMs: 3500, critLatencyMs: 7500 } : { command: p.command || 'df -h' }),
        enabled: true,
        intervalSec: p.intervalSec || 180,
      })
    }

    store.markTicketInductionStatus(ind.id, 'applied', projId)
    applied.push(store.getTicketInduction(ind.id))
  }

  if (applied.length > 0 && targetProjectId) {
    store.recordEngineerGrowthEvent({
      projectId: targetProjectId,
      ticketId,
      kind: 'ticket_induction',
      title: `从工单 ${ticketId} 归纳吸收 ${applied.length} 项项目实战知识`,
      detail: applied.map(a => `[${a.kind}] ${a.title}`).join('；').slice(0, 220),
      expDelta: applied.length * 15,
    })
    syncProjectDossierFile(store, targetProjectId, baseWorkspaceDir)
  }

  return {
    ok: true,
    appliedCount: applied.length,
    applied,
    projectId: targetProjectId,
    projectBundle: targetProjectId ? store.getProjectFullBundle(targetProjectId) : null,
  }
}
