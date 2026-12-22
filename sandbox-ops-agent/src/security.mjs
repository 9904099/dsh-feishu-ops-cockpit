import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * 4-tier command risk classification and zero-trust HMAC verification
 * enforced directly inside the isolated Container / VM sandbox.
 */

const NONCE_TTL_MS = 5 * 60 * 1000
const seenNonces = new Map()

function pruneNonces(now) {
  for (const [nonce, expiresAt] of seenNonces) {
    if (expiresAt <= now) seenNonces.delete(nonce)
  }
}

export function signPayload(secret, timestamp, nonce, rawBody) {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${nonce}.${rawBody}`)
    .digest('hex')
}

export function verifyControlPlaneRequest(headers, rawBody, sharedSecret) {
  if (!sharedSecret) {
    return { ok: false, code: 'MISSING_SANDBOX_SECRET', reason: 'Sandbox shared secret is not configured.' }
  }
  const tsRaw = headers['x-ops-timestamp']
  const nonce = headers['x-ops-nonce']
  const signature = headers['x-ops-signature']
  if (typeof tsRaw !== 'string' || typeof nonce !== 'string' || typeof signature !== 'string') {
    return { ok: false, code: 'MISSING_AUTH_HEADERS', reason: 'Missing X-Ops-Timestamp, X-Ops-Nonce, or X-Ops-Signature.' }
  }
  const ts = Number(tsRaw)
  const now = Date.now()
  if (!Number.isFinite(ts) || Math.abs(now - ts) > NONCE_TTL_MS) {
    return { ok: false, code: 'TIMESTAMP_EXPIRED', reason: 'Request timestamp outside 300s replay window.' }
  }
  pruneNonces(now)
  if (seenNonces.has(nonce)) {
    return { ok: false, code: 'NONCE_REPLAYED', reason: 'Duplicate request nonce rejected.' }
  }
  const expected = signPayload(sharedSecret, tsRaw, nonce, rawBody)
  const sigBuf = Buffer.from(signature, 'utf8')
  const expBuf = Buffer.from(expected, 'utf8')
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, code: 'INVALID_SIGNATURE', reason: 'HMAC-SHA256 signature verification failed.' }
  }
  seenNonces.set(nonce, now + NONCE_TTL_MS)
  return { ok: true }
}

const consumedGrantTokens = new Map()

function pruneConsumedGrants(now) {
  for (const [key, exp] of consumedGrantTokens) {
    if (exp <= now) consumedGrantTokens.delete(key)
  }
}

/**
 * Cryptographic human approval grant token:
 * Signed by the DSH control plane ONLY when human reviewer(s) approve in DSH UI or Feishu.
 * Supports both V1 and scoped V2 (which binds env, capabilityId, targetRef, displayDigestSha256 & one-time nonce).
 */
export function signApprovalGrant(secret, {
  version = 'V1',
  approvalId,
  command,
  sandboxId,
  expiresAt,
  nonce = '',
  env = '',
  capabilityId = '',
  targetRef = '',
  displayDigestSha256 = '',
}) {
  if (version === 'V2') {
    return createHmac('sha256', secret)
      .update(`APPROVAL_V2|${approvalId}|${sandboxId}|${env}|${capabilityId}|${targetRef}|${displayDigestSha256}|${nonce}|${expiresAt}|${command.trim()}`)
      .digest('hex')
  }
  return createHmac('sha256', secret)
    .update(`APPROVAL_V1|${approvalId}|${sandboxId}|${expiresAt}|${command.trim()}`)
    .digest('hex')
}

export function verifyApprovalGrant(secret, grant, command, sandboxId, { consume = true } = {}) {
  if (!grant || typeof grant !== 'object') {
    return { ok: false, reason: 'Missing human approval grant token.' }
  }
  const {
    version = 'V1',
    approvalId,
    expiresAt,
    signature,
    nonce = '',
    env = '',
    capabilityId = '',
    targetRef = '',
    displayDigestSha256 = '',
  } = grant
  if (!approvalId || !expiresAt || !signature) {
    return { ok: false, reason: 'Malformed approval grant fields.' }
  }
  const now = Date.now()
  if (Number(expiresAt) < now) {
    return { ok: false, reason: 'Approval grant has expired.' }
  }
  pruneConsumedGrants(now)
  const consumeKey = `${approvalId}:${nonce || signature.slice(0, 16)}`
  if (consumedGrantTokens.has(consumeKey)) {
    return { ok: false, reason: 'Approval grant token has already been used (strictly one-time token).' }
  }
  const expected = signApprovalGrant(secret, {
    version,
    approvalId,
    command,
    sandboxId,
    expiresAt,
    nonce,
    env,
    capabilityId,
    targetRef,
    displayDigestSha256,
  })
  const a = Buffer.from(String(signature), 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Approval grant cryptographic signature mismatch.' }
  }
  if (consume) {
    consumedGrantTokens.set(consumeKey, Number(expiresAt) + 60_000)
  }
  return { ok: true, approvalId, version }
}

// L3 monotonic hard-deny patterns: escape, destructive wipe, reverse shell, credential dump
const L3_FORBIDDEN_PATTERNS = [
  { pattern: /\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|--recursive)\s+\/(\s|$|\*)/i, reason: 'Root filesystem recursive deletion is monotonically forbidden.' },
  { pattern: /\b(mkfs|fdisk|parted|wipefs|shred)\b/i, reason: 'Block device formatting or wiping is monotonically forbidden.' },
  { pattern: /\bdd\s+.*\bof=\/dev\//i, reason: 'Raw block device overwrite via dd is monotonically forbidden.' },
  { pattern: /\/dev\/(tcp|udp)\//i, reason: 'Bash /dev/tcp or /dev/udp reverse shell is monotonically forbidden.' },
  { pattern: /\b(nc|ncat|netcat|socat)\b.*(-e|-c|\bexec\b)/i, reason: 'Reverse shell execution via netcat/socat is monotonically forbidden.' },
  { pattern: /\b(nsenter|chroot|pivot_root|unshare|modprobe|insmod)\b/i, reason: 'Sandbox/namespace escape primitive is monotonically forbidden.' },
  { pattern: /\bcurl\b.*\|\s*(ba)?sh|\bwget\b.*\|\s*(ba)?sh/i, reason: 'Remote script pipe-to-shell execution is monotonically forbidden.' },
  { pattern: /\/etc\/shadow|\.ssh\/id_rsa|SANDBOX_SHARED_SECRET|DEEPSEEK_API_KEY/i, reason: 'Reading or exfiltrating sensitive credentials/keys is monotonically forbidden.' },
  { pattern: /:\(\)\s*\{\s*:\|:\s*&\s*\}\s*;/, reason: 'Fork bomb pattern is monotonically forbidden.' },
]

// Shell meta-characters that prevent safe single-command L0 whitelist matching.
// Every pipe, redirection, subshell, command substitution and background operator
// must disqualify the L0 fast-path so an attacker cannot append e.g. `uptime | sh`.
const SHELL_CHAINING_PATTERN = /[;&|<>`()\r\n]|\|\||&&/

// L0 read-only diagnostic commands allowed automatically without human interruption
const L0_READONLY_PREFIXES = [
  /^uptime(\s+-[pshvV])?$/,
  /^uname(\s+-[a-zA-Z]+)*$/,
  /^hostname(\s+-[iIfs])?$/,
  /^df(\s+-[a-zA-Z0-9]+)*(\s+\/[a-zA-Z0-9._/-]*)?$/,
  /^free(\s+-[a-zA-Z]+)*$/,
  /^vmstat(\s+\d+){0,2}$/,
  /^iostat(\s+-[a-zA-Z]+)*(\s+\d+){0,2}$/,
  /^ps(\s+(aux|-ef))?(\s+--sort=[-+%a-zA-Z]+)?(\s*\|\s*head\s+-n\s+\d+)?$/,
  /^ss(\s+-[tulnp46]+)+$/,
  /^ip\s+(addr|route| -s link)(\s+show)?$/,
  /^cat\s+\/proc\/(loadavg|meminfo|cpuinfo|diskstats|net\/dev|mounts)$/,
  /^systemctl\s+(status|is-active|list-units)(\s+[a-zA-Z0-9@_.-]+)*(\s+--no-pager)?$/,
  /^journalctl(\s+(-u\s+[a-zA-Z0-9@_.-]+|-n\s+\d+|--no-pager|-p\s+[a-z0-9]+))+$/,
  /^docker\s+(ps|stats\s+--no-stream|info|version)(\s+-[a-zA-Z]+)*$/,
  /^docker\s+(logs|inspect)\s+(--tail\s+\d+\s+)?[a-zA-Z0-9_.-]+$/,
  /^kubectl\s+(get|describe|top|logs)\s+[a-zA-Z0-9_./-]+(\s+(-n\s+[a-zA-Z0-9_-]+|--tail=\d+|-o\s+wide))*$/,
  /^tail\s+-n\s+\d+\s+\/var\/log\/[a-zA-Z0-9._/-]+$/,
  /^du\s+-sh\s+\/(var\/log|tmp)[a-zA-Z0-9._/-]*$/,
  /^ls(\s+-[a-zA-Z]+)*(\s+\/[a-zA-Z0-9._/-]*)?$/,
  /^find\s+\/[a-zA-Z0-9._/-]*\s+-maxdepth\s+[1-3]\s+-type\s+[df]$/,
  /^which(\s+[a-zA-Z0-9._+-]+)+$/,
  /^getent\s+hosts(\s+[a-zA-Z0-9._:-]+)+$/,
  /^(dig|nslookup)(\s+[@a-zA-Z0-9._:+-]+)+$/,
  /^ping\s+-c\s+[1-4](\s+-W\s+[1-5])?\s+[a-zA-Z0-9._:-]+$/,
  // Safe read-only HTTP HEAD/GET curl check (strictly no -d/--data/-F/-T/-O/-X POST/PUT/DELETE or file output outside /dev/null)
  /^curl(?=\s)(?!.*(?:\s-[a-zA-Z]*[dFTO](?:\s|$|=)|\s--(?:data[-a-z]*|form[-a-z]*|upload-file|output(?:\s+|=)(?!\/dev\/null))|\s-[a-zA-Z]*X\s*(?!GET\b|HEAD\b)|\s--request(?:\s+|=)(?!GET\b|HEAD\b)))[-a-zA-Z0-9._:/%?&=~+@'"\s{}]+$/,
]

// L1 controlled reversible operations (allowed in `auto` mode only with an approved verified Runbook mandate)
const L1_CONTROLLED_PATTERNS = [
  { pattern: /^find\s+\/tmp\s+-maxdepth\s+1\s+-name\s+"ops-cockpit-cache-[a-zA-Z0-9_*-]*"\s+-mtime\s+\+\d+\s+-delete$/, reason: 'Controlled cleanup of aged ops-cockpit cache files in /tmp.' },
  { pattern: /^journalctl\s+--vacuum-(size|time)=[0-9]+[MGTd]$/, reason: 'Controlled systemd journal rotation.' },
  { pattern: /^docker\s+image\s+prune\s+-f$/, reason: 'Controlled dangling container image cleanup.' },
]

/**
 * Classify any candidate shell command into L0_READONLY, L1_CONTROLLED, L2_HIGH_RISK, or L3_FORBIDDEN.
 */
export function classifyCommandRisk(rawCommand) {
  const command = String(rawCommand ?? '').trim()
  if (!command) {
    return { tier: 'L3_FORBIDDEN', allowAuto: false, requiresHumanApproval: false, reason: 'Empty command is invalid.' }
  }
  if (command.length > 512 || command.includes('\n') || command.includes('\0')) {
    return {
      tier: 'L3_FORBIDDEN',
      allowAuto: false,
      requiresHumanApproval: false,
      reason: 'Multi-line or oversized shell payloads are blocked by sandbox policy.',
    }
  }

  for (const rule of L3_FORBIDDEN_PATTERNS) {
    if (rule.pattern.test(command)) {
      return {
        tier: 'L3_FORBIDDEN',
        allowAuto: false,
        requiresHumanApproval: false,
        reason: rule.reason,
      }
    }
  }

  // Check L0 read-only whitelist (must not contain arbitrary command chaining/redirection).
  // The single safe pipe into `head -n N` is explicitly whitelisted by the ps/dsh rules;
  // strip it before testing for other shell meta-characters so arbitrary pipes stay out of L0.
  const commandWithoutSafePipes = command.replace(/\|\s*head\s+-n\s+\d+/g, '')
  if (!SHELL_CHAINING_PATTERN.test(commandWithoutSafePipes)) {
    for (const prefix of L0_READONLY_PREFIXES) {
      if (prefix.test(command)) {
        return {
          tier: 'L0_READONLY',
          allowAuto: true,
          requiresHumanApproval: false,
          reason: 'Verified read-only diagnostic command.',
        }
      }
    }
  }

  for (const rule of L1_CONTROLLED_PATTERNS) {
    if (rule.pattern.test(command)) {
      return {
        tier: 'L1_CONTROLLED',
        allowAuto: false,
        requiresHumanApproval: true,
        allowWithVerifiedRunbook: true,
        reason: rule.reason,
      }
    }
  }

  return {
    tier: 'L2_HIGH_RISK',
    allowAuto: false,
    requiresHumanApproval: true,
    reason: 'State-mutating or unwhitelisted command requires explicit human approval signature.',
  }
}
