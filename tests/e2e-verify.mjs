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
  cleanFeishuMarkdown,
  handleFeishuHttpEvent,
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
  console.log('[PASS] 1/13 DSH 0.3.0-rc.3 bundle manifest, locales, and SVG icon verified')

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
    console.log('[PASS] 2/13 Zero-trust HMAC auth, L0-L3 sandbox firewall & safe read-only network probes verified')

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
    console.log('[PASS] 3/13 SRE Four Golden Signals telemetry, sparkline history & observe/auto Admission Matrix verified')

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
    console.log('[PASS] 4/13 Agent cockpit read/evolve tools & human widget-lock protection verified')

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
    console.log('[PASS] 5/13 Human-Agent continual learning (/teach & rejection lesson recall) verified')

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
    console.log('[PASS] 6/13 One-time expiring V2 HMAC ApprovalGrant & Cockpit version rollback verified')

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
    console.log('[PASS] 7/13 Attention-budget silent healthy patrol verified')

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
          messages: structuredClone(options.messages),
        })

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

    // Actionable unmentioned demand uses Cockpit's custom selected model (`vision-pro/sre-vl-max`) & natural prose!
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
        if (url.includes('/open-apis/im/v1/messages') && method === 'POST') {
          return new Response(JSON.stringify({ code: 0, data: { message_id: 'om_prog_01' } }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/messages/om_prog_01') && method === 'PATCH') {
          return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 })
        }
      }
      return origFetch(input, init)
    }

    let diskDemandRes
    try {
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
    } finally {
      globalThis.fetch = origFetch
    }

    const diskTicket = store.getTicket(diskDemandRes.payload.admission.ticketId)
    assert.equal(diskTicket.status, 'resolved')
    assert.equal(diskTicket.diagnosis.model, 'vision-pro/sre-vl-max', 'Must run using Cockpit custom selected model')
    assert.ok(diskTicket.diagnosis.rootCause.includes('当前磁盘与可用空间完全健康'), 'Natural prose response must be preserved without JSON-only crash')
    assert.ok(!diskTicket.diagnosis.rootCause.includes('internal draft scratchpad'), '<think> tags must never leak into visible rootCause')
    assert.ok(!diskTicket.diagnosis.rootCause.includes('I should:'), 'Trailing English tool-planning scratchpad must never leak into visible rootCause')
    assert.ok(diskTicket.diagnosis.reasoningText.includes('internal draft scratchpad'), 'Extracted reasoning must be stored separately for collapsed toggle')
    assert.equal(diskTicket.tokenUsage.totalTokens, 1380)

    const diagTurns = llmCalls.filter(c => c.sessionId === `ops-cockpit:${diskTicket.id}`)
    assert.equal(diagTurns[1].messages.find(m => m.role === 'assistant')?.source?.replayState?.signature, 'rs-step-1')
    // Single-card invariant: 1 initial POST + in-place PATCHes (progress + final conclusion), and strictly 2 items in feishu_messages!
    assert.equal(feishuApiTrace.filter(r => r.method === 'POST' && r.url.includes('/im/v1/messages')).length, 1, 'Must send only ONE Feishu reply card per demand')
    assert.ok(feishuApiTrace.filter(r => r.method === 'PATCH').length >= 1, 'Final conclusion must PATCH the initial card in-place')
    const diskStreamItems = store.listFeishuMessages({ chatId: 'oc_ops_group' }).filter(m => m.ticketId === diskTicket.id)
    assert.equal(diskStreamItems.length, 2, 'Each Feishu demand must produce strictly 2 stream items: [1. User Demand] + [2. Living Reply Card]')
    assert.equal(diskStreamItems[0].direction, 'inbound')
    assert.equal(diskStreamItems[1].direction, 'outbound')

    // Verify Feishu Card Markdown Cleaner & Single-Occurrence Confirmation Card!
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
    const serializedAprCard = JSON.stringify(sampleApprovalCard)
    assert.equal(serializedAprCard.split('unique-approval-cmd').length - 1, 1, 'Pending confirmation card must display the command strictly ONCE (zero triple duplication!)')

    assert.ok(buildDiagnosisProgressCard({ ticket: diskTicket, sandboxName: 'E2E', step: 1, maxSteps: 10 }).header.title.content.includes('排查'))
    assert.ok(buildStatusOverviewCard(await service.getDashboardOverview({ refreshProbes: false })).elements.some(e => e.tag === 'markdown' && e.content.includes('黄金四大指标')))
    console.log('[PASS] 8/13 Cockpit model selection, CoT isolation, Feishu Markdown cleaner & strict 2-item single-card stream verified')

    // 9 & 10. Multimodal Feishu Screenshot Vision (`ImageBlock`) + Organic Knowledge Distillation + Guardrail Suspend & Post-Approval Single-Card Wakeup!
    agentBehaviorMode = 'vision_and_suspend'
    let visionSuspendRes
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
        if (url.includes('/open-apis/im/v1/messages') && method === 'POST') {
          return new Response(JSON.stringify({ code: 0, data: { message_id: 'om_card_suspend' } }), { status: 200 })
        }
        if (url.includes('/open-apis/im/v1/messages/om_card_suspend') && method === 'PATCH') {
          return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 })
        }
      }
      return origFetch(input, init)
    }

    let approveWakeRes
    try {
      // Send a Feishu rich-text `post` containing BOTH screenshot image_key AND colloquial text!
      visionSuspendRes = await handleFeishuHttpEvent(service, {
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

      assert.equal(admittedImagesLog.length, 1, 'Feishu screenshot must be downloaded and admitted via ctx.attachments')
      const suspendTicketIdInner = visionSuspendRes.payload.admission.ticketId
      const suspendedBeforeApprove = store.getTicket(suspendTicketIdInner)
      assert.equal(suspendedBeforeApprove.status, 'awaiting_approval')

      // Human approves -> wakes up suspended Agent Run AND patches the exact SAME Feishu card (`om_card_suspend`) to final conclusion!
      approveWakeRes = await service.decideApproval({
        approvalId: suspendedBeforeApprove.diagnosis.approvalId,
        decision: 'approve',
        reviewer: 'feishu:ou_admin_01',
        comment: '确认低峰期，批准执行',
      })
    } finally {
      globalThis.fetch = origFetch
      store.updateSettings({ feishu: { appId: '', appSecret: '' } }, 'human')
    }

    const suspendTicketId = visionSuspendRes.payload.admission.ticketId
    let suspendTicket = store.getTicket(suspendTicketId)
    const visionCall = llmCalls.find(c => c.sessionId === `ops-cockpit:${suspendTicketId}`)
    assert.ok(visionCall.messages[0].content.some(b => b.type === 'image' && b.attachment?.id === 'att-img-0'), 'LLM must receive native DSH ImageBlock')
    assert.equal(store.targets.resolveOpsTarget('查一下订单网关').targets[0]?.name, 'order-api')
    assert.equal(approveWakeRes.ok, true)
    assert.equal(approveWakeRes.executionResult.execution.stdout, 'reloaded-order-api-safely')

    // Verify SINGLE Feishu reply card & STRICTLY 2 stream items even across multi-stage Suspend -> Approve -> Final Conclusion!
    assert.equal(
      suspendFeishuTrace.filter(r => r.method === 'POST' && r.url.includes('/im/v1/messages')).length,
      1,
      'Across progress -> approval -> final conclusion, Feishu IM must receive only 1 POST and PATCH in-place thereafter!',
    )
    assert.ok(
      suspendFeishuTrace.filter(r => r.method === 'PATCH' && r.url.includes('/im/v1/messages/om_card_suspend')).length >= 2,
      'Both pending approval state and post-approval final conclusion must PATCH om_card_suspend in-place',
    )
    const suspendStreamItems = store.listFeishuMessages({ chatId: 'oc_ops_group' }).filter(m => m.ticketId === suspendTicketId)
    assert.equal(suspendStreamItems.length, 2, 'Even with intermediate human approval, stream must have strictly 2 items (Demand + Final Card)!')
    assert.equal(suspendStreamItems[1].agentAction, 'replied')

    suspendTicket = store.getTicket(suspendTicketId)
    assert.equal(suspendTicket.status, 'resolved')
    assert.ok(
      suspendTicket.diagnosis.rootCause.includes('订单网关状态已恢复正常'),
      'Suspended Agent Run must wake back up with real tool stdout and produce natural closing verification',
    )
    console.log('[PASS] 9/13 Native multimodal Feishu image -> DSH ImageBlock vision & organic knowledge distillation verified')
    console.log('[PASS] 10/13 Single-card in-place evolution (Demand -> Card -> Approval -> Final Conclusion = 2 stream items) verified')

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
    console.log('[PASS] 11/13 Independent working directory DSH Conversation Bridge & Live Stream -> DSH Session promotion verified')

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
    console.log('[PASS] 12/13 Lockout Dead-Man Switch, SHA-256 hash-chain audit, archive cross-check & zero-plaintext postmortem verified')

    // 13. Left DSH-Style Multi-Turn Chat Dialog Workbench (`chatInWorkbench`) & Built-in L0 `probe_http_url`
    agentBehaviorMode = 'probe_url_and_chat'
    const chatTurn1 = await service.chatInWorkbench({
      text: `查证下 http://127.0.0.1:${TEST_PORT}/healthz 是否可用`,
      sandboxId: 'sandbox-e2e-01',
    })
    assert.ok(chatTurn1.ticketId)
    assert.equal(chatTurn1.ticket.status, 'resolved')
    assert.ok(chatTurn1.ticket.diagnosis.rootCause.includes('200 OK'))
    assert.ok(chatTurn1.ticket.diagnosis.executedSteps.some(s => s.command.startsWith('HTTP 探活')), 'Built-in probe_http_url must complete in 1 step with 0 node -e approvals')

    const chatTurn2 = await service.chatInWorkbench({
      ticketId: chatTurn1.ticketId,
      text: '刚才的状态码具体是多少？',
      sandboxId: 'sandbox-e2e-01',
    })
    assert.equal(chatTurn2.ticket.chatTurns.length, 4, 'Multi-turn workbench dialog must store [user, assistant, user, assistant]')
    assert.ok(chatTurn2.ticket.chatTurns[3].text.includes('200'))
    console.log('[PASS] 13/13 Left DSH-style multi-turn Chat Dialog Workbench & built-in L0 probe_http_url verified')
    console.log('\nALL 13/13 E2E VERIFICATIONS PASSED SUCCESSFULLY!')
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
