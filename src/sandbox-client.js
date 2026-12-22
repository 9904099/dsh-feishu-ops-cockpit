import { createHmac, randomUUID } from 'node:crypto'

export function signControlPlanePayload(secret, timestamp, nonce, rawBody) {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${nonce}.${rawBody}`)
    .digest('hex')
}

export function createApprovalGrantToken(secret, {
  approvalId,
  command,
  sandboxId,
  env = '',
  capabilityId = '',
  targetRef = '',
  displayDigestSha256 = '',
  version = 'V2',
  ttlMs = 15 * 60 * 1000,
}) {
  const expiresAt = Date.now() + ttlMs
  const nonce = randomUUID()
  if (version === 'V1') {
    const signature = createHmac('sha256', secret)
      .update(`APPROVAL_V1|${approvalId}|${sandboxId}|${expiresAt}|${command.trim()}`)
      .digest('hex')
    return { version: 'V1', approvalId, sandboxId, expiresAt, signature }
  }
  const signature = createHmac('sha256', secret)
    .update(`APPROVAL_V2|${approvalId}|${sandboxId}|${env}|${capabilityId}|${targetRef}|${displayDigestSha256}|${nonce}|${expiresAt}|${command.trim()}`)
    .digest('hex')
  return {
    version: 'V2',
    approvalId,
    sandboxId,
    env,
    capabilityId,
    targetRef,
    displayDigestSha256,
    nonce,
    expiresAt,
    signature,
  }
}

export class SandboxNodeClient {
  constructor(nodeConfig) {
    this.id = nodeConfig.id
    this.name = nodeConfig.name
    this.kind = nodeConfig.kind || 'container'
    this.endpointUrl = String(nodeConfig.endpointUrl || '').replace(/\/+$/, '')
    this.sharedSecret = String(nodeConfig.sharedSecret || '')
  }

  async checkHealth(timeoutMs = 4000) {
    const res = await fetch(`${this.endpointUrl}/healthz`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) throw new Error(`Sandbox healthz HTTP ${res.status}`)
    return res.json()
  }

  async signedPost(pathname, payload, timeoutMs = 15000) {
    const rawBody = JSON.stringify(payload ?? {})
    const timestamp = String(Date.now())
    const nonce = randomUUID()
    const signature = signControlPlanePayload(this.sharedSecret, timestamp, nonce, rawBody)

    const res = await fetch(`${this.endpointUrl}${pathname}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ops-timestamp': timestamp,
        'x-ops-nonce': nonce,
        'x-ops-signature': signature,
      },
      body: rawBody,
      signal: AbortSignal.timeout(timeoutMs),
    })

    const data = await res.json().catch(() => ({ ok: false, message: `Non-JSON HTTP ${res.status}` }))
    return { status: res.status, ...data }
  }

  collectProbes(customProbes = []) {
    return this.signedPost('/v1/probes/collect', { customProbes }, 10000)
  }

  classifyCommand(command) {
    return this.signedPost('/v1/command/classify', { command }, 5000)
  }

  executeCommand(command, { approvalGrant = null, verifiedRunbookAuto = false, timeoutMs = 12000 } = {}) {
    return this.signedPost('/v1/command/execute', {
      command,
      approvalGrant,
      verifiedRunbookAuto,
      timeoutMs,
    }, timeoutMs + 3000)
  }

  executeGuardedApply({
    guardId,
    command,
    verifyCommand = '',
    rollbackCommand,
    rollbackDeadlineMs = 15000,
    approvalGrant = null,
    timeoutMs = 12000,
  }) {
    return this.signedPost('/v1/guarded/apply', {
      guardId,
      command,
      verifyCommand,
      rollbackCommand,
      rollbackDeadlineMs,
      approvalGrant,
      timeoutMs,
    }, timeoutMs + 12000)
  }

  confirmGuardedApply(guardId) {
    return this.signedPost('/v1/guarded/confirm', { guardId }, 6000)
  }

  getGuardedStatus(guardId) {
    return this.signedPost('/v1/guarded/status', { guardId }, 6000)
  }

  runAutonomousDiagnosis({ triggerSummary, observedPayload, cockpitSpec, memoryContext, llmConfig }) {
    return this.signedPost('/v1/agent/diagnose', {
      triggerSummary,
      observedPayload,
      cockpitSpec,
      memoryContext,
      llmConfig,
    }, 30000)
  }
}
