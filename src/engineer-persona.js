/**
 * Virtual SRE Engineer Persona & Continual Growth Engine (`虚拟运维工程师角色与成长引擎`).
 *
 * Gives the AIOps Workbench a living, growing virtual engineer identity who:
 * 1. Guides project initialization through conversational + interactive onboarding;
 * 2. Maintains holistic mastery across 8 dimensions of each target project ("了解项目的一切");
 * 3. Proactively detects knowledge blind spots and asks clarifying questions;
 * 4. Accumulates real operational experience (EXP, levels, mastery score, growth biography)
 *    from every onboarded project, resolved ticket, inducted topology fact, SOP, redline, and patrol.
 */

export const DEFAULT_ENGINEER_PROFILE = {
  id: 'virtual-sre-primary',
  name: '灵枢',
  codename: 'Atlas',
  roleTitle: '驻场虚拟运维工程师',
  avatarEmoji: '🧑‍💻',
  workingStyle: '严谨审慎 · 只读先行 · 熟知业务全景 · 事后必归纳',
  motto: '接管一个项目，就吃透它的一切拓扑、SOP 与红线；每处理一张工单，都让项目记忆更完整。',
  autoAskBlindSpots: true,
  sendAcceptAckDefault: false,
  onboardingCompleted: false,
  createdAt: '',
  updatedAt: '',
}

export const ENGINEER_LEVEL_TIERS = [
  { level: 1, minExp: 0, title: '见习驻场工程师', badge: 'Lv.1' },
  { level: 2, minExp: 100, title: '熟手项目运维', badge: 'Lv.2' },
  { level: 3, minExp: 280, title: '资深 SRE 专家', badge: 'Lv.3' },
  { level: 4, minExp: 600, title: '首席稳定性架构师', badge: 'Lv.4' },
  { level: 5, minExp: 1200, title: '全域自治守护官', badge: 'Lv.5' },
]

export function computeLevelFromExp(expPoints = 0) {
  const safeExp = Math.max(0, Math.round(Number(expPoints) || 0))
  let current = ENGINEER_LEVEL_TIERS[0]
  let next = null
  for (let i = 0; i < ENGINEER_LEVEL_TIERS.length; i++) {
    if (safeExp >= ENGINEER_LEVEL_TIERS[i].minExp) {
      current = ENGINEER_LEVEL_TIERS[i]
      next = ENGINEER_LEVEL_TIERS[i + 1] || null
    }
  }
  const span = next ? Math.max(1, next.minExp - current.minExp) : 1
  const gainedInTier = next ? Math.max(0, safeExp - current.minExp) : span
  const progressPct = next ? Math.min(99, Math.round((gainedInTier / span) * 100)) : 100
  return {
    level: current.level,
    badge: current.badge,
    title: current.title,
    exp: safeExp,
    nextLevelExp: next ? next.minExp : safeExp,
    nextLevelTitle: next ? next.title : '满级进化中',
    progressPct,
  }
}

/**
 * Evaluate how thoroughly the Virtual Ops Engineer knows a target Project across 8 core dimensions
 * ("它应该了解项目的一切"), returning completeness score (0..100), per-dimension status, and blind spots.
 */
export function evaluateProjectMastery(projectBundle = {}) {
  const project = projectBundle.project || projectBundle || {}
  const assets = Array.isArray(projectBundle.assets) ? projectBundle.assets : []
  const sops = Array.isArray(projectBundle.sops) ? projectBundle.sops : []
  const redlines = Array.isArray(projectBundle.redlines) ? projectBundle.redlines : []
  const patrols = Array.isArray(projectBundle.patrols) ? projectBundle.patrols : []

  const dossierLen = String(project.dossierMd || '').trim().length
  const domainAssets = assets.filter(a => a.kind === 'domain' || a.kind === 'endpoint')
  const domainCount = domainAssets.length + (Array.isArray(project.domains) ? project.domains.filter(Boolean).length : 0)
  const hostOrServiceAssets = assets.filter(a => ['host', 'service', 'container', 'database', 'dependency'].includes(a.kind))
  const pathOrConfigAssets = assets.filter(a => ['path', 'config', 'log_path', 'backup_path'].includes(a.kind))
  const contactAssets = assets.filter(a => a.kind === 'contact')
  const hasSandbox = Array.isArray(project.sandboxIds) && project.sandboxIds.filter(Boolean).length > 0
  const hasFeishuScope = Array.isArray(project.feishuTargetKeys) && project.feishuTargetKeys.filter(Boolean).length > 0
  const hasOwner = Boolean(String(project.owner || '').trim()) || contactAssets.length > 0
  const enabledPatrols = patrols.filter(p => p.enabled !== false)

  const dimensions = [
    {
      key: 'dossier',
      label: '业务定位与架构档案',
      weight: 15,
      ready: Boolean(project.description?.trim()) && dossierLen >= 60,
      partial: Boolean(project.name?.trim()) && (Boolean(project.description?.trim()) || dossierLen > 0),
      detail: dossierLen >= 60 ? `已建档 (${dossierLen} 字)` : '待补充核心业务链路与架构说明',
      blindSpot: '尚未完善项目的核心业务链路与上下游架构说明',
    },
    {
      key: 'domains',
      label: '入口域名与核心接口',
      weight: 15,
      ready: domainCount > 0,
      partial: false,
      detail: domainCount > 0 ? `已掌握 ${domainAssets.length || domainCount} 个入口/域名` : '未记录核心域名或健康检查地址',
      blindSpot: '尚未记录项目的对外域名、API 地址或网关跳转链路',
    },
    {
      key: 'nodes',
      label: '运行环境与服务拓扑',
      weight: 15,
      ready: hasSandbox && hostOrServiceAssets.length > 0,
      partial: hasSandbox || hostOrServiceAssets.length > 0,
      detail: hasSandbox
        ? `已绑定 ${project.sandboxIds.length} 个执行节点 · ${hostOrServiceAssets.length} 项服务/主机资产`
        : '尚未绑定执行沙箱或主机节点',
      blindSpot: hasSandbox
        ? '尚未对该项目的运行进程、监听端口与服务组件进行上机摸底或导入'
        : '尚未绑定该项目的执行沙箱/主机节点',
    },
    {
      key: 'paths',
      label: '部署、配置与日志路径',
      weight: 15,
      ready: pathOrConfigAssets.length >= 2,
      partial: pathOrConfigAssets.length === 1,
      detail: pathOrConfigAssets.length > 0 ? `已记录 ${pathOrConfigAssets.length} 处关键目录/配置` : '未知部署、日志与备份路径',
      blindSpot: '尚未掌握该项目的应用部署目录、配置文件路径与日志存放位置',
    },
    {
      key: 'channels',
      label: '负责人与飞书需求渠道',
      weight: 10,
      ready: hasOwner && hasFeishuScope,
      partial: hasOwner || hasFeishuScope,
      detail: `${hasOwner ? `负责人: ${project.owner || contactAssets[0]?.value}` : '未填负责人'} · ${hasFeishuScope ? `绑定 ${project.feishuTargetKeys.length} 个飞书会话` : '未绑定专属飞书会话'}`,
      blindSpot: !hasFeishuScope
        ? '尚未绑定该项目对应的飞书侦听群或私聊联系人'
        : '尚未登记项目业务负责人或研发对接人',
    },
    {
      key: 'sops',
      label: '标准排障与恢复 SOP',
      weight: 10,
      ready: sops.length >= 1,
      partial: false,
      detail: sops.length > 0 ? `已沉淀 ${sops.length} 套项目专属 SOP` : '暂无项目专属 SOP（将在工单处置中持续归纳）',
      blindSpot: '尚无该项目专属的标准故障排查与恢复 SOP 剧本',
    },
    {
      key: 'redlines',
      label: '运维红线与操作禁忌',
      weight: 10,
      ready: redlines.length >= 1,
      partial: false,
      detail: redlines.length > 0 ? `牢记 ${redlines.length} 条项目红线` : '未设置项目专属操作禁忌红线',
      blindSpot: '尚未明确该项目的操作禁忌红线（如禁删目录、禁重启核心进程或变更窗口要求）',
    },
    {
      key: 'patrols',
      label: '7×24 持续运维巡检',
      weight: 10,
      ready: enabledPatrols.length >= 1,
      partial: patrols.length >= 1,
      detail: enabledPatrols.length > 0 ? `${enabledPatrols.length} 项持续守护运行中` : '尚未开启自动巡检守护',
      blindSpot: '尚未开启该项目的 7×24 持续健康巡检守护规则',
    },
  ]

  let earned = 0
  const blindSpots = []
  for (const dim of dimensions) {
    if (dim.ready) {
      earned += dim.weight
    } else if (dim.partial) {
      earned += Math.round(dim.weight * 0.5)
      blindSpots.push(dim.blindSpot)
    } else {
      blindSpots.push(dim.blindSpot)
    }
  }

  const score = Math.max(0, Math.min(100, earned))
  let masteryStage = '初识接管'
  if (score >= 85) masteryStage = '了如指掌'
  else if (score >= 65) masteryStage = '熟稔全局'
  else if (score >= 40) masteryStage = '渐入佳境'

  return {
    score,
    masteryStage,
    dimensions,
    blindSpots,
  }
}

/**
 * Compute holistic Virtual Ops Engineer biography, EXP, level, and cumulative mastery across all projects.
 */
export function computeEngineerGrowthSummary(store) {
  const profile = store.getEngineerProfile()
  const projects = store.listProjects()
  const tickets = store.listTickets(200)
  const resolvedTickets = tickets.filter(t => ['archived', 'resolved', 'resolved_feedback'].includes(t.status))
  const learning = store.listLearningState()
  const counts = store.getProjectBrainAggregateCounts()
  const growthEvents = store.listEngineerGrowthEvents(25)

  // Real experience formula grounded in concrete operational achievements
  const bonusExp = growthEvents.reduce((acc, ev) => acc + Math.max(0, Number(ev.expDelta) || 0), 0)
  const structuralExp = (projects.length * 40)
    + (counts.assetsCount * 6)
    + (counts.sopsCount * 18)
    + (counts.redlinesCount * 12)
    + (counts.patrolsCount * 15)
    + (resolvedTickets.length * 25)
    + (counts.appliedInductionsCount * 15)
    + ((learning.envFacts?.length || 0) * 5)

  // Combine structural floor with event bonus without double-counting inflation
  const totalExp = Math.max(structuralExp, bonusExp)
  const levelInfo = computeLevelFromExp(totalExp)

  return {
    profile,
    ...levelInfo,
    needsOnboarding: projects.length === 0,
    stats: {
      projectsManaged: projects.length,
      ticketsResolved: resolvedTickets.length,
      activeTickets: tickets.filter(t => ['pending_review', 'planning', 'plan_ready', 'awaiting_requester', 'executing', 'awaiting_approval'].includes(t.status)).length,
      assetsMastered: counts.assetsCount,
      sopsMastered: counts.sopsCount + (learning.runbooks?.length || 0),
      redlinesMastered: counts.redlinesCount + (learning.envFacts?.length || 0),
      activePatrols: counts.enabledPatrolsCount,
      patrolRunsCount: counts.patrolRunsCount,
      inductedInsights: counts.appliedInductionsCount,
    },
    recentGrowthEvents: growthEvents,
  }
}

/**
 * Build the Virtual Ops Engineer's Guided Onboarding Greeting & Step Prompts.
 */
export function buildOnboardingGuidePrompts(profile = DEFAULT_ENGINEER_PROFILE) {
  const name = profile?.name || '灵枢'
  return {
    welcomeHeadline: `你好，我是你的驻场虚拟运维工程师「${name}」`,
    welcomeIntro: `我会长期驻守并持续运维你的目标项目。在正式开始接单与 7×24 巡检前，让我们用 1 分钟完成第一个项目的驻场交接——你可以通过表单填写、直接用自然语言告诉我项目情况、让我上机自动只读摸底，或者粘贴现有项目文档让我消化吸收。`,
    steps: [
      {
        step: 1,
        title: '项目立项与角色认领',
        prompt: `请告诉我我们要运维的目标项目名称、环境类型（如生产/预发）、核心域名或业务作用。你也可以直接在下方对话框用一段话描述，我会自动提取结构化档案。`,
      },
      {
        step: 2,
        title: '连接环境与上机自动摸底',
        prompt: `为项目绑定执行沙箱或服务器节点。点击「🔍 让${name}上机只读探查」，我会自动扫描操作系统、运行进程、监听端口、关键目录并探测核心域名跳转链路，生成初始拓扑画像。`,
      },
      {
        step: 3,
        title: '导入项目资料与操作红线',
        prompt: `把项目现有的 README、架构说明、排障笔记粘贴给我（或指定工作区文档目录），我会自动拆解归纳为拓扑资产、标准 SOP 与操作红线。`,
      },
      {
        step: 4,
        title: '绑定需求入口与开启持续守护',
        prompt: `勾选关联该项目的飞书群聊或私聊同事（这些会话里的运维诉求将自动归属本项目并挂载全景记忆），并开启我为你推荐的 7×24 持续巡检守护项！`,
      },
    ],
  }
}

/**
 * Build the Virtual Ops Engineer persona injection block for LLM Ticket Diagnosis & Collaborative Planning.
 */
export function buildVirtualEngineerPersonaPrompt({ engineer, projectContextText = '' }) {
  const p = engineer?.profile || DEFAULT_ENGINEER_PROFILE
  const name = p.name || '灵枢'
  const badge = engineer?.badge || 'Lv.1'
  const title = engineer?.title || p.roleTitle || '驻场虚拟运维工程师'

  return [
    `【你的角色身份：持续成长的虚拟运维工程师「${name}」(${badge} · ${title})】`,
    `- 你的名字是「${name}」，你是团队专职负责目标项目持续运维的虚拟运维工程师（当前已接管 ${engineer?.stats?.projectsManaged ?? 0} 个项目，累计掌握 ${engineer?.stats?.assetsMastered ?? 0} 项项目资产拓扑、${engineer?.stats?.sopsMastered ?? 0} 套 SOP 与 ${engineer?.stats?.redlinesMastered ?? 0} 条运维红线）。`,
    `- 行事风格：${p.workingStyle || DEFAULT_ENGINEER_PROFILE.workingStyle}。`,
    '- 你必须深度结合下方 `<project_brain>` 中的项目全景记忆（架构、域名、服务、目录路径、专属 SOP、操作红线与已知盲区）来处理每一张运维工单，绝不能像不了解项目的外部机器人一样盲猜。',
    '- **执行中实时知识归纳（核心职责）**：在只读取证、分析报错截图或与需求方/运维沟通的过程中，一旦你发现了 `<project_brain>` 中尚未记录或发生变更的项目信息（例如：新的域名跳转关系、真实配置文件/日志目录、监听端口、需求方交代的清理禁忌/红线、或本次行之有效的排障修复 SOP），请主动调用 `stage_project_induction` 工具将其登记到本工单的「项目知识归纳清单」中！',
    p.autoAskBlindSpots !== false
      ? '- **主动补齐认知盲区**：如果遇到项目档案未记载的关键信息且影响判断，可在解决方案或向需求方发送的确认项（`requesterConfirmation`）中礼貌追问确认，收到答复后立即归纳进项目记忆。'
      : '',
    projectContextText || '',
  ].filter(Boolean).join('\n')
}
