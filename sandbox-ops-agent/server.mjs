import http from 'node:http'
import {
  classifyCommandRisk,
  verifyApprovalGrant,
  verifyControlPlaneRequest,
} from './src/security.mjs'
import { collectSandboxSnapshot, detectSandboxRuntime, runSafeShell } from './src/probes.mjs'
import { runAutonomousDiagnosis } from './src/agent-loop.mjs'

const HOST = process.env.SANDBOX_BIND_HOST || '127.0.0.1'
const PORT = Number(process.env.SANDBOX_PORT || 18790)
const SANDBOX_ID = process.env.SANDBOX_ID || 'sandbox-primary'
const DEFAULT_PLACEHOLDER_SECRET = 'dsh-ops-sandbox-default-change-me'
const SHARED_SECRET = process.env.SANDBOX_SHARED_SECRET || ''
if (!SHARED_SECRET || SHARED_SECRET === DEFAULT_PLACEHOLDER_SECRET || SHARED_SECRET === 'replace-with-strong-hmac-secret') {
  console.error('[sandbox-ops-agent] SANDBOX_SHARED_SECRET must be set to a non-placeholder random secret; refusing to start.')
  process.exit(1)
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

function readRawBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

const activeDeadManWatches = new Map()

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

    // Public unauthenticated liveness endpoint (exposes zero sensitive metrics)
    if (req.method === 'GET' && url.pathname === '/healthz') {
      const runtime = await detectSandboxRuntime()
      return sendJson(res, 200, {
        ok: true,
        sandboxId: SANDBOX_ID,
        isolationKind: runtime.isolationKind,
        version: '1.0.0',
      })
    }

    const rawBody = req.method === 'POST' ? await readRawBody(req) : ''
    const auth = verifyControlPlaneRequest(req.headers, rawBody, SHARED_SECRET)
    if (!auth.ok) {
      return sendJson(res, 401, { ok: false, error: auth.code, message: auth.reason })
    }

    const body = rawBody ? JSON.parse(rawBody) : {}

    if (req.method === 'POST' && url.pathname === '/v1/probes/collect') {
      const snapshot = await collectSandboxSnapshot(body.customProbes ?? [])
      return sendJson(res, 200, { ok: true, sandboxId: SANDBOX_ID, snapshot })
    }

    if (req.method === 'POST' && url.pathname === '/v1/command/classify') {
      const classification = classifyCommandRisk(body.command)
      return sendJson(res, 200, { ok: true, sandboxId: SANDBOX_ID, classification })
    }

    if (req.method === 'POST' && url.pathname === '/v1/command/execute') {
      const command = String(body.command ?? '').trim()
      const risk = classifyCommandRisk(command)

      if (risk.tier === 'L3_FORBIDDEN') {
        return sendJson(res, 403, {
          ok: false,
          sandboxId: SANDBOX_ID,
          blockedBySandbox: true,
          risk,
          message: `Blocked by sandbox L3 monotonic guard: ${risk.reason}`,
        })
      }

      if (risk.tier === 'L2_HIGH_RISK' || risk.tier === 'L1_CONTROLLED') {
        const verifiedRunbookAuto = risk.tier === 'L1_CONTROLLED' && body.verifiedRunbookAuto === true
        if (!verifiedRunbookAuto) {
          const grantCheck = verifyApprovalGrant(SHARED_SECRET, body.approvalGrant, command, SANDBOX_ID)
          if (!grantCheck.ok) {
            return sendJson(res, 403, {
              ok: false,
              sandboxId: SANDBOX_ID,
              requiresApproval: true,
              risk,
              message: `Sandbox refused unapproved ${risk.tier} command: ${grantCheck.reason}`,
            })
          }
        }
      }

      const execution = await runSafeShell(command, Number(body.timeoutMs) || 10000)
      return sendJson(res, 200, {
        ok: true,
        sandboxId: SANDBOX_ID,
        risk,
        execution,
      })
    }

    if (req.method === 'POST' && url.pathname === '/v1/guarded/apply') {
      const command = String(body.command ?? '').trim()
      const rollbackCommand = String(body.rollbackCommand ?? '').trim()
      const verifyCommand = String(body.verifyCommand ?? '').trim()
      const rollbackDeadlineMs = Math.max(800, Math.min(300_000, Number(body.rollbackDeadlineMs) || 15_000))
      const risk = classifyCommandRisk(command)

      if (risk.tier === 'L3_FORBIDDEN') {
        return sendJson(res, 403, {
          ok: false,
          sandboxId: SANDBOX_ID,
          blockedBySandbox: true,
          risk,
          message: `Blocked by sandbox L3 monotonic guard: ${risk.reason}`,
        })
      }
      if (!rollbackCommand) {
        return sendJson(res, 400, {
          ok: false,
          sandboxId: SANDBOX_ID,
          message: 'Guarded apply requires a non-empty rollbackCommand for Dead-Man-Switch safety.',
        })
      }
      if (classifyCommandRisk(rollbackCommand).tier === 'L3_FORBIDDEN') {
        return sendJson(res, 403, {
          ok: false,
          sandboxId: SANDBOX_ID,
          blockedBySandbox: true,
          message: 'rollbackCommand triggered L3 forbidden guard.',
        })
      }
      if (risk.tier !== 'L0_READONLY') {
        const grantCheck = verifyApprovalGrant(SHARED_SECRET, body.approvalGrant, command, SANDBOX_ID)
        if (!grantCheck.ok) {
          return sendJson(res, 403, {
            ok: false,
            sandboxId: SANDBOX_ID,
            requiresApproval: true,
            risk,
            message: `Sandbox refused unapproved guarded command: ${grantCheck.reason}`,
          })
        }
      }

      const guardId = String(body.guardId || `guard-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
      const beforeSnapshot = await collectSandboxSnapshot([])
      const applyExecution = await runSafeShell(command, Number(body.timeoutMs) || 10000)

      // Immediate local verification inside sandbox if verifyCommand is provided
      let localVerifyExecution = null
      let localVerifyOk = applyExecution.exitCode === 0
      if (localVerifyOk && verifyCommand) {
        localVerifyExecution = await runSafeShell(verifyCommand, 8000)
        localVerifyOk = localVerifyExecution.exitCode === 0
      }

      if (!localVerifyOk) {
        const rollbackExecution = await runSafeShell(rollbackCommand, 10000)
        const afterRollbackSnapshot = await collectSandboxSnapshot([])
        const record = {
          guardId,
          status: 'auto_rolled_back_on_verify_failure',
          applyExecution,
          localVerifyExecution,
          rollbackExecution,
          beforeSnapshot,
          afterSnapshot: afterRollbackSnapshot,
          updatedAt: new Date().toISOString(),
        }
        activeDeadManWatches.set(guardId, record)
        return sendJson(res, 200, { ok: false, sandboxId: SANDBOX_ID, autoRolledBack: true, ...record })
      }

      // Arm local Dead-Man's Switch timer: if control plane loses connection and fails to confirm in time, auto-rollback!
      const watchState = {
        guardId,
        status: 'awaiting_control_plane_confirm',
        rollbackCommand,
        applyExecution,
        localVerifyExecution,
        rollbackExecution: null,
        beforeSnapshot,
        afterSnapshot: null,
        deadlineAt: new Date(Date.now() + rollbackDeadlineMs).toISOString(),
        timer: null,
      }
      watchState.timer = setTimeout(async () => {
        if (watchState.status !== 'awaiting_control_plane_confirm') return
        watchState.status = 'auto_rolled_back_on_deadman_timeout'
        watchState.rollbackExecution = await runSafeShell(rollbackCommand, 10000)
        watchState.afterSnapshot = await collectSandboxSnapshot([])
        watchState.timer = null
      }, rollbackDeadlineMs)
      watchState.timer.unref?.()
      activeDeadManWatches.set(guardId, watchState)

      const postApplySnapshot = await collectSandboxSnapshot([])
      return sendJson(res, 200, {
        ok: true,
        sandboxId: SANDBOX_ID,
        guardId,
        status: watchState.status,
        deadlineAt: watchState.deadlineAt,
        applyExecution,
        localVerifyExecution,
        beforeSnapshot,
        afterSnapshot: postApplySnapshot,
      })
    }

    if (req.method === 'POST' && url.pathname === '/v1/guarded/confirm') {
      const guardId = String(body.guardId ?? '')
      const watchState = activeDeadManWatches.get(guardId)
      if (!watchState) {
        return sendJson(res, 404, { ok: false, sandboxId: SANDBOX_ID, message: `Unknown guardId ${guardId}` })
      }
      if (watchState.timer) {
        clearTimeout(watchState.timer)
        watchState.timer = null
      }
      if (watchState.status === 'awaiting_control_plane_confirm') {
        watchState.status = 'confirmed_committed'
        watchState.afterSnapshot = await collectSandboxSnapshot([])
      }
      return sendJson(res, 200, {
        ok: watchState.status === 'confirmed_committed',
        sandboxId: SANDBOX_ID,
        guardId,
        status: watchState.status,
        rollbackExecution: watchState.rollbackExecution,
        afterSnapshot: watchState.afterSnapshot,
      })
    }

    if (req.method === 'POST' && url.pathname === '/v1/guarded/status') {
      const guardId = String(body.guardId ?? '')
      const watchState = activeDeadManWatches.get(guardId)
      if (!watchState) {
        return sendJson(res, 404, { ok: false, sandboxId: SANDBOX_ID, message: `Unknown guardId ${guardId}` })
      }
      return sendJson(res, 200, {
        ok: true,
        sandboxId: SANDBOX_ID,
        guardId,
        status: watchState.status,
        rollbackExecution: watchState.rollbackExecution,
        afterSnapshot: watchState.afterSnapshot,
      })
    }

    if (req.method === 'POST' && url.pathname === '/v1/agent/diagnose') {
      const report = await runAutonomousDiagnosis({
        triggerSummary: String(body.triggerSummary ?? 'Routine patrol'),
        observedPayload: body.observedPayload ?? null,
        cockpitSpec: body.cockpitSpec ?? null,
        memoryContext: body.memoryContext ?? null,
        llmConfig: body.llmConfig ?? null,
      })
      return sendJson(res, 200, { ok: true, sandboxId: SANDBOX_ID, report })
    }

    return sendJson(res, 404, { ok: false, error: 'NOT_FOUND', message: `Unknown route ${url.pathname}` })
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: 'INTERNAL_ERROR', message: String(err?.message ?? err) })
  }
})

server.listen(PORT, HOST, async () => {
  const rt = await detectSandboxRuntime()
  console.log(
    `[sandbox-ops-agent] listening on http://${HOST}:${PORT} (id=${SANDBOX_ID}, isolation=${rt.isolationKind}, host=${rt.hostname})`,
  )
})

function shutdown() {
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2000).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
