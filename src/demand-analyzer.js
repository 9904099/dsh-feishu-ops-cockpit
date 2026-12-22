import { callModel, extractJsonObject } from './model-client.js'
import { redactSensitiveData } from './audit-ledger.js'

export const DEMAND_CATEGORIES = [
  'permission',
  'network',
  'certificate',
  'deploy',
  'storage',
  'database',
  'notify',
  'incident',
  'query_only',
  'security',
]

export const DEMAND_INTENTS = [
  'inspect',
  'diagnose',
  'change',
  'apply_permission',
  'rotate_credential',
  'confirm_ownership',
  'provide_info',
]

export const READ_ONLY_INTENTS = new Set([
  'inspect',
  'confirm_ownership',
  'provide_info',
])

const NON_DEMAND_CHATTER_PATTERNS = [
  /^\[(?:sticker|emoji|表情|无辜笑|捂脸|点赞)[^\]]*\]$/i,
  /^(好|好的|好嘞|嗯|嗯嗯|哦|啊|哈|哈哈+|笑死|行|可以|收到|谢谢|多谢|感谢|明白|了解|OK|ok|yes|no|hi|hello|你好|早|早安|晚安|在吗|\+1|666|牛|厉害|稳|绝了|离谱|卧槽|那很坏了|义文是受害者)[\s!?！。，,~～]*$/i,
]

export const STRUCTURED_DEMAND_SYSTEM_PROMPT = [
  'You are the virtual SRE intake & task decomposition planner of the Feishu Ops Cockpit.',
  'Analyze the inbound Feishu message (plus pre-resolved environment/target hints) and decide whether it is an actionable operations demand (including read-only status/ownership/permission inquiries, incident triage, config tweaks, deployments, domain/cert changes, or credential rotations) versus casual chat/jokes/acks/tool-meta-discussion.',
  'CRITICAL RULES:',
  '1. Never guess missing critical context: if the user asks to inspect/modify "this" ("看看这个", "把这个改一下", screenshot without details) or requests a production mutation without specifying which environment/service, set "missing" and a concise Chinese "clarifyQuestion".',
  '2. Separate ASK vs DO: questions like "能不能执行sql", "这个是SOC2扫的吗", "服务有在跑嘛" must use intent "provide_info", "confirm_ownership", or "inspect" with impact "read_only".',
  '3. Reply STRICT JSON matching this exact schema:',
  '{"isOpsDemand":boolean,"confidence":number,"category":"permission|network|certificate|deploy|storage|database|notify|incident|query_only|security","environment":["..."],"targets":[{"kind":"service|host|k8s_ns|domain|secret|job","ref":"...","name":"..."}],"intent":"inspect|diagnose|change|apply_permission|rotate_credential|confirm_ownership|provide_info","impact":"read_only|reversible|irreversible","missing":["..."],"clarifyQuestion":"...","plan":[{"step":1,"tier":"L0|L1|L2|L3","tool":"...","capabilityId":"...","purpose":"..."}],"risk":{"level":"low|medium|high|critical","blastRadius":"...","lockoutRisk":boolean}}',
].join('\n')

export function isFastNonDemandChatter(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return true
  return NON_DEMAND_CHATTER_PATTERNS.some(re => re.test(raw))
}

function detectCategory(raw) {
  if (/(权限|授权|开通|账号|角色|rbac|iam|ram|白名单申请|kubeconfig权限|能到.*执行)/i.test(raw)) return 'permission'
  if (/(证书|tls|ssl|https|域名|dns|解析|备案|cname|续期|签发)/i.test(raw)) return 'certificate'
  if (/(轮转|轮换|轮一下|密钥|秘钥|ak|sk|token泄露|安全事件|soc2|漏洞|密码重置|secret)/i.test(raw)) return 'security'
  if (/(数据库|rds|mysql|postgres|redis|sql|慢查询|连接池|租户库|emqx)/i.test(raw)) return 'database'
  if (/(磁盘|空间|存储|oss|bucket|pv|pvc|inode|满了|目录|日志暴涨|配额)/i.test(raw)) return 'storage'
  if (/(网络|网关|ingress|nginx|cdn|waf|端口|安全组|防火墙|502|504|打不开|连不上|超时|丢包)/i.test(raw)) return 'network'
  if (/(部署|发布|发版|回滚|镜像|acr|ecr|jenkins|构建|容器|k8s|pod|deployment|内存|扩容|缩容|重启)/i.test(raw)) return 'deploy'
  if (/(短信|邮件|推送|通知|webhook|计费|账单|欠费)/i.test(raw)) return 'notify'
  if (/(炸了|挂了|崩了|宕机|异常|报错|故障|告警|卡了|卡住|慢|oom|cpu高|负载)/i.test(raw)) return 'incident'
  return 'query_only'
}

function detectIntent(raw, category) {
  // 1. Credential rotation
  if (/(轮转|轮换|轮一下|更换.*(?:密钥|秘钥|密码|ak|sk|key|token)|重置.*(?:密钥|密码))/i.test(raw)) {
    return 'rotate_credential'
  }
  // 2. Ownership / attribution confirmation ("这个是SOC2扫的吗", "这个域名归谁管", "谁发的版")
  if (/(是.*扫的吗|归谁|谁负责|谁创建的|是不是.*触发的|确认下归属|owner是谁)/i.test(raw)) {
    return 'confirm_ownership'
  }
  // 3. Pure capability / config / policy information inquiry ("权限能到...执行sql吗", "发布方式是什么", "当前配置是多少")
  if (/(权限能.*吗|能不能.*执行|可以.*访问吗|发布方式|怎么配置|如何接入|是多少|什么时候到期)/i.test(raw)
    && !/(帮我改|帮我开|请开通|麻烦改|立即执行)/i.test(raw)) {
    return 'provide_info'
  }
  // 4. Permission application / grant ("加个权限", "开通权限", "授权一下", "绑个角色")
  if (category === 'permission' && /(加个?权限|开个?权限|开通|申请|授权|给.*权限|加白|绑.*策略)/i.test(raw)) {
    return 'apply_permission'
  }
  // 5. State-mutating change ("把这个内存改一下", "切一下域名", "重启一下", "扩容", "升级", "清理", "续期并替换")
  if (/(改一下|修改|调整|调大|扩容|缩容|重启|切一下|切换|替换|回滚|升级|清理|释放|杀掉|删除|续期|部署一下|发个版)/i.test(raw)) {
    return 'change'
  }
  // 6. Incident / broken state triage ("炸了", "挂了", "卡住了", "502", "连不上", "满了", "报错")
  if (/(炸了|挂了|崩了|卡了|卡住|满了|打不开|连不上|502|504|报错|异常|超时|oom|排查|诊断|定位)/i.test(raw)) {
    return 'diagnose'
  }
  // 7. Read-only inspection ("有在跑嘛", "看看", "瞅一眼", "查一下", "列出", "捞取", "状态")
  return 'inspect'
}

/**
 * Deterministic semantic analyzer & normalizer covering colloquial Mandarin SRE expressions.
 * Used both to enrich/ground model output AND as high-recall fallback when LLM is offline.
 */
export function buildSemanticDemandOrder(text, {
  targetRegistry = null,
  securityPolicy = null,
  isExplicitMention = false,
  fromAllowedSender = true,
  hasImageAttachment = false,
} = {}) {
  const raw = String(text ?? '').trim()
  if (!raw || isFastNonDemandChatter(raw)) {
    return {
      isOpsDemand: false,
      confidence: 0.98,
      reason: 'non_demand_chatter',
      category: 'query_only',
      environment: [],
      targets: [],
      intent: 'provide_info',
      impact: 'read_only',
      missing: [],
      clarifyQuestion: '',
      plan: [],
      risk: { level: 'low', blastRadius: 'none', lockoutRisk: false },
      needsClarification: false,
      suggestedTemplateId: null,
      source: 'fast_filter',
    }
  }

  const resolved = targetRegistry ? targetRegistry.resolveOpsTarget(raw) : {
    environments: [],
    targets: [],
    ambiguousEnvironment: false,
    missing: [],
  }

  const hasOpsColloquialSignal = /(检查|排查|诊断|确认|看下|看一下|看看|瞅一眼|查一下|查下|查询|分析|定位|巡检|捞取|拉取|列出|清理|重启|恢复|修复|部署|发布|升级|回滚|扩容|缩容|轮转|轮换|轮一下|加个?权限|开通|授权|改一下|调整|切换|续期|签发|有在跑[嘛吗]|炸了|挂了|崩了|卡了|卡住|满了|打不开|连不上|扫的吗|能到.*吗)/i.test(raw)
  const hasOpsSubjectSignal = resolved.targets.length > 0
    || resolved.environments.length > 0
    || /(服务|节点|容器|集群|k8s|pod|jenkins|nginx|网关|域名|证书|dns|密钥|秘钥|凭据|ak|sk|oss|rds|租户库|sql|数据库|内存|cpu|磁盘|空间|目录|端口|进程|日志|安全组|白名单|防火墙|权限|账号|告警|502|504|soc2)/i.test(raw)
  const isImageWithVagueLook = (hasImageAttachment || /\[image|\b截图\b|看图/i.test(raw)) && /(看看|看下|瞅一眼|怎么回事|啥情况|报错)/i.test(raw)

  if (!isImageWithVagueLook && !hasOpsSubjectSignal && !(isExplicitMention && hasOpsColloquialSignal)) {
    return {
      isOpsDemand: false,
      confidence: 0.88,
      reason: 'no_ops_semantic_signal',
      category: 'query_only',
      environment: [],
      targets: [],
      intent: 'provide_info',
      impact: 'read_only',
      missing: [],
      clarifyQuestion: '',
      plan: [],
      risk: { level: 'low', blastRadius: 'none', lockoutRisk: false },
      needsClarification: false,
      suggestedTemplateId: null,
      source: 'semantic_fallback',
    }
  }

  if (!isExplicitMention && !fromAllowedSender) {
    return {
      isOpsDemand: false,
      confidence: 0.95,
      reason: 'trusted_sender_required',
      category: 'query_only',
      environment: [],
      targets: [],
      intent: 'provide_info',
      impact: 'read_only',
      missing: [],
      clarifyQuestion: '',
      plan: [],
      risk: { level: 'low', blastRadius: 'none', lockoutRisk: false },
      needsClarification: false,
      suggestedTemplateId: null,
      source: 'semantic_fallback',
    }
  }

  const category = detectCategory(raw)
  const intent = detectIntent(raw, category)

  // Determine missing information ("不确定就追问")
  const missing = [...(resolved.missing || [])]
  const usesDeicticWithoutTarget = /(这个服务|这个节点|这个容器|把这个|看看这个|这张图|截图里)/i.test(raw) || isImageWithVagueLook || /^@?\S*\s*(看看|看下|瞅一眼)[\s!?？]*$/i.test(raw)
  const hasSpecificLocalNoun = /(当前环境|当前目录|磁盘|cpu|内存水位|端口|进程|负载|\/var\/log|\/tmp)/i.test(raw)

  if (resolved.targets.length === 0 && !hasSpecificLocalNoun) {
    if (usesDeicticWithoutTarget || intent === 'change' || intent === 'rotate_credential' || intent === 'apply_permission') {
      missing.push('具体目标对象（服务名 / 域名 / 凭据名 / 报错关键词）')
    }
  }
  if (resolved.environments.length === 0 && !hasSpecificLocalNoun) {
    if (intent === 'change' || intent === 'rotate_credential' || intent === 'apply_permission' || usesDeicticWithoutTarget) {
      if (!missing.some(m => m.includes('环境'))) {
        missing.push('目标环境（如 prod-aliyun 阿里云生产 / prod-aws AWS 生产 / dev / sandbox-local）')
      }
    }
  }

  const environments = resolved.environments.length > 0
    ? resolved.environments
    : (hasSpecificLocalNoun ? ['sandbox-local'] : [])

  const targets = resolved.targets.map(t => ({
    kind: t.kind === 'secret_ref' ? 'secret' : t.kind,
    ref: t.id,
    name: t.name,
  }))

  let impact = 'read_only'
  if (intent === 'rotate_credential') impact = 'irreversible'
  else if (intent === 'change' || intent === 'apply_permission') {
    impact = /(删除|清空|销毁|drop|轮换|吊销)/i.test(raw) ? 'irreversible' : 'reversible'
  }

  let suggestedTemplateId = null
  if (intent === 'rotate_credential') suggestedTemplateId = 'tpl-credential-rotation'
  else if (category === 'certificate' && intent === 'change') suggestedTemplateId = 'tpl-domain-switch'
  else if (intent === 'change' || intent === 'apply_permission') suggestedTemplateId = 'tpl-generic-guarded-change'

  // Evaluate lockout risk & build executable step plan
  const primaryTargetRef = targets[0]?.ref || 'sandbox-primary'
  const primaryEnv = environments[0] || 'sandbox-local'
  const primaryCap = intent === 'rotate_credential'
    ? 'credential.rotate'
    : (category === 'certificate' && intent === 'change'
        ? 'domain.route.switch'
        : (intent === 'apply_permission'
            ? 'permission.grant'
            : (intent === 'change' ? 'k8s.deployment.update_resources' : 'sandbox.l0.inspect')))

  const lockoutEval = securityPolicy
    ? securityPolicy.evaluateLockoutRisk({
        capabilityId: primaryCap,
        command: raw,
        env: primaryEnv,
        targetRef: primaryTargetRef,
      })
    : { lockoutRisk: intent === 'rotate_credential', blastRadius: `${primaryEnv}/${primaryTargetRef}` }

  const plan = buildExecutablePlanPreview({ intent, category, primaryCap, primaryEnv, primaryTargetRef, lockoutRisk: lockoutEval.lockoutRisk })
  const riskLevel = lockoutEval.lockoutRisk
    ? 'critical'
    : (impact === 'irreversible' ? 'high' : (impact === 'reversible' ? 'medium' : 'low'))

  const needsClarification = missing.length > 0
  const clarifyQuestion = needsClarification
    ? `为了确保操作准确安全，请补充确认：${missing.join('、')}？（可直接回复本条消息补充）`
    : ''

  return {
    isOpsDemand: true,
    confidence: resolved.targets.length > 0 ? 0.94 : 0.86,
    reason: 'semantic_demand_order',
    category,
    environment: environments,
    targets,
    intent,
    impact,
    missing,
    clarifyQuestion,
    plan,
    risk: {
      level: riskLevel,
      blastRadius: lockoutEval.blastRadius || `${primaryEnv} · ${primaryTargetRef}`,
      lockoutRisk: Boolean(lockoutEval.lockoutRisk),
    },
    needsClarification,
    suggestedTemplateId,
    source: 'semantic_fallback',
  }
}

function buildExecutablePlanPreview({ intent, category, primaryCap, primaryEnv, primaryTargetRef, lockoutRisk }) {
  if (READ_ONLY_INTENTS.has(intent) || intent === 'diagnose') {
    return [
      {
        step: 1,
        tier: 'L0',
        tool: 'resolve_ops_target & recall_ops_memory',
        capabilityId: 'sandbox.l0.inspect',
        purpose: `定位 ${primaryEnv} 环境下的目标资产元数据、归属人与历史运维铁律`,
      },
      {
        step: 2,
        tier: 'L0',
        tool: 'run_readonly_command / collect_sandbox_metrics',
        capabilityId: 'sandbox.l0.inspect',
        purpose: '执行只读探针采集实时状态并自动闭环汇报（零写操作）',
      },
    ]
  }
  if (intent === 'rotate_credential') {
    return [
      { step: 1, tier: 'L0', tool: 'backup_and_escape_probe', capabilityId: 'sandbox.l0.inspect', purpose: '备份当前凭据版本引用与回滚命令，并探活独立逃生通道' },
      { step: 2, tier: 'L2', tool: 'stage_secondary_credential', capabilityId: 'credential.rotate', purpose: '新增副凭据并存（人工门禁放行）' },
      { step: 3, tier: 'L2', tool: 'ordered_consumer_rollout', capabilityId: 'service.restart', purpose: '按消费者依赖顺序分批滚动加载新凭据' },
      { step: 4, tier: 'L0', tool: 'verify_new_credential', capabilityId: 'sandbox.l0.inspect', purpose: '自动验证新凭据生效且服务健康（失败自动回滚）' },
      { step: 5, tier: lockoutRisk ? 'L3' : 'L2', tool: 'retire_old_credential', capabilityId: 'credential.rotate', purpose: '观察稳定后经门禁确认吊销旧凭据' },
    ]
  }
  if (category === 'certificate') {
    return [
      { step: 1, tier: 'L0', tool: 'snapshot_route_and_cert', capabilityId: 'sandbox.l0.inspect', purpose: '备份当前域名解析、Ingress 路由与证书快照' },
      { step: 2, tier: 'L2', tool: 'deploy_canary_ingress_cert', capabilityId: 'domain.route.switch', purpose: '部署新证书与新入口路由（保留旧入口）' },
      { step: 3, tier: 'L0', tool: 'verify_tls_and_upstream', capabilityId: 'sandbox.l0.inspect', purpose: '探活校验新入口 TLS 握手与上游连通性' },
      { step: 4, tier: lockoutRisk ? 'L3' : 'L2', tool: 'switch_dns_traffic', capabilityId: 'domain.route.switch', purpose: '门禁确认后切换流量并启动失联自动回滚保护' },
      { step: 5, tier: 'L2', tool: 'retire_legacy_route', capabilityId: 'domain.route.switch', purpose: '观察期通过后退役旧入口' },
    ]
  }
  return [
    { step: 1, tier: 'L0', tool: 'capture_pre_snapshot', capabilityId: 'sandbox.l0.inspect', purpose: `采集 ${primaryTargetRef} 变更前基线快照与回滚预案` },
    { step: 2, tier: lockoutRisk ? 'L3' : 'L2', tool: 'apply_gated_change', capabilityId: primaryCap, purpose: '经最小权限校验与人工门禁批准后执行变更' },
    { step: 3, tier: 'L0', tool: 'verify_and_diff', capabilityId: 'sandbox.l0.inspect', purpose: '采集变更后快照生成 Diff 并验证服务健康度' },
  ]
}

/**
 * Normalize & merge a model-generated JSON demand order with deterministic target/lockout grounding.
 */
export function normalizeModelDemandOrder(parsed, baseline) {
  if (!parsed || typeof parsed.isOpsDemand !== 'boolean') return null
  if (!parsed.isOpsDemand) {
    return {
      ...baseline,
      isOpsDemand: false,
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.92,
      reason: `model:${String(parsed.reason || parsed.category || 'not_ops_demand').slice(0, 120)}`,
      source: 'model',
    }
  }

  const category = DEMAND_CATEGORIES.includes(parsed.category) ? parsed.category : baseline.category
  const intent = DEMAND_INTENTS.includes(parsed.intent) ? parsed.intent : baseline.intent
  const environment = Array.isArray(parsed.environment) && parsed.environment.length > 0
    ? parsed.environment.map(String)
    : baseline.environment
  const targets = baseline.targets.length > 0
    ? baseline.targets
    : (Array.isArray(parsed.targets) ? parsed.targets.map(t => ({
        kind: String(t.kind || 'service'),
        ref: String(t.ref || t.name || 'unknown'),
        name: String(t.name || t.ref || 'unknown'),
      })) : [])

  const impact = READ_ONLY_INTENTS.has(intent)
    ? 'read_only'
    : (['read_only', 'reversible', 'irreversible'].includes(parsed.impact) ? parsed.impact : baseline.impact)

  const missing = Array.isArray(parsed.missing) && parsed.missing.length > 0
    ? parsed.missing.map(String).filter(Boolean)
    : baseline.missing
  const needsClarification = missing.length > 0
  const clarifyQuestion = needsClarification
    ? String(parsed.clarifyQuestion || baseline.clarifyQuestion || `请补充确认：${missing.join('、')}`)
    : ''

  const lockoutRisk = Boolean(parsed.risk?.lockoutRisk || baseline.risk?.lockoutRisk)
  const riskLevel = lockoutRisk
    ? 'critical'
    : (['low', 'medium', 'high', 'critical'].includes(parsed.risk?.level) ? parsed.risk.level : baseline.risk.level)

  const plan = Array.isArray(parsed.plan) && parsed.plan.length > 0
    ? parsed.plan.map((p, i) => ({
        step: Number(p.step) || (i + 1),
        tier: String(p.tier || 'L0'),
        tool: String(p.tool || 'sandbox_probe'),
        capabilityId: String(p.capabilityId || 'sandbox.l0.inspect'),
        purpose: String(p.purpose || ''),
      }))
    : baseline.plan

  let suggestedTemplateId = baseline.suggestedTemplateId
  if (intent === 'rotate_credential') suggestedTemplateId = 'tpl-credential-rotation'
  else if (category === 'certificate' && intent === 'change') suggestedTemplateId = 'tpl-domain-switch'
  else if (intent === 'change' || intent === 'apply_permission') suggestedTemplateId = 'tpl-generic-guarded-change'
  else if (READ_ONLY_INTENTS.has(intent)) suggestedTemplateId = null

  return {
    isOpsDemand: true,
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : baseline.confidence,
    reason: `model:${intent}/${category}`,
    category,
    environment,
    targets,
    intent,
    impact,
    missing,
    clarifyQuestion,
    plan,
    risk: {
      level: riskLevel,
      blastRadius: String(parsed.risk?.blastRadius || baseline.risk.blastRadius),
      lockoutRisk,
    },
    needsClarification,
    suggestedTemplateId,
    source: 'model',
  }
}

/**
 * Full Model-First + Target-Grounded Structured Demand Analyzer (Issue #4).
 */
export async function analyzeStructuredDemand({
  text,
  llm = null,
  selection = null,
  targetRegistry = null,
  securityPolicy = null,
  isExplicitMention = false,
  fromAllowedSender = true,
  chatType = 'group',
  hasImageAttachment = false,
  onUsage = null,
  knownSecrets = [],
}) {
  const cleanText = redactSensitiveData(String(text ?? '').trim(), knownSecrets)
  const baseline = buildSemanticDemandOrder(cleanText, {
    targetRegistry,
    securityPolicy,
    isExplicitMention,
    fromAllowedSender,
    hasImageAttachment,
  })

  if (baseline.source === 'fast_filter') {
    return baseline
  }

  if (llm && typeof llm.stream === 'function' && selection?.provider && selection?.model) {
    try {
      const resolvedHints = targetRegistry ? targetRegistry.resolveOpsTarget(cleanText) : null
      const { blocks } = await callModel({
        llm,
        selection,
        system: STRUCTURED_DEMAND_SYSTEM_PROMPT,
        sessionId: 'ops-cockpit:demand-classifier',
        maxTokens: 700,
        timeoutMs: 18000,
        messages: [{
          role: 'user',
          content: [{
            type: 'text',
            text: JSON.stringify({
              messageText: cleanText,
              chatType,
              explicitMention: Boolean(isExplicitMention),
              trustedWhitelistedOperator: Boolean(fromAllowedSender),
              hasImageAttachment: Boolean(hasImageAttachment),
              resolvedTargetHints: resolvedHints,
            }),
          }],
        }],
        onUsage,
      })
      const assistantText = blocks.filter(b => b.type === 'text').map(b => b.text).join('\n').trim()
      const parsed = extractJsonObject(assistantText)
      const merged = normalizeModelDemandOrder(parsed, baseline)
      if (merged) return merged
    } catch {
      // Graceful fallback to grounded semantic analyzer
    }
  }

  return baseline
}
