import os from 'node:os'
import { readFile, statfs } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { classifyCommandRisk } from './security.mjs'

const execFileAsync = promisify(execFile)
let prevNetSample = null

async function getNetworkTrafficMetrics() {
  let rxBytes = 0
  let txBytes = 0
  try {
    const raw = await readFile('/proc/net/dev', 'utf8')
    for (const line of raw.split('\n').slice(2)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('lo:')) continue
      const parts = trimmed.split(/[:\s]+/).filter(Boolean)
      if (parts.length >= 10) {
        rxBytes += Number(parts[1]) || 0
        txBytes += Number(parts[9]) || 0
      }
    }
  } catch {
    // ignore non-linux or restricted proc
  }

  const now = Date.now()
  let rxKbps = 0
  let txKbps = 0
  if (prevNetSample && now > prevNetSample.at) {
    const dtSec = (now - prevNetSample.at) / 1000
    if (dtSec > 0.05) {
      rxKbps = Math.max(0, Number((((rxBytes - prevNetSample.rxBytes) / 1024) / dtSec).toFixed(1)))
      txKbps = Math.max(0, Number((((txBytes - prevNetSample.txBytes) / 1024) / dtSec).toFixed(1)))
    }
  }
  prevNetSample = { at: now, rxBytes, txBytes }

  let establishedConns = 0
  for (const tcpFile of ['/proc/net/tcp', '/proc/net/tcp6']) {
    try {
      const rawTcp = await readFile(tcpFile, 'utf8')
      for (const line of rawTcp.split('\n').slice(1)) {
        const cols = line.trim().split(/\s+/)
        if (cols[3] === '01') establishedConns++
      }
    } catch {
      // ignore
    }
  }

  return { rxKbps, txKbps, establishedConns }
}

/**
 * Detect whether this Ops Agent is running inside a Container (Docker/Podman/K8s) or a VM/Bare-metal Linux host.
 */
export async function detectSandboxRuntime() {
  let isolationKind = 'vm-or-host'
  if (existsSync('/.dockerenv') || existsSync('/run/.containerenv')) {
    isolationKind = 'container'
  } else {
    try {
      const cgroup = await readFile('/proc/1/cgroup', 'utf8')
      if (/docker|kubepods|containerd|lxc/i.test(cgroup)) isolationKind = 'container'
    } catch {
      // ignore
    }
  }

  let cgroupMemLimitBytes = null
  try {
    const raw = (await readFile('/sys/fs/cgroup/memory.max', 'utf8')).trim()
    if (raw !== 'max') {
      const parsed = Number(raw)
      if (Number.isFinite(parsed) && parsed > 0 && parsed < os.totalmem() * 2) {
        cgroupMemLimitBytes = parsed
      }
    }
  } catch {
    // cgroup v1 or non-cgroup environment
  }

  return {
    isolationKind,
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()} (${os.arch()})`,
    cpuCount: os.cpus().length,
    uptimeSec: Math.floor(os.uptime()),
    cgroupMemLimitBytes,
  }
}

export async function runSafeShell(command, timeoutMs = 8000) {
  const startedAt = Date.now()
  try {
    const { stdout, stderr } = await execFileAsync('/bin/sh', ['-c', command], {
      timeout: timeoutMs,
      maxBuffer: 256 * 1024,
      env: { PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', LANG: 'C.UTF-8' },
    })
    return {
      ok: true,
      exitCode: 0,
      durationMs: Date.now() - startedAt,
      stdout: stdout.trim().slice(0, 12000),
      stderr: stderr.trim().slice(0, 4000),
    }
  } catch (err) {
    return {
      ok: false,
      exitCode: typeof err.code === 'number' ? err.code : 1,
      durationMs: Date.now() - startedAt,
      stdout: String(err.stdout ?? '').trim().slice(0, 8000),
      stderr: String(err.stderr ?? err.message ?? err).trim().slice(0, 4000),
    }
  }
}

async function getDiskMetrics(mountPath = '/') {
  try {
    const stats = await statfs(mountPath)
    const totalBytes = Number(stats.blocks) * Number(stats.bsize)
    const availBytes = Number(stats.bavail) * Number(stats.bsize)
    const usedBytes = Math.max(0, totalBytes - Number(stats.bfree) * Number(stats.bsize))
    const usedPct = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0
    const filesTotal = Number(stats.files ?? 0)
    const filesFree = Number(stats.ffree ?? 0)
    const inodeUsedPct = filesTotal > 0 ? Number((((filesTotal - filesFree) / filesTotal) * 100).toFixed(1)) : 0
    return { mountPath, totalBytes, availBytes, usedBytes, usedPct, inodeUsedPct }
  } catch {
    return { mountPath, totalBytes: 0, availBytes: 0, usedBytes: 0, usedPct: 0, inodeUsedPct: 0 }
  }
}

async function getMemoryMetrics(cgroupLimitBytes) {
  let cgroupCurrent = null
  if (cgroupLimitBytes) {
    try {
      cgroupCurrent = Number((await readFile('/sys/fs/cgroup/memory.current', 'utf8')).trim())
    } catch {
      cgroupCurrent = null
    }
  }
  const totalBytes = cgroupLimitBytes ?? os.totalmem()
  const usedBytes = Number.isFinite(cgroupCurrent) && cgroupCurrent !== null
    ? cgroupCurrent
    : Math.max(0, os.totalmem() - os.freemem())
  const usedPct = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0
  return { totalBytes, usedBytes, usedPct }
}

/**
 * Collect baseline system snapshot + execute any Agent-defined custom L0 cockpit probes.
 * Custom probes declared by the Agent as cockpit evolutions are strictly validated against L0_READONLY!
 */
export async function collectSandboxSnapshot(customProbes = []) {
  const probeStartedAt = Date.now()
  const runtime = await detectSandboxRuntime()
  const [load1, load5, load15] = os.loadavg()
  const cpuLoadPct = runtime.cpuCount > 0 ? Number(((load1 / runtime.cpuCount) * 100).toFixed(1)) : 0
  const memory = await getMemoryMetrics(runtime.cgroupMemLimitBytes)
  const rootDisk = await getDiskMetrics('/')
  const tmpDisk = await getDiskMetrics('/tmp')
  const netTraffic = await getNetworkTrafficMetrics()

  const topProcsRes = await runSafeShell('ps aux --sort=-%mem | head -n 8', 4000)
  const listenPortsRes = await runSafeShell('ss -tuln', 4000)
  const listeningCount = listenPortsRes.ok
    ? Math.max(0, listenPortsRes.stdout.split('\n').length - 1)
    : 0

  let zombieCount = 0
  if (topProcsRes.ok && topProcsRes.stdout) {
    zombieCount = topProcsRes.stdout
      .split('\n')
      .slice(1)
      .filter(line => /\bZ[+<s]*\b|<defunct>/i.test(line)).length
  }

  const customResults = {}
  let failedProbesCount = 0
  for (const probe of Array.isArray(customProbes) ? customProbes.slice(0, 16) : []) {
    if (!probe || typeof probe.id !== 'string' || typeof probe.command !== 'string') continue
    const risk = classifyCommandRisk(probe.command)
    if (risk.tier !== 'L0_READONLY') {
      failedProbesCount++
      customResults[probe.id] = {
        ok: false,
        blocked: true,
        reason: `Probe rejected by sandbox L0 guard (${risk.tier}): ${risk.reason}`,
      }
      continue
    }
    const execRes = await runSafeShell(probe.command, 5000)
    if (!execRes.ok) failedProbesCount++
    let numericValue = null
    if (execRes.ok && probe.extractor === 'first_number') {
      const m = execRes.stdout.match(/-?\d+(\.\d+)?/)
      if (m) numericValue = Number(m[0])
    } else if (execRes.ok && probe.extractor === 'line_count') {
      numericValue = execRes.stdout ? execRes.stdout.split('\n').length : 0
    }
    customResults[probe.id] = {
      ok: execRes.ok,
      value: numericValue ?? execRes.stdout.slice(0, 500),
      raw: execRes.stdout.slice(0, 1000),
      durationMs: execRes.durationMs,
    }
  }

  const probeLatencyMs = Math.max(1, Date.now() - probeStartedAt)
  const saturationMaxPct = Number(Math.max(cpuLoadPct, memory.usedPct, rootDisk.usedPct, rootDisk.inodeUsedPct).toFixed(1))
  const errorSignals = zombieCount + failedProbesCount

  return {
    collectedAt: new Date().toISOString(),
    runtime,
    metrics: {
      'golden.latency_ms': probeLatencyMs,
      'golden.traffic_conns': netTraffic.establishedConns,
      'golden.traffic_rx_kbps': netTraffic.rxKbps,
      'golden.traffic_tx_kbps': netTraffic.txKbps,
      'golden.error_signals': errorSignals,
      'golden.saturation_pct': saturationMaxPct,
      'cpu.load_1m': Number(load1.toFixed(2)),
      'cpu.load_5m': Number(load5.toFixed(2)),
      'cpu.load_15m': Number(load15.toFixed(2)),
      'cpu.load_pct': cpuLoadPct,
      'mem.used_pct': memory.usedPct,
      'mem.used_mb': Math.round(memory.usedBytes / (1024 * 1024)),
      'mem.total_mb': Math.round(memory.totalBytes / (1024 * 1024)),
      'disk.root_used_pct': rootDisk.usedPct,
      'disk.root_inode_pct': rootDisk.inodeUsedPct,
      'disk.root_avail_gb': Number((rootDisk.availBytes / (1024 ** 3)).toFixed(2)),
      'disk.tmp_used_pct': tmpDisk.usedPct,
      'net.listening_sockets': listeningCount,
      'errors.zombie_procs': zombieCount,
      'errors.failed_probes': failedProbesCount,
      'sys.uptime_hours': Number((runtime.uptimeSec / 3600).toFixed(1)),
    },
    topProcesses: topProcsRes.ok ? topProcsRes.stdout : '',
    customProbes: customResults,
  }
}
