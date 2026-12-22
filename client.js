window.__ModuleLoader__.load({
  id: 'dsh-feishu-ops-cockpit',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback } = React

    const PANEL_ID = 'feishu-ops-cockpit'
    const LOCALE_NS = 'feishuOpsCockpit'

    const DICTIONARIES = {
      zh: {
        navLabel: '运维监控大屏',
        backToChat: '返回会话',
        refresh: '刷新探针',
        runPatrol: '静默巡检',
        simAlert: '演练告警',
        tabScreen: '态势监控大屏',
        tabGuardrails: '风险护栏与审计',
        tabSettings: '接入配置与记忆',
      },
      en: {
        navLabel: 'SRE Cockpit',
        backToChat: 'Back to chat',
        refresh: 'Refresh',
        runPatrol: 'Silent patrol',
        simAlert: 'Simulate alert',
        tabScreen: 'SRE Live Screen',
        tabGuardrails: 'Guardrails & Audit',
        tabSettings: 'Config & Memory',
      },
    }

    const STYLES = `
      .sre-root {
        box-sizing: border-box;
        height: 100%;
        overflow: auto;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font-size: var(--dsh-content-font-size, 13px);
        line-height: 1.5;
      }
      .sre-root * { box-sizing: border-box; }
      .sre-root :is(button, input, select, textarea):focus-visible {
        outline: 2px solid var(--dsw-alias-link);
        outline-offset: 2px;
      }

      /* Top Command Bar */
      .sre-topbar {
        position: sticky;
        top: 0;
        z-index: 12;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
        padding: 12px 22px;
        padding-inline-start: calc(22px + var(--dsh-frame-leading-clearance, 0px));
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
        background: color-mix(in srgb, var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)) 90%, transparent);
        backdrop-filter: blur(12px);
      }
      .sre-brand { display: flex; align-items: center; gap: 12px; min-width: 0; flex-wrap: wrap; }
      .sre-brand h1 { margin: 0; font-size: 15.5px; font-weight: 600; letter-spacing: -0.01em; }
      .sre-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }

      /* Status Beacon */
      .sre-beacon {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11.5px;
        font-weight: 600;
        letter-spacing: 0.02em;
        border: 0.5px solid var(--dsw-alias-border-l1);
      }
      .sre-beacon[data-status="nominal"] {
        color: var(--dsw-alias-state-success-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, var(--dsw-alias-bg-base));
        border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, transparent);
      }
      .sre-beacon[data-status="warning"] {
        color: var(--dsw-alias-state-warn-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 13%, var(--dsw-alias-bg-base));
        border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 38%, transparent);
      }
      .sre-beacon[data-status="critical"] {
        color: var(--dsw-alias-state-error-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 13%, var(--dsw-alias-bg-base));
        border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, transparent);
      }
      .sre-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: currentColor;
        box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 22%, transparent);
      }

      /* Navigation Tabs */
      .sre-nav {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
        padding: 0 22px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
      }
      .sre-tabs { display: flex; gap: 20px; overflow-x: auto; }
      .sre-tab {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 10px 2px 11px;
        border: 0;
        background: none;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
      }
      .sre-tab[aria-selected="true"] { color: var(--dsw-alias-link); font-weight: 600; }
      .sre-tab[aria-selected="true"]::after {
        content: '';
        position: absolute;
        inset-inline: 0;
        bottom: -1px;
        height: 2px;
        border-radius: 2px;
        background: currentColor;
      }

      /* Buttons & Inputs */
      .sre-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        padding: 5px 11px;
        border-radius: var(--dsw-radius-md, 8px);
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 120ms ease, border-color 120ms ease;
      }
      .sre-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); }
      .sre-btn:disabled { opacity: 0.5; cursor: default; }
      .sre-btn-primary {
        border-color: color-mix(in srgb, var(--dsw-alias-link) 45%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-link) 13%, var(--dsw-alias-bg-base));
        color: var(--dsw-alias-link);
      }
      .sre-btn-primary:hover:not(:disabled) {
        background: color-mix(in srgb, var(--dsw-alias-link) 20%, var(--dsw-alias-bg-base));
      }
      .sre-btn-success {
        border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, var(--dsw-alias-bg-base));
        color: var(--dsw-alias-state-success-primary);
      }
      .sre-btn-danger {
        border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent);
        color: var(--dsw-alias-state-error-primary);
      }
      .sre-input, .sre-select, .sre-textarea {
        width: 100%;
        padding: 6px 10px;
        border-radius: var(--dsw-radius-md, 8px);
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 12px;
      }
      .sre-select-compact {
        width: auto;
        max-width: 245px;
        padding: 4px 8px;
        font-size: 12px;
      }
      .sre-textarea { min-height: 68px; resize: vertical; }

      /* Badges & Typography */
      .sre-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 7px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
      }
      .sre-badge[data-tone="ok"] {
        color: var(--dsw-alias-state-success-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 13%, transparent);
      }
      .sre-badge[data-tone="warn"] {
        color: var(--dsw-alias-state-warn-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 15%, transparent);
      }
      .sre-badge[data-tone="err"] {
        color: var(--dsw-alias-state-error-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 15%, transparent);
      }
      .sre-badge[data-tone="info"] {
        color: var(--dsw-alias-link);
        background: color-mix(in srgb, var(--dsw-alias-link) 13%, transparent);
      }
      .sre-muted { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .sre-mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11.5px;
        font-variant-numeric: tabular-nums;
      }
      .sre-code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11.5px;
        padding: 2px 6px;
        border-radius: 5px;
        background: var(--dsw-alias-bg-layer-1);
        word-break: break-all;
      }

      /* Main Container */
      .sre-main {
        max-width: 1380px;
        margin: 0 auto;
        padding: 18px 22px 42px;
        display: grid;
        gap: 16px;
      }
      .sre-toast {
        padding: 9px 14px;
        border-radius: var(--dsw-radius-md, 8px);
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-link) 38%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-link) 7%, var(--dsw-alias-bg-base));
        font-size: 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      /* Four Golden Signals Wall */
      .sre-golden-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 13px;
      }
      @media (max-width: 1120px) { .sre-golden-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (max-width: 620px) { .sre-golden-grid { grid-template-columns: minmax(0, 1fr); } }

      .sre-golden-card {
        position: relative;
        overflow: hidden;
        border-radius: var(--dsw-radius-md, 11px);
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        padding: 14px 16px 13px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 8px;
      }
      .sre-golden-card::before {
        content: '';
        position: absolute;
        inset-inline: 0;
        top: 0;
        height: 2.5px;
        background: var(--sre-accent, var(--dsw-alias-state-success-primary));
      }
      .sre-golden-card[data-tone="ok"] { --sre-accent: var(--dsw-alias-state-success-primary); }
      .sre-golden-card[data-tone="warn"] { --sre-accent: var(--dsw-alias-state-warn-primary); }
      .sre-golden-card[data-tone="err"] { --sre-accent: var(--dsw-alias-state-error-primary); }

      .sre-golden-label {
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--dsw-alias-label-secondary);
      }
      .sre-golden-hero {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 10px;
      }
      .sre-golden-val {
        font-size: 28px;
        font-weight: 650;
        line-height: 1.1;
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.02em;
      }
      .sre-golden-unit {
        font-size: 12.5px;
        font-weight: 400;
        margin-inline-start: 4px;
        color: var(--dsw-alias-label-secondary);
      }
      .sre-submetrics {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 12px;
        font-size: 11.5px;
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
      }
      .sre-mini-bars { display: grid; gap: 5px; margin-top: 2px; }
      .sre-mini-bar-row {
        display: grid;
        grid-template-columns: 44px 1fr 38px;
        align-items: center;
        gap: 7px;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
      }
      .sre-meter {
        height: 5px;
        border-radius: 99px;
        background: var(--dsw-alias-bg-base);
        border: 0.5px solid var(--dsw-alias-border-l1);
        overflow: hidden;
      }
      .sre-meter > span { display: block; height: 100%; border-radius: inherit; transition: width 240ms ease; }

      /* Custom Agent-Evolved Widgets Strip */
      .sre-watch-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
        gap: 10px;
      }
      .sre-panel {
        border: 0.5px solid var(--dsw-alias-border-l1);
        border-radius: var(--dsw-radius-md, 11px);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        padding: 14px 16px;
      }
      .sre-panel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin: 0 0 12px;
      }
      .sre-panel-title {
        margin: 0;
        font-size: 13.5px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 7px;
      }

      /* Split War-Room: Active Incidents (Left) + Live Feishu Stream (Right) */
      .sre-warroom {
        display: grid;
        grid-template-columns: minmax(0, 1.32fr) minmax(0, 1fr);
        gap: 15px;
        align-items: start;
      }
      @media (max-width: 980px) { .sre-warroom { grid-template-columns: minmax(0, 1fr); } }

      .sre-incident-list { display: grid; gap: 10px; }
      .sre-incident-card {
        border-radius: var(--dsw-radius-md, 9px);
        border: 0.5px solid var(--dsw-alias-border-l1);
        border-inline-start: 3px solid var(--sre-inc-color, var(--dsw-alias-border-l2));
        background: var(--dsw-alias-bg-base);
        padding: 12px 14px;
        display: grid;
        gap: 8px;
      }
      .sre-incident-card[data-sev="critical"] { --sre-inc-color: var(--dsw-alias-state-error-primary); }
      .sre-incident-card[data-sev="warning"] { --sre-inc-color: var(--dsw-alias-state-warn-primary); }
      .sre-incident-card[data-sev="normal"] { --sre-inc-color: var(--dsw-alias-state-success-primary); }

      .sre-approval-inline {
        padding: 10px 12px;
        border-radius: 8px;
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-base));
        display: grid;
        gap: 7px;
      }

      /* Live Feishu Group Chat Stream */
      .sre-chat-feed {
        max-height: 620px;
        overflow-y: auto;
        display: grid;
        gap: 9px;
        padding-right: 3px;
      }
      .sre-chat-item {
        border-radius: 9px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
        padding: 10px 12px;
        display: grid;
        gap: 5px;
      }
      .sre-chat-item[data-dir="outbound"] {
        border-color: color-mix(in srgb, var(--dsw-alias-link) 35%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-link) 5%, var(--dsw-alias-bg-base));
      }
      .sre-chat-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
        color: var(--dsw-alias-label-secondary);
      }
      .sre-avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 19px;
        height: 19px;
        border-radius: 50%;
        font-size: 10px;
        font-weight: 600;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
      }

      .sre-two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 15px; }
      @media (max-width: 920px) { .sre-two-col { grid-template-columns: minmax(0, 1fr); } }
      .sre-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
      .sre-field { display: grid; gap: 5px; }
      .sre-field label { font-size: 12px; color: var(--dsw-alias-label-secondary); font-weight: 500; }
    `

    function SidebarCockpitIcon(props) {
      const size = (props && props.size) || 18
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('rect', { x: 2.5, y: 3.5, width: 19, height: 14, rx: 2.5 }),
        h('path', { d: 'M6.5 11.5H8.8L10.4 8.2L12.8 13.8L14.3 11.5H17.5' }),
        h('path', { d: 'M8.5 20.5H15.5' }),
        h('path', { d: 'M12 17.5V20.5' }),
      )
    }

    /**
     * Pure SVG mini-sparkline for Golden Signals time-series trends.
     */
    function Sparkline({ points = [], tone = 'ok', width = 86, height = 28 }) {
      const nums = points.filter(v => typeof v === 'number' && Number.isFinite(v))
      if (nums.length < 2) {
        return h('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': true },
          h('line', {
            x1: 2,
            y1: height - 6,
            x2: width - 2,
            y2: height - 6,
            stroke: 'var(--dsw-alias-border-l2)',
            strokeDasharray: '3 3',
            strokeWidth: 1.3,
          }))
      }
      const min = Math.min(...nums)
      const max = Math.max(...nums)
      const span = max - min || 1
      const pad = 3
      const coords = nums.map((val, idx) => {
        const x = pad + (idx / (nums.length - 1)) * (width - pad * 2)
        const y = height - pad - ((val - min) / span) * (height - pad * 2)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      const strokeColor = tone === 'err'
        ? 'var(--dsw-alias-state-error-primary)'
        : (tone === 'warn' ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-success-primary)')

      return h('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': true },
        h('polyline', {
          fill: 'none',
          stroke: strokeColor,
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          points: coords.join(' '),
        }))
    }

    function meterColor(pct, warn = 75, crit = 90) {
      if (pct >= crit) return 'var(--dsw-alias-state-error-primary)'
      if (pct >= warn) return 'var(--dsw-alias-state-warn-primary)'
      return 'var(--dsw-alias-state-success-primary)'
    }

    function createClientComponent(ctx) {
      const t = ctx.locale.bind(LOCALE_NS)

      return function MainCockpitPage() {
        const [activeTab, setActiveTab] = useState('screen')
        const [data, setData] = useState(null)
        const [loading, setLoading] = useState(true)
        const [busy, setBusy] = useState(false)
        const [notice, setNotice] = useState('')
        const [selectedSandboxId, setSelectedSandboxId] = useState('')
        const [incidentFilter, setIncidentFilter] = useState('all') // 'active' | 'all'
        const [showHistoryStrip, setShowHistoryStrip] = useState(false)
        const [expandedTickets, setExpandedTickets] = useState({})
        const [manualPrompt, setManualPrompt] = useState('')
        const [approvalNotes, setApprovalNotes] = useState({})
        const [postmortemPreview, setPostmortemPreview] = useState(null)
        const [draftSettings, setDraftSettings] = useState(null)
        const [showMemoryDrawer, setShowMemoryDrawer] = useState(false)
        const [learnKind, setLearnKind] = useState('env_fact')
        const [learnForm, setLearnForm] = useState({
          ruleText: '',
          symptom: '',
          rootCause: '',
          humanCorrection: '',
          title: '',
          triggerPattern: '',
          diagnosticCommands: 'df -h\ndu -sh /tmp',
          remediationCommand: '',
        })

        const callRpc = useCallback(async (method, payload = {}) => {
          const res = await ctx.connection.rpc.call('/ops-cockpit', method, payload)
          if (!res || !res.ok) {
            throw new Error(res?.error?.message || `RPC ${method} failed`)
          }
          return res.value
        }, [])

        const loadOverview = useCallback(async (refreshProbes = true) => {
          setLoading(true)
          try {
            const view = await callRpc('overview', { refreshProbes })
            setData(view)
            setDraftSettings(prev => prev ?? view.settings)
            if (!selectedSandboxId && view.sandboxStates?.[0]?.id) {
              setSelectedSandboxId(view.sandboxStates[0].id)
            }
          } catch (err) {
            setNotice(`同步监控态势失败：${String(err.message || err)}`)
          } finally {
            setLoading(false)
          }
        }, [callRpc, selectedSandboxId])

        useEffect(() => {
          void loadOverview(true)
          const timer = setInterval(() => {
            void loadOverview(true)
          }, 12000)
          return () => clearInterval(timer)
        }, [loadOverview])

        const handleAction = async (label, fn) => {
          setBusy(true)
          setNotice(`${label}...`)
          try {
            const msg = await fn()
            setNotice(msg || `${label}已完成`)
            await loadOverview(true)
          } catch (err) {
            setNotice(`${label}失败：${String(err.message || err)}`)
          } finally {
            setBusy(false)
          }
        }

        /**
         * Create/reuse an independent-workspace DSH Conversation for a Feishu demand or incident,
         * and jump the SRE straight into that DSH chat view!
         */
        const jumpToDshOpsSession = async ({ ticketId = '', feishuRecordId = '' }) => {
          await handleAction('准备独立运维工作区与 DSH 协同会话', async () => {
            const res = await callRpc('open-dsh-ops-session', { ticketId, feishuRecordId })
            const uiWs = ctx.get?.('uiWorkspace')
            if (res.sessionId && uiWs && typeof uiWs.openSession === 'function') {
              uiWs.openSession(res.sessionId)
              ctx.layout.selectPanel(null)
              return `已打开独立运维工作区会话 ${res.sessionId}`
            }
            if (uiWs && typeof uiWs.startSession === 'function') {
              uiWs.startSession(res.workspaceId || undefined, {
                prompt: `协同处理运维单 ${res.ticketId || ticketId}（独立工作目录：${res.workspacePath}），请先读取 incidents/${res.ticketId || ticketId}.md 与 ops_cockpit_read。`,
                whenDraftExists: 'replace',
              })
              ctx.layout.selectPanel(null)
              return `已切入 DSH 运维会话（工作区：${res.workspacePath}）`
            }
            return `独立运维工作区现场单已就绪：${res.briefPath || res.workspacePath}`
          })
        }

        const cockpit = data?.cockpit
        const sandboxes = data?.sandboxStates || []
        const currentNode = sandboxes.find(s => s.id === selectedSandboxId) || sandboxes[0] || null
        const metrics = currentNode?.snapshot?.metrics || {}
        const history = currentNode?.history || []
        const pendingApprovals = data?.pendingApprovalsCount || 0
        const approvalsById = Object.fromEntries((data?.approvals || []).map(a => [a.id, a]))
        const modelCatalog = data?.modelCatalog || { providers: [], cockpitModel: { mode: 'default' } }

        // Global SRE Health Status computation
        const rttMs = Number(metrics['golden.rtt_ms'] ?? metrics['golden.latency_ms'] ?? 0)
        const errorSignals = Number(metrics['golden.error_signals'] ?? 0)
        const satMax = Number(metrics['golden.saturation_pct'] ?? 0)
        let globalStatus = 'nominal'
        let globalStatusLabel = 'SYSTEMS NOMINAL · 核心指标平稳'
        if (!currentNode?.online || errorSignals > 0 || satMax >= 90 || (data?.tickets || []).some(tk => tk.status !== 'resolved' && tk.diagnosis?.severity === 'critical')) {
          globalStatus = 'critical'
          globalStatusLabel = !currentNode?.online ? 'NODE OFFLINE · 沙箱节点离线' : 'INCIDENT ACTIVE · 存在异常或高水位告警'
        } else if (pendingApprovals > 0 || satMax >= 75 || rttMs >= 300) {
          globalStatus = 'warning'
          globalStatusLabel = pendingApprovals > 0 ? `ACTION REQUIRED · ${pendingApprovals} 项待审批操作` : 'ELEVATED LOAD · 资源接近预警线'
        }

        // Flatten model options for quick topbar selector
        const currentModelValue = modelCatalog.cockpitModel?.mode === 'custom' && modelCatalog.cockpitModel?.provider && modelCatalog.cockpitModel?.model
          ? `${modelCatalog.cockpitModel.provider}::${modelCatalog.cockpitModel.model}`
          : 'default'
        const defSel = modelCatalog.defaultSelection
        const modelOptions = [
          {
            value: 'default',
            label: defSel ? `跟随 DSH 默认 (${defSel.provider}/${defSel.model})` : '跟随 DSH 默认模型',
          },
        ]
        for (const prov of modelCatalog.providers || []) {
          for (const m of prov.models || []) {
            modelOptions.push({
              value: `${prov.id}::${m.id}`,
              label: `${m.supportsImage ? '👁️ ' : ''}${prov.name} / ${m.name}`,
            })
          }
        }

        const onQuickModelChange = (val) => {
          void handleAction('切换运维智能体驱动模型', async () => {
            if (val === 'default') {
              await callRpc('select-cockpit-model', { mode: 'default' })
              return '已切换为跟随 DSH 全局默认模型'
            }
            const [provider, ...rest] = val.split('::')
            const model = rest.join('::')
            await callRpc('select-cockpit-model', { mode: 'custom', provider, model })
            return `运维驾驶舱模型已切换为 ${provider}/${model}`
          })
        }

        // ── TAB 1: SRE Monitoring Big-Screen ──────────────────────────────────
        const renderScreenTab = () => {
          const latencyTone = !currentNode?.online ? 'err' : (rttMs >= 600 ? 'err' : (rttMs >= 250 ? 'warn' : 'ok'))
          const trafficConns = Number(metrics['golden.traffic_conns'] ?? 0)
          const listenSocks = Number(metrics['net.listening_sockets'] ?? 0)
          const rxKbps = Number(metrics['golden.traffic_rx_kbps'] ?? 0)
          const txKbps = Number(metrics['golden.traffic_tx_kbps'] ?? 0)
          const errTone = errorSignals > 0 ? 'err' : (pendingApprovals > 0 ? 'warn' : 'ok')
          const satTone = satMax >= 90 ? 'err' : (satMax >= 75 ? 'warn' : 'ok')

          const cpuPct = Number(metrics['cpu.load_pct'] ?? 0)
          const memPct = Number(metrics['mem.used_pct'] ?? 0)
          const diskPct = Number(metrics['disk.root_used_pct'] ?? 0)
          const inodePct = Number(metrics['disk.root_inode_pct'] ?? 0)

          const customWidgets = cockpit?.spec?.widgets || []
          const allTickets = (data?.tickets || []).filter(tk => tk.status !== 'silent_ignored')
          const visibleTickets = incidentFilter === 'active'
            ? allTickets.filter(tk => tk.status !== 'resolved' || tk.diagnosis?.severity === 'critical' || tk.diagnosis?.severity === 'warning')
            : allTickets
          const feishuStream = data?.feishuMessages || []

          return h('div', { style: { display: 'grid', gap: '16px' } },
            // 1. SRE Four Golden Signals Hero Wall
            h('section', { className: 'sre-golden-grid', 'aria-label': 'SRE 黄金四大指标' },
              // Signal 1: Latency
              h('div', { className: 'sre-golden-card', 'data-tone': latencyTone },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { className: 'sre-golden-label' }, '① LATENCY · 响应延迟'),
                  h('span', { className: 'sre-badge', 'data-tone': latencyTone }, currentNode?.online ? 'RTT / Probe' : 'OFFLINE'),
                ),
                h('div', { className: 'sre-golden-hero' },
                  h('div', { className: 'sre-golden-val' },
                    currentNode?.online ? rttMs : '—',
                    h('span', { className: 'sre-golden-unit' }, 'ms')),
                  h(Sparkline, { points: history.map(p => p.latencyMs), tone: latencyTone }),
                ),
                h('div', { className: 'sre-submetrics' },
                  h('span', null, `沙箱内探针耗时: ${metrics['golden.latency_ms'] ?? '—'} ms`),
                  h('span', null, `运行时长: ${metrics['sys.uptime_hours'] ?? '—'} h`),
                ),
              ),

              // Signal 2: Traffic
              h('div', { className: 'sre-golden-card', 'data-tone': 'ok' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { className: 'sre-golden-label' }, '② TRAFFIC · 流量与连接'),
                  h('span', { className: 'sre-badge', 'data-tone': 'info' }, `监听 ${listenSocks} 端口`),
                ),
                h('div', { className: 'sre-golden-hero' },
                  h('div', { className: 'sre-golden-val' },
                    currentNode?.online ? trafficConns : '—',
                    h('span', { className: 'sre-golden-unit' }, '活跃连接')),
                  h(Sparkline, { points: history.map(p => p.trafficConns + p.listeningSockets), tone: 'ok' }),
                ),
                h('div', { className: 'sre-submetrics' },
                  h('span', null, `↓ RX ${rxKbps} KB/s`),
                  h('span', null, `↑ TX ${txKbps} KB/s`),
                ),
              ),

              // Signal 3: Errors
              h('div', { className: 'sre-golden-card', 'data-tone': errTone },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { className: 'sre-golden-label' }, '③ ERRORS · 异常与风险信号'),
                  h('span', { className: 'sre-badge', 'data-tone': errTone },
                    errorSignals === 0 ? '0 异常错误' : `${errorSignals} 项异常`),
                ),
                h('div', { className: 'sre-golden-hero' },
                  h('div', { className: 'sre-golden-val' },
                    currentNode?.online ? errorSignals : '—',
                    h('span', { className: 'sre-golden-unit' }, '错误信号')),
                  h(Sparkline, { points: history.map(p => p.errors), tone: errTone }),
                ),
                h('div', { className: 'sre-submetrics' },
                  h('span', null, `僵尸进程: ${metrics['errors.zombie_procs'] ?? 0}`),
                  h('span', null, `失败探针: ${metrics['errors.failed_probes'] ?? 0}`),
                  h('span', null, `挂起审批: ${pendingApprovals}`),
                ),
              ),

              // Signal 4: Saturation
              h('div', { className: 'sre-golden-card', 'data-tone': satTone },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { className: 'sre-golden-label' }, '④ SATURATION · 资源饱和度'),
                  h('span', { className: 'sre-badge', 'data-tone': satTone }, `峰值 ${satMax}%`),
                ),
                h('div', { className: 'sre-mini-bars' },
                  [
                    { label: 'CPU', val: cpuPct, warn: 75, crit: 90 },
                    { label: '内存', val: memPct, warn: 80, crit: 92 },
                    { label: '磁盘', val: diskPct, warn: 80, crit: 90 },
                    { label: 'Inode', val: inodePct, warn: 75, crit: 90 },
                  ].map(row => h('div', { key: row.label, className: 'sre-mini-bar-row' },
                    h('span', { className: 'sre-muted' }, row.label),
                    h('div', { className: 'sre-meter' },
                      h('span', { style: { width: `${Math.min(100, Math.max(2, row.val))}%`, background: meterColor(row.val, row.warn, row.crit) } })),
                    h('span', { className: 'sre-mono', style: { textAlign: 'right' } }, `${row.val}%`),
                  )),
                ),
              ),
            ),

            // 2. Agent-Defined & Self-Evolving Watchboard Strip
            h('section', { className: 'sre-panel' },
              h('div', { className: 'sre-panel-head' },
                h('div', { className: 'sre-panel-title' },
                  h('span', null, '🧭 智能体盯盘探针矩阵'),
                  h('span', { className: 'sre-badge', 'data-tone': 'info' }, `大屏版本 v${cockpit?.version || 1}`),
                  h('span', { className: 'sre-muted' }, '（智能体发现监控盲区时会自动新增探针卡片，人类可锁定或回滚）'),
                ),
                h('button', {
                  type: 'button',
                  className: 'sre-btn',
                  onClick: () => setShowHistoryStrip(!showHistoryStrip),
                }, showHistoryStrip ? '收起版本记录' : `版本回滚 (${(data?.cockpitHistory || []).length})`),
              ),
              h('div', { className: 'sre-watch-grid' },
                customWidgets.map((w) => {
                  const rawVal = metrics[w.metricKey] ?? currentNode?.snapshot?.customProbes?.[w.metricKey]?.value
                  const num = typeof rawVal === 'number' ? rawVal : null
                  let tone = 'ok'
                  if (num !== null && typeof w.critThreshold === 'number' && num >= w.critThreshold) tone = 'err'
                  else if (num !== null && typeof w.warnThreshold === 'number' && num >= w.warnThreshold) tone = 'warn'
                  return h('div', {
                    key: w.id,
                    style: {
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '0.5px solid var(--dsw-alias-border-l1)',
                      background: 'var(--dsw-alias-bg-base)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                    },
                  },
                  h('div', { style: { minWidth: 0 } },
                    h('div', { style: { fontSize: '12px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '5px' } },
                      h('span', null, w.title),
                      w.definedBy === 'agent' ? h('span', { className: 'sre-badge', 'data-tone': 'info' }, 'AI自进化') : null,
                    ),
                    h('div', { className: 'sre-muted', style: { fontSize: '11px' } },
                      `${w.metricKey}${w.warnThreshold !== null ? ` · 阈值 ${w.warnThreshold}/${w.critThreshold ?? '-'}` : ''}`),
                  ),
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                    h('span', { className: 'sre-badge', 'data-tone': tone, style: { fontSize: '13px', fontWeight: 600, padding: '3px 8px' } },
                      rawVal !== undefined && rawVal !== null ? `${rawVal}${w.unit || ''}` : 'N/A'),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      style: { padding: '3px 6px', fontSize: '11px' },
                      title: w.lockedByHuman ? '已锁定，点击解锁' : '锁定防止 AI 覆盖',
                      disabled: busy,
                      onClick: () => handleAction(w.lockedByHuman ? '解锁指标卡' : '锁定指标卡', async () => {
                        await callRpc('evolve-cockpit', {
                          rationale: `${w.lockedByHuman ? '解锁' : '锁定'}指标卡 ${w.title}`,
                          operations: [{ kind: 'toggle_lock_widget', widgetId: w.id, locked: !w.lockedByHuman }],
                        })
                      }),
                    }, w.lockedByHuman ? '🔒' : '🔓'),
                  ))
                }),
              ),
              showHistoryStrip ? h('div', { style: { marginTop: '12px', paddingTop: '10px', borderTop: '0.5px solid var(--dsw-alias-border-l1)', display: 'grid', gap: '6px' } },
                (data?.cockpitHistory || []).slice(0, 6).map(rev => h('div', {
                  key: rev.version,
                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', gap: '8px' },
                },
                h('span', null, h('strong', null, `v${rev.version}`), ` (${rev.actor}) — ${rev.rationale}`),
                rev.version !== cockpit?.version
                  ? h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      style: { padding: '2px 8px', fontSize: '11px' },
                      disabled: busy,
                      onClick: () => handleAction(`回滚大屏至 v${rev.version}`, async () => {
                        await callRpc('rollback-cockpit', { targetVersion: rev.version })
                        return `已回滚监控大屏至 v${rev.version}`
                      }),
                    }, '回滚至此版')
                  : h('span', { className: 'sre-badge', 'data-tone': 'ok' }, '当前版本'))),
              ) : null,
            ),

            // 3. Split War-Room: Active Incidents & On-Call Triage (Left) + Live Feishu Chat Stream (Right)
            h('div', { className: 'sre-warroom' },
              // LEFT: Active Incidents & Triage Board
              h('section', { className: 'sre-panel' },
                h('div', { className: 'sre-panel-head' },
                  h('div', { className: 'sre-panel-title' },
                    h('span', null, '🚨 当前故障与运维处置工作台'),
                    h('span', { className: 'sre-badge', 'data-tone': data?.activeIncidentsCount > 0 ? 'err' : 'ok' },
                      data?.activeIncidentsCount > 0 ? `${data.activeIncidentsCount} 活跃` : '无活跃故障'),
                  ),
                  h('div', { style: { display: 'flex', gap: '6px' } },
                    h('button', {
                      type: 'button',
                      className: `sre-btn ${incidentFilter === 'active' ? 'sre-btn-primary' : ''}`,
                      style: { padding: '3px 9px', fontSize: '11.5px' },
                      onClick: () => setIncidentFilter('active'),
                    }, '仅看活跃/告警'),
                    h('button', {
                      type: 'button',
                      className: `sre-btn ${incidentFilter === 'all' ? 'sre-btn-primary' : ''}`,
                      style: { padding: '3px 9px', fontSize: '11.5px' },
                      onClick: () => setIncidentFilter('all'),
                    }, `全部记录 (${allTickets.length})`),
                  ),
                ),

                // Quick manual SRE command bar
                h('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } },
                  h('input', {
                    className: 'sre-input',
                    placeholder: '直接向运维智能体下达排查或变更任务（支持自由推理、取证与按需创建 DSH 会话）...',
                    value: manualPrompt,
                    onChange: e => setManualPrompt(e.target.value),
                    onKeyDown: (e) => {
                      if (e.key === 'Enter' && manualPrompt.trim() && !busy) {
                        const text = manualPrompt.trim()
                        setManualPrompt('')
                        void handleAction('派发运维智能体任务', async () => {
                          const r = await callRpc('dispatch-ticket', { sandboxId: currentNode?.id, title: text })
                          return `运维单 ${r.ticketId} 已派发处理`
                        })
                      }
                    },
                  }),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy || !manualPrompt.trim(),
                    onClick: () => {
                      const text = manualPrompt.trim()
                      setManualPrompt('')
                      void handleAction('派发运维智能体任务', async () => {
                        const r = await callRpc('dispatch-ticket', { sandboxId: currentNode?.id, title: text })
                        return `运维单 ${r.ticketId} 已派发处理`
                      })
                    },
                  }, '立即派发'),
                ),

                postmortemPreview ? h('div', {
                  style: {
                    marginBottom: '12px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '0.5px solid var(--dsw-alias-link)',
                    background: 'var(--dsw-alias-bg-base)',
                  },
                },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' } },
                  h('strong', { style: { fontSize: '12px' } }, `📑 事后复盘报告 (${postmortemPreview.bundle?.ticketId})`),
                  h('button', { type: 'button', className: 'sre-btn', style: { padding: '2px 8px', fontSize: '11px' }, onClick: () => setPostmortemPreview(null) }, '关闭预览'),
                ),
                h('pre', { className: 'sre-code', style: { padding: '10px', whiteSpace: 'pre-wrap', maxHeight: '240px', overflow: 'auto', margin: 0 } },
                  postmortemPreview.markdown)) : null,

                h('div', { className: 'sre-incident-list' },
                  visibleTickets.length === 0
                    ? h('div', { className: 'sre-muted', style: { padding: '20px 8px', textAlign: 'center' } },
                      incidentFilter === 'active'
                        ? '🟢 当前无活跃故障或待办告警。点击右上角「全部记录」可查看历史已闭环运维单。'
                        : '暂无运维单记录。在飞书群发消息/截图或点击右上角「演练告警」即可实时联动。')
                    : visibleTickets.slice(0, 12).map((tk) => {
                      const sev = tk.diagnosis?.severity || (tk.status === 'awaiting_approval' ? 'warning' : 'normal')
                      const sevLabel = sev === 'critical' ? 'P0 CRITICAL' : (sev === 'warning' ? 'P1 WARNING' : 'INFO')
                      const sevTone = sev === 'critical' ? 'err' : (sev === 'warning' ? 'warn' : 'ok')
                      const linkedApproval = tk.diagnosis?.approvalId ? approvalsById[tk.diagnosis.approvalId] : null
                      const steps = tk.diagnosis?.executedSteps || []
                      const isExpanded = Boolean(expandedTickets[tk.id])

                      return h('div', { key: tk.id, className: 'sre-incident-card', 'data-sev': sev },
                        // Top metadata line
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' } },
                          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                            h('span', { className: 'sre-badge', 'data-tone': sevTone }, sevLabel),
                            h('strong', { style: { fontSize: '13px' } }, tk.title),
                          ),
                          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                            h('span', {
                              className: 'sre-badge',
                              'data-tone': tk.status === 'resolved' ? 'ok' : (tk.status === 'awaiting_approval' ? 'warn' : 'info'),
                            }, tk.status),
                            h('span', { className: 'sre-muted sre-mono', style: { fontSize: '11px' } },
                              `${tk.source} · ${String(tk.createdAt || '').slice(11, 19)}`),
                          ),
                        ),

                        // Root cause / AI response
                        tk.diagnosis?.rootCause
                          ? h('div', { style: { fontSize: '12.5px', whiteSpace: 'pre-wrap' } }, tk.diagnosis.rootCause)
                          : (tk.diagnosis?.note ? h('div', { className: 'sre-muted' }, tk.diagnosis.note) : null),

                        // Inline Human Approval Bar right inside the incident card!
                        linkedApproval && (linkedApproval.status === 'pending' || linkedApproval.status === 'awaiting_second_approver')
                          ? h('div', { className: 'sre-approval-inline' },
                            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                              h('strong', { style: { fontSize: '12px' } },
                                linkedApproval.requireFourEyes
                                  ? `🔒 防锁死双人四眼护栏 (${(linkedApproval.confirmations || []).length}/2 已签)`
                                  : `🛡️ 待批准执行受控变更 (${linkedApproval.riskTier})`),
                              h('span', { className: 'sre-code' }, linkedApproval.id),
                            ),
                            h('div', { className: 'sre-code', style: { padding: '6px 8px' } }, linkedApproval.command),
                            linkedApproval.blastRadius
                              ? h('div', { className: 'sre-muted', style: { fontSize: '11px' } }, `影响范围：${linkedApproval.blastRadius}`)
                              : null,
                            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
                              h('input', {
                                className: 'sre-input',
                                style: { flex: '1 1 180px' },
                                placeholder: '可选：审批备注或驳回指点意见（智能体将即时读取续跑）',
                                value: approvalNotes[linkedApproval.id] || '',
                                onChange: e => setApprovalNotes({ ...approvalNotes, [linkedApproval.id]: e.target.value }),
                              }),
                              h('button', {
                                type: 'button',
                                className: 'sre-btn sre-btn-success',
                                disabled: busy,
                                onClick: () => handleAction('批准执行指令', async () => {
                                  const r = await callRpc('decide-approval', {
                                    approvalId: linkedApproval.id,
                                    decision: 'approve',
                                    comment: approvalNotes[linkedApproval.id] || '',
                                  })
                                  return r.message
                                }),
                              }, '✅ 批准放行'),
                              h('button', {
                                type: 'button',
                                className: 'sre-btn sre-btn-danger',
                                disabled: busy,
                                onClick: () => handleAction('驳回指令并指点智能体', async () => {
                                  const r = await callRpc('decide-approval', {
                                    approvalId: linkedApproval.id,
                                    decision: 'reject',
                                    comment: approvalNotes[linkedApproval.id] || '',
                                  })
                                  return r.message
                                }),
                              }, '✖ 驳回'),
                            ),
                          )
                          : null,

                        // Collapsible L0 Evidence Trail
                        isExpanded && steps.length > 0
                          ? h('div', { style: { padding: '8px 10px', borderRadius: '7px', background: 'var(--dsw-alias-bg-layer-1)', display: 'grid', gap: '4px' } },
                            steps.map((s, idx) => h('div', { key: idx, className: 'sre-mono', style: { fontSize: '11px' } },
                              `${s.ok === false ? '✕' : '✓'} ${s.command} → ${String(s.stdout || '').slice(0, 120)}`)))
                          : null,

                        // Bottom Action & Telemetry Bar (with 1-click DSH Independent Ops Conversation Jump!)
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '4px', borderTop: '0.5px solid var(--dsw-alias-border-l1)' } },
                          h('div', { className: 'sre-muted', style: { fontSize: '11px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' } },
                            h('span', { className: 'sre-mono' }, tk.id),
                            tk.diagnosis?.model ? h('span', null, `🤖 ${tk.diagnosis.model}`) : null,
                            tk.tokenUsage ? h('span', null, `${tk.tokenUsage.totalTokens.toLocaleString('en-US')} tok`) : null,
                            tk.diagnosis?.evolvedCockpitVersion ? h('span', { style: { color: 'var(--dsw-alias-link)' } }, `✨ 进化大屏 → v${tk.diagnosis.evolvedCockpitVersion}`) : null,
                          ),
                          h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                            steps.length > 0
                              ? h('button', {
                                  type: 'button',
                                  className: 'sre-btn',
                                  style: { padding: '3px 8px', fontSize: '11px' },
                                  onClick: () => setExpandedTickets({ ...expandedTickets, [tk.id]: !isExpanded }),
                                }, isExpanded ? '收起证据' : `取证轨迹 (${steps.length})`)
                              : null,
                            h('button', {
                              type: 'button',
                              className: 'sre-btn',
                              style: { padding: '3px 8px', fontSize: '11px' },
                              disabled: busy,
                              onClick: () => handleAction(`导出 ${tk.id} 复盘`, async () => {
                                const pm = await callRpc('export-postmortem', { ticketId: tk.id })
                                setPostmortemPreview(pm)
                                return `已生成 ${tk.id} 脱敏复盘报告`
                              }),
                            }, '📑 复盘'),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-primary',
                              style: { padding: '3px 9px', fontSize: '11.5px' },
                              disabled: busy,
                              onClick: () => void jumpToDshOpsSession({ ticketId: tk.id }),
                            }, tk.dshSessionId ? '💬 打开 DSH 运维对话' : '💬 在独立目录开启 DSH 协同对话'),
                          ),
                        ),
                      )
                    }),
                ),
              ),

              // RIGHT: Live Feishu Group Conversation Stream (原始需求：群对话流实时展示与一键转 DSH 对话)
              h('section', { className: 'sre-panel' },
                h('div', { className: 'sre-panel-head' },
                  h('div', { className: 'sre-panel-title' },
                    h('span', null, '💬 飞书群实时对话流'),
                    h('span', { className: 'sre-badge', 'data-tone': 'info' }, `${feishuStream.length} 条消息`),
                  ),
                  h('span', { className: 'sre-muted', style: { fontSize: '11px' } }, '群聊原话 / 截图 / 智能体回复实时同步'),
                ),

                h('div', { className: 'sre-chat-feed' },
                  feishuStream.length === 0
                    ? h('div', { className: 'sre-muted', style: { padding: '26px 10px', textAlign: 'center' } },
                      '等待飞书群消息流入… 接入飞书事件订阅后，群内的日常对话、报错截图与智能体回复卡片都会在此实时滚动呈现，且任意消息均可一键转入 DSH 独立工作区会话跟进。')
                    : [...feishuStream].reverse().map((msg) => {
                      const isBot = msg.direction === 'outbound'
                      const actionBadge = isBot
                        ? { text: '卡片回复', tone: 'info' }
                        : (msg.agentAction === 'silent'
                            ? { text: '静音跳过闲聊', tone: undefined }
                            : (msg.agentAction === 'awaiting_approval'
                                ? { text: '待人工审批', tone: 'warn' }
                                : (msg.agentAction === 'command'
                                    ? { text: '群指令', tone: 'info' }
                                    : { text: '已介入处理', tone: 'ok' })))

                      return h('div', { key: msg.id, className: 'sre-chat-item', 'data-dir': msg.direction },
                        h('div', { className: 'sre-chat-meta' },
                          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                            h('span', { className: 'sre-avatar' }, isBot ? 'AI' : String(msg.senderName || 'U').slice(0, 2).toUpperCase()),
                            h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '12px' } }, msg.senderName),
                            msg.imageKeys?.length > 0
                              ? h('span', { className: 'sre-badge', 'data-tone': 'info' }, `🖼️ ${msg.imageKeys.length} 张图片`)
                              : null,
                          ),
                          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                            h('span', { className: 'sre-badge', 'data-tone': actionBadge.tone }, actionBadge.text),
                            h('span', { className: 'sre-mono' }, String(msg.createdAt || '').slice(11, 19)),
                          ),
                        ),
                        h('div', { style: { fontSize: '12.5px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, msg.contentText),
                        !isBot
                          ? h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' } },
                            h('span', { className: 'sre-muted sre-mono', style: { fontSize: '10.5px' } },
                              `${msg.chatId}${msg.ticketId ? ` → ${msg.ticketId}` : ''}`),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn',
                              style: { padding: '2px 8px', fontSize: '11px' },
                              disabled: busy,
                              onClick: () => void jumpToDshOpsSession({
                                ticketId: msg.ticketId || '',
                                feishuRecordId: msg.id,
                              }),
                            }, msg.dshSessionId ? '💬 打开关联 DSH 对话' : '💬 转入 DSH 对话跟进'),
                          )
                          : null,
                      )
                    }),
                ),
              ),
            ),
          )
        }

        // ── TAB 2: Orthogonal Guardrails, Approvals & Hash-Chain Audit ────────
        const renderGuardrailsTab = () => {
          const approvals = data?.approvals || []
          const chainStatus = data?.auditChainStatus || { valid: true, totalEvents: 0 }
          const lifecycleEvents = data?.lifecycleEvents || []

          return h('div', { className: 'sre-two-col' },
            h('div', { className: 'sre-panel' },
              h('div', { className: 'sre-panel-head' },
                h('h2', { className: 'sre-panel-title' },
                  '🛡️ 工具边界审批门禁 (支持审批后原会话唤醒续跑)',
                ),
                h('span', { className: 'sre-badge', 'data-tone': pendingApprovals > 0 ? 'warn' : 'ok' },
                  `${pendingApprovals} 待审批`),
              ),
              h('div', { className: 'sre-incident-list' },
                approvals.length === 0
                  ? h('div', { className: 'sre-muted' }, '当前无挂起的高危写操作。只读 L0 命令无感直通，写操作在此拦截并保持智能体上下文挂起。')
                  : approvals.map(apr => h('div', { key: apr.id, className: 'sre-chat-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
                      h('strong', null, `${apr.id} · ${apr.targetRef}`),
                      h('span', {
                        className: 'sre-badge',
                        'data-tone': apr.status === 'approved' ? 'ok' : ((apr.status === 'pending' || apr.status === 'awaiting_second_approver') ? 'warn' : 'err'),
                      }, `${apr.riskTier} · ${apr.status}${apr.requireFourEyes ? ` (四眼 ${(apr.confirmations || []).length}/2)` : ''}`),
                    ),
                    h('div', { className: 'sre-code', style: { padding: '6px 8px', margin: '4px 0' } }, apr.command),
                    h('div', { className: 'sre-muted' }, `原因：${apr.reason}`),
                    apr.blastRadius ? h('div', { className: 'sre-muted', style: { fontSize: '11px' } }, `影响范围：${apr.blastRadius}`) : null,
                    apr.snapshotDiff ? h('div', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-link)' } }, `前后状态快照 Diff：${apr.snapshotDiff.summary}`) : null,
                    (apr.status === 'pending' || apr.status === 'awaiting_second_approver')
                      ? h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' } },
                        h('input', {
                          className: 'sre-input',
                          style: { flex: '1 1 180px' },
                          placeholder: '审批备注或驳回指点意见',
                          value: approvalNotes[apr.id] || '',
                          onChange: e => setApprovalNotes({ ...approvalNotes, [apr.id]: e.target.value }),
                        }),
                        h('button', {
                          type: 'button',
                          className: 'sre-btn sre-btn-success',
                          disabled: busy,
                          onClick: () => handleAction('批准执行', async () => {
                            const r = await callRpc('decide-approval', { approvalId: apr.id, decision: 'approve', comment: approvalNotes[apr.id] || '' })
                            return r.message
                          }),
                        }, '✅ 批准并唤醒智能体'),
                        h('button', {
                          type: 'button',
                          className: 'sre-btn sre-btn-danger',
                          disabled: busy,
                          onClick: () => handleAction('驳回指令', async () => {
                            const r = await callRpc('decide-approval', { approvalId: apr.id, decision: 'reject', comment: approvalNotes[apr.id] || '' })
                            return r.message
                          }),
                        }, '✖ 驳回'),
                      )
                      : null,
                  )),
              ),
            ),

            h('div', { className: 'sre-panel' },
              h('div', { className: 'sre-panel-head' },
                h('h2', { className: 'sre-panel-title' }, '⛓️ SHA-256 哈希链不可抵赖审计流'),
                h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
                  h('span', { className: 'sre-badge', 'data-tone': chainStatus.valid ? 'ok' : 'err' },
                    chainStatus.valid ? `链完整 (${chainStatus.totalEvents} 条)` : '⚠️ 篡改告警'),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    style: { padding: '2px 8px', fontSize: '11px' },
                    disabled: busy,
                    onClick: () => handleAction('归档今日不可变审计文件', async () => {
                      const r = await callRpc('archive-audit', {})
                      return `已归档 ${r.archived.manifest.eventCount} 条审计记录并完成 SHA-256 交叉校验`
                    }),
                  }, '归档今日 JSONL'),
                ),
              ),
              h('div', { className: 'sre-chat-feed', style: { maxHeight: '520px' } },
                lifecycleEvents.map(ev => h('div', { key: ev.seq, className: 'sre-chat-item' },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px' } },
                    h('strong', null, `#${ev.seq} ${ev.action}`),
                    h('span', { className: 'sre-muted sre-mono' }, `${ev.actor.id} · ${String(ev.createdAt || '').slice(11, 19)}`),
                  ),
                  h('div', { className: 'sre-muted sre-mono', style: { fontSize: '11px' } },
                    `target=${ev.target.ref || '-'} · hash=${ev.hash.slice(0, 16)}…`),
                )),
              ),
            ),
          )
        }

        // ── TAB 3: Config (Model, Independent Workspace, Sandbox, Feishu) & Distilled Memory ──
        const renderSettingsTab = () => {
          if (!draftSettings) return null
          const sbs = draftSettings.sandboxes || []
          const feishu = draftSettings.feishu || {}
          const learning = data?.learning || { envFacts: [], cases: [], runbooks: [] }
          const targets = data?.targets || []
          const pendingFacts = (data?.targetFacts || []).filter(f => f.status === 'candidate' || f.status === 'conflict')

          const updateSandboxRow = (idx, patch) => {
            setDraftSettings({
              ...draftSettings,
              sandboxes: sbs.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
            })
          }

          return h('div', { style: { display: 'grid', gap: '16px' } },
            // 1. Model Selection, Independent DSH Workspace & Patrol Policy
            h('div', { className: 'sre-panel' },
              h('div', { className: 'sre-panel-head' },
                h('h2', { className: 'sre-panel-title' }, '1. 运维智能体模型自选、DSH 独立工作目录与巡检策略'),
              ),
              h('div', { className: 'sre-form-grid' },
                h('div', { className: 'sre-field' },
                  h('label', null, '驾驶舱专属多模态/推理模型（支持独立于 DSH 默认会话自选）'),
                  h('select', {
                    className: 'sre-select',
                    value: currentModelValue,
                    onChange: e => onQuickModelChange(e.target.value),
                  }, modelOptions.map(opt => h('option', { key: opt.value, value: opt.value }, opt.label))),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '飞书需求转 DSH 会话的独立工作目录 (与研发代码仓物理隔离)'),
                  h('input', {
                    className: 'sre-input',
                    placeholder: data?.opsWorkspaceDir || '留空默认使用 ~/.dsh/ops-workspaces/feishu-ops',
                    value: draftSettings.opsWorkspaceDir || '',
                    onChange: e => setDraftSettings({ ...draftSettings, opsWorkspaceDir: e.target.value }),
                  }),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '飞书运维需求自动创建独立工作区 DSH 对话'),
                  h('select', {
                    className: 'sre-select',
                    value: draftSettings.autoCreateDshSession === false ? 'off' : 'on',
                    onChange: e => setDraftSettings({ ...draftSettings, autoCreateDshSession: e.target.value !== 'off' }),
                  },
                  h('option', { value: 'on' }, 'on — 收到飞书需求即准备独立目录会话，随时一键介入协同（推荐）'),
                  h('option', { value: 'off' }, 'off — 仅在点击「打开 DSH 运维对话」时按需创建'),
                  ),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '监控告警与巡检准入模式'),
                  h('select', {
                    className: 'sre-select',
                    value: draftSettings.admissionMode,
                    onChange: e => setDraftSettings({ ...draftSettings, admissionMode: e.target.value }),
                  },
                  h('option', { value: 'off' }, 'off — 关闭被动告警（仅响应飞书消息）'),
                  h('option', { value: 'observe' }, 'observe — 观察模式（记录到监控大屏，不自动推群）'),
                  h('option', { value: 'auto' }, 'auto — 自动响应模式（自动排障并推送飞书卡片）'),
                  ),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '白名单群内未 @ 消息由智能体自主判断是否接话'),
                  h('select', {
                    className: 'sre-select',
                    value: feishu.demandAutoAdmit === false ? 'off' : 'on',
                    onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, demandAutoAdmit: e.target.value !== 'off' } }),
                  },
                  h('option', { value: 'on' }, 'on — 开启（日常闲聊自动静音跳过，运维诉求主动接话）'),
                  h('option', { value: 'off' }, 'off — 仅 @机器人 或私聊才响应（群聊仍展示在对话流）'),
                  ),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '静默巡检周期（秒） / 外部告警 Token'),
                  h('div', { style: { display: 'flex', gap: '8px' } },
                    h('input', {
                      type: 'number',
                      min: 30,
                      className: 'sre-input',
                      style: { width: '95px' },
                      value: draftSettings.patrolIntervalSec,
                      onChange: e => setDraftSettings({ ...draftSettings, patrolIntervalSec: Number(e.target.value) || 180 }),
                    }),
                    h('input', {
                      type: 'password',
                      className: 'sre-input',
                      placeholder: 'X-Ops-Alert-Token',
                      value: draftSettings.alertWebhookSecret || '',
                      onChange: e => setDraftSettings({ ...draftSettings, alertWebhookSecret: e.target.value }),
                    }),
                  ),
                ),
              ),
            ),

            // 2. Sandbox Fleet & Feishu Residency
            h('div', { className: 'sre-two-col' },
              h('div', { className: 'sre-panel' },
                h('div', { className: 'sre-panel-head' },
                  h('h2', { className: 'sre-panel-title' }, '2. 独立容器 / VM 沙箱节点集群'),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    onClick: () => setDraftSettings({
                      ...draftSettings,
                      sandboxes: [
                        ...sbs,
                        { id: `sandbox-${Date.now().toString().slice(-4)}`, name: '新沙箱节点', kind: 'vm', endpointUrl: 'http://127.0.0.1:18791', sharedSecret: '', enabled: true },
                      ],
                    }),
                  }, '+ 新增节点'),
                ),
                h('div', { className: 'sre-incident-list' },
                  sbs.map((sb, idx) => h('div', { key: sb.id, className: 'sre-chat-item' },
                    h('div', { className: 'sre-form-grid' },
                      h('div', { className: 'sre-field' },
                        h('label', null, '节点名称'),
                        h('input', { className: 'sre-input', value: sb.name, onChange: e => updateSandboxRow(idx, { name: e.target.value }) }),
                      ),
                      h('div', { className: 'sre-field' },
                        h('label', null, '形态'),
                        h('select', { className: 'sre-select', value: sb.kind, onChange: e => updateSandboxRow(idx, { kind: e.target.value }) },
                          h('option', { value: 'container' }, 'Container 容器'),
                          h('option', { value: 'vm' }, 'VM 虚拟机')),
                      ),
                      h('div', { className: 'sre-field' },
                        h('label', null, 'Endpoint URL'),
                        h('input', { className: 'sre-input', value: sb.endpointUrl, onChange: e => updateSandboxRow(idx, { endpointUrl: e.target.value }) }),
                      ),
                      h('div', { className: 'sre-field' },
                        h('label', null, 'HMAC 共享密钥'),
                        h('input', { type: 'password', className: 'sre-input', value: sb.sharedSecret, onChange: e => updateSandboxRow(idx, { sharedSecret: e.target.value }) }),
                      ),
                    ),
                  )),
                ),
              ),

              h('div', { className: 'sre-panel' },
                h('div', { className: 'sre-panel-head' },
                  h('h2', { className: 'sre-panel-title' }, '3. 飞书机器人入驻凭证'),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    disabled: busy,
                    onClick: () => handleAction('发送飞书连通性测试卡片', async () => {
                      const r = await callRpc('test-feishu', {})
                      return r.delivered ? `已通过 ${r.channel} 送达飞书` : `演练完成 (${r.channel})`
                    }),
                  }, '发送测试卡片'),
                ),
                h('div', { className: 'sre-form-grid' },
                  h('div', { className: 'sre-field' },
                    h('label', null, 'App ID'),
                    h('input', { className: 'sre-input', placeholder: 'cli_xxx', value: feishu.appId || '', onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, appId: e.target.value } }) }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, 'App Secret'),
                    h('input', { type: 'password', className: 'sre-input', value: feishu.appSecret || '', onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, appSecret: e.target.value } }) }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, 'Verification Token'),
                    h('input', { className: 'sre-input', value: feishu.verificationToken || '', onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, verificationToken: e.target.value } }) }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '默认汇报群 Chat ID'),
                    h('input', { className: 'sre-input', placeholder: 'oc_xxx', value: feishu.defaultChatId || '', onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, defaultChatId: e.target.value } }) }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '白名单发送人 OpenID（逗号分隔）'),
                    h('input', {
                      className: 'sre-input',
                      value: Array.isArray(feishu.allowedOpenIds) ? feishu.allowedOpenIds.join(', ') : '',
                      onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, allowedOpenIds: e.target.value.split(',').map(s => s.trim()).filter(Boolean) } }),
                    }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '白名单群 Chat ID（逗号分隔）'),
                    h('input', {
                      className: 'sre-input',
                      value: Array.isArray(feishu.allowedChatIds) ? feishu.allowedChatIds.join(', ') : '',
                      onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, allowedChatIds: e.target.value.split(',').map(s => s.trim()).filter(Boolean) } }),
                    }),
                  ),
                ),
                h('div', { style: { marginTop: '14px' } },
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy,
                    onClick: () => handleAction('保存驾驶舱配置', async () => {
                      const saved = await callRpc('save-settings', { patch: draftSettings })
                      setDraftSettings(saved)
                      return '所有配置已持久化生效'
                    }),
                  }, '保存全部配置'),
                ),
              ),
            ),

            // 3. Compact Collapsible Environment Memory & Knowledge Distillation Drawer (Tucked cleanly away from Big-Screen)
            h('div', { className: 'sre-panel' },
              h('div', { className: 'sre-panel-head', style: { marginBottom: showMemoryDrawer ? '12px' : 0 } },
                h('div', { className: 'sre-panel-title' },
                  h('span', null, '🧠 智能体沉淀的环境拓扑记忆、运维铁律与预案'),
                  h('span', { className: 'sre-badge' },
                    `拓扑 ${targets.length} · 铁律 ${learning.envFacts.length} · 案例 ${learning.cases.length} · SOP ${learning.runbooks.length}`),
                  pendingFacts.length > 0
                    ? h('span', { className: 'sre-badge', 'data-tone': 'warn' }, `${pendingFacts.length} 项待确认记忆`)
                    : null,
                ),
                h('button', {
                  type: 'button',
                  className: 'sre-btn',
                  onClick: () => setShowMemoryDrawer(!showMemoryDrawer),
                }, showMemoryDrawer ? '收起记忆面板' : '展开查看 / 人工补充铁律'),
              ),

              showMemoryDrawer ? h('div', { className: 'sre-two-col' },
                h('div', { style: { display: 'grid', gap: '8px' } },
                  pendingFacts.map(fc => h('div', { key: fc.id, className: 'sre-chat-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
                      h('strong', null, `${fc.subjectName} · ${fc.factKey} = ${JSON.stringify(fc.factValue)}`),
                      h('span', { className: 'sre-badge', 'data-tone': fc.status === 'conflict' ? 'err' : 'warn' }, fc.status),
                    ),
                    h('div', { style: { display: 'flex', gap: '6px' } },
                      h('button', {
                        type: 'button',
                        className: 'sre-btn sre-btn-primary',
                        style: { padding: '2px 8px', fontSize: '11px' },
                        onClick: () => handleAction('确认拓扑记忆', () => callRpc('review-target-fact', { factId: fc.id, decision: 'verify' })),
                      }, '确认采纳'),
                      h('button', {
                        type: 'button',
                        className: 'sre-btn sre-btn-danger',
                        style: { padding: '2px 8px', fontSize: '11px' },
                        onClick: () => handleAction('忽略候选记忆', () => callRpc('review-target-fact', { factId: fc.id, decision: 'reject' })),
                      }, '忽略'),
                    ),
                  )),
                  learning.envFacts.map(f => h('div', { key: f.id, className: 'sre-chat-item' },
                    h('div', { style: { fontSize: '12px' } }, `📌 ${f.ruleText}`),
                  )),
                  targets.map(tg => h('div', { key: tg.id, className: 'sre-chat-item' },
                    h('div', { style: { fontSize: '12px' } }, `🗺️ [${tg.kind}] ${tg.name} (${tg.env}) — 别名: ${(tg.aliases || []).join(', ') || '无'}`),
                  )),
                ),

                h('div', { style: { display: 'grid', gap: '8px', alignContent: 'start' } },
                  h('select', { className: 'sre-select', value: learnKind, onChange: e => setLearnKind(e.target.value) },
                    h('option', { value: 'env_fact' }, '录入运维禁忌铁律 / 环境约定'),
                    h('option', { value: 'case_lesson' }, '录入排障纠偏经验')),
                  learnKind === 'env_fact'
                    ? h('textarea', {
                        className: 'sre-textarea',
                        placeholder: '也可直接在飞书发 /teach <规则> 或在 DSH 会话里口头告诉智能体…',
                        value: learnForm.ruleText,
                        onChange: e => setLearnForm({ ...learnForm, ruleText: e.target.value }),
                      })
                    : h('div', { style: { display: 'grid', gap: '6px' } },
                        h('input', { className: 'sre-input', placeholder: '故障现象', value: learnForm.symptom, onChange: e => setLearnForm({ ...learnForm, symptom: e.target.value }) }),
                        h('textarea', { className: 'sre-textarea', placeholder: '处置要领', value: learnForm.humanCorrection, onChange: e => setLearnForm({ ...learnForm, humanCorrection: e.target.value }) }),
                      ),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy,
                    onClick: () => handleAction('保存运维记忆', async () => {
                      await callRpc('record-learning', { kind: learnKind, ...learnForm })
                      setLearnForm({ ...learnForm, ruleText: '', symptom: '', humanCorrection: '' })
                      return '已写入运维智能体记忆库'
                    }),
                  }, '保存至记忆库'),
                ),
              ) : null,
            ),
          )
        }

        const u = data?.tokenUsageToday

        return h('div', { className: 'sre-root' },
          h('style', null, STYLES),

          // Sticky SRE Top Command Bar (with Node Switcher + Live Independent Model Selector!)
          h('header', { className: 'sre-topbar' },
            h('div', { className: 'sre-brand' },
              h('button', {
                type: 'button',
                className: 'sre-btn',
                onClick: () => ctx.layout.selectPanel(null),
              }, `← ${t('backToChat')}`),
              h('h1', null, cockpit?.spec?.title || 'SRE 主动运维监控大屏'),
              h('span', { className: 'sre-beacon', 'data-status': globalStatus },
                h('span', { className: 'sre-dot' }),
                globalStatusLabel),
            ),

            h('div', { className: 'sre-controls' },
              // Node selector
              sandboxes.length > 0 ? h('select', {
                className: 'sre-select sre-select-compact',
                title: '切换监控沙箱节点',
                value: currentNode?.id || '',
                onChange: e => setSelectedSandboxId(e.target.value),
              }, sandboxes.map(s => h('option', { key: s.id, value: s.id }, `🖥 ${s.name} [${s.kind.toUpperCase()}]`))) : null,

              // Independent Cockpit Model Selector right on the Big-Screen!
              h('select', {
                className: 'sre-select sre-select-compact',
                title: '选择运维驾驶舱驱动模型（支持多模态视觉模型与推理模型）',
                disabled: busy,
                value: currentModelValue,
                onChange: e => onQuickModelChange(e.target.value),
              }, modelOptions.map(opt => h('option', { key: opt.value, value: opt.value }, `🤖 ${opt.label}`))),

              h('button', {
                type: 'button',
                className: 'sre-btn',
                disabled: busy || loading,
                onClick: () => void loadOverview(true),
              }, t('refresh')),
              h('button', {
                type: 'button',
                className: 'sre-btn',
                disabled: busy,
                onClick: () => handleAction('执行静默巡检', async () => {
                  const r = await callRpc('run-patrol', {})
                  return r.healthy ? '静默巡检通过：全部指标在正常水位，零打扰' : `发现 ${r.breaches.length} 项阈值越界，已介入`
                }),
              }, t('runPatrol')),
              h('button', {
                type: 'button',
                className: 'sre-btn sre-btn-primary',
                disabled: busy,
                onClick: () => handleAction('演练外部监控告警', async () => {
                  const r = await callRpc('simulate-alert', {
                    sandboxId: currentNode?.id,
                    title: 'Alertmanager: /var/log 日志空间快速增长告警',
                  })
                  return r.observeRecorded
                    ? `观察模式已记录候选单 ${r.ticketId}（切为 auto 可体验全自动排障）`
                    : `告警已由智能体接单处置 (${r.ticketId})`
                }),
              }, t('simAlert')),
            ),
          ),

          // Sub-bar: 3 Crisp SRE Views + Compact Telemetry Pill
          h('nav', { className: 'sre-nav', role: 'tablist' },
            h('div', { className: 'sre-tabs' },
              [
                {
                  id: 'screen',
                  label: t('tabScreen'),
                  badge: data?.activeIncidentsCount > 0 ? `${data.activeIncidentsCount} 活跃` : '黄金指标',
                  tone: data?.activeIncidentsCount > 0 ? 'err' : 'ok',
                },
                {
                  id: 'guardrails',
                  label: t('tabGuardrails'),
                  badge: pendingApprovals > 0 ? `${pendingApprovals} 待批` : '哈希链正常',
                  tone: pendingApprovals > 0 ? 'warn' : undefined,
                },
                {
                  id: 'settings',
                  label: t('tabSettings'),
                  badge: `${sandboxes.length} 节点`,
                },
              ].map(tab => h('button', {
                key: tab.id,
                type: 'button',
                role: 'tab',
                className: 'sre-tab',
                'aria-selected': String(activeTab === tab.id),
                onClick: () => setActiveTab(tab.id),
              },
              h('span', null, tab.label),
              tab.badge ? h('span', { className: 'sre-badge', 'data-tone': tab.tone }, tab.badge) : null)),
            ),
            u ? h('div', { className: 'sre-muted sre-mono', style: { fontSize: '11.5px', padding: '6px 0' } },
              `今日驾驶舱 ${u.events} 次调用 · ${u.totalTokens.toLocaleString('en-US')} tokens${u.workbuddyCredits > 0 ? ` · ${u.workbuddyCredits} 积分` : ''}`) : null,
          ),

          h('main', { className: 'sre-main' },
            notice ? h('div', { className: 'sre-toast' },
              h('span', null, notice),
              h('button', { type: 'button', className: 'sre-btn', style: { padding: '2px 8px', fontSize: '11px' }, onClick: () => setNotice('') }, '关闭'),
            ) : null,
            loading && !data ? h('div', { className: 'sre-muted' }, '正在连接隔离沙箱采集黄金四大指标与飞书实时消息流...') : null,
            activeTab === 'screen' && renderScreenTab(),
            activeTab === 'guardrails' && renderGuardrailsTab(),
            activeTab === 'settings' && renderSettingsTab(),
          ),
        )
      }
    }

    return {
      inject: ['slots', 'locale', 'layout', 'connection'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(LOCALE_NS, DICTIONARIES), 'feishu-ops-cockpit: locales')
        const t = ctx.locale.bind(LOCALE_NS)
        const MainCockpitPage = createClientComponent(ctx)

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: LOCALE_NS,
        }, MainCockpitPage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 35,
          locale: LOCALE_NS,
          label: () => t('navLabel'),
        }, SidebarCockpitIcon))

        ctx.effect(() => () => {
          try {
            if (ctx.layout?.panelInfo?.getSnapshot()?.activePanelId === PANEL_ID) {
              ctx.layout.selectPanel(null)
            }
          } catch {
            // ignore teardown races
          }
        }, 'feishu-ops-cockpit: leave panel on unload')
      },
    }
  },
})
