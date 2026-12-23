import { createHmac } from 'node:crypto'
import { Buffer } from 'node:buffer'

let cachedTenantToken = { appId: '', token: '', expiresAt: 0 }

function feishuOpenOrigin(tenantBrand = 'feishu') {
  return tenantBrand === 'lark' ? 'https://open.larksuite.com' : 'https://open.feishu.cn'
}

export async function getFeishuTenantToken(appId, appSecret, tenantBrand = 'feishu') {
  if (!appId || !appSecret) return null
  const cacheKey = `${tenantBrand}|${appId}`
  if (cachedTenantToken.appId === cacheKey && cachedTenantToken.token && cachedTenantToken.expiresAt > Date.now() + 60000) {
    return cachedTenantToken.token
  }
  const origin = feishuOpenOrigin(tenantBrand)
  const res = await fetch(`${origin}/open-apis/auth/v3/tenant_access_token/internal`, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`Feishu auth HTTP ${res.status}`)
  const data = await res.json()
  if (data.code !== 0 || !data.tenant_access_token) {
    throw new Error(`Feishu auth error (${data.code}): ${data.msg}`)
  }
  cachedTenantToken = {
    appId: cacheKey,
    token: data.tenant_access_token,
    expiresAt: Date.now() + Number(data.expire || 7200) * 1000,
  }
  return cachedTenantToken.token
}

function signFeishuCustomBot(secret, timestampSec) {
  const stringToSign = `${timestampSec}\n${secret}`
  return createHmac('sha256', stringToSign).update('').digest('base64')
}

async function downloadFeishuMessageImage(feishuSettings, messageId, imageKey) {
  if (!feishuSettings?.appId || !feishuSettings?.appSecret || !messageId || !imageKey) return null
  const token = await getFeishuTenantToken(feishuSettings.appId, feishuSettings.appSecret, feishuSettings.tenantBrand)
  if (!token) return null
  const origin = feishuOpenOrigin(feishuSettings.tenantBrand)
  const url = `${origin}/open-apis/im/v1/messages/${encodeURIComponent(messageId)}/resources/${encodeURIComponent(imageKey)}?type=image`
  const res = await fetch(url, {
    method: 'GET',
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) return null
  const contentType = (res.headers.get('content-type') || 'image/png').split(';')[0].trim()
  const mediaType = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(contentType)
    ? contentType
    : 'image/png'
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.byteLength === 0 || buf.byteLength > 6 * 1024 * 1024) return null
  return {
    name: `${imageKey}.${mediaType.split('/')[1] || 'png'}`,
    mediaType,
    base64Data: buf.toString('base64'),
  }
}

function parseFeishuMessageContent(msgType, rawContent) {
  let parsed = {}
  try {
    parsed = typeof rawContent === 'string' ? JSON.parse(rawContent) : (rawContent || {})
  } catch {
    parsed = {}
  }

  const imageKeys = []
  const textParts = []

  if (msgType === 'image') {
    if (parsed.image_key) imageKeys.push(String(parsed.image_key))
  } else if (msgType === 'post') {
    // Feishu rich-text post: `{ title, content: [[{ tag: 'text', text }, { tag: 'img', image_key }]] }`
    const postRoot = parsed.zh_cn || parsed.en_us || parsed
    if (postRoot?.title) textParts.push(String(postRoot.title))
    const paragraphs = Array.isArray(postRoot?.content) ? postRoot.content : []
    for (const para of paragraphs) {
      if (!Array.isArray(para)) continue
      const line = []
      for (const node of para) {
        if (node?.tag === 'text' && node.text) line.push(String(node.text))
        else if (node?.tag === 'a' && (node.text || node.href)) line.push(String(node.text || node.href))
        else if (node?.tag === 'img' && node.image_key) imageKeys.push(String(node.image_key))
      }
      if (line.length > 0) textParts.push(line.join(''))
    }
  } else if (parsed.text) {
    textParts.push(String(parsed.text))
    if (parsed.image_key) imageKeys.push(String(parsed.image_key))
  }

  const cleanText = textParts.join('\n').replace(/@_user_\d+/g, '').trim()
  return { text: cleanText, imageKeys }
}

function renderProgressBar(current, total, width = 8) {
  const safeTotal = Math.max(1, Number(total) || 8)
  const filled = Math.max(1, Math.min(width, Math.round((Math.max(1, Number(current) || 1) / safeTotal) * width)))
  return '▰'.repeat(filled) + '▱'.repeat(Math.max(0, width - filled))
}

function stripInlineBackticks(str) {
  return String(str ?? '').replace(/`+([^`\n]+)`+/g, '$1').replace(/`+/g, '')
}

function convertMarkdownTablesForFeishu(prose) {
  const lines = String(prose ?? '').split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    const nextLine = (lines[i + 1] || '').trim()
    const isTableHeader = line.startsWith('|') && line.endsWith('|') && /^\|[\s:|-]+\|$/.test(nextLine)
    if (!isTableHeader) {
      out.push(lines[i])
      i++
      continue
    }
    const headers = line.split('|').slice(1, -1).map(c => stripInlineBackticks(c.trim()))
    i += 2
    while (i < lines.length && lines[i].trim().startsWith('|')) {
      const cells = lines[i].trim().split('|').slice(1, -1).map(c => stripInlineBackticks(c.trim()))
      if (cells.length > 0) {
        const lead = cells[0] || ''
        const pairs = []
        for (let c = 1; c < cells.length; c++) {
          const val = cells[c]
          if (!val || val === '—' || val === '-') continue
          const hdr = headers[c]
          pairs.push(hdr ? `${hdr} ${val}` : val)
        }
        out.push(`• **${lead}**${pairs.length > 0 ? `：${pairs.join(' · ')}` : ''}`)
      }
      i++
    }
  }
  return out.join('\n')
}

/**
 * Sanitize Markdown for Feishu Card Schema 1.0 `{ tag: 'markdown' }`:
 * - Preserves fenced ```code``` blocks intact (which Feishu renders with syntax highlighting);
 * - Converts GFM `|---|---|` pipe tables (unsupported in Feishu Card v1) into clean bullet rows;
 * - Converts `## Heading` (unsupported in Feishu Card v1) into bold section titles;
 * - Strips single inline backticks `` `foo` `` (which Feishu Card v1 prints as literal ugly backticks!).
 */
export function cleanFeishuMarkdown(md) {
  const raw = String(md ?? '').trim()
  if (!raw) return ''
  const parts = raw.split(/(```[\s\S]*?```)/g)
  return parts.map((segment, idx) => {
    if (idx % 2 === 1) return segment
    let text = convertMarkdownTablesForFeishu(segment)
    text = text.replace(/^#{1,4}\s+(.+)$/gm, '\n**$1**')
    text = text.replace(/`([^`\n]{1,80})`/g, '$1')
    text = text.replace(/\n{3,}/g, '\n\n')
    return text
  }).join('').trim()
}

export function humanizeRiskTier(tier) {
  if (tier === 'L3_CRITICAL') return '高风险操作（需双人确认）'
  if (tier === 'L2_HIGH_RISK') return '受控操作（需人工确认）'
  if (tier === 'L1_CONTROLLED') return '低风险受控操作'
  return '只读检查'
}

function formatCommandForHumanPreview(cmd) {
  const raw = String(cmd ?? '').trim()
  if (raw.length <= 110 || raw.includes('\n')) return raw
  // Break long chained `; ` commands onto readable lines for human inspection
  return raw.replace(/;\s+/g, ';\n')
}

function shortModelLabel(modelStr) {
  const raw = String(modelStr ?? '').trim()
  if (!raw) return '运维智能体'
  const parts = raw.split('/')
  return parts[parts.length - 1] || raw
}

function compactStdoutPreview(stdout, maxChars = 84) {
  const cleaned = stripInlineBackticks(
    String(stdout ?? '')
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join(' · '),
  )
  if (!cleaned) return '已完成'
  return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars)}…` : cleaned
}

function humanStepLine(step) {
  const label = stripInlineBackticks(step.reason || step.command || '现场检查').slice(0, 46)
  const preview = compactStdoutPreview(step.stdout, 72)
  return `✓ **${label}**：${preview}`
}

/**
 * Enterprise-grade structured Feishu Interactive Card builder.
 * Supports:
 * - Colored header + optional subtitle badge
 * - 2-column compact metadata `fields` (`div` with `is_short: true`)
 * - Multi-section Markdown blocks separated by clean `{ tag: 'hr' }` dividers
 * - Interactive callback button row (`actions`)
 * - Compact grey telemetry footer (`footnotes` rendered via `{ tag: 'note' }`)
 * Backward-compatible with simple `markdownLines` callers.
 */
export function buildFeishuInteractiveCard({
  headerTitle,
  subtitle = '',
  template = 'blue',
  fields = [],
  sections = [],
  markdownLines = [],
  actions = [],
  footnotes = [],
}) {
  const elements = []

  if (Array.isArray(fields) && fields.length > 0) {
    elements.push({
      tag: 'div',
      fields: fields.map(f => ({
        is_short: f.short !== false,
        text: {
          tag: 'lark_md',
          content: `**${stripInlineBackticks(f.label)}**\n${stripInlineBackticks(f.value)}`,
        },
      })),
    })
  }

  const normalizedSections = Array.isArray(sections) && sections.length > 0
    ? sections.filter(Boolean)
    : (Array.isArray(markdownLines) && markdownLines.length > 0 ? [markdownLines.join('\n')] : [])

  if (elements.length > 0 && normalizedSections.length > 0 && normalizedSections[0] !== 'hr') {
    elements.push({ tag: 'hr' })
  }

  for (const sec of normalizedSections) {
    if (sec === 'hr') {
      if (elements.length > 0 && elements[elements.length - 1].tag !== 'hr') {
        elements.push({ tag: 'hr' })
      }
    } else if (typeof sec === 'string' && sec.trim()) {
      elements.push({
        tag: 'markdown',
        content: cleanFeishuMarkdown(sec),
      })
    }
  }

  if (Array.isArray(actions) && actions.length > 0) {
    elements.push({
      tag: 'action',
      actions: actions.map(act => ({
        tag: 'button',
        text: { tag: 'plain_text', content: act.label },
        type: act.type || 'default',
        value: act.value || {},
      })),
    })
  }

  const cleanNotes = (Array.isArray(footnotes) ? footnotes : []).filter(Boolean)
  if (cleanNotes.length > 0) {
    if (elements.length > 0 && elements[elements.length - 1].tag !== 'hr') {
      elements.push({ tag: 'hr' })
    }
    elements.push({
      tag: 'note',
      elements: [
        {
          tag: 'plain_text',
          content: cleanNotes.join('  ·  '),
        },
      ],
    })
  }

  if (elements.length === 0) {
    elements.push({ tag: 'markdown', content: '—' })
  }

  const header = {
    template,
    title: { tag: 'plain_text', content: headerTitle },
  }
  if (subtitle) {
    header.subtitle = { tag: 'plain_text', content: subtitle }
  }

  return {
    config: { wide_screen_mode: true },
    header,
    elements,
  }
}

/**
 * Clean, calm live progress card shown while the SRE AI inspects the environment.
 */
export function buildDiagnosisProgressCard({
  ticket,
  sandboxName,
  step = 1,
  maxSteps = 10,
  model = '',
  latestAction = '正在连接环境读取实时指标…',
  executedSteps = [],
}) {
  const bar = renderProgressBar(step, maxSteps)
  const okSteps = executedSteps.filter(s => s.ok !== false).slice(-3)
  const trail = okSteps.length > 0
    ? okSteps.map(humanStepLine).join('\n')
    : '• 正在获取现场数据…'
  const cleanAction = stripInlineBackticks(latestAction).slice(0, 72)

  return buildFeishuInteractiveCard({
    headerTitle: `🔍 正在排查：${String(ticket.title || '运维检查').slice(0, 26)}`,
    subtitle: `${sandboxName} · 进度 (${step}/${maxSteps})`,
    template: 'wathet',
    sections: [
      `${bar}  正在执行：**${cleanAction}**\n\n${trail}`,
    ],
    footnotes: [
      `实时更新中 (${shortModelLabel(model)} · ${ticket.id})`,
    ],
  })
}

/**
 * Human-first Feishu card builder:
 * - When `approvalRecord` is present: renders a crisp, single-purpose "待确认操作卡" (WHY + formatted command ONCE + buttons).
 * - When resolved: leads immediately with the human-readable conclusion at the top, followed by at most 3 clean check highlights and a quiet bottom note.
 */
export function buildDiagnosisResultCard({
  ticket,
  client,
  report,
  evolvedVersion = null,
  autoExecutedResult = null,
  approvalRecord = null,
  ticketUsage = null,
  cockpitVersion = 1,
  admissionMode = 'observe',
  durationMs = 0,
}) {
  const shortTopic = stripInlineBackticks(String(ticket.title || '现场排查')).replace(/\s+/g, ' ').slice(0, 28)
  const steps = Array.isArray(report.executedSteps) ? report.executedSteps : []
  const okSteps = steps.filter(s => s.ok !== false)

  // MODE A: Dedicated, clutter-free Human Confirmation Card (zero duplicate code walls!)
  if (approvalRecord) {
    const cleanReason = stripInlineBackticks(approvalRecord.reason || '需要执行受控操作以继续排查').trim()
    const formattedCmd = formatCommandForHumanPreview(approvalRecord.command)
    const sections = [
      `**操作目的**\n${cleanReason}`,
      approvalRecord.blastRadius
        ? `**影响范围**：${stripInlineBackticks(approvalRecord.blastRadius)}${approvalRecord.rollbackPlan ? `\n**回滚保障**：${stripInlineBackticks(approvalRecord.rollbackPlan)}` : ''}`
        : '',
      `**待执行命令**\n\`\`\`bash\n${formattedCmd}\n\`\`\``,
      approvalRecord.requireFourEyes
        ? '> 🔒 **高风险双人确认**：需 2 位管理员先后点击批准后才会真正执行。'
        : `> 确认无误后点击下方按钮即可执行（也可回复 /approve ${approvalRecord.id} 或 /reject ${approvalRecord.id} 您的意见）`,
    ].filter(Boolean)

    return buildFeishuInteractiveCard({
      headerTitle: `🛡️ 待确认操作 · ${shortTopic}`,
      subtitle: `${client.name} · ${humanizeRiskTier(approvalRecord.riskTier)}`,
      template: approvalRecord.requireFourEyes ? 'red' : 'orange',
      sections,
      actions: [
        {
          label: approvalRecord.requireFourEyes ? '✅ 提交本人批准 (双人确认)' : '✅ 批准执行',
          type: 'primary',
          value: { opsAction: 'decide_approval', approvalId: approvalRecord.id, decision: 'approve' },
        },
        {
          label: '✖ 驳回并指点',
          type: 'danger',
          value: { opsAction: 'decide_approval', approvalId: approvalRecord.id, decision: 'reject' },
        },
      ],
      footnotes: [
        `审批单 ${approvalRecord.id}`,
        `环境 ${client.name}`,
        `工单 ${ticket.id}`,
      ],
    })
  }

  // MODE B: Clean, Conclusion-First Report Card
  const sev = report.severity || 'normal'
  const template = sev === 'critical' ? 'red' : (sev === 'warning' ? 'orange' : 'turquoise')
  const titleIcon = sev === 'critical' ? '🔴 故障告警' : (sev === 'warning' ? '🟠 异常提醒' : '✅ 排查结论')
  const sevBadge = sev === 'critical' ? '严重故障' : (sev === 'warning' ? '需关注' : '状态正常')

  const mainBody = String(report.rootCause || report.summary || '已完成现场检查').trim()
  const sections = [mainBody]

  // Show at most 3 clean, human-readable successful check items (hiding noisy internal retry failures!)
  if (okSteps.length > 0 && mainBody.length < 700) {
    const stepLines = okSteps.slice(-3).map(humanStepLine)
    const moreHint = okSteps.length > 3 ? `\n> 共完成 ${okSteps.length} 项只读检查，完整原始回显可在 DSH 监控大屏查看` : ''
    sections.push('hr', `**已核查项目**\n${stepLines.join('\n')}${moreHint}`)
  }

  const highlights = []
  if (evolvedVersion && report.cockpitEvolution) {
    highlights.push(`✨ **监控大屏已自动新增盯盘项（v${evolvedVersion}）**：${stripInlineBackticks(report.cockpitEvolution.rationale)}`)
  }
  if (autoExecutedResult?.ok && report.proposedAction?.command) {
    highlights.push(`✅ **已按预案自动恢复**：${stripInlineBackticks(report.proposedAction.reason || report.proposedAction.command)}`)
  }
  if (highlights.length > 0) {
    sections.push('hr', highlights.join('\n\n'))
  }

  const footnotes = [
    client.name,
    okSteps.length > 0 ? `${okSteps.length} 项检查` : '',
    durationMs > 0 ? `${(durationMs / 1000).toFixed(1)}s` : '',
    ticketUsage && ticketUsage.totalTokens > 0 ? `${ticketUsage.totalTokens.toLocaleString('en-US')} tokens` : '',
    shortModelLabel(report.model || report.engineMode),
    `大屏 v${cockpitVersion} (${admissionMode})`,
  ].filter(Boolean)

  return buildFeishuInteractiveCard({
    headerTitle: `${titleIcon} · ${shortTopic}`,
    subtitle: `${client.name} · ${sevBadge}`,
    template,
    sections,
    footnotes,
  })
}

/**
 * Interactive Requester Confirmation Card sent to the Feishu requester during ticket planning or multi-step execution!
 * Supports 1-click choice buttons (`opsAction: 'requester_confirm'`) AND direct quoted text/image replies.
 */
export function buildRequesterConfirmationCard({
  ticket,
  confirmId,
  question,
  options = [],
  operator = '运维工程师',
  settledChoice = '',
}) {
  const shortTopic = stripInlineBackticks(String(ticket.title || '运维工单')).replace(/\s+/g, ' ').slice(0, 28)
  const cleanQuestion = String(question || '请确认是否按当前方案继续执行？').trim()

  if (settledChoice) {
    return buildFeishuInteractiveCard({
      headerTitle: `✅ 已收到您的确认 · ${shortTopic}`,
      subtitle: `${ticket.id} · 运维侧正在继续处理`,
      template: 'turquoise',
      fields: [
        { label: '工单编号', value: ticket.id },
        { label: '确认状态', value: '已收到需求方确认' },
      ],
      sections: [
        `**确认事项**\n${cleanQuestion}`,
        'hr',
        `**您的回复**：**${stripInlineBackticks(settledChoice)}**`,
      ],
      footnotes: ['已同步至运维工作台推进后续操作，办结后将向您发送完结卡片'],
    })
  }

  const normalizedOptions = (Array.isArray(options) ? options : [])
    .map(o => stripInlineBackticks(String(o || '').trim()).slice(0, 32))
    .filter(Boolean)
    .slice(0, 5)
  const buttonOptions = normalizedOptions.length > 0
    ? normalizedOptions
    : ['✅ 确认继续执行', '✖ 暂不执行']

  const actions = buttonOptions.map((opt, idx) => {
    const isCancel = /(取消|暂不|终止|放弃|停止|拒绝)/.test(opt)
    return {
      label: opt,
      type: isCancel ? 'danger' : (idx === 0 ? 'primary' : 'default'),
      value: {
        opsAction: 'requester_confirm',
        ticketId: ticket.id,
        confirmId,
        choiceIndex: idx,
        choiceLabel: opt,
      },
    }
  })

  return buildFeishuInteractiveCard({
    headerTitle: `❓ 运维工单待您确认 · ${shortTopic}`,
    subtitle: `${ticket.id} · 请选择确认项或直接回复补充说明`,
    template: 'orange',
    fields: [
      { label: '工单编号', value: ticket.id },
      { label: '当前进度', value: '等待需求方确认' },
      { label: '经办运维', value: operator },
      { label: '需求来源', value: ticket.chatName || (ticket.chatType === 'p2p' ? '飞书私聊' : '飞书群聊') },
    ],
    sections: [
      `**需您确认的事项**\n${cleanQuestion}`,
    ],
    actions,
    footnotes: [
      '点击上方按钮即可确认；如需补充具体要求或截图，直接引用回复本消息即可',
    ],
  })
}

/**
 * Clean, professional Ops Ticket Completion Card delivered back to the Feishu requester
 * (quoted on their original message when possible) once the human SRE confirms execution!
 */
export function buildTicketAcceptedAckCard({
  ticket,
  projectName = '',
  engineerName = '灵枢',
  reviewer = '值班运维',
}) {
  const shortTopic = stripInlineBackticks(String(ticket.title || '运维需求')).replace(/\s+/g, ' ').slice(0, 30)
  return buildFeishuInteractiveCard({
    headerTitle: `🎫 运维工单已受理 · ${shortTopic}`,
    subtitle: `${ticket.id} · 驻场虚拟运维工程师「${engineerName}」正在协同排查`,
    template: 'blue',
    fields: [
      { label: '工单编号', value: ticket.id },
      { label: '归属项目', value: projectName || '通用运维工作区' },
      { label: '经办协同', value: `${engineerName} · ${reviewer}` },
      { label: '当前进度', value: '已接单 · 只读取证分析中' },
    ],
    sections: [
      '您的运维诉求已核实接单，正在结合项目全景记忆与实时环境做只读排查；如需您确认操作范围或已完成处置，将在本消息线程第一时间推送卡片回执。',
    ],
    footnotes: [`接单时间 ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`],
  })
}

export function buildTicketCompletionCard({
  ticket,
  finalReplyText,
  executedSteps = [],
  operator = '运维工程师',
  projectName = '',
  engineerName = '',
  feedbackState = '',
  allSucceeded = true,
}) {
  const shortTopic = stripInlineBackticks(String(ticket.title || '运维需求')).replace(/\s+/g, ' ').slice(0, 30)
  const body = String(finalReplyText || ticket.solutionPlan?.replyDraft || ticket.diagnosis?.rootCause || '您的运维工单已核实处理完成。').trim()

  const sections = [body]
  const verifiedCommands = executedSteps.filter(s => s && s.command)
  if (verifiedCommands.length > 0) {
    const stepSummary = verifiedCommands.slice(0, 3).map((s) => {
      const tag = s.ok === false ? '⚠️' : '✓'
      const desc = stripInlineBackticks(s.reason || s.command).slice(0, 56)
      return `${tag} ${desc}`
    }).join('\n')
    sections.push('hr', `**执行核验记录**\n${stepSummary}`)
  }

  if (feedbackState === 'verified') {
    sections.push('hr', '✅ **需求方已确认问题解决，工单完结闭环**')
  } else if (feedbackState === 'reopened') {
    sections.push('hr', '🔄 **需求方已点击「仍需跟进」，工单已重开继续跟进**')
  }

  const fields = [
    { label: '工单编号', value: ticket.id },
    { label: '当前状态', value: feedbackState === 'reopened' ? '已重开跟进中' : (allSucceeded ? '已办结归档' : '已处理（需关注）') },
    { label: '归属项目', value: projectName || ticket.chatName || (ticket.chatType === 'p2p' ? '飞书私聊' : '飞书群聊') },
    { label: '经办确认', value: engineerName ? `${engineerName} · ${operator}` : operator },
  ]

  const actions = !feedbackState
    ? [
        {
          label: '✅ 已解决',
          type: 'primary',
          value: { opsAction: 'requester_feedback_ok', ticketId: ticket.id },
        },
        {
          label: '🔄 仍需跟进',
          type: 'default',
          value: { opsAction: 'requester_reopen', ticketId: ticket.id },
        },
      ]
    : []

  return buildFeishuInteractiveCard({
    headerTitle: `${feedbackState === 'reopened' ? '🔄 运维工单继续跟进' : (allSucceeded ? '✅ 运维工单已办结' : '🟠 运维工单处理回执')} · ${shortTopic}`,
    subtitle: `${ticket.id} · ${feedbackState === 'verified' ? '需求方已验收确认' : (feedbackState === 'reopened' ? '已重开进入运维工作台' : '已核实执行并归档')}`,
    template: feedbackState === 'reopened' ? 'orange' : (allSucceeded ? 'green' : 'orange'),
    fields,
    sections,
    actions,
    footnotes: [
      `完结时间 ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
      '如现场仍未恢复，可直接点击上方「仍需跟进」一键重开本工单',
    ],
  })
}

/**
 * Rich `/status` Cockpit telemetry overview card.
 */
export function buildStatusOverviewCard(overview) {
  const cockpit = overview.cockpit
  const firstNode = overview.sandboxStates?.[0]
  const pendingCount = overview.pendingApprovalsCount || 0

  const fields = (cockpit.spec?.widgets || []).map((w) => {
    const val = firstNode?.snapshot?.metrics?.[w.metricKey]
      ?? firstNode?.snapshot?.customProbes?.[w.metricKey]?.value
    const num = typeof val === 'number' ? val : null
    let dot = '🟢'
    if (num !== null && typeof w.critThreshold === 'number' && num >= w.critThreshold) dot = '🔴'
    else if (num !== null && typeof w.warnThreshold === 'number' && num >= w.warnThreshold) dot = '🟠'
    const display = val !== undefined && val !== null ? `${val}${w.unit || ''}` : 'N/A'
    const thresh = (w.warnThreshold !== null || w.critThreshold !== null)
      ? ` (阈值 ${w.warnThreshold ?? '-'}/${w.critThreshold ?? '-'})`
      : ''
    return {
      label: `${dot} ${w.title}`,
      value: `\`${display}\`${thresh}`,
    }
  })

  const onlineNodes = (overview.sandboxStates || []).filter(s => s.online).length
  const totalNodes = (overview.sandboxStates || []).length
  const activeSel = overview.modelCatalog?.activeSelection
  const m = firstNode?.snapshot?.metrics || {}
  const goldenSection = firstNode?.online
    ? [
        '**⚡ SRE 黄金四大指标 (Four Golden Signals)**',
        `• **延迟 Latency**：探针 \`${m['golden.latency_ms'] ?? '-'} ms\` / 控制面 RTT \`${m['golden.rtt_ms'] ?? '-'} ms\``,
        `• **流量 Traffic**：活跃连接 \`${m['golden.traffic_conns'] ?? 0}\` · 监听端口 \`${m['net.listening_sockets'] ?? 0}\` · 吞吐 \`↓${m['golden.traffic_rx_kbps'] ?? 0} / ↑${m['golden.traffic_tx_kbps'] ?? 0} KB/s\``,
        `• **错误 Errors**：异常信号 \`${m['golden.error_signals'] ?? 0}\` (僵尸进程 \`${m['errors.zombie_procs'] ?? 0}\` / 失败探针 \`${m['errors.failed_probes'] ?? 0}\`)`,
        `• **饱和度 Saturation**：峰值 \`${m['golden.saturation_pct'] ?? '-'}%\` (CPU \`${m['cpu.load_pct'] ?? '-'}%\` · 内存 \`${m['mem.used_pct'] ?? '-'}%\` · 磁盘 \`${m['disk.root_used_pct'] ?? '-'}%\`)`,
      ].join('\n')
    : ''
  const u = overview.tokenUsageToday
  const footnotes = [
    `🖥 在线沙箱 ${onlineNodes}/${totalNodes}`,
    `🛡 待批高危指令 ${pendingCount}`,
    activeSel ? `🤖 模型 ${activeSel.provider}/${activeSel.model}` : '',
  ].filter(Boolean)
  if (u) {
    footnotes.push(
      `🧮 今日驾驶舱 ${u.events} 次调用 · ${u.totalTokens.toLocaleString('en-US')} tokens (缓存读 ${u.cacheReadTokens.toLocaleString('en-US')})`,
    )
  }

  return buildFeishuInteractiveCard({
    headerTitle: cockpit.spec?.title || '飞书主动运维监控大屏',
    subtitle: `v${cockpit.version} · 准入模式 ${overview.settings?.admissionMode || 'observe'}`,
    template: pendingCount > 0 ? 'orange' : 'wathet',
    fields,
    sections: [
      goldenSection,
      firstNode && !firstNode.online
        ? `⚠️ **主沙箱节点离线**：\`${firstNode.name}\` (${firstNode.error || '连接失败'})`
        : '',
    ].filter(Boolean),
    footnotes,
  })
}

/**
 * Deliver an interactive card to Feishu via Open Platform App API (chat_id) or Custom Bot Webhook.
 * When credentials are not yet configured, records a dry-run preview in audit logs without throwing.
 */
export async function sendFeishuCard(feishuSettings, card, targetChatId = '', { openId = '' } = {}) {
  const chatId = targetChatId || feishuSettings?.defaultChatId || ''
  const origin = feishuOpenOrigin(feishuSettings?.tenantBrand)

  // Route 1: Feishu Enterprise Self-Built App API (chat_id or open_id)
  if (feishuSettings?.appId && feishuSettings?.appSecret && (chatId || openId)) {
    const token = await getFeishuTenantToken(feishuSettings.appId, feishuSettings.appSecret, feishuSettings.tenantBrand)
    const receiveIdType = chatId ? 'chat_id' : 'open_id'
    const receiveId = chatId || openId
    const url = `${origin}/open-apis/im/v1/messages?receive_id_type=${receiveIdType}`
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json; charset=utf-8',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        receive_id: receiveId,
        msg_type: 'interactive',
        content: JSON.stringify(card),
      }),
      signal: AbortSignal.timeout(8000),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || (typeof data.code === 'number' && data.code !== 0)) {
      throw new Error(`Feishu IM send failed: ${data.msg || res.status}`)
    }
    return { delivered: true, channel: 'feishu-app-im', messageId: data?.data?.message_id || '' }
  }

  // Route 2: Feishu Group Custom Bot Webhook
  if (feishuSettings?.customWebhookUrl) {
    const payload = { msg_type: 'interactive', card }
    if (feishuSettings.customWebhookSecret) {
      const ts = String(Math.floor(Date.now() / 1000))
      payload.timestamp = ts
      payload.sign = signFeishuCustomBot(feishuSettings.customWebhookSecret, ts)
    }
    const res = await fetch(feishuSettings.customWebhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || (typeof data.code === 'number' && data.code !== 0)) {
      throw new Error(`Feishu custom webhook failed: ${data.msg || res.status}`)
    }
    return { delivered: true, channel: 'feishu-custom-webhook' }
  }

  return {
    delivered: false,
    channel: 'dry-run-no-credentials',
    previewTitle: card?.header?.title?.content || '',
  }
}

/**
 * Reply directly to a requester's original Feishu message (`POST /im/v1/messages/:message_id/reply`)
 * with automatic fallback to `chat_id` / `open_id` delivery.
 */
export async function replyFeishuTicketCard(feishuSettings, card, { replyToMessageId = '', chatId = '', openId = '' } = {}) {
  const origin = feishuOpenOrigin(feishuSettings?.tenantBrand)
  if (replyToMessageId && feishuSettings?.appId && feishuSettings?.appSecret) {
    try {
      const token = await getFeishuTenantToken(feishuSettings.appId, feishuSettings.appSecret, feishuSettings.tenantBrand)
      const url = `${origin}/open-apis/im/v1/messages/${encodeURIComponent(replyToMessageId)}/reply`
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json; charset=utf-8',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          msg_type: 'interactive',
          content: JSON.stringify(card),
        }),
        signal: AbortSignal.timeout(8000),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && (!data.code || data.code === 0)) {
        return {
          delivered: true,
          repliedToSource: true,
          channel: 'feishu-app-reply',
          messageId: data?.data?.message_id || '',
        }
      }
    } catch {
      // Fall back cleanly to direct chat/openId send
    }
  }
  return sendFeishuCard(feishuSettings, card, chatId, { openId })
}

/**
 * Update an already-sent Feishu Interactive Card in-place via `PATCH /im/v1/messages/:message_id`.
 * Enables smooth live step progress without spamming new messages into the group chat.
 */
export async function updateFeishuCard(feishuSettings, messageId, card) {
  if (!messageId || !feishuSettings?.appId || !feishuSettings?.appSecret) {
    return { updated: false, reason: 'missing_message_id_or_app_credentials' }
  }
  const origin = feishuOpenOrigin(feishuSettings?.tenantBrand)
  const token = await getFeishuTenantToken(feishuSettings.appId, feishuSettings.appSecret, feishuSettings.tenantBrand)
  const url = `${origin}/open-apis/im/v1/messages/${encodeURIComponent(messageId)}`
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json; charset=utf-8',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      content: JSON.stringify(card),
    }),
    signal: AbortSignal.timeout(8000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || (typeof data.code === 'number' && data.code !== 0)) {
    throw new Error(`Feishu IM patch failed: ${data.msg || res.status}`)
  }
  return { updated: true, messageId }
}

/**
 * Heuristic classifier for whether a free-form Feishu message is an actionable
 * operations demand (as opposed to chat, jokes, stickers, or idle discussion).
 */
const DEMAND_ACTION_PATTERNS = [
  /(检查|排查|诊断|确认|看下|看一下|看看|查一下|查下|查询|分析|定位|巡检|核实|验证|查看|列出|列一下|捞取|拉取|获取|收集|清理|重启|恢复|修复|处理|处置|部署|升级|回滚|备份|扩容|缩容|优化|调整|释放|杀掉|停止|启动|帮我|帮忙|请帮忙|麻烦)/i,
  /^[/@](status|check|diag|inspect|list|ls|ps|top|df|free|help|restart|logs)/i,
]

const DEMAND_SUBJECT_PATTERNS = [
  /(CPU|cpu|内存|memory|磁盘|disk|空间|日志|log|端口|port|进程|process|负载|load|网络|network|服务|service|容器|container|节点|node|沙箱|sandbox|告警|alert|报错|error|异常|故障|宕机|超时|timeout|502|504|OOM|inode|句柄|慢|卡顿|目录|文件|清单|指标|监控|状态|健康|可用|延迟|丢包|连接|会话|审批|工单)/i,
]

const DEMAND_QUESTION_PATTERNS = [
  /(能否|能不能|是否|有没有|为什么|为啥|怎么回事|如何|怎么|怎样|怎么办|有什么问题|出什么问题|够不够|正常吗|对吗|行吗|吗[?？]?$|[?？]$)/i,
]

const NON_DEMAND_PATTERNS = [
  /^\[[^\]]+\]$/, // pure placeholder: [Image: ...], [Sticker], [无辜笑]
  /^(好|好的|嗯|哦|啊|哈|哈哈+|行|可以|收到|谢谢|感谢|明白|了解|OK|ok|yes|no|hi|hello|你好|在吗|\+1|666)[\s!?！。，,~～]*$/i,
  /^(那很坏了|义文是受害者|笑死|离谱|卧槽|绝了|牛|厉害|稳)[\s!?！。，,~～]*$/i,
]

export function isObviousNonDemandChatter(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return true
  return NON_DEMAND_PATTERNS.some(re => re.test(raw))
}

export function classifyMessageDemand(text, { isExplicitMention = false, fromAllowedSender = false } = {}) {
  const raw = String(text ?? '').trim()
  if (!raw) return { isDemand: false, reason: 'empty' }
  if (isObviousNonDemandChatter(raw)) return { isDemand: false, reason: 'non_demand_chatter' }
  const hasAction = DEMAND_ACTION_PATTERNS.some(re => re.test(raw))
  const hasSubject = DEMAND_SUBJECT_PATTERNS.some(re => re.test(raw))
  const hasQuestion = DEMAND_QUESTION_PATTERNS.some(re => re.test(raw))
  if (!hasSubject || !(hasAction || hasQuestion)) return { isDemand: false, reason: 'no_actionable_demand_signal' }
  if (!isExplicitMention && !fromAllowedSender) {
    return { isDemand: false, reason: 'trusted_sender_required' }
  }
  return { isDemand: true, reason: 'demand_detected' }
}

/**
 * HTTP Webhook wrapper: verifies `url_verification` challenge & `verificationToken` (fail-closed),
 * then delegates to the unified `handleFeishuTrustedEvent` pipeline shared with `WSClient`.
 */
export async function handleFeishuHttpEvent(service, body) {
  if (!body || typeof body !== 'object') {
    return { status: 400, payload: { error: 'Invalid JSON payload' } }
  }

  // 1. Feishu URL verification handshake
  if (body.type === 'url_verification' && typeof body.challenge === 'string') {
    return { status: 200, payload: { challenge: body.challenge } }
  }

  const settings = service.store.getSettings({ maskSecrets: false })
  const expectedToken = settings.feishu?.verificationToken
  const incomingToken = body?.header?.token || body?.token
  // Fail closed: an unconfigured verification token must never mean "accept anything" on HTTP webhooks.
  if (!expectedToken) {
    service.store.appendAudit('feishu', 'webhook', 'verification_token_not_configured', {})
    return { status: 401, payload: { error: 'Feishu verification token is not configured' } }
  }
  if (incomingToken !== expectedToken) {
    service.store.appendAudit('feishu', 'webhook', 'invalid_verification_token', {})
    return { status: 401, payload: { error: 'Verification token mismatch' } }
  }

  return handleFeishuTrustedEvent(service, body, { transport: 'webhook' })
}

/**
 * Unified Feishu Event & Scoped Ops Ticket Intake Engine (shared by WebSocket Long Connection & HTTP Webhook).
 * - Automatically discovers private DMs (`p2p`) and group chats (`group`) into `feishu_chat_targets` for checkbox selection;
 * - Strictly listens ONLY to checked/monitored DMs & groups (`isFeishuChatMonitored`), ignoring unchecked chats;
 * - Recognizes actionable Ops demands inside monitored scope and creates human-verifiable Ops Tickets (`pending_review`).
 */
export async function handleFeishuTrustedEvent(service, body, { transport = 'ws' } = {}) {
  if (!body || typeof body !== 'object') {
    return { status: 400, payload: { error: 'Invalid event payload' } }
  }

  const settings = service.store.getSettings({ maskSecrets: false })
  const allowedOpenIds = settings.feishu?.allowedOpenIds ?? []
  const allowedChatIds = settings.feishu?.allowedChatIds ?? []
  const boundOwnerOpenId = settings.feishu?.boundOwnerOpenId || ''

  const senderOpenId = body?.event?.sender?.sender_id?.open_id
    || body?.event?.operator?.open_id
    || body?.operator?.open_id
    || body?.open_id
    || ''
  const incomingChatId = body?.event?.message?.chat_id
    || body?.event?.context?.open_chat_id
    || body?.open_chat_id
    || ''
  const isAdminSender = Boolean(
    (boundOwnerOpenId && senderOpenId === boundOwnerOpenId)
    || (allowedOpenIds.length > 0 && allowedOpenIds.includes(senderOpenId)),
  )

  // 2a. Interactive Requester Confirmation Button Click (`opsAction === 'requester_confirm'`)
  const cardActionVal = body?.event?.action?.value ?? body?.action?.value
  if (cardActionVal && cardActionVal.opsAction === 'requester_confirm') {
    const ticket = cardActionVal.ticketId ? service.store.getTicket(cardActionVal.ticketId) : null
    if (!ticket) {
      return { status: 200, payload: { toast: { type: 'error', content: '关联工单不存在' } } }
    }
    const isTicketRequester = Boolean(senderOpenId && ticket.senderId && senderOpenId === ticket.senderId)
    if (!isTicketRequester && !isAdminSender) {
      return {
        status: 200,
        payload: {
          toast: {
            type: 'warning',
            content: '仅该工单提出人或值班运维可点击确认此项',
          },
        },
      }
    }
    const responderName = (await service.feishuConnector?.resolveUserName?.(senderOpenId).catch(() => ''))
      || (isTicketRequester ? ticket.requesterName : '')
      || senderOpenId
    const confirmOut = await service.handleRequesterConfirmationReply({
      ticketId: ticket.id,
      confirmId: cardActionVal.confirmId || '',
      responderOpenId: senderOpenId,
      responderName,
      choiceLabel: String(cardActionVal.choiceLabel || '已确认'),
      freeText: '',
    })
    return {
      status: 200,
      payload: {
        toast: {
          type: 'success',
          content: confirmOut.toastText || `已收到确认：${cardActionVal.choiceLabel}`,
        },
        ...(confirmOut.settledCard ? { card: confirmOut.settledCard } : {}),
      },
    }
  }

  // 2a-2. Interactive Completion Card Feedback (`requester_feedback_ok` & `requester_reopen`)
  if (cardActionVal && (cardActionVal.opsAction === 'requester_feedback_ok' || cardActionVal.opsAction === 'requester_reopen')) {
    const ticket = cardActionVal.ticketId ? service.store.getTicket(cardActionVal.ticketId) : null
    if (!ticket) {
      return { status: 200, payload: { toast: { type: 'error', content: '关联工单不存在' } } }
    }
    const isTicketRequester = Boolean(senderOpenId && ticket.senderId && senderOpenId === ticket.senderId)
    if (!isTicketRequester && !isAdminSender) {
      return {
        status: 200,
        payload: { toast: { type: 'warning', content: '仅该工单提出人或值班运维可操作验收或重开' } },
      }
    }
    const responderName = (await service.feishuConnector?.resolveUserName?.(senderOpenId).catch(() => ''))
      || (isTicketRequester ? ticket.requesterName : '')
      || senderOpenId

    if (cardActionVal.opsAction === 'requester_feedback_ok') {
      const ackOut = await service.acknowledgeTicketResolved({
        ticketId: ticket.id,
        responderName,
        responderOpenId: senderOpenId,
      })
      return {
        status: 200,
        payload: {
          toast: { type: 'success', content: '感谢确认！工单已标记为需求方验收通过' },
          ...(ackOut.settledCard ? { card: ackOut.settledCard } : {}),
        },
      }
    }

    const reopenOut = await service.reopenTicket({
      ticketId: ticket.id,
      actorName: responderName,
      actorId: senderOpenId,
      reason: '需求方在飞书完结回执卡点击「仍需跟进」重开工单',
    })
    return {
      status: 200,
      payload: {
        toast: { type: 'info', content: '已重开该工单并通知驻场运维工作台继续跟进' },
        ...(reopenOut.settledCard ? { card: reopenOut.settledCard } : {}),
      },
    }
  }

  // 2b. Interactive High-Risk Guardrail Card Button Callback (restricted to authorized admin operators)
  if (cardActionVal && cardActionVal.opsAction === 'decide_approval') {
    if (!isAdminSender) {
      service.store.appendAudit('feishu', transport, 'denied_untrusted_card_operator', { senderOpenId, incomingChatId })
      return { status: 403, payload: { error: 'Operator is not authorized to approve high-risk actions' } }
    }
    const reviewer = `feishu:${senderOpenId || 'operator'}`
    const decisionResult = await service.decideApproval({
      approvalId: cardActionVal.approvalId,
      decision: cardActionVal.decision,
      reviewer,
      comment: cardActionVal.comment || '',
    })
    return {
      status: 200,
      payload: {
        toast: {
          type: decisionResult.ok ? 'success' : 'error',
          content: decisionResult.message || '审批已处理',
        },
      },
    }
  }

  // 3. Feishu IM Message Event (`im.message.receive_v1`)
  const eventType = body?.header?.event_type || body?.event?.event_type
  if (eventType === 'im.message.receive_v1') {
    const msg = body?.event?.message || {}
    const msgSenderOpenId = body?.event?.sender?.sender_id?.open_id || senderOpenId || 'feishu-user'
    const chatId = msg.chat_id || incomingChatId || ''
    const chatType = (msg.chat_type === 'p2p' ? 'p2p' : 'group')
    const msgType = msg.message_type || msg.msg_type || 'text'
    const feishuMessageId = msg.message_id || ''
    const replyToMessageId = msg.parent_id || msg.root_id || ''
    const mentions = Array.isArray(msg.mentions) ? msg.mentions : []
    const isExplicitMention = chatType === 'p2p' || mentions.length > 0

    const { text: parsedText, imageKeys } = parseFeishuMessageContent(msgType, msg.content)
    const hasImageAttachment = imageKeys.length > 0
    const text = parsedText || (hasImageAttachment ? '[图片消息] 请查看截图排查' : '')
    if (!text && !hasImageAttachment) {
      return { status: 200, payload: { ok: true, ignored: 'empty_text' } }
    }

    // Resolve friendly sender & chat display names (cached) and upsert into `feishu_chat_targets`
    // so every private DM or group chat can be easily checked `[✓]` in the Cockpit Scope Picker!
    let senderDisplayName = ''
    let chatDisplayName = ''
    if (service.feishuConnector) {
      senderDisplayName = await service.feishuConnector.resolveUserName(msgSenderOpenId).catch(() => '')
      if (chatType === 'group' && chatId) {
        const meta = await service.feishuConnector.resolveChatMeta(chatId).catch(() => null)
        chatDisplayName = meta?.name || ''
      }
    }
    const requesterLabel = senderDisplayName || msgSenderOpenId
    const targetRecord = service.store.upsertFeishuChatTarget({
      targetKey: chatType === 'p2p' ? `p2p_user:${msgSenderOpenId}` : `chat:${chatId}`,
      chatId,
      chatType,
      userOpenId: chatType === 'p2p' ? msgSenderOpenId : '',
      name: chatType === 'p2p'
        ? (senderDisplayName ? `私聊 · ${senderDisplayName}` : `私聊 · ${msgSenderOpenId.slice(0, 12)}`)
        : (chatDisplayName || `飞书群 (${chatId.slice(0, 12)})`),
      source: 'inbound_discovered',
      lastMessagePreview: text.slice(0, 100),
      lastActiveAt: new Date().toISOString(),
    })

    // Check Monitored Scope (`勾选指定侦听的私聊或者群`)!
    const isMonitored = service.store.isFeishuChatMonitored({
      chatId,
      chatType,
      senderOpenId: msgSenderOpenId,
    })

    if (!isMonitored) {
      const hasExplicitScope = Boolean(settings.feishu?.scopeConfigured)
        || service.store.listFeishuChatTargets().some(t => t.monitored)
      if (!hasExplicitScope && transport === 'webhook') {
        const legacyAllowed = allowedOpenIds.length > 0
          && allowedOpenIds.includes(msgSenderOpenId)
          && (!chatId || allowedChatIds.length === 0 || allowedChatIds.includes(chatId))
        if (!legacyAllowed) {
          service.store.appendAudit('feishu', 'webhook', 'denied_untrusted_sender', {
            senderOpenId: msgSenderOpenId,
            incomingChatId: chatId,
          })
          return { status: 403, payload: { error: 'Sender or chat is not authorized in monitored scope or allowedOpenIds' } }
        }
      } else {
        return {
          status: 200,
          payload: {
            ok: true,
            ignored: 'chat_not_monitored',
            targetKey: targetRecord?.targetKey || '',
          },
        }
      }
    }

    // Record raw message audit entry
    const streamRecord = service.store.recordFeishuMessage({
      messageId: feishuMessageId,
      replyToId: replyToMessageId,
      chatId: chatId || 'feishu-chat',
      chatType,
      direction: 'inbound',
      senderId: msgSenderOpenId,
      senderName: requesterLabel,
      msgType,
      contentText: text,
      imageKeys,
      agentAction: 'observed',
    })

    // Slash commands inside monitored Feishu chat (restricted to admin operators)
    const approveMatch = text.match(/^\/approve\s+([a-zA-Z0-9_-]+)(?:\s+(.*))?$/i)
    if (approveMatch && isAdminSender) {
      service.store.updateFeishuMessageState(streamRecord.id, { agentAction: 'command' })
      const res = await service.decideApproval({
        approvalId: approveMatch[1],
        decision: 'approve',
        reviewer: `feishu:${msgSenderOpenId}`,
        comment: approveMatch[2] || '飞书群指令批准',
      })
      return { status: 200, payload: res }
    }

    const rejectMatch = text.match(/^\/reject\s+([a-zA-Z0-9_-]+)(?:\s+(.*))?$/i)
    if (rejectMatch && isAdminSender) {
      service.store.updateFeishuMessageState(streamRecord.id, { agentAction: 'command' })
      const res = await service.decideApproval({
        approvalId: rejectMatch[1],
        decision: 'reject',
        reviewer: `feishu:${msgSenderOpenId}`,
        comment: rejectMatch[2] || '飞书群指令驳回',
      })
      return { status: 200, payload: res }
    }

    const teachMatch = text.match(/^\/teach\s+(.+)$/i)
    if (teachMatch && isAdminSender) {
      service.store.updateFeishuMessageState(streamRecord.id, { agentAction: 'command' })
      const learned = service.store.recordLearning({
        kind: 'env_fact',
        category: 'feishu-taught-rule',
        ruleText: teachMatch[1],
        author: `feishu:${msgSenderOpenId}`,
        verified: true,
      })
      await service.notifyFeishuCard(
        buildFeishuInteractiveCard({
          headerTitle: '🧠 已沉淀人类运维教学铁律',
          subtitle: `${learned.id} · 已验证生效`,
          template: 'green',
          fields: [
            { label: '规则编号', value: learned.id },
            { label: '授课时人', value: requesterLabel },
          ],
          sections: [`**教学内容**\n${teachMatch[1]}`],
          footnotes: ['已同步注入 DSH 系统提示词与运维智能体记忆库，后续排障永久遵循'],
        }),
        chatId,
        { recordStream: false },
      )
      return { status: 200, payload: { ok: true, learned } }
    }

    if (/^\/status$/i.test(text) && isAdminSender) {
      service.store.updateFeishuMessageState(streamRecord.id, { agentAction: 'command' })
      const overview = await service.getDashboardOverview({ refreshProbes: true })
      await service.notifyFeishuCard(buildStatusOverviewCard(overview), chatId, { recordStream: false })
      return { status: 200, payload: { ok: true, command: 'status' } }
    }

    const postmortemMatch = text.match(/^\/postmortem\s+([a-zA-Z0-9_-]+)$/i)
    if (postmortemMatch && isAdminSender) {
      service.store.updateFeishuMessageState(streamRecord.id, { agentAction: 'command' })
      const pm = service.exportPostmortem(postmortemMatch[1])
      await service.notifyFeishuCard(
        buildFeishuInteractiveCard({
          headerTitle: `📑 运维全链路事后复盘摘要 · ${pm.bundle.ticketId}`,
          subtitle: `状态 ${pm.bundle.finalStatus} · 哈希链 ${pm.bundle.lifecycleAuditChain.chainIntegrityValid ? 'VALID' : 'BROKEN'}`,
          template: pm.secretScan.clean ? 'turquoise' : 'orange',
          fields: [
            { label: '审计事件数', value: `${pm.bundle.lifecycleAuditChain.eventCount} 条` },
            { label: '审批留痕数', value: `${pm.bundle.approvals.length} 次` },
            { label: '凭据脱敏扫描', value: pm.secretScan.clean ? '✅ 零明文凭据' : '⚠️ 发现疑似凭据' },
            { label: 'DSH 协同会话', value: service.store.getTicket(pm.bundle.ticketId)?.dshSessionId || '未创建' },
          ],
          sections: [
            `**原需求**：${pm.bundle.originalRequest.observedText.slice(0, 160)}`,
            pm.markdownPath ? `完整 Markdown/JSON 复盘材料已导出至：${pm.markdownPath}` : '完整复盘材料已生成。',
          ],
          footnotes: [`链头哈希 ${pm.bundle.lifecycleAuditChain.headHash.slice(0, 16)}…`],
        }),
        chatId,
        { recordStream: false },
      )
      return { status: 200, payload: { ok: true, command: 'postmortem', postmortem: pm.bundle } }
    }

    // Check if this message is a reply from the requester to an active `awaiting_requester` Ticket!
    // Routes straight back into that existing ticket's interactive execution flow without spawning a duplicate ticket!
    const awaitingTicket = service.store.findAwaitingRequesterTicket({
      chatId,
      senderOpenId: msgSenderOpenId,
      replyToMessageId,
    })
    if (awaitingTicket && (msgSenderOpenId === awaitingTicket.senderId || isAdminSender || replyToMessageId)) {
      const confirmImages = []
      if (imageKeys.length > 0 && feishuMessageId && settings.feishu?.appId && settings.feishu?.appSecret) {
        for (const imgKey of imageKeys.slice(0, 3)) {
          try {
            const downloaded = await downloadFeishuMessageImage(settings.feishu, feishuMessageId, imgKey)
            if (downloaded) confirmImages.push(downloaded)
          } catch { /* non-fatal */ }
        }
      }
      service.store.updateFeishuMessageState(streamRecord.id, {
        agentAction: 'requester_confirmed',
        ticketId: awaitingTicket.id,
      })
      const confirmOut = await service.handleRequesterConfirmationReply({
        ticketId: awaitingTicket.id,
        confirmId: awaitingTicket.pendingConfirmation?.confirmId || '',
        responderOpenId: msgSenderOpenId,
        responderName: requesterLabel,
        choiceLabel: '',
        freeText: text,
        rawImages: confirmImages,
      })
      return {
        status: 200,
        payload: {
          ok: true,
          requesterConfirmationHandled: true,
          ticketId: awaitingTicket.id,
          status: confirmOut.ticket?.status || 'plan_ready',
          streamMessageId: streamRecord.id,
        },
      }
    }

    // Demand Recognition within Monitored Scope (`自动识别生成运维工单`):
    if (!hasImageAttachment && isObviousNonDemandChatter(text)) {
      service.store.updateFeishuMessageState(streamRecord.id, { agentAction: 'silent' })
      return { status: 200, payload: { ok: true, ignored: 'non_demand_chatter', streamMessageId: streamRecord.id } }
    }

    let demand
    if (isExplicitMention) {
      demand = { isDemand: true, reason: 'explicit_mention_or_dm', source: 'explicit' }
    } else {
      if (settings.feishu?.demandAutoAdmit === false) {
        service.store.updateFeishuMessageState(streamRecord.id, { agentAction: 'silent' })
        return { status: 200, payload: { ok: true, ignored: 'demand_auto_admit_off', streamMessageId: streamRecord.id } }
      }
      demand = null
      if (service.modelOps?.available) {
        demand = await service.modelOps.classifyDemand({
          text,
          isExplicitMention: false,
          fromAllowedSender: true,
          chatType,
          hasImageAttachment,
        })
      }
      if (!demand) {
        const heuristic = classifyMessageDemand(text, {
          isExplicitMention: false,
          fromAllowedSender: true,
        })
        demand = { ...heuristic, source: 'heuristic' }
      }
      if (!demand.isDemand) {
        service.store.updateFeishuMessageState(streamRecord.id, { agentAction: 'silent' })
        return { status: 200, payload: { ok: true, ignored: 'non_demand_group_message', demand, streamMessageId: streamRecord.id } }
      }
    }

    service.store.appendAudit('feishu', 'classifier', 'demand_classified', {
      ticketText: text.slice(0, 140),
      chatType,
      chatName: targetRecord?.name || chatId,
      reason: demand.reason,
      source: demand.source || 'heuristic',
    })

    // Download attached Feishu images (up to 3) so they are preserved for when the SRE accepts the ticket!
    const rawImages = []
    if (imageKeys.length > 0 && feishuMessageId && settings.feishu?.appId && settings.feishu?.appSecret) {
      for (const imgKey of imageKeys.slice(0, 3)) {
        try {
          const downloaded = await downloadFeishuMessageImage(settings.feishu, feishuMessageId, imgKey)
          if (downloaded) rawImages.push(downloaded)
        } catch {
          // non-fatal
        }
      }
    }

    // Create Human-Verified Ops Ticket (`pending_review`: 待人工核实接单)!
    const intake = await service.ingestFeishuOpsTicket({
      senderId: msgSenderOpenId,
      requesterName: requesterLabel,
      chatId,
      chatType,
      chatName: targetRecord?.name || (chatType === 'p2p' ? `私聊 · ${requesterLabel}` : chatId),
      feishuMessageId,
      replyToMessageId,
      text,
      imageKeys,
      rawImages,
      demand,
      feishuRecordId: streamRecord.id,
    })

    return {
      status: 200,
      payload: {
        ok: true,
        ticketCreated: intake.created,
        ticketId: intake.ticketId,
        status: intake.ticket?.status || 'pending_review',
        admission: { admitted: intake.created, ticketId: intake.ticketId },
        demand,
        streamMessageId: streamRecord.id,
      },
    }
  }

  return { status: 200, payload: { ok: true, ignored: eventType || 'unknown_event' } }
}
