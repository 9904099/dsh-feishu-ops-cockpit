import os from 'node:os'
import { readFile, statfs } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { classifyCommandRisk } from './security.mjs'

const execFileAsync = promisify(execFile)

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
  const runtime = await detectSandboxRuntime()
  const [load1, load5, load15] = os.loadavg()
  const cpuLoadPct = runtime.cpuCount > 0 ? Number(((load1 / runtime.cpuCount) * 100).toFixed(1)) : 0
  const memory = await getMemoryMetrics(runtime.cgroupMemLimitBytes)
  const rootDisk = await getDiskMetrics('/')
  const tmpDisk = await getDiskMetrics('/tmp')

  const topProcsRes = await runSafeShell('ps aux --sort=-%mem | head -n 6', 4000)
  const listenPortsRes = await runSafeShell('ss -tuln', 4000)
  const listeningCount = listenPortsRes.ok
    ? Math.max(0, listenPortsRes.stdout.split('\n').length - 1)
    : 0

  const customResults = {}
  for (const probe of Array.isArray(customProbes) ? customProbes.slice(0, 16) : []) {
    if (!probe || typeof probe.id !== 'string' || typeof probe.command !== 'string') continue
    const risk = classifyCommandRisk(probe.command)
    if (risk.tier !== 'L0_READONLY') {
      customResults[probe.id] = {
        ok: false,
        blocked: true,
        reason: `Probe rejected by sandbox L0 guard (${risk.tier}): ${risk.reason}`,
      }
      continue
    }
    const execRes = await runSafeShell(probe.command, 5000)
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

  return {
    collectedAt: new Date().toISOString(),
    runtime,
    metrics: {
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
      'sys.uptime_hours': Number((runtime.uptimeSec / 3600).toFixed(1)),
    },
    topProcesses: topProcsRes.ok ? topProcsRes.stdout : '',
    customProbes: customResults,
  }
}
