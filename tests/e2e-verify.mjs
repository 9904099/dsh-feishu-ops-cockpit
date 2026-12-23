import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { Buffer } from 'node:buffer'
import { existsSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { OpsCockpitStore } from '../src/store.js'
import { OpsCockpitService } from '../src/service.js'
import { SandboxNodeClient, createApprovalGrantToken } from '../src/sandbox-client.js'
import {
  buildDiagnosisProgressCard,
  buildDiagnosisResultCard,
  buildStatusOverviewCard,
  buildTicketCompletionCard,
  cleanFeishuMarkdown,
  handleFeishuHttpEvent,
  handleFeishuTrustedEvent,
} from '../src/feishu.js'
import { scanForPlaintextSecrets } from '../src/audit-ledger.js'
import { buildOpsTools } from '../src/tools.js'

const TEST_PORT = 18991
const TEST_SECRET = 'e2e-zero-trust-hmac-secret-2026'

async function waitForSandboxReady(url, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${url}/healthz`)
      if (r.ok) return await r.json()
    } catch {
      // retry
    }
    await new Promise(r => setTimeout(r, 120))
  }
  throw new Error('Sandbox daemon did not become ready in time')
}

async function main() {
  const tempDir = mkdtempSync(join(tmpdir(), 'dsh-ops-cockpit-e2e-'))
  const dbPath = join(tempDir, 'test-cockpit.sqlite')
  const isolatedOpsWorkspace = join(tempDir, 'isolated-dsh-ops-workspace')

  // 1. Validate Bundle Manifest, Locales, and SVG Icon
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.name, 'dsh-feishu-ops-cockpit')
  assert.equal(pkg.engines.dsh, '>=0.3.0-rc.2 <0.4.0')
  const indexSrc = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(indexSrc.includes('interpolate: false'), 'systemPrompt.section must disable {{variable}} interpolation')
  const zhLocale = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  const enLocale = JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))
  assert.ok(zhLocale.meta.title && zhLocale.meta.description)
  assert.ok(enLocale.meta.title && enLocale.meta.description)
  const svgText = readFileSync(new URL('../icon.svg', import.meta.url), 'utf8')
  assert.ok(svgText.includes('viewBox="0 0 36 36"') && !svgText.includes('<script') && !svgText.includes('<text'))
  console.log('[PASS] 1/14 DSH 0.3.0-rc.3 bundle manifest, locales, and SVG icon verified')

  // 2. Spawn live isolated Sandbox Ops Agent process
  const sandboxEntry = fileURLToPath(new URL('../sandbox-ops-agent/server.mjs', import.meta.url))
  const sandboxProc = spawn(process.execPath, [sandboxEntry], {
    env: {
      ...process.env,
      SANDBOX_BIND_HOST: '127.0.0.1',
      SANDBOX_PORT: String(TEST_PORT),
      SANDBOX_ID: 'sandbox-e2e-01',
      SANDBOX_SHARED_SECRET: TEST_SECRET,
      DEEPSEEK_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const store = new OpsCockpitStore(dbPath)
  const service = new OpsCockpitService(store, console)

  try {
    const health = await waitForSandboxReady(`http://127.0.0.1:${TEST_PORT}`)
    assert.equal(health.ok, true)
    assert.equal(health.sandboxId, 'sandbox-e2e-01')

    // Verify zero hardcoded fake company/person seeds on fresh startup!
    assert.equal(store.targets.listTargets().length, 0, 'Fresh target memory must contain 0 hardcoded fake business seeds')

    store.updateSettings({
      admissionMode: 'observe',
      opsWorkspaceDir: isolatedOpsWorkspace,
      feishu: {
        verificationToken: 'feishu-verify-tok',
        allowedOpenIds: ['ou_admin_01', 'ou_admin_02'],
        allowedChatIds: ['oc_ops_group'],
      },
      sandboxes: [{
        id: 'sandbox-e2e-01',
        name: 'E2E 隔离沙箱节点',
        kind: health.isolationKind === 'container' ? 'container' : 'vm',
        endpointUrl: `http://127.0.0.1:${TEST_PORT}`,
        sharedSecret: TEST_SECRET,
        enabled: true,
      }],
    }, 'human')

    // 2. Zero-Trust HMAC Auth & L0-L3 Sandbox Firewall
    const unauthRes = await fetch(`http://127.0.0.1:${TEST_PORT}/v1/probes/collect`, { method: 'POST', body: '{}' })
    assert.equal(unauthRes.status, 401)

    const sbClient = new SandboxNodeClient({
      id: 'sandbox-e2e-01',
      name: 'E2E',
      endpointUrl: `http://127.0.0.1:${TEST_PORT}`,
      sharedSecret: TEST_SECRET,
    })

    assert.equal((await sbClient.executeCommand('rm -rf /')).status, 403)
    assert.equal((await sbClient.executeCommand('nsenter -t 1 -m sh')).status, 403)
    assert.equal((await sbClient.executeCommand('systemctl restart nginx')).requiresApproval, true)
    assert.equal((await sbClient.executeCommand('uptime')).status, 200)
    assert.equal((await sbClient.executeCommand('uptime | sh -c id')).status, 403)
    assert.equal((await sbClient.executeCommand('uptime > /tmp/ops-e2e-redirect')).status, 403)
    assert.equal((await sbClient.executeCommand('find /tmp -maxdepth 1 -type d')).status, 200)
    assert.equal((await sbClient.executeCommand('find / -type d')).status, 403)
    assert.equal((await sbClient.executeCommand('which sh')).status, 200, 'Read-only binary lookup must pass L0')
    assert.equal((await sbClient.executeCommand(`curl -sI http://127.0.0.1:${TEST_PORT}/healthz`)).status, 200, 'Read-only curl probe must pass L0')
    assert.equal((await sbClient.executeCommand(`curl -X POST http://127.0.0.1:${TEST_PORT}/healthz`)).requiresApproval, true, 'Mutating curl -X POST must require approval')
    assert.equal((await sbClient.executeCommand(`curl -d "a=1" http://127.0.0.1:${TEST_PORT}/healthz`)).requiresApproval, true, 'Mutating curl -d must require approval')
    console.log('[PASS] 2/14 Zero-trust HMAC auth, L0-L3 sandbox firewall & safe read-only network probes verified')

    // 3. SRE Four Golden Signals Telemetry + Trend History + Admission Matrix
    const overviewInit = await service.getDashboardOverview({ refreshProbes: true })
    const m0 = overviewInit.sandboxStates[0].snapshot.metrics
    assert.equal(typeof m0['golden.latency_ms'], 'number')
    assert.equal(typeof m0['golden.rtt_ms'], 'number')
    assert.equal(typeof m0['golden.traffic_conns'], 'number')
    assert.equal(typeof m0['golden.error_signals'], 'number')
    assert.equal(typeof m0['golden.saturation_pct'], 'number')
    assert.ok(overviewInit.sandboxStates[0].history.length >= 1, 'Ring buffer must record sparkline history')

    const challengeRes = await handleFeishuHttpEvent(service, { type: 'url_verification', challenge: 'challenge-xyz' })
    assert.equal(challengeRes.payload.challenge, 'challenge-xyz')
    assert.equal((await handleFeishuHttpEvent(service, { header: { token: 'wrong', event_type: 'im.message.receive_v1' } })).status, 401)

    const observeRes = await service.submitExternalTrigger({
      source: 'alert-webhook',
      isExplicitMention: false,
      title: 'Alertmanager: HighMemoryUsage',
      observedPayload: { alertname: 'HighMemoryUsage' },
    })
    assert.equal(observeRes.decision, 'would_accept')

    store.updateSettings({ admissionMode: 'auto' }, 'human')
    const autoAlertL1 = await service.submitExternalTrigger({
      source: 'alert-webhook',
      isExplicitMention: false,
      title: 'Alertmanager: /var/log 日志空间快速增长告警',
      observedPayload: { alertname: 'VarLogGrowth' },
    })
    assert.equal(store.getTicket(autoAlertL1.ticketId).status, 'resolved')
    assert.equal(store.getCurrentCockpit().version, 2)

    const autoAlertL2 = await service.submitExternalTrigger({
      source: 'alert-webhook',
      isExplicitMention: false,
      title: 'Alertmanager: Nginx 502 Bad Gateway 服务异常需重启排查',
      observedPayload: { alertname: 'Nginx502Timeout' },
    })
    assert.equal(store.getTicket(autoAlertL2.ticketId).status, 'awaiting_approval')
    console.log('[PASS] 3/14 SRE Four Golden Signals telemetry, sparkline history & observe/auto Admission Matrix verified')

    // 4. Agent Cockpit Read/Evolve Tools & Human Lock Protection
    const tools = await buildOpsTools(service)
    const byName = Object.fromEntries(tools.map(t => [t.name, t]))

    const readJson = JSON.parse(await byName.ops_cockpit_read.execute({ refreshProbes: true }))
    assert.equal(readJson.cockpitVersion, 2)
    assert.ok(readJson.sandboxes[0].online === true)

    const evolveRes = JSON.parse(await byName.ops_cockpit_evolve.execute({
      rationale: '补充根分区 Inode 水位盯盘卡片',
      action: 'upsert_widget',
      widgetId: 'w-inode-agent',
      title: '根分区 Inode 占用率',
      metricKey: 'disk.root_inode_pct',
      unit: '%',
      warnThreshold: 70,
      critThreshold: 90,
    }))
    assert.equal(evolveRes.newVersion, 3)

    store.evolveCockpit({
      actor: 'human',
      rationale: '人工锁定 Inode 卡片',
      operations: [{ kind: 'toggle_lock_widget', widgetId: 'w-inode-agent', locked: true }],
    })
    await assert.rejects(
      () => byName.ops_cockpit_evolve.execute({ rationale: '尝试覆盖', action: 'remove_widget', widgetId: 'w-inode-agent' }),
      /locked by human/i,
    )
    console.log('[PASS] 4/14 Agent cockpit read/evolve tools & human widget-lock protection verified')

    // 5. Continual Learning (/teach, SOP promotion, rejection -> lesson)
    const feishuTeach = await handleFeishuHttpEvent(service, {
      header: { token: 'feishu-verify-tok', event_type: 'im.message.receive_v1' },
      event: {
        sender: { sender_id: { open_id: 'ou_admin_01' } },
        message: {
          chat_id: 'oc_ops_group',
          chat_type: 'group',
          mentions: [{ key: '@_user_1' }],
          content: JSON.stringify({ text: '/teach 生产 Nginx 重启前必须先检查 upstream ({{ $labels.instance }}) 健康状态' }),
        },
      },
    })
    assert.equal(feishuTeach.payload.learned.verified, true)

    const pendingApr = store.listApprovals().find(a => a.status === 'pending')
    const rejectOutcome = await service.decideApproval({
      approvalId: pendingApr.id,
      decision: 'reject',
      reviewer: 'human-sre-lead',
      comment: '业务高峰期严禁直接 systemctl restart nginx，请先平滑 reload',
    })
    assert.equal(rejectOutcome.status, 'rejected')
    const recalled = JSON.parse(await byName.ops_memory_recall.execute({ query: 'nginx' }))
    assert.ok(recalled.cases.some(c => c.humanCorrection.includes('业务高峰期严禁直接 systemctl restart nginx')))
    console.log('[PASS] 5/14 Human-Agent continual learning (/teach & rejection lesson recall) verified')

    // 6. One-Time Expiring V2 ApprovalGrant & Cockpit Rollback
    const expiredGrant = createApprovalGrantToken(TEST_SECRET, {
      approvalId: 'apr-exp-01',
      command: 'echo "expired"',
      sandboxId: 'sandbox-e2e-01',
      version: 'V2',
      ttlMs: -2000,
    })
    assert.equal((await sbClient.executeCommand('echo "expired"', { approvalGrant: expiredGrant })).status, 403)

    const oneTimeGrant = createApprovalGrantToken(TEST_SECRET, {
      approvalId: 'apr-once-01',
      command: 'echo "once-ok"',
      sandboxId: 'sandbox-e2e-01',
      version: 'V2',
    })
    assert.equal((await sbClient.executeCommand('echo "once-ok"', { approvalGrant: oneTimeGrant })).status, 200)
    assert.equal((await sbClient.executeCommand('echo "once-ok"', { approvalGrant: oneTimeGrant })).status, 403, 'One-time grant replay must be blocked')

    const rolledBack = store.rollbackCockpit(1, 'human')
    assert.equal(rolledBack.spec.widgets.length, 4)
    console.log('[PASS] 6/14 One-time expiring V2 HMAC ApprovalGrant & Cockpit version rollback verified')

    // 7. Silent Healthy Patrol
    const currentSpec = store.getCurrentCockpit().spec
    store.evolveCockpit({
      actor: 'human',
      rationale: '抬高测试阈值排除宿主机环境噪声',
      operations: currentSpec.widgets.map(w => ({ kind: 'upsert_widget', widget: { ...w, warnThreshold: 1e9, critThreshold: 1e9 } })),
    })
    const ticketsBeforePatrol = store.listTickets(50).length
    const patrolRes = await service.runSilentPatrol()
    assert.equal(patrolRes.healthy, true)
    assert.equal(store.listTickets(50).length, ticketsBeforePatrol)
    console.log('[PASS] 7/14 Attention-budget silent healthy patrol verified')

    // 8. Independent Cockpit Model Selection, Live Feishu Chat Stream, Natural Multimodal Agent Loop & In-Place PATCH
    const llmCalls = []
    let agentBehaviorMode = 'inspect_disk'

    const mockLlm = {
      listProviders() {
        return [
          { id: 'ds-default', name: 'DeepSeek Default' },
          { id: 'vision-pro', name: 'Multimodal Vision SRE' },
        ]
      },
      async listModels(providerId) {
        if (providerId === 'vision-pro') {
          return [{ provider: 'vision-pro', id: 'sre-vl-max', name: 'SRE Vision Max', inputModalities: ['text', 'image'] }]
        }
        return [{ provider: 'ds-default', id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', inputModalities: ['text'] }]
      },
      async resolveModelInfo(provider, model) {
        return {
          provider,
          id: model,
          name: model,
          inputModalities: provider === 'vision-pro' ? ['text', 'image'] : ['text'],
        }
      },
      async *stream(options) {
        llmCalls.push({
          provider: options.provider,
          model: options.model,
          sessionId: options.sessionId,
          system: options.system || '',
          messages: structuredClone(options.messages),
        })

        // Handle V2 Project Knowledge Digest LLM calls (`digestProjectDocs`)
        if (String(options.system || '').includes('项目知识消化引擎')) {
          yield {
            type: 'text-delta',
            index: 0,
            text: JSON.stringify({
              architectureSummary: '星海核心交易网关，承接公网支付与订单路由流量。',
              owner: '陈广正',
              assets: [
                { kind: 'service', name: 'order-gateway', value: '核心订单路由服务 (port 8080)' },
                { kind: 'config', name: '/etc/xinghai/gateway.conf', value: '/etc/xinghai/gateway.conf' },
              ],
              redlines: ['工作日晚高峰严禁无灰度直接重启 order-gateway 主实例'],
              sops: [
                {
                  title: '星海网关 502 应急排查 SOP',
                  triggerPattern: '502,网关,超时,不可用',
                  diagnosticCommands: ['df -h', 'ss -tulnp'],
                  remediationCommands: [],
                  notes: '先确认上游端口监听与磁盘空间，再评估平滑重载。',
                },
              ],
            }),
          }
          yield { type: 'usage', usage: { inputTokens: 180, outputTokens: 90, totalTokens: 270 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
          return
        }

        if (agentBehaviorMode === 'v2_project_engineer') {
          const hasToolResult = options.messages.some(m => m.role === 'tool')
          if (!hasToolResult) {
            yield {
              type: 'tool-call-delta',
              index: 0,
              id: 'call-induct-v2-1',
              name: 'stage_project_induction',
              argumentsDelta: JSON.stringify({
                kind: 'asset',
                title: '星海上游健康检查端口 18080',
                summary: '排障实测发现 order-gateway 内部健康探针监听在 127.0.0.1:18080/readyz',
                assetKind: 'endpoint',
                assetName: 'order-gateway-readyz',
                assetValue: 'http://127.0.0.1:18080/readyz',
              }),
            }
            yield {
              type: 'tool-call-delta',
              index: 1,
              id: 'call-plan-v2-1',
              name: 'submit_solution_plan',
              argumentsDelta: JSON.stringify({
                summary: '已结合《星海网关 502 应急排查 SOP》完成核查，服务健康并已归纳内部探针端口',
                commands: [{ command: 'df -h /tmp', reason: '复核节点临时分区可用水位' }],
                requesterReply: '您好，驻场工程师灵枢Pro已结合项目 SOP 排查完毕，当前网关与磁盘水位均正常。',
              }),
            }
            yield { type: 'usage', usage: { inputTokens: 320, outputTokens: 95, totalTokens: 415 } }
            yield { type: 'finish', reason: { kind: 'tool-calls' } }
            return
          }
          yield {
            type: 'text-delta',
            index: 0,
            text: '我已参照项目 SOP 完成排查，严格避开了 `/data/archive` 禁删红线，并将新发现的 `18080/readyz` 探针登记到本单归纳清单。',
          }
          yield { type: 'usage', usage: { inputTokens: 360, outputTokens: 60, totalTokens: 420 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
          return
        }

        if (options.sessionId === 'ops-cockpit:demand-classifier') {
          const promptText = options.messages?.[0]?.content?.[0]?.text || ''
          const isChatter = promptText.includes('中午吃啥')
          yield {
            type: 'text-delta',
            index: 0,
            text: JSON.stringify(
              isChatter
                ? { isOpsDemand: false, confidence: 0.99, category: 'chat', reason: 'lunch chatter' }
                : { isOpsDemand: true, confidence: 0.96, category: 'ops', reason: 'ops request' },
            ),
          }
          yield { type: 'usage', usage: { inputTokens: 70, outputTokens: 20, cacheReadTokens: 30, totalTokens: 120 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
          return
        }

        if (agentBehaviorMode === 'inspect_disk') {
          if (options.messages.length === 1) {
            yield { type: 'reasoning-delta', index: 0, text: '先只读查看 /tmp 空间。' }
            yield {
              type: 'tool-call-delta',
              index: 1,
              id: 'call-df-1',
              name: 'run_sandbox_command',
              argumentsDelta: JSON.stringify({ command: 'df -h /tmp', reason: '检查 /tmp 磁盘空间' }),
            }
            yield { type: 'usage', usage: { inputTokens: 350, outputTokens: 50, cacheReadTokens: 150, totalTokens: 550 } }
            yield { type: 'finish', reason: { kind: 'tool-calls' }, replayState: { signature: 'rs-step-1' } }
            return
          }
          // Notice: Natural conversational Chinese output + leaked <think> and trailing English tool scratchpad to verify isolation!
          yield {
            type: 'text-delta',
            index: 0,
            text: '<think>internal draft scratchpad</think>我刚在沙箱里检查了 `/tmp` 挂载点，当前磁盘与可用空间完全健康，无异常堆积。\n\nI should:\n- distill_ops_knowledge: save /tmp note\n<ops_meta>{"severity":"normal","summary":"/tmp 空间健康"}</ops_meta>',
          }
          yield { type: 'usage', usage: { inputTokens: 450, outputTokens: 80, cacheReadTokens: 300, totalTokens: 830 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
          return
        }

        if (agentBehaviorMode === 'probe_url_and_chat') {
          const hasToolResult = options.messages.some(m => m.role === 'tool')
          const userMsgs = options.messages.filter(m => m.role === 'user')
          if (!hasToolResult && userMsgs.length === 1) {
            yield {
              type: 'tool-call-delta',
              index: 0,
              id: 'call-http-probe-1',
              name: 'probe_http_url',
              argumentsDelta: JSON.stringify({
                url: `http://127.0.0.1:${TEST_PORT}/healthz`,
                reason: '探测沙箱健康检查 HTTP 端点可用性与耗时',
              }),
            }
            yield { type: 'usage', usage: { inputTokens: 200, outputTokens: 40, totalTokens: 240 } }
            yield { type: 'finish', reason: { kind: 'tool-calls' } }
            return
          }
          const isFollowUp = userMsgs.length >= 2
          yield {
            type: 'text-delta',
            index: 0,
            text: isFollowUp
              ? '收到追问：刚才探活的 `/healthz` 接口状态码为 **200**，无需额外介入。'
              : '已完成 HTTP 探活：目标端点返回 **200 OK**，响应正常可用。',
          }
          yield { type: 'usage', usage: { inputTokens: 260, outputTokens: 50, totalTokens: 310 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
          return
        }

        if (agentBehaviorMode === 'vision_and_suspend') {
          // Turn 1: AI inspects admitted ImageBlock, distills topology knowledge organically, prepares backup, and runs gated command!
          const hasAssistantAlready = options.messages.some(m => m.role === 'assistant')
          if (!hasAssistantAlready) {
            yield {
              type: 'tool-call-delta',
              index: 0,
              id: 'call-distill-1',
              name: 'distill_ops_knowledge',
              argumentsDelta: JSON.stringify({
                kind: 'topology_fact',
                env: 'prod-cluster',
                subjectName: 'order-api',
                factKey: 'alias',
                factValue: '订单网关',
              }),
            }
            yield {
              type: 'tool-call-delta',
              index: 1,
              id: 'call-gated-1',
              name: 'run_sandbox_command',
              argumentsDelta: JSON.stringify({
                command: 'echo "reloaded-order-api-safely"',
                reason: '根据报错截图对订单网关执行平滑重载',
              }),
            }
            yield { type: 'usage', usage: { inputTokens: 500, outputTokens: 90, totalTokens: 590 } }
            yield { type: 'finish', reason: { kind: 'tool-calls' }, replayState: { signature: 'rs-suspend-1' } }
            return
          }
          // Turn 2 (WOKEN UP AFTER HUMAN APPROVAL!): AI sees stdout "reloaded-order-api-safely" and writes natural closing message!
          yield {
            type: 'text-delta',
            index: 0,
            text: '感谢批准！`reloaded-order-api-safely` 已执行完毕，订单网关状态已恢复正常，同时我已把“订单网关 = order-api”记入环境拓扑记忆。',
          }
          yield { type: 'usage', usage: { inputTokens: 600, outputTokens: 70, totalTokens: 670 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        }
      },
    }

    const admittedImagesLog = []
    const mockAttachments = {
      async admitPromptContent(parts) {
        return parts.map((p, idx) => {
          if (p.type === 'image') {
            admittedImagesLog.push({ mediaType: p.mediaType, byteLen: Buffer.byteLength(p.data, 'base64') })
            return {
              type: 'image',
              attachment: { id: `att-img-${idx}`, mediaType: p.mediaType, width: 800, height: 600 },
            }
          }
          return p
        })
      },
    }

    service.attachModelGateway({
      getLlm: () => mockLlm,
      getSelection: () => ({ provider: 'ds-default', model: 'deepseek-reasoner' }),
      getAttachments: () => mockAttachments,
    })

    // Verify model catalog discovery & independent Cockpit model selection!
    const catalogBefore = await service.modelOps.listAvailableModels()
    assert.equal(catalogBefore.providers.length, 2)
    assert.equal(catalogBefore.activeSelection.model, 'deepseek-reasoner')

    store.updateSettings({
      cockpitModel: { mode: 'custom', provider: 'vision-pro', model: 'sre-vl-max', reasoningEffort: '' },
    }, 'human')
    assert.equal(service.modelOps.resolveSelection().provider, 'vision-pro')
    assert.equal(service.modelOps.resolveSelection().model, 'sre-vl-max')

    // Casual group chat is recorded in Live Feishu Stream (`agentAction === 'silent'`) with 0 noisy tickets!
    const ticketsBeforeChat = store.listTickets(50).length
    const casualMsg = await handleFeishuHttpEvent(service, {
      header: { token: 'feishu-verify-tok', event_type: 'im.message.receive_v1' },
      event: {
        sender: { sender_id: { open_id: 'ou_admin_01' } },
        message: {
          message_id: 'om_chat_lunch',
          chat_id: 'oc_ops_group',
          chat_type: 'group',
          mentions: [],
          content: JSON.stringify({ text: '大家中午吃啥' }),
        },
      },
    })
    assert.equal(casualMsg.payload.ignored, 'non_demand_group_message')
    assert.equal(store.listTickets(50).length, ticketsBeforeChat)
    const streamAfterCasual = store.listFeishuMessages({ chatId: 'oc_ops_group' })
    assert.ok(streamAfterCasual.some(m => m.contentText === '大家中午吃啥' && m.agentAction === 'silent'), 'Live Feishu Stream must show raw group chat with silent tag')

    // 8. Independent Cockpit Model Selection, CoT Isolation, Feishu Markdown Cleaner & Full Ticket Lifecycle (Pending Review -> Accept -> Plan Ready -> Confirm Execute & Reply Requester -> Archived)!
    store.updateSettings({
      feishu: { appId: 'cli_mock', appSecret: 'sec_mock', defaultChatId: 'oc_ops_group' },
    }, 'human')
    const feishuApiTrace = []
    const origFetch = globalThis.fetch
    // 1x1 valid PNG bytes for multimodal Feishu screenshot download test
    const tinyPngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

    globalThis.fetch = async (input, init = {}) => {
      const url = typeof input === 'string' ? input : input.url
      if (url.startsWith('https://open.feishu.cn/')) {
        const method = (init.method || 'GET').toUpperCase()
        const bodyObj = init.body ? JSON.parse(String(init.body)) : {}
        feishuApiTrace.push({ url, method, bodyObj })
        if (url.includes('/tenant_access_token/internal')) {
          return new Response(JSON.stringify({ code: 0, tenant_access_token: 't-mock', expire: 7200 }), { status: 200 })
        }
        if (url.includes('/resources/') && method === 'GET') {
          return new Response(tinyPngBytes, { status: 200, headers: { 'content-type': 'image/png' } })
        }
        if (url.includes('/reply') && method === 'POST') {
          return new Response(JSON.stringify({ code: 0, data: { message_id: 'om_ticket_reply_01' } }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/messages') && method === 'POST') {
          return new Response(JSON.stringify({ code: 0, data: { message_id: 'om_prog_01' } }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/messages/') && method === 'PATCH') {
          return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 })
        }
      }
      return origFetch(input, init)
    }

    let diskDemandRes
    let acceptedDiskRes
    let executedDiskRes
    try {
      // Step 8a: Monitored Feishu demand arrives -> creates `pending_review` Ticket Card WITHOUT premature execution or Feishu spam!
      diskDemandRes = await handleFeishuHttpEvent(service, {
        header: { token: 'feishu-verify-tok', event_type: 'im.message.receive_v1' },
        event: {
          sender: { sender_id: { open_id: 'ou_admin_01' } },
          message: {
            message_id: 'om_disk_req_01',
            chat_id: 'oc_ops_group',
            chat_type: 'group',
            mentions: [],
            content: JSON.stringify({ text: '请检查当前目录与磁盘空间' }),
          },
        },
      })
      assert.equal(diskDemandRes.payload.ticketCreated, true)
      const pendingDiskTicket = store.getTicket(diskDemandRes.payload.ticketId)
      assert.equal(pendingDiskTicket.status, 'pending_review', 'Newly detected Feishu demand must wait for human verification (pending_review)')
      assert.equal(feishuApiTrace.filter(r => r.method === 'POST' && r.url.includes('/im/v1/messages')).length, 0, 'Must not disturb requester before human accepts and executes')

      // Step 8b: Human SRE verifies demand and clicks "核实并接单" -> generates interactive dialog & Solution Plan (`plan_ready`)!
      acceptedDiskRes = await service.acceptTicket({
        ticketId: pendingDiskTicket.id,
        operatorNote: '核实为磁盘只读检查诉求',
        reviewer: 'sre-oncall',
      })
      assert.equal(acceptedDiskRes.ticket.status, 'plan_ready', 'Accepted ticket must generate solutionPlan and pause at plan_ready for human confirm')
      assert.ok(acceptedDiskRes.ticket.solutionPlan.summary)

      // Step 8c: Human clicks "确认执行并回复需求方" -> replies directly to requester's Feishu message (`/reply`) & archives ticket!
      executedDiskRes = await service.confirmExecuteTicket({
        ticketId: pendingDiskTicket.id,
        operator: 'sre-oncall',
      })
    } finally {
      globalThis.fetch = origFetch
    }

    const diskTicket = store.getTicket(diskDemandRes.payload.ticketId)
    assert.equal(executedDiskRes.ok, true)
    assert.equal(diskTicket.status, 'archived', 'Confirmed ticket must automatically transition to archived')
    assert.ok(diskTicket.archivedAt, 'Archived timestamp must be recorded')
    assert.equal(diskTicket.diagnosis.model, 'vision-pro/sre-vl-max', 'Must run using Cockpit custom selected model')
    assert.ok(diskTicket.diagnosis.rootCause.includes('当前磁盘与可用空间完全健康'), 'Natural prose response must be preserved')
    assert.ok(!diskTicket.diagnosis.rootCause.includes('internal draft scratchpad'), '<think> tags must never leak into visible rootCause')
    assert.ok(!diskTicket.diagnosis.rootCause.includes('I should:'), 'Trailing English scratchpad must never leak into visible rootCause')
    assert.ok(diskTicket.diagnosis.reasoningText.includes('internal draft scratchpad'), 'Extracted reasoning must be stored separately')
    assert.equal(
      feishuApiTrace.filter(r => r.method === 'POST' && r.url.includes('/im/v1/messages/om_disk_req_01/reply')).length,
      1,
      'Must reply directly to requester original Feishu message with completion card upon confirmExecuteTicket',
    )

    // Verify Feishu Card Markdown Cleaner & Completion Card!
    const cleanedMd = cleanFeishuMarkdown('## 磁盘状态\n| 挂载点 | 使用率 |\n|---|---|\n| `/tmp` | `12%` |\n```bash\ndf -h /tmp\n```')
    assert.ok(!cleanedMd.includes('|---|'), 'Pipe tables must be converted to Feishu-compatible bullet rows')
    assert.ok(!cleanedMd.includes('`/tmp`'), 'Inline single backticks must be stripped for Feishu Card v1')
    assert.ok(cleanedMd.includes('```bash\ndf -h /tmp\n```'), 'Fenced code blocks must remain intact')
    const sampleApprovalCard = buildDiagnosisResultCard({
      ticket: diskTicket,
      client: sbClient,
      report: diskTicket.diagnosis,
      approvalRecord: { id: 'apr-sample', command: 'echo "unique-approval-cmd"', riskTier: 'L2_HIGH_RISK', reason: '测试单次命令展示' },
    })
    assert.equal(JSON.stringify(sampleApprovalCard).split('unique-approval-cmd').length - 1, 1)
    assert.ok(buildTicketCompletionCard({ ticket: diskTicket, finalReplyText: '磁盘正常' }).header.title.content.includes('工单已办结'))
    assert.ok(buildDiagnosisProgressCard({ ticket: diskTicket, sandboxName: 'E2E', step: 1, maxSteps: 10 }).header.title.content.includes('排查'))
    assert.ok(buildStatusOverviewCard(await service.getDashboardOverview({ refreshProbes: false })).elements.some(e => e.tag === 'markdown' && e.content.includes('黄金四大指标')))
    console.log('[PASS] 8/14 Cockpit model selection, CoT isolation & Ticket (pending_review -> accept -> plan_ready -> reply & archive) verified')

    // 9 & 10. Multimodal Feishu Screenshot Ticket + Solution Command Capture (`planOnly`) + Confirmed Sandbox Execution + Orthogonal Guardrail Wakeup!
    agentBehaviorMode = 'vision_and_suspend'
    let visionTicketIntake
    const suspendFeishuTrace = []
    globalThis.fetch = async (input, init = {}) => {
      const url = typeof input === 'string' ? input : input.url
      if (url.startsWith('https://open.feishu.cn/')) {
        const method = (init.method || 'GET').toUpperCase()
        suspendFeishuTrace.push({ url, method })
        if (url.includes('/tenant_access_token/internal')) {
          return new Response(JSON.stringify({ code: 0, tenant_access_token: 't-mock', expire: 7200 }), { status: 200 })
        }
        if (url.includes('/resources/img_v3_err_screenshot') && method === 'GET') {
          return new Response(tinyPngBytes, { status: 200, headers: { 'content-type': 'image/png' } })
        }
        if (url.includes('/reply') && method === 'POST') {
          return new Response(JSON.stringify({ code: 0, data: { message_id: 'om_reply_order_done' } }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/messages') && method === 'POST') {
          return new Response(JSON.stringify({ code: 0, data: { message_id: 'om_card_suspend' } }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/messages/') && method === 'PATCH') {
          return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 })
        }
      }
      return origFetch(input, init)
    }

    let orderExecRes
    try {
      // 9a: Feishu rich-text `post` with screenshot creates `pending_review` ticket & persists screenshot attachment on disk!
      visionTicketIntake = await handleFeishuHttpEvent(service, {
        header: { token: 'feishu-verify-tok', event_type: 'im.message.receive_v1' },
        event: {
          sender: { sender_id: { open_id: 'ou_admin_01' } },
          message: {
            message_id: 'om_post_img_01',
            chat_id: 'oc_ops_group',
            chat_type: 'group',
            message_type: 'post',
            mentions: [{ key: '@_user_1' }],
            content: JSON.stringify({
              title: '订单网关报错截图',
              content: [
                [
                  { tag: 'text', text: '@_user_1 帮忙看下这张订单网关报错截图并平滑重载一下' },
                  { tag: 'img', image_key: 'img_v3_err_screenshot' },
                ],
              ],
            }),
          },
        },
      })
      const orderTicketId = visionTicketIntake.payload.ticketId
      assert.equal(store.getTicket(orderTicketId).status, 'pending_review')

      // 9b: Human accepts ticket -> persisted screenshot is admitted into native DSH ImageBlock, mutating command is captured into `solutionPlan.commands` (NOT executed yet)!
      const orderAccepted = await service.acceptTicket({
        ticketId: orderTicketId,
        reviewer: 'sre-oncall',
      })
      assert.equal(admittedImagesLog.length, 1, 'Persisted Feishu screenshot must be loaded & admitted via ctx.attachments upon ticket acceptance')
      assert.equal(orderAccepted.ticket.status, 'plan_ready')
      assert.equal(orderAccepted.ticket.solutionPlan.commands.length, 1)
      assert.equal(orderAccepted.ticket.solutionPlan.commands[0].command, 'echo "reloaded-order-api-safely"')
      assert.equal(store.targets.resolveOpsTarget('查一下订单网关').targets[0]?.name, 'order-api')

      // 9c: Human clicks Confirm Execute -> runs command in isolated sandbox with V2 HMAC grant, replies requester completion card (`/im/v1/messages/om_post_img_01/reply`), and archives ticket!
      orderExecRes = await service.confirmExecuteTicket({
        ticketId: orderTicketId,
        customReplyText: '已核实订单网关报错截图并完成平滑重载，服务已恢复正常。',
        operator: 'sre-oncall',
      })
    } finally {
      globalThis.fetch = origFetch
      store.updateSettings({ feishu: { appId: '', appSecret: '' } }, 'human')
    }

    const suspendTicketId = visionTicketIntake.payload.ticketId
    let suspendTicket = store.getTicket(suspendTicketId)
    const visionCall = llmCalls.find(c => c.sessionId === `ops-cockpit:${suspendTicketId}`)
    assert.ok(visionCall.messages[0].content.some(b => b.type === 'image' && b.attachment?.id === 'att-img-0'), 'LLM must receive native DSH ImageBlock')
    assert.equal(orderExecRes.ok, true)
    assert.equal(orderExecRes.executionSummary.executedResults[0].stdout.trim(), 'reloaded-order-api-safely')
    assert.equal(suspendTicket.status, 'archived')
    assert.ok(
      suspendFeishuTrace.some(r => r.method === 'POST' && r.url.includes('/im/v1/messages/om_post_img_01/reply')),
      'Confirming solution execution must automatically send completion card replying to requester message',
    )

    // 10: Also verify direct Cockpit trigger orthogonal guardrail suspend & post-approval Agent wakeup (`suspended_agent_runs`)!
    const directTrigger = await service.submitExternalTrigger({
      source: 'cockpit-ui',
      isExplicitMention: true,
      title: '直接下发受控重载检查',
      observedPayload: { observed_text: '执行受控重载检查' },
    })
    assert.equal(store.getTicket(directTrigger.ticketId).status, 'awaiting_approval')
    const wakeRes = await service.decideApproval({
      approvalId: store.getTicket(directTrigger.ticketId).diagnosis.approvalId,
      decision: 'approve',
      reviewer: 'sre-lead',
    })
    assert.equal(wakeRes.ok, true)
    assert.equal(store.getTicket(directTrigger.ticketId).status, 'resolved')
    assert.ok(store.getTicket(directTrigger.ticketId).diagnosis.rootCause.includes('订单网关状态已恢复正常'))
    console.log('[PASS] 9/14 Native multimodal Feishu screenshot persistence -> ImageBlock vision & solution command capture verified')
    console.log('[PASS] 10/14 Confirmed solution sandbox execution, automatic Feishu requester reply & orthogonal guardrail wakeup verified')

    // 11. Independent Working Directory DSH Conversation Bridge (`OpsDshSessionBridge`)
    const createdWorkspaces = []
    const createdDshSessions = []
    const selectedSessionModels = []
    const promptedSessions = []

    service.attachDshControllers({
      getWorkspaceController: () => ({
        async create({ path }) {
          createdWorkspaces.push(path)
          return { workspace: { workspaceId: 'ws-isolated-ops-01', path }, created: true }
        },
        async rename() { return {} },
      }),
      getSessionController: () => ({
        async create({ workspaceId, cwd }) {
          const sid = `session-ops-${createdDshSessions.length + 1}`
          createdDshSessions.push({ sessionId: sid, workspaceId, cwd })
          return { sessionId: sid }
        },
        async rename() { return {} },
        async selectModel(req) {
          selectedSessionModels.push(req)
          return { selected: req }
        },
        async prompt(req) {
          promptedSessions.push(req)
          return { accepted: true }
        },
      }),
    })

    // (a) Open DSH session for an incident ticket -> creates isolated ops workspace dir + incident brief + selects Cockpit's custom model!
    const bridged = await service.dshBridge.ensureSessionForTicket(suspendTicketId, { seedPrompt: true })
    assert.equal(bridged.sessionId, 'session-ops-1')
    assert.equal(bridged.workspacePath, isolatedOpsWorkspace)
    assert.ok(existsSync(join(isolatedOpsWorkspace, 'OPS_WORKSPACE.md')))
    assert.ok(existsSync(join(isolatedOpsWorkspace, 'incidents', `${suspendTicketId}.md`)))
    assert.equal(selectedSessionModels[0].model, 'sre-vl-max', 'DSH Ops session must inherit Cockpit custom model selection')
    assert.equal(promptedSessions.length, 1)
    assert.equal(store.getTicket(suspendTicketId).dshSessionId, 'session-ops-1')

    // (b) Promote any raw silent Feishu chat message from the Live Stream into an interactive DSH Ops session!
    const silentChatRecord = store.listFeishuMessages({ chatId: 'oc_ops_group' }).find(m => m.agentAction === 'silent')
    assert.ok(silentChatRecord)
    const promotedFromStream = await service.dshBridge.createSessionFromFeishuMessage(silentChatRecord.id, service)
    assert.equal(promotedFromStream.sessionId, 'session-ops-2')
    assert.equal(store.getFeishuMessage(silentChatRecord.id).dshSessionId, 'session-ops-2')
    console.log('[PASS] 11/14 Independent working directory DSH Conversation Bridge & Live Stream -> DSH Session promotion verified')

    // 12. Lockout Guard (Four-Eyes + Sandbox Local Dead-Man's Switch) & Tamper-Evident SHA-256 Hash-Chain Audit + Zero-Plaintext Postmortem
    const deadmanFlag = join(tempDir, 'deadman-flag.txt')
    const dmGrant = createApprovalGrantToken(TEST_SECRET, {
      approvalId: 'apr-dm-01',
      command: `sh -c 'echo live > "${deadmanFlag}"'`,
      sandboxId: 'sandbox-e2e-01',
      version: 'V2',
    })
    const dmApply = await sbClient.executeGuardedApply({
      guardId: 'guard-e2e-1',
      command: `sh -c 'echo live > "${deadmanFlag}"'`,
      rollbackCommand: `rm -f "${deadmanFlag}"`,
      rollbackDeadlineMs: 900,
      approvalGrant: dmGrant,
    })
    assert.equal(dmApply.ok, true)
    assert.equal(existsSync(deadmanFlag), true)
    await new Promise(r => setTimeout(r, 1250))
    assert.equal((await sbClient.getGuardedStatus('guard-e2e-1')).status, 'auto_rolled_back_on_deadman_timeout')
    assert.equal(existsSync(deadmanFlag), false, 'Dead-Man Switch must auto-rollback on control-plane disconnect')

    // Secret redaction, SQLite immutability trigger, daily JSONL archive cross-check & postmortem export
    store.auditLedger.append({
      actor: { type: 'system', id: 'probe', name: 'Probe' },
      action: 'security.redaction_check',
      ticketId: suspendTicketId,
      params: { awsKey: 'AKIAIOSFODNN7EXAMPLE', inline: `password=PlainSecretPass123! SANDBOX_SHARED_SECRET=${TEST_SECRET}` },
      result: { ok: true },
    })
    assert.equal(store.auditLedger.verifyChainIntegrity().valid, true)
    assert.throws(() => store.db.exec("UPDATE ops_audit_events SET action = 'x' WHERE seq = 1"), /append-only/i)
    assert.throws(() => store.db.exec('DELETE FROM ops_audit_events WHERE seq = 1'), /append-only/i)

    const today = new Date().toISOString().slice(0, 10)
    const arch = store.auditLedger.archiveDailyEvents(today)
    assert.equal(store.auditLedger.crossVerifyArchive(today).valid, true)
    writeFileSync(arch.jsonlPath, `${readFileSync(arch.jsonlPath, 'utf8')} `, 'utf8')
    assert.equal(store.auditLedger.crossVerifyArchive(today).valid, false)
    store.auditLedger.archiveDailyEvents(today)

    const pm = service.exportPostmortem(suspendTicketId)
    assert.equal(pm.secretScan.clean, true)
    assert.equal(scanForPlaintextSecrets(pm.markdown, [TEST_SECRET]).clean, true)
    console.log('[PASS] 12/14 Lockout Dead-Man Switch, SHA-256 hash-chain audit, archive cross-check & zero-plaintext postmortem verified')

    // 13. Left DSH-Style Multi-Turn Chat Dialog Workbench (`chatInWorkbench` plan refinement -> archive) & Built-in L0 `probe_http_url`
    agentBehaviorMode = 'probe_url_and_chat'
    const chatTurn1 = await service.chatInWorkbench({
      text: `查证下 http://127.0.0.1:${TEST_PORT}/healthz 是否可用`,
      sandboxId: 'sandbox-e2e-01',
    })
    assert.ok(chatTurn1.ticketId)
    assert.equal(chatTurn1.ticket.status, 'plan_ready')
    assert.ok(chatTurn1.ticket.diagnosis.rootCause.includes('200 OK'))
    assert.ok(chatTurn1.ticket.diagnosis.executedSteps.some(s => s.command.startsWith('HTTP 探活')), 'Built-in probe_http_url must complete in 1 step with 0 node -e approvals')

    const chatTurn2 = await service.chatInWorkbench({
      ticketId: chatTurn1.ticketId,
      text: '刚才的状态码具体是多少？',
      sandboxId: 'sandbox-e2e-01',
    })
    assert.equal(chatTurn2.ticket.chatTurns.length, 4, 'Multi-turn workbench dialog must store [user, assistant, user, assistant]')
    assert.ok(chatTurn2.ticket.chatTurns[3].text.includes('200'))
    const chatArchived = await service.confirmExecuteTicket({ ticketId: chatTurn1.ticketId, operator: 'sre-oncall' })
    assert.equal(chatArchived.ticket.status, 'archived')
    console.log('[PASS] 13/14 Left DSH-style multi-turn Interactive Solution Workbench & built-in L0 probe_http_url verified')

    // 14. Feishu QR-Code One-Click Bot Binding (`startQrBinding` + SVG QR) + WS Long Connection + Checkbox Monitored Scope Filtering (`p2p` & `group`)!
    let resolveMockQrScan
    let startedMockWs = false
    service.feishuConnector._registerAppFn = async (opts) => {
      await opts.onQRCodeReady({
        url: 'https://accounts.feishu.cn/oauth/v1/app/registration?device_code=mock_dev_01&from=sdk',
        expireIn: 600,
      })
      opts.onStatusChange?.({ status: 'polling' })
      return new Promise((resolve) => {
        resolveMockQrScan = resolve
      })
    }
    service.feishuConnector._wsClientFactory = (cfg) => ({
      async start() {
        startedMockWs = true
        cfg.onReady?.()
      },
      close() {
        startedMockWs = false
      },
      getConnectionStatus() {
        return { state: startedMockWs ? 'connected' : 'idle', reconnectAttempts: 0 }
      },
    })

    const interactiveFeishuTrace = []
    globalThis.fetch = async (input, init = {}) => {
      const url = typeof input === 'string' ? input : input.url
      if (url.startsWith('https://open.feishu.cn/')) {
        const method = (init.method || 'GET').toUpperCase()
        interactiveFeishuTrace.push({ url, method, body: init.body ? String(init.body) : '' })
        if (url.includes('/tenant_access_token/internal')) {
          return new Response(JSON.stringify({ code: 0, tenant_access_token: 't-qr-mock', expire: 7200 }), { status: 200 })
        }
        if (url.includes('/open-apis/bot/v3/info')) {
          return new Response(JSON.stringify({ code: 0, bot: { app_name: '运维工单智能体Pro', open_id: 'ou_bot_01' } }), { status: 200 })
        }
        if (url.includes('/open-apis/contact/v3/scopes')) {
          return new Response(JSON.stringify({
            code: 0,
            data: { department_ids: ['0', 'od_sre_team'], user_ids: [] },
          }), { status: 200 })
        }
        if (url.includes('/open-apis/contact/v3/departments/')) {
          return new Response(JSON.stringify({ code: 0, data: { items: [] } }), { status: 200 })
        }
        if (url.includes('/open-apis/contact/v3/users/find_by_department')) {
          if (url.includes('department_id=od_sre_team')) {
            return new Response(JSON.stringify({
              code: 0,
              data: {
                has_more: false,
                items: [
                  { open_id: 'ou_dir_architect', name: '赵架构', job_title: '平台架构师' },
                ],
              },
            }), { status: 200 })
          }
          return new Response(JSON.stringify({ code: 0, data: { has_more: false, items: [] } }), { status: 200 })
        }
        if (url.includes('/open-apis/contact/v3/users/ou_qr_owner_01')) {
          return new Response(JSON.stringify({ code: 0, data: { user: { name: '张运维' } } }), { status: 200 })
        }
        if (url.includes('/open-apis/contact/v3/users/')) {
          return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/chats/oc_group_checked/members')) {
          return new Response(JSON.stringify({
            code: 0,
            data: {
              has_more: false,
              items: [
                { member_id: 'ou_colleague_li', name: '李研发' },
                { member_id: 'ou_colleague_wang', name: '王测试' },
              ],
            },
          }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/chats/') && url.includes('/members')) {
          return new Response(JSON.stringify({ code: 0, data: { has_more: false, items: [] } }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/chats')) {
          return new Response(JSON.stringify({
            code: 0,
            data: {
              has_more: false,
              items: [
                { chat_id: 'oc_group_checked', name: '核心生产运维群' },
                { chat_id: 'oc_group_unchecked', name: '茶水间闲聊群' },
              ],
            },
          }), { status: 200 })
        }
        if (url.includes('/reply') && method === 'POST') {
          return new Response(JSON.stringify({ code: 0, data: { message_id: `om_confirm_card_${interactiveFeishuTrace.length}` } }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/messages/') && method === 'PATCH') {
          return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 })
        }
      }
      return origFetch(input, init)
    }

    try {
      const qrStart = await service.feishuConnector.startQrBinding({ botName: '运维工单智能体Pro' })
      assert.equal(qrStart.qrSession.status, 'qr_ready')
      assert.ok(qrStart.qrSession.qrSvgDataUrl.startsWith('data:image/svg+xml;utf8,'), 'Must render crisp inline SVG QR code data URI')

      // Simulate mobile Feishu scan completing authorization & wait for `qrSession.status === 'bound'`
      resolveMockQrScan({
        client_id: 'cli_qr_bound_2026',
        client_secret: 'sec_qr_bound_secret_2026',
        user_info: { open_id: 'ou_qr_owner_01', tenant_brand: 'feishu' },
      })
      for (let attempt = 0; attempt < 40; attempt++) {
        if (service.feishuConnector.getQrBindingStatus().qrSession?.status === 'bound') break
        await new Promise(r => setTimeout(r, 40))
      }

      const afterScan = service.feishuConnector.getQrBindingStatus()
      assert.equal(afterScan.qrSession.status, 'bound')
      assert.equal(afterScan.bound, true)
      assert.equal(afterScan.appId, 'cli_qr_bound_2026')
      assert.equal(afterScan.botName, '运维工单智能体Pro')
      assert.equal(afterScan.wsState, 'connected', 'QR binding must automatically start outbound Feishu WSClient')

      // Verify ALL private-chat (`p2p`) users under this account (Owner + Joined Group Members + Tenant Contact Directory) are listed for checkbox selection!
      const targets = store.listFeishuChatTargets()
      const p2pTargets = targets.filter(t => t.chatType === 'p2p')
      assert.ok(p2pTargets.some(t => t.userOpenId === 'ou_qr_owner_01' && t.monitored === true), 'Scanning owner P2P DM must be listed and checked')
      assert.ok(p2pTargets.some(t => t.userOpenId === 'ou_colleague_li' && t.name === '李研发'), 'Group member 李研发 must be auto-enumerated as a selectable P2P user')
      assert.ok(p2pTargets.some(t => t.userOpenId === 'ou_colleague_wang' && t.name === '王测试'), 'Group member 王测试 must be auto-enumerated as a selectable P2P user')
      assert.ok(p2pTargets.some(t => t.userOpenId === 'ou_dir_architect' && t.name === '赵架构' && t.subtitle.includes('平台架构师')), 'Contact directory user 赵架构 must be auto-enumerated as a selectable P2P user')
      assert.ok(targets.some(t => t.chatId === 'oc_group_checked' && t.monitored === false), 'Synced groups start unchecked until operator checks them')
      assert.ok(targets.some(t => t.chatId === 'oc_group_unchecked' && t.monitored === false))

      // Operator checks `[✓]` `李研发` (`p2p_user:ou_colleague_li`) and `核心生产运维群` (`chat:oc_group_checked`), leaving `王测试` & `茶水间闲聊群` unchecked!
      store.setFeishuChatMonitored('p2p_user:ou_colleague_li', true)
      store.setFeishuChatMonitored('chat:oc_group_checked', true)

      const countBeforeScopeTest = store.listTickets(100).length
      // (a) Demand sent in UNCHECKED group -> MUST BE IGNORED (0 tickets created)!
      const uncheckedEvt = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'im.message.receive_v1' },
        event: {
          sender: { sender_id: { open_id: 'ou_colleague_wang' } },
          message: {
            message_id: 'om_unmon_01',
            chat_id: 'oc_group_unchecked',
            chat_type: 'group',
            mentions: [{ key: '@_user_1' }],
            content: JSON.stringify({ text: '帮忙检查下服务器磁盘空间' }),
          },
        },
      }, { transport: 'ws' })
      assert.equal(uncheckedEvt.payload.ignored, 'chat_not_monitored')
      // Also DM from UNCHECKED private-chat user `王测试` -> MUST BE IGNORED!
      const uncheckedP2pEvt = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'im.message.receive_v1' },
        event: {
          sender: { sender_id: { open_id: 'ou_colleague_wang' } },
          message: {
            message_id: 'om_unmon_p2p_01',
            chat_id: 'oc_p2p_wang',
            chat_type: 'p2p',
            mentions: [],
            content: JSON.stringify({ text: '帮忙看下我的测试容器内存' }),
          },
        },
      }, { transport: 'ws' })
      assert.equal(uncheckedP2pEvt.payload.ignored, 'chat_not_monitored')
      assert.equal(store.listTickets(100).length, countBeforeScopeTest, 'Unchecked group & unchecked P2P user must never generate tickets')

      // (b) Demand sent in CHECKED P2P private chat (`李研发`, `ou_colleague_li`) -> MUST generate `pending_review` ticket card!
      const checkedLiP2pEvt = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'im.message.receive_v1' },
        event: {
          sender: { sender_id: { open_id: 'ou_colleague_li' } },
          message: {
            message_id: 'om_li_p2p_req_01',
            chat_id: 'oc_p2p_li_dm',
            chat_type: 'p2p',
            mentions: [],
            content: JSON.stringify({ text: '请帮我核查并清理一下 /tmp 目录下的临时缓存' }),
          },
        },
      }, { transport: 'ws' })
      assert.equal(checkedLiP2pEvt.payload.ticketCreated, true)
      const liTicketId = checkedLiP2pEvt.payload.ticketId
      assert.equal(store.getTicket(liTicketId).status, 'pending_review')
      console.log('[PASS] 14/15 Feishu QR-code binding, full P2P user enumeration (Group Members + Org Directory) & checkbox scope verified')

      // 15. Interactive Ticket Execution with Requester Confirmations (`sendRequesterConfirmation` -> Card Button Click & Text Reply -> Intermediate Step -> Final Archive)!
      agentBehaviorMode = 'inspect_disk'
      const acceptedLi = await service.acceptTicket({ ticketId: liTicketId, reviewer: 'sre-oncall' })
      assert.equal(acceptedLi.ticket.status, 'plan_ready')

      // Step 15a: SRE sends interactive confirmation items (`question` + 3 clickable `options`) to requester `李研发` in Feishu!
      const sentConfirm1 = await service.sendRequesterConfirmation({
        ticketId: liTicketId,
        question: '已在沙箱核查 `/tmp` 目录，检测到两类临时缓存文件，请确认您希望清理的范围：',
        options: ['仅清理7天前缓存', '全部清理', '暂不执行'],
        operator: '张运维',
      })
      assert.equal(sentConfirm1.ok, true)
      assert.equal(sentConfirm1.ticket.status, 'awaiting_requester')
      assert.ok(
        interactiveFeishuTrace.some(r => r.method === 'POST' && r.url.includes('/im/v1/messages/om_li_p2p_req_01/reply') && r.body.includes('requester_confirm')),
        'Must send interactive confirmation card with requester_confirm buttons replying to requester message',
      )

      // Step 15b: Bystander protection — random bystander `ou_colleague_wang` cannot confirm `李研发`'s ticket!
      const bystanderClick = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'card.action.trigger' },
        event: {
          operator: { open_id: 'ou_colleague_wang' },
          action: {
            value: {
              opsAction: 'requester_confirm',
              ticketId: liTicketId,
              confirmId: sentConfirm1.confirmId,
              choiceLabel: '全部清理',
            },
          },
        },
      }, { transport: 'ws' })
      assert.equal(bystanderClick.payload.toast.type, 'warning')
      assert.equal(store.getTicket(liTicketId).status, 'awaiting_requester', 'Bystander click must not alter awaiting_requester ticket')

      // Step 15c: Requester `李研发` clicks "仅清理7天前缓存" button on the Feishu card!
      const ticketsCountBeforeReply = store.listTickets(100).length
      const requesterClick = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'card.action.trigger' },
        event: {
          operator: { open_id: 'ou_colleague_li' },
          action: {
            value: {
              opsAction: 'requester_confirm',
              ticketId: liTicketId,
              confirmId: sentConfirm1.confirmId,
              choiceLabel: '仅清理7天前缓存',
            },
          },
        },
      }, { transport: 'ws' })
      assert.equal(requesterClick.payload.toast.type, 'success')
      assert.ok(requesterClick.payload.card, 'Callback response must return settled card removing buttons')
      assert.equal(store.listTickets(100).length, ticketsCountBeforeReply, 'Requester confirmation must never create a duplicate ticket')

      const afterButtonConfirm = store.getTicket(liTicketId)
      assert.equal(afterButtonConfirm.status, 'plan_ready', 'Ticket must resume to plan_ready after requester button confirmation')
      assert.equal(afterButtonConfirm.pendingConfirmation.status, 'answered')
      assert.ok(afterButtonConfirm.pendingConfirmation.answerSummary.includes('仅清理7天前缓存'))

      // Step 15d: SRE runs an intermediate step (`keepInteractive: true`) and sends a stage-2 confirmation, which requester answers by plain Feishu text!
      const midStep = await service.confirmExecuteTicket({
        ticketId: liTicketId,
        customCommands: [{ command: 'df -h /tmp', reason: '清理前复核 /tmp 挂载点水位' }],
        keepInteractive: true,
        operator: '张运维',
      })
      assert.equal(midStep.keepInteractive, true)
      assert.equal(midStep.ticket.status, 'plan_ready', 'keepInteractive execution must keep ticket open for ongoing interaction')

      await service.sendRequesterConfirmation({
        ticketId: liTicketId,
        question: '已完成前置检查，释放后预计可用空间充足，是否确认完结？',
        options: ['确认完结', '补充说明'],
        operator: '张运维',
      })
      assert.equal(store.getTicket(liTicketId).status, 'awaiting_requester')

      const textConfirmEvt = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'im.message.receive_v1' },
        event: {
          sender: { sender_id: { open_id: 'ou_colleague_li' } },
          message: {
            message_id: 'om_li_text_confirm_02',
            chat_id: 'oc_p2p_li_dm',
            chat_type: 'p2p',
            mentions: [],
            content: JSON.stringify({ text: '确认没问题，请直接执行完结吧，谢谢！' }),
          },
        },
      }, { transport: 'ws' })
      assert.equal(textConfirmEvt.payload.requesterConfirmationHandled, true)
      assert.equal(textConfirmEvt.payload.ticketId, liTicketId)
      assert.equal(store.listTickets(100).length, ticketsCountBeforeReply, 'Text reply during awaiting_requester must route into existing ticket, 0 duplicate tickets')
      assert.equal(store.getTicket(liTicketId).status, 'plan_ready')

      // Step 15e: Final confirmation execution -> replies completion card to `李研发` & archives ticket!
      const finalClose = await service.confirmExecuteTicket({
        ticketId: liTicketId,
        customReplyText: '已按您确认的范围完成 `/tmp` 7 天前缓存核查清理，空间正常。',
        keepInteractive: false,
        operator: '张运维',
      })
      assert.equal(finalClose.ok, true)
      assert.equal(finalClose.ticket.status, 'archived')
    } finally {
      globalThis.fetch = origFetch
      service.feishuConnector.stop()
    }
    console.log('[PASS] 15/20 Interactive ticket execution with Feishu requester confirmation cards (button + text reply + mid-step) & archive verified')

    // 16. V2 Virtual Ops Engineer Persona & Conversational Guided Project Onboarding (`runGuidedOnboardingChat`)
    const overviewBeforeOnboarding = await service.getDashboardOverview({ refreshProbes: false })
    assert.equal(overviewBeforeOnboarding.engineer.needsOnboarding, true, 'Before any project exists, needsOnboarding must be true to trigger Guided Onboarding')
    assert.equal(overviewBeforeOnboarding.engineer.profile.name, '灵枢')

    // Spin up a local mock business HTTP server to test real domain auto-discovery & continuous patrol watchdogs!
    const { createServer: createHttpServer } = await import('node:http')
    let mockBizHealthy = true
    const mockBizServer = createHttpServer((req, res) => {
      if (mockBizHealthy) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end('<html><head><title>星海核心交易网关 Online</title></head><body>OK</body></html>')
      } else {
        res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('502 Bad Gateway - Upstream Timeout')
      }
    })
    await new Promise(resolve => mockBizServer.listen(0, '127.0.0.1', resolve))
    const bizPort = mockBizServer.address().port
    const bizHealthUrl = `http://127.0.0.1:${bizPort}/healthz`

    try {
      const guidedRes = await service.runGuidedOnboardingChat({
        engineerName: '灵枢Pro',
        userText: `帮我接管项目：星海核心交易系统，这是生产环境，负责人是陈广正，主入口地址 ${bizHealthUrl}，应用日志在 /var/log/xinghai，严禁未经业务确认删除 /data/archive 归档目录。`,
      })
      assert.equal(guidedRes.ok, true)
      assert.equal(guidedRes.createdNew, true)
      const projectId = guidedRes.projectId
      assert.ok(projectId.startsWith('prj-'))

      const afterGuidedOverview = await service.getDashboardOverview({ refreshProbes: false })
      assert.equal(afterGuidedOverview.engineer.profile.name, '灵枢Pro')
      assert.equal(afterGuidedOverview.engineer.needsOnboarding, false)
      const onboardedProj = afterGuidedOverview.projects.find(p => p.id === projectId)
      assert.ok(onboardedProj, 'Onboarded project must be listed in overview.projects')
      assert.equal(onboardedProj.env, 'prod')
      assert.equal(onboardedProj.owner, '陈广正')
      assert.ok(onboardedProj.redlines.some(r => r.ruleText.includes('/data/archive')), 'Redline must be extracted from guided onboarding chat')
      assert.ok(onboardedProj.assets.some(a => a.value.includes('/var/log/xinghai')), 'Log path asset must be extracted from guided onboarding chat')
      assert.ok(existsSync(join(onboardedProj.workspaceDir, 'OPS.md')), 'Living OPS.md dossier must be written to isolated project workspace directory')
      console.log('[PASS] 16/20 Virtual Ops Engineer persona customization & conversational Guided Project Onboarding verified')

      // 17. V2 1-Click Read-Only Sandbox Auto-Discovery (`scanProjectEnvironment`) & Local Directory Docs Digest (`importProjectDocs`)
      const scanOut = await service.scanProjectEnvironment({
        projectId,
        extraDomains: [bizHealthUrl],
      })
      assert.equal(scanOut.ok, true)
      assert.ok(scanOut.discoveredAssetsCount >= 3, 'Read-only sandbox auto-discovery must discover host, runtime stack, and domain assets')
      assert.ok(scanOut.patrolsConfiguredCount >= 3, 'Auto-discovery must configure HTTP + Disk + Memory continuous patrols')
      assert.ok(scanOut.narrative.includes('星海核心交易网关 Online'), 'HTTP probe during auto-discovery must capture page title')

      const sampleDocsDir = join(isolatedOpsWorkspace, 'xinghai-imported-docs')
      const { mkdirSync: mkDir, writeFileSync: wrFile } = await import('node:fs')
      mkDir(sampleDocsDir, { recursive: true })
      wrFile(join(sampleDocsDir, 'ARCHITECTURE.md'), [
        '# 星海交易系统架构手册',
        '- 核心配置目录：/etc/xinghai/prod.yml',
        '- 严禁在交易结算窗口 (23:50-00:10) 执行数据库主从切换',
        '## 日志激增清理 SOP',
        '```bash',
        'df -h',
        'du -sh /var/log',
        '```',
      ].join('\n'), 'utf8')

      const importOut = await service.importProjectDocs({
        projectId,
        localDirPath: sampleDocsDir,
        sourceLabel: 'local_dir_scan',
      })
      assert.equal(importOut.ok, true)
      assert.ok(importOut.importedFiles.includes('ARCHITECTURE.md'))
      assert.ok(importOut.sopsCount >= 1, 'Docs digest must extract project SOPs')
      assert.ok(importOut.redlinesCount >= 1, 'Docs digest must extract project redlines')
      assert.ok(importOut.mastery.score >= 85, `Expected holistic project mastery >= 85%, got ${importOut.mastery.score}%`)
      console.log('[PASS] 17/20 Read-only sandbox auto-discovery & local directory documentation digest (>=85% project mastery) verified')

      // 18. V2 Project-Routed Feishu Ticket Intake + `<project_brain>` Context + Execution-Time Knowledge Induction -> Merged on Close
      store.upsertFeishuChatTarget({
        targetKey: 'chat:oc_xinghai_ops',
        chatId: 'oc_xinghai_ops',
        chatType: 'group',
        name: '星海生产运维群',
        monitored: true,
      })
      service.upsertProjectWithSync({
        id: projectId,
        feishuTargetKeys: ['chat:oc_xinghai_ops'],
      })

      const projFeishuEvt = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'im.message.receive_v1' },
        event: {
          sender: { sender_id: { open_id: 'ou_colleague_li' } },
          message: {
            message_id: 'om_xinghai_502_01',
            chat_id: 'oc_xinghai_ops',
            chat_type: 'group',
            mentions: [{ key: '@_user_1' }],
            content: JSON.stringify({ text: '星海网关偶发 502 超时，请帮忙按 SOP 排查下状态！' }),
          },
        },
      }, { transport: 'ws' })
      assert.equal(projFeishuEvt.payload.ticketCreated, true)
      const v2TicketId = projFeishuEvt.payload.ticketId
      const v2PendingTicket = store.getTicket(v2TicketId)
      assert.equal(v2PendingTicket.projectId, projectId, 'Ticket from bound Feishu group must automatically route to owning Project')
      assert.equal(v2PendingTicket.ticketType, 'incident')
      assert.equal(v2PendingTicket.priority, 'P1')

      agentBehaviorMode = 'v2_project_engineer'
      const llmCallIdxBeforeAccept = llmCalls.length
      const v2Accepted = await service.acceptTicket({
        ticketId: v2TicketId,
        sendAcceptAck: true,
        operatorNote: '顺便记录一下：新网关热加载配置在 /etc/xinghai/hot-reload.yml，严禁手工 kill -9 网关主进程',
        reviewer: '张运维',
      })
      assert.equal(v2Accepted.ticket.status, 'plan_ready')

      // Verify `<project_brain>` + Virtual Engineer Persona `灵枢Pro` + Project Redlines & SOPs were injected into LLM system prompt!
      const v2SystemPrompt = llmCalls[llmCallIdxBeforeAccept]?.system || ''
      assert.ok(v2SystemPrompt.includes('灵枢Pro'), 'LLM system prompt must embody customized Virtual Ops Engineer persona')
      assert.ok(v2SystemPrompt.includes('<project_brain'), 'LLM system prompt must inject <project_brain>')
      assert.ok(v2SystemPrompt.includes('/data/archive'), 'LLM system prompt must carry project redlines')
      assert.ok(v2SystemPrompt.includes('星海网关 502 应急排查 SOP'), 'LLM system prompt must carry matched project SOPs')

      // Verify execution-time knowledge inductions (from both AI `stage_project_induction` tool AND operator note auto-induction)!
      const stagedInds = v2Accepted.ticket.inductions.filter(i => i.status === 'pending')
      assert.ok(stagedInds.some(i => i.title.includes('18080')), 'AI tool stage_project_induction must stage new endpoint discovery')
      assert.ok(stagedInds.some(i => i.kind === 'asset' && i.title.includes('/etc/xinghai/hot-reload.yml')), 'Auto-induction must capture newly mentioned config path')
      assert.ok(stagedInds.some(i => i.kind === 'redline' && i.summary.includes('kill -9')), 'Auto-induction must capture newly taught redline')

      // Confirm execute & close ticket -> verify all pending inductions merge into Project Brain & OPS.md!
      const expBeforeClose = (await service.getDashboardOverview({ refreshProbes: false })).engineer.exp
      const v2Closed = await service.confirmExecuteTicket({
        ticketId: v2TicketId,
        keepInteractive: false,
        operator: '张运维',
      })
      assert.equal(v2Closed.ok, true)
      assert.equal(v2Closed.ticket.status, 'archived')
      assert.ok(v2Closed.inductedKnowledgeCount >= 3, 'Closing ticket must merge checked inductions into Project Brain')

      const updatedBundle = store.getProjectFullBundle(projectId)
      assert.ok(updatedBundle.assets.some(a => a.name === 'order-gateway-readyz' && a.value.includes('18080/readyz')), 'Inducted endpoint must now exist in project_assets')
      assert.ok(updatedBundle.assets.some(a => a.value.includes('/etc/xinghai/hot-reload.yml')), 'Inducted config path must now exist in project_assets')
      assert.ok(updatedBundle.redlines.some(r => r.ruleText.includes('kill -9')), 'Inducted redline must now exist in project_redlines')
      const expAfterClose = (await service.getDashboardOverview({ refreshProbes: false })).engineer.exp
      assert.ok(expAfterClose > expBeforeClose, 'Virtual Ops Engineer EXP must grow after resolving ticket and inducting project knowledge')
      console.log('[PASS] 18/20 Project-routed ticket intake, <project_brain> prompt injection & live knowledge induction merge verified')

      // 19. V2 Bidirectional Feishu Reopen (`requester_reopen`) & Verification (`requester_feedback_ok`) + Alertmanager Fingerprint Deduplication
      const reopenClick = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'card.action.trigger' },
        event: {
          operator: { open_id: 'ou_colleague_li' },
          action: { value: { opsAction: 'requester_reopen', ticketId: v2TicketId } },
        },
      }, { transport: 'ws' })
      assert.equal(reopenClick.payload.toast.type, 'info')
      assert.equal(store.getTicket(v2TicketId).status, 'plan_ready', 'Requester clicking 仍需跟进 must reopen archived ticket back to plan_ready')

      await service.confirmExecuteTicket({ ticketId: v2TicketId, keepInteractive: false, operator: '张运维' })
      const verifyOkClick = await handleFeishuTrustedEvent(service, {
        header: { event_type: 'card.action.trigger' },
        event: {
          operator: { open_id: 'ou_colleague_li' },
          action: { value: { opsAction: 'requester_feedback_ok', ticketId: v2TicketId } },
        },
      }, { transport: 'ws' })
      assert.equal(verifyOkClick.payload.toast.type, 'success')
      assert.equal(store.getTicket(v2TicketId).requesterVerified, true, 'Requester clicking 已解决 must mark requesterVerified=true')

      // Alertmanager webhook deduplication test
      const alert1 = await service.ingestAlertWebhookTicket({
        title: '[Alertmanager] HighGatewayLatency: 星海核心交易系统 P99 > 2s',
        payload: { alerts: [{ fingerprint: 'fp-xinghai-lat-01', labels: { alertname: 'HighGatewayLatency', project: '星海核心交易系统' } }] },
      })
      assert.equal(alert1.created, true)
      assert.equal(alert1.ticket.projectId, projectId)
      const alert2 = await service.ingestAlertWebhookTicket({
        title: '[Alertmanager] HighGatewayLatency: 星海核心交易系统 P99 > 2.4s',
        payload: { alerts: [{ fingerprint: 'fp-xinghai-lat-01', labels: { alertname: 'HighGatewayLatency', project: '星海核心交易系统' } }] },
      })
      assert.equal(alert2.created, false)
      assert.equal(alert2.deduplicated, true)
      assert.equal(alert2.dedupCount, 2, 'Repeated alert fingerprint must increment dedupCount to 2')
      assert.equal(alert2.ticketId, alert1.ticketId, 'Repeated alert with identical fingerprint must deduplicate onto active ticket')
      console.log('[PASS] 19/21 Feishu completion card 1-click Reopen & Resolved verification + Alertmanager fingerprint deduplication verified')

      // 20. V2 Continuous Project Patrol Watchdog Loop (`runSilentPatrol`) & DSH `ops_project_manage` Tool
      // Keep only our controlled HTTP patrol enabled on this project so host CPU/disk thresholds don't introduce noise
      for (const pt of store.listProjectPatrols({ projectId })) {
        if (pt.kind !== 'http_url') {
          store.upsertProjectPatrol({ ...pt, enabled: false })
        }
      }
      const healthyPatrolRun = await service.runSilentPatrol({ projectId })
      assert.equal(healthyPatrolRun.healthy, true, 'Continuous HTTP patrol must report healthy when endpoint returns 200 OK')

      // Simulate business endpoint outage (`502 Bad Gateway`) -> Continuous Patrol automatically opens deduplicated project Ops Ticket!
      mockBizHealthy = false
      const outagePatrolRun1 = await service.runSilentPatrol({ projectId })
      assert.equal(outagePatrolRun1.healthy, false)
      assert.equal(outagePatrolRun1.openedTickets.length, 1)
      const patrolTicket = outagePatrolRun1.openedTickets[0]
      assert.equal(patrolTicket.projectId, projectId)
      assert.equal(patrolTicket.ticketType, 'patrol')
      assert.equal(patrolTicket.priority, 'P1')

      // Second patrol run while outage continues -> MUST deduplicate onto `patrolTicket.id` (0 new tickets!)
      const outagePatrolRun2 = await service.runSilentPatrol({ projectId })
      assert.equal(outagePatrolRun2.healthy, false)
      assert.equal(outagePatrolRun2.openedTickets.length, 0, 'Consecutive patrol breach must enrich existing open patrol ticket without spamming duplicates')
      assert.equal(outagePatrolRun2.breaches[0].ticketId, patrolTicket.id)
      assert.equal(store.getTicket(patrolTicket.id).dedupCount, 2, 'Consecutive patrol breach must increment dedupCount')

      // Verify DSH `ops_project_manage` tool
      const v2Tools = await buildOpsTools(service)
      const projTool = v2Tools.find(t => t.name === 'ops_project_manage')
      assert.ok(projTool, 'ops_project_manage tool must be registered for DSH agents')
      const toolReadOut = JSON.parse(await projTool.execute({ mode: 'read', projectId }))
      assert.equal(toolReadOut.ok, true)
      assert.equal(toolReadOut.project.name, '星海核心交易系统')

      // Final SHA-256 Audit Chain Integrity Verification across all suites
      const finalChain = store.auditLedger.verifyChainIntegrity()
      assert.equal(finalChain.valid, true, 'SHA-256 tamper-evident audit hash chain must remain 100% valid')
      console.log('[PASS] 20/21 Continuous Project Patrol Watchdog auto-ticketing, deduplication, ops_project_manage tool & SHA-256 audit chain verified')

      // 21. Real Frontend `client.js` Runtime VDOM Mount Verification across All 5 Views (Onboarding Studio, 3-Col Workbench, Project Brain & Feishu Cards, Patrols, Settings)
      const { runInNewContext } = await import('node:vm')
      const clientCode = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')
      let loadedModule = null
      let stateOverrides = {}
      const fakeReact = {
        Fragment: 'Fragment',
        createElement(type, props, ...children) {
          const flat = children.flat(3).filter(c => c !== null && c !== undefined && c !== false)
          if (typeof type === 'function') {
            return type({ ...(props || {}), children: flat })
          }
          return { type, props: props || {}, children: flat }
        },
        useState(init) {
          const key = stateOverrides._idx++
          const val = Object.prototype.hasOwnProperty.call(stateOverrides, key) ? stateOverrides[key] : init
          return [val, () => {}]
        },
        useEffect() {},
        useCallback(fn) { return fn },
        useRef(v) { return { current: v } },
      }
      runInNewContext(clientCode, {
        window: {
          __ModuleLoader__: {
            load(spec) { loadedModule = spec },
          },
        },
        setInterval: () => 1,
        clearInterval: () => {},
        setTimeout: () => 1,
        clearTimeout: () => {},
      })
      assert.ok(loadedModule && typeof loadedModule.factory === 'function')
      const pluginClient = loadedModule.factory((id) => {
        if (id === 'react') return fakeReact
        throw new Error(`Unexpected require: ${id}`)
      })
      let registeredMainComponent = null
      pluginClient.apply({
        effect: () => {},
        locale: {
          register: () => {},
          bind: () => (k) => k,
        },
        slots: {
          inject: (_slot, fn) => fn(),
          register: (meta, comp) => {
            if (meta.name === 'main') registeredMainComponent = comp
          },
        },
        layout: { selectPanel: () => {} },
        connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
      })
      assert.equal(typeof registeredMainComponent, 'function')

      const liveOverview = await service.getDashboardOverview({ refreshProbes: false })
      const serializeVdomText = (node) => {
        if (!node) return ''
        if (typeof node === 'string' || typeof node === 'number') return String(node)
        if (Array.isArray(node)) return node.map(serializeVdomText).join(' ')
        return (node.children || []).map(serializeVdomText).join(' ')
      }

      // Render View A: 3-Column Workbench (`activeTab = 'workbench'`)
      stateOverrides = { _idx: 0, 0: 'workbench', 1: liveOverview, 2: false }
      const wbText = serializeVdomText(registeredMainComponent())
      assert.ok(wbText.includes('运维工单分诊队列') && wbText.includes('灵枢Pro') && wbText.includes('星海核心交易系统'), 'Workbench VDOM must render queue, virtual engineer persona, and active project')

      // Render View B: Guided Onboarding Studio (`showOnboardingStudio = true`)
      stateOverrides = { _idx: 0, 0: 'workbench', 1: liveOverview, 2: false, 9: true }
      const obText = serializeVdomText(registeredMainComponent())
      assert.ok(obText.includes('驻场虚拟运维工程师') && obText.includes('项目全景记忆实时成型预览'), 'Onboarding Studio VDOM must render greeting and 8-dimension live preview')

      // Render View C: Holistic Project Brain & Bidirectional Feishu Cards (`activeTab = 'projects'`)
      stateOverrides = { _idx: 0, 0: 'projects', 1: liveOverview, 2: false }
      const brainText = serializeVdomText(registeredMainComponent())
      assert.ok(brainText.includes('八维全景大脑') && brainText.includes('飞书端双向交互工单卡片预览'), 'Project Brain VDOM must render 8-dimension grid and Feishu interactive cards')

      // Render View D & E: Patrols & Settings (`'patrols'` & `'settings'`)
      stateOverrides = { _idx: 0, 0: 'patrols', 1: liveOverview, 2: false }
      assert.ok(serializeVdomText(registeredMainComponent()).includes('SHA-256 防篡改审计哈希链'))
      stateOverrides = { _idx: 0, 0: 'settings', 1: liveOverview, 2: false }
      assert.ok(serializeVdomText(registeredMainComponent()).includes('角色设定与成长履历'))
      console.log('[PASS] 21/21 Frontend client.js runtime VDOM mount across all 5 views (Onboarding, 3-Col Workbench, Project Brain & Feishu Cards, Patrols, Persona Settings) verified')
    } finally {
      mockBizServer.close()
    }

    console.log('\nALL 21/21 E2E VERIFICATIONS PASSED SUCCESSFULLY!')
  } finally {
    service.stopBackgroundLoops()
    store.close()
    sandboxProc.kill('SIGTERM')
    await new Promise((resolve) => {
      sandboxProc.once('exit', resolve)
      setTimeout(resolve, 1500)
    })
    rmSync(tempDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error('[E2E FAILED]', err)
  process.exit(1)
})
