/**
 * Minimal DSH-native model client for the Ops Cockpit's "virtual ops employee".
 *
 * Uses the host `ctx.llm` service (default provider/model from
 * `agentDefaultModel.currentSelection()`) without creating a chat Session, so
 * all token usage belongs to the cockpit and is recorded in its own ledger.
 * Preserves `finish.replayState` for multi-turn reasoning models and forwards
 * optional `sessionId` for upstream Prompt KV Cache routing stickiness.
 */

function createChunkAssembler() {
  const partials = new Map()
  const order = []
  let usage
  let finish
  let replayState

  function ensure(index, blockType) {
    let p = partials.get(index)
    if (!p) {
      p = { blockType, text: '', arguments: '', id: '', name: '' }
      partials.set(index, p)
      order.push(index)
    }
    return p
  }

  return {
    push(chunk) {
      if (!chunk || typeof chunk !== 'object') return
      switch (chunk.type) {
        case 'block-start':
          ensure(chunk.index, chunk.blockType)
          return
        case 'text-delta':
        case 'reasoning-delta': {
          const p = ensure(chunk.index, chunk.type === 'text-delta' ? 'text' : 'reasoning')
          p.text += chunk.text || ''
          return
        }
        case 'tool-call-delta': {
          const p = ensure(chunk.index, 'tool-call')
          if (chunk.id) p.id = chunk.id
          if (chunk.name) p.name = chunk.name
          p.arguments += chunk.argumentsDelta || ''
          return
        }
        case 'block-end': {
          const p = ensure(chunk.index, chunk.block?.type || 'text')
          p.block = chunk.block
          return
        }
        case 'usage':
          usage = chunk.usage
          return
        case 'finish':
          finish = chunk.reason
          if (chunk.replayState !== undefined) replayState = chunk.replayState
          return
        default:
          return
      }
    },
    get usage() { return usage },
    get finish() { return finish || { kind: 'stop' } },
    get replayState() { return replayState },
    blocks() {
      const out = []
      for (const index of order) {
        const p = partials.get(index)
        if (p.block) { out.push(p.block); continue }
        if (p.blockType === 'text' || p.blockType === 'reasoning') {
          if (p.text) out.push({ type: p.blockType, text: p.text })
        } else if (p.blockType === 'tool-call') {
          out.push({ type: 'tool-call', id: p.id || `call-${index}`, name: p.name || '', arguments: p.arguments })
        }
      }
      if (finish?.kind === 'max-tokens') return out.filter(b => b.type !== 'tool-call')
      return out
    },
  }
}

function finishError(finish) {
  if (!finish || finish.kind === 'stop' || finish.kind === 'tool-calls' || finish.kind === 'max-tokens') return null
  const failure = finish.failure || {}
  const err = new Error(failure.message || `model call ended with ${finish.kind}`)
  err.code = failure.code || finish.kind
  return err
}

/**
 * Stream one model call to completion and assemble its content blocks.
 * @param {object} input - llm service, route selection, system prompt, messages, optional tools & sessionId.
 * @returns {Promise<{blocks: object[], usage: object|undefined, finish: object, replayState: unknown}>}
 */
export async function callModel({
  llm,
  selection,
  system,
  messages,
  tools,
  sessionId,
  maxTokens = 1200,
  timeoutMs = 45000,
  onUsage,
}) {
  if (!llm || typeof llm.stream !== 'function') throw new Error('DSH llm service is unavailable')
  if (!selection?.provider || !selection?.model) throw new Error('No default model selection is available')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(1000, Number(timeoutMs) || 45000))
  const options = {
    provider: selection.provider,
    model: selection.model,
    messages,
    maxTokens,
    signal: controller.signal,
  }
  if (selection.reasoningEffort) options.reasoningEffort = selection.reasoningEffort
  if (system) options.system = system
  if (Array.isArray(tools) && tools.length > 0) options.tools = tools
  if (typeof sessionId === 'string' && sessionId) options.sessionId = sessionId

  const assembler = createChunkAssembler()
  const startedAt = Date.now()
  try {
    for await (const chunk of llm.stream(options)) assembler.push(chunk)
  } finally {
    clearTimeout(timer)
  }
  const err = finishError(assembler.finish)
  if (assembler.usage) {
    try { onUsage?.(assembler.usage, { durationMs: Date.now() - startedAt, finish: assembler.finish }) } catch { /* ledger best effort */ }
  }
  if (err) throw err
  return {
    blocks: assembler.blocks(),
    usage: assembler.usage,
    finish: assembler.finish,
    replayState: assembler.replayState,
  }
}

/**
 * Extract the first balanced JSON object from model text (tolerates ```json fences).
 */
export function extractJsonObject(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return null
  const unfenced = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  const candidates = [unfenced]
  const first = unfenced.indexOf('{')
  const last = unfenced.lastIndexOf('}')
  if (first >= 0 && last > first) candidates.push(unfenced.slice(first, last + 1))
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch { /* try next */ }
  }
  return null
}
