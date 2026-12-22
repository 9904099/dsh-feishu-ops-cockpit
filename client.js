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
        navLabel: '运维驾驶舱',
        backToChat: '返回会话',
        refresh: '刷新态势',
        runPatrol: '静默巡检',
        simAlert: '模拟告警演练',
        askAgentEvolve: '在会话中让 Agent 进化驾驶舱',
        tabCockpit: '自演进驾驶舱',
        tabOrchestration: '多步编排与资产目标',
        tabLearning: '人机交互学习',
        tabSecurity: '安全门禁与审批',
        tabConfig: '沙箱与飞书配置',
      },
      en: {
        navLabel: 'Ops cockpit',
        backToChat: 'Back to chat',
        refresh: 'Refresh probes',
        runPatrol: 'Silent patrol',
        simAlert: 'Simulate alert',
        askAgentEvolve: 'Ask agent to evolve cockpit',
        tabCockpit: 'Self-evolving cockpit',
        tabOrchestration: 'Workflows & targets',
        tabLearning: 'Human-agent learning',
        tabSecurity: 'Security & approvals',
        tabConfig: 'Sandbox & Feishu config',
      },
    }

    const STYLES = `
      .ops-cockpit-root {
        box-sizing: border-box;
        height: 100%;
        overflow: auto;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font-size: var(--dsh-content-font-size, 13px);
        line-height: 1.5;
      }
      .ops-cockpit-root * { box-sizing: border-box; }
      .ops-cockpit-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
        padding: 16px 24px;
        padding-inline-start: calc(24px + var(--dsh-frame-leading-clearance, 0px));
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
      }
      .ops-cockpit-title-row { display: flex; align-items: center; gap: 12px; min-width: 0; }
      .ops-cockpit-title-row h1 { margin: 0; font-size: 16px; font-weight: 600; }
      .ops-cockpit-sub { margin: 2px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .ops-cockpit-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
      .ops-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: var(--dsw-radius-md, 8px);
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background-color 120ms ease, border-color 120ms ease;
      }
      .ops-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); }
      .ops-btn:disabled { opacity: 0.5; cursor: default; }
      .ops-btn-primary {
        border-color: color-mix(in srgb, var(--dsw-alias-link) 45%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-link) 12%, var(--dsw-alias-bg-base));
        color: var(--dsw-alias-link);
      }
      .ops-btn-danger {
        border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent);
        color: var(--dsw-alias-state-error-primary);
      }
      .ops-cockpit-root :is(button, input, select, textarea):focus-visible {
        outline: 2px solid var(--dsw-alias-link);
        outline-offset: 2px;
      }
      .ops-tabs {
        display: flex;
        gap: 20px;
        padding: 0 24px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
        overflow-x: auto;
      }
      .ops-tab {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 11px 2px 12px;
        border: 0;
        background: none;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
      }
      .ops-tab[aria-selected="true"] { color: var(--dsw-alias-link); }
      .ops-tab[aria-selected="true"]::after {
        content: '';
        position: absolute;
        inset-inline: 0;
        bottom: -1px;
        height: 2px;
        border-radius: 2px;
        background: currentColor;
      }
      .ops-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 7px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
      }
      .ops-badge[data-tone="ok"] {
        color: var(--dsw-alias-state-success-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent);
      }
      .ops-badge[data-tone="warn"] {
        color: var(--dsw-alias-state-warn-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent);
      }
      .ops-badge[data-tone="err"] {
        color: var(--dsw-alias-state-error-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent);
      }
      .ops-badge[data-tone="info"] {
        color: var(--dsw-alias-link);
        background: color-mix(in srgb, var(--dsw-alias-link) 12%, transparent);
      }
      .ops-body { max-width: 1240px; margin: 0 auto; padding: 20px 24px 40px; display: grid; gap: 20px; }
      .ops-banner {
        padding: 10px 14px;
        border-radius: var(--dsw-radius-md, 8px);
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-link) 35%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-link) 6%, var(--dsw-alias-bg-base));
        font-size: 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .ops-grid-widgets {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(255px, 1fr));
        gap: 14px;
      }
      .ops-card {
        border: 0.5px solid var(--dsw-alias-border-l1);
        border-radius: var(--dsw-radius-md, 10px);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        padding: 14px 16px;
      }
      .ops-widget-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .ops-widget-val {
        margin: 10px 0 8px;
        font-size: 26px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        line-height: 1.15;
      }
      .ops-widget-val span { font-size: 13px; font-weight: 400; margin-inline-start: 4px; color: var(--dsw-alias-label-secondary); }
      .ops-meter {
        height: 6px;
        border-radius: 6px;
        background: var(--dsw-alias-bg-base);
        border: 0.5px solid var(--dsw-alias-border-l1);
        overflow: hidden;
      }
      .ops-meter > span { display: block; height: 100%; border-radius: inherit; transition: width 240ms ease; }
      .ops-two-col { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 16px; }
      @media (max-width: 900px) { .ops-two-col { grid-template-columns: minmax(0, 1fr); } }
      .ops-section-title {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin: 0 0 12px;
        font-size: 14px;
        font-weight: 600;
      }
      .ops-list { display: grid; gap: 10px; }
      .ops-list-item {
        padding: 11px 13px;
        border-radius: var(--dsw-radius-md, 8px);
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
      }
      .ops-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
      .ops-field { display: grid; gap: 5px; }
      .ops-field label { font-size: 12px; color: var(--dsw-alias-label-secondary); font-weight: 500; }
      .ops-input, .ops-select, .ops-textarea {
        width: 100%;
        padding: 7px 10px;
        border-radius: var(--dsw-radius-md, 8px);
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 12px;
      }
      .ops-textarea { min-height: 68px; resize: vertical; }
      .ops-code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11.5px;
        padding: 2px 6px;
        border-radius: 5px;
        background: var(--dsw-alias-bg-layer-1);
        word-break: break-all;
      }
      .ops-muted { color: var(--dsw-alias-label-secondary); font-size: 12px; }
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
        h('path', { d: 'M12 3L20 6.5V12.2C20 17.1 16.6 21.1 12 22.4C7.4 21.1 4 17.1 4 12.2V6.5L12 3Z' }),
        h('path', { d: 'M7.5 12.5H9.8L11.2 9.4L13.5 15.2L14.9 12.5H16.8' }),
      )
    }

    function createClientComponent(ctx) {
      const t = ctx.locale.bind(LOCALE_NS)

      return function MainCockpitPage() {
        const [activeTab, setActiveTab] = useState('cockpit')
        const [data, setData] = useState(null)
        const [loading, setLoading] = useState(true)
        const [busy, setBusy] = useState(false)
        const [notice, setNotice] = useState('')
        const [selectedSandboxId, setSelectedSandboxId] = useState('')

        // Interactive quick-dispatch & human teaching state
        const [manualPrompt, setManualPrompt] = useState('')
        const [approvalNotes, setApprovalNotes] = useState({})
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
        const [draftSettings, setDraftSettings] = useState(null)
        const [postmortemPreview, setPostmortemPreview] = useState(null)

        const callRpc = useCallback(async (method, payload = {}) => {
          const res = await ctx.connection.rpc.call('/ops-cockpit', method, payload)
          if (!res || !res.ok) {
            const msg = res?.error?.message || `RPC ${method} failed`
            throw new Error(msg)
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
            setNotice(`加载失败：${String(err.message || err)}`)
          } finally {
            setLoading(false)
          }
        }, [callRpc, selectedSandboxId])

        useEffect(() => {
          void loadOverview(true)
          const timer = setInterval(() => {
            void loadOverview(false)
          }, 15000)
          return () => clearInterval(timer)
        }, [loadOverview])

        const askDshSessionToEvolve = (promptText) => {
          const uiWorkspace = ctx.get?.('uiWorkspace')
          if (uiWorkspace && typeof uiWorkspace.startSession === 'function') {
            uiWorkspace.startSession(undefined, {
              prompt: promptText,
              whenDraftExists: 'append',
            })
            ctx.layout.selectPanel(null)
          } else {
            setNotice('已切换回主会话，请在输入框粘贴指令让 Agent 调用 ops_cockpit_read 与 ops_cockpit_evolve。')
            ctx.layout.selectPanel(null)
          }
        }

        const handleAction = async (label, fn) => {
          setBusy(true)
          setNotice(`${label}中...`)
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

        const cockpit = data?.cockpit
        const sandboxes = data?.sandboxStates || []
        const currentNode = sandboxes.find(s => s.id === selectedSandboxId) || sandboxes[0] || null
        const pendingApprovals = data?.pendingApprovalsCount || 0

        const renderCockpitTab = () => {
          if (!cockpit) return null
          const widgets = cockpit.spec?.widgets || []
          const probes = cockpit.spec?.probes || []
          const quickActions = cockpit.spec?.quickActions || []

          return h('div', { style: { display: 'grid', gap: '18px' } },
            // Sandbox selector & runtime status strip
            h('div', { className: 'ops-card', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' } },
              h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' } },
                h('strong', null, '目标独立沙箱：'),
                h('select', {
                  className: 'ops-select',
                  style: { width: 'auto', minWidth: '210px' },
                  value: currentNode?.id || '',
                  onChange: e => setSelectedSandboxId(e.target.value),
                }, sandboxes.map(s => h('option', { key: s.id, value: s.id }, `${s.name} [${s.kind.toUpperCase()}]`))),
                currentNode
                  ? h('span', { className: 'ops-badge', 'data-tone': currentNode.online ? 'ok' : 'err' },
                    currentNode.online
                      ? `在线 · ${currentNode.snapshot?.runtime?.isolationKind || currentNode.kind} · ${currentNode.snapshot?.runtime?.hostname || ''}`
                      : `离线 (${currentNode.error || '未启动沙箱守护进程'})`)
                  : h('span', { className: 'ops-badge', 'data-tone': 'warn' }, '尚未配置启用的沙箱节点'),
                h('span', { className: 'ops-badge', 'data-tone': 'info' }, `驾驶舱版本 v${cockpit.version} (${cockpit.actor})`),
                h('span', { className: 'ops-badge' }, `准入模式: ${data?.settings?.admissionMode || 'observe'}`),
              ),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } },
                quickActions.map(qa => h('button', {
                  key: qa.id,
                  type: 'button',
                  className: 'ops-btn',
                  disabled: busy,
                  onClick: () => handleAction(qa.label, async () => {
                    const r = await callRpc('dispatch-ticket', { sandboxId: currentNode?.id, title: qa.prompt })
                    return `已派发沙箱诊断工单 ${r.ticketId || ''}`
                  }),
                }, qa.label)),
                h('button', {
                  type: 'button',
                  className: 'ops-btn ops-btn-primary',
                  onClick: () => askDshSessionToEvolve(
                    '请先调用 ops_cockpit_read 读取当前沙箱指标与驾驶舱配置，再调用 ops_memory_recall 检查运维铁律，针对当前监控盲区调用 ops_cockpit_evolve 帮我进化运维驾驶舱。',
                  ),
                }, t('askAgentEvolve')),
              ),
            ),

            // Agent-defined metric widgets grid
            h('div', { className: 'ops-grid-widgets' },
              widgets.map((w) => {
                const rawVal = currentNode?.snapshot?.metrics?.[w.metricKey]
                  ?? currentNode?.snapshot?.customProbes?.[w.metricKey]?.value
                const numVal = typeof rawVal === 'number' ? rawVal : null
                let tone = 'ok'
                if (numVal !== null && typeof w.critThreshold === 'number' && numVal >= w.critThreshold) tone = 'err'
                else if (numVal !== null && typeof w.warnThreshold === 'number' && numVal >= w.warnThreshold) tone = 'warn'
                const barPct = numVal !== null
                  ? Math.max(4, Math.min(100, w.unit === '%' ? numVal : (w.critThreshold ? (numVal / w.critThreshold) * 100 : 35)))
                  : 0
                const barColor = tone === 'err'
                  ? 'var(--dsw-alias-state-error-primary)'
                  : (tone === 'warn' ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-success-primary)')

                return h('div', { key: w.id, className: 'ops-card' },
                  h('div', { className: 'ops-widget-top' },
                    h('div', null,
                      h('strong', { style: { fontSize: '13px' } }, w.title),
                      h('div', { className: 'ops-muted', style: { fontSize: '11px' } }, `${w.metricKey} · 由 ${w.definedBy || 'agent'} 定义`),
                    ),
                    h('button', {
                      type: 'button',
                      className: 'ops-btn',
                      style: { padding: '3px 7px', fontSize: '11px' },
                      title: w.lockedByHuman ? '已锁定，防止 Agent 覆盖' : '允许 Agent 自由演进此组件',
                      onClick: () => handleAction('切换面板锁定状态', async () => {
                        await callRpc('evolve-cockpit', {
                          rationale: `${w.lockedByHuman ? '解锁' : '锁定'}驾驶舱组件 ${w.title}`,
                          operations: [{ kind: 'toggle_lock_widget', widgetId: w.id, locked: !w.lockedByHuman }],
                        })
                        return w.lockedByHuman ? `已解锁「${w.title}」` : `已锁定「${w.title}」，禁止 Agent 覆盖`
                      }),
                    }, w.lockedByHuman ? '已锁定' : '可进化'),
                  ),
                  h('div', { className: 'ops-widget-val' },
                    rawVal !== undefined && rawVal !== null ? String(rawVal) : '—',
                    w.unit ? h('span', null, w.unit) : null,
                  ),
                  h('div', { className: 'ops-meter' },
                    h('span', { style: { width: `${barPct}%`, background: barColor } }),
                  ),
                  h('div', { className: 'ops-muted', style: { marginTop: '8px', fontSize: '11px', display: 'flex', justifyContent: 'space-between' } },
                    h('span', null, w.description || '实时沙箱探针指标'),
                    (w.warnThreshold !== null || w.critThreshold !== null)
                      ? h('span', null, `阈值 ${w.warnThreshold ?? '-'} / ${w.critThreshold ?? '-'}`)
                      : null,
                  ),
                )
              }),
            ),

            (() => {
              const tu = data?.tokenUsageToday
              if (!tu) return null
              return h('div', { className: 'ops-card' },
                h('div', { className: 'ops-section-title', style: { marginBottom: '10px' } },
                  h('span', null, '今日模型 Token 消耗（仅运维驾驶舱自身调用）'),
                  h('span', { className: 'ops-badge', 'data-tone': 'info' }, `${tu.date} · ${tu.events} 次调用`),
                ),
                h('div', { className: 'ops-grid-widgets', style: { marginBottom: '10px' } },
                  [
                    ['总 Token', tu.totalTokens, 'input+output+cache'],
                    ['输入 Token', tu.inputTokens, '非缓存输入'],
                    ['输出 Token', tu.outputTokens, '模型生成'],
                    ['缓存读 Token', tu.cacheReadTokens, 'cacheRead'],
                    ['WorkBuddy 积分', tu.workbuddyCredits, '按 provider 上报'],
                  ].map(([label, val, sub]) => h('div', { key: label, className: 'ops-card', style: { padding: '10px 12px' } },
                    h('div', { className: 'ops-muted', style: { fontSize: '11px' } }, label),
                    h('div', { className: 'ops-widget-val', style: { fontSize: '18px', margin: '2px 0' } },
                      typeof val === 'number' ? val.toLocaleString('en-US') : String(val ?? '—')),
                    h('div', { className: 'ops-muted', style: { fontSize: '10.5px' } }, sub),
                  )),
                ),
                (tu.byModel || []).length > 0 ? h('div', { className: 'ops-list' },
                  tu.byModel.map(m => h('div', { key: `${m.provider}/${m.model}`, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
                      h('strong', null, `${m.provider} / ${m.model}`),
                      h('span', { className: 'ops-badge' }, `${m.calls} 次 · ${m.totalTokens.toLocaleString('en-US')} tokens · ${m.workbuddyCredits} 积分`),
                    ),
                    h('div', { className: 'ops-muted', style: { fontSize: '11px', marginTop: '4px' } },
                      `输入 ${m.inputTokens.toLocaleString('en-US')} · 输出 ${m.outputTokens.toLocaleString('en-US')} · 缓存读 ${m.cacheReadTokens.toLocaleString('en-US')}`),
                  )),
                ) : null,
                h('div', { className: 'ops-muted', style: { fontSize: '11px', marginTop: '8px' } },
                  `统计范围：${tu.date} 本地日（${tu.dayStartIso} 起）· 仅驾驶舱自身的模型调用（需求识别 + 沙箱排障），不含其它 DSH 会话 · 累计耗时 ${(tu.durationMs / 1000).toFixed(1)}s`),
              )
            })(),

            // Manual sandbox task dispatch bar
            h('div', { className: 'ops-card', style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' } },
              h('input', {
                className: 'ops-input',
                style: { flex: 1, minWidth: '240px' },
                placeholder: '直接向独立沙箱运维 Agent 下达排障任务（例如：排查 /var/log 日志暴涨并评估是否需要在驾驶舱增加日志探针）...',
                value: manualPrompt,
                onChange: e => setManualPrompt(e.target.value),
              }),
              h('button', {
                type: 'button',
                className: 'ops-btn ops-btn-primary',
                disabled: busy || !manualPrompt.trim(),
                onClick: () => handleAction('派发沙箱排障工单', async () => {
                  const text = manualPrompt.trim()
                  setManualPrompt('')
                  const r = await callRpc('dispatch-ticket', { sandboxId: currentNode?.id, title: text })
                  return `工单 ${r.ticketId} 已在沙箱完成诊断（必要时已自动进化驾驶舱或提交审批）`
                }),
              }, '派发至独立沙箱 Agent'),
            ),

            // Two-column bottom: Tickets Feed + Cockpit Evolution Version Timeline
            h('div', { className: 'ops-two-col' },
              h('div', { className: 'ops-card' },
                h('h2', { className: 'ops-section-title' },
                  h('span', null, '主动运维工单流 (Router → Sandbox Worker)'),
                  h('span', { className: 'ops-badge' }, `${(data?.tickets || []).length} 条`),
                ),
                h('div', { className: 'ops-list' },
                  (data?.tickets || []).length === 0
                    ? h('div', { className: 'ops-muted' }, '暂无工单记录。可点击上方「模拟告警演练」或通过飞书 @机器人 触发。')
                    : (data?.tickets || []).slice(0, 8).map(tk => h('div', { key: tk.id, className: 'ops-list-item' },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
                        h('strong', null, `[${tk.source}] ${tk.title}`),
                        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
                          h('span', {
                            className: 'ops-badge',
                            'data-tone': tk.status === 'resolved' ? 'ok' : (tk.status === 'awaiting_approval' || tk.status === 'awaiting_clarification' ? 'warn' : 'info'),
                          }, `${tk.status} · ${tk.requestStrength}`),
                          h('button', {
                            type: 'button',
                            className: 'ops-btn',
                            style: { padding: '2px 7px', fontSize: '11px' },
                            disabled: busy,
                            onClick: () => handleAction(`导出工单 ${tk.id} 事后复盘`, async () => {
                              const pm = await callRpc('export-postmortem', { ticketId: tk.id })
                              setPostmortemPreview(pm)
                              return `工单 ${tk.id} 全链路复盘材料已导出（凭据扫描：${pm.secretScan?.clean ? '零明文通过' : '告警'}）`
                            }),
                          }, '📑 导出复盘'),
                        ),
                      ),
                      tk.diagnosis?.clarifyQuestion
                        ? h('div', { style: { marginTop: '6px', fontSize: '12px', color: 'var(--dsw-alias-state-warn-primary)' } },
                          `🤔 待澄清追问：${tk.diagnosis.clarifyQuestion}`)
                        : null,
                      tk.diagnosis?.rootCause
                        ? h('div', { style: { marginTop: '6px', fontSize: '12px' } }, `根因：${tk.diagnosis.rootCause}`)
                        : (tk.diagnosis?.note ? h('div', { className: 'ops-muted', style: { marginTop: '6px' } }, tk.diagnosis.note) : null),
                      (tk.tokenUsage || (tk.diagnosis?.executedSteps?.length > 0))
                        ? h('div', { className: 'ops-muted', style: { marginTop: '5px', fontSize: '11px', display: 'flex', flexWrap: 'wrap', gap: '10px' } },
                          tk.diagnosis?.executedSteps?.length > 0
                            ? h('span', null, `🔎 ${tk.diagnosis.executedSteps.length} 步只读取证`)
                            : null,
                          tk.tokenUsage
                            ? h('span', null, `🧮 本单 ${tk.tokenUsage.totalTokens.toLocaleString('en-US')} tokens (${tk.tokenUsage.calls} 次模型调用)`)
                            : null,
                          tk.diagnosis?.evidenceFile
                            ? h('span', { className: 'ops-code', style: { fontSize: '10.5px' } }, '已归档脱敏证据')
                            : null)
                        : null,
                      tk.diagnosis?.evolvedCockpitVersion
                        ? h('div', { style: { marginTop: '4px', fontSize: '11.5px', color: 'var(--dsw-alias-link)' } },
                          `✨ 该工单触发了驾驶舱自动进化至 v${tk.diagnosis.evolvedCockpitVersion}`)
                        : null,
                    )),
                ),
                postmortemPreview ? h('div', { style: { marginTop: '12px', borderTop: '0.5px solid var(--dsw-alias-border-l1)', paddingTop: '10px' } },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' } },
                    h('strong', { style: { fontSize: '12px' } }, `📑 事后复盘预览 (${postmortemPreview.bundle?.ticketId})`),
                    h('button', { type: 'button', className: 'ops-btn', style: { padding: '2px 7px', fontSize: '11px' }, onClick: () => setPostmortemPreview(null) }, '收起'),
                  ),
                  h('pre', { className: 'ops-code', style: { padding: '10px', whiteSpace: 'pre-wrap', maxHeight: '260px', overflow: 'auto' } },
                    postmortemPreview.markdown),
                ) : null,
              ),

              h('div', { className: 'ops-card' },
                h('h2', { className: 'ops-section-title' },
                  h('span', null, '驾驶舱自演进历史与自定义 L0 探针'),
                  h('span', { className: 'ops-badge', 'data-tone': 'info' }, `${probes.length} 个自定义探针`),
                ),
                probes.length > 0 ? h('div', { className: 'ops-list', style: { marginBottom: '14px' } },
                  probes.map(p => h('div', { key: p.id, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } },
                      h('strong', { style: { fontSize: '12px' } }, p.name),
                      h('span', { className: 'ops-code' }, p.id),
                    ),
                    h('div', { className: 'ops-muted', style: { marginTop: '4px' } },
                      '只读命令：', h('span', { className: 'ops-code' }, p.command)),
                  )),
                ) : null,
                h('div', { className: 'ops-list' },
                  (data?.cockpitHistory || []).map(rev => h('div', { key: rev.version, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                      h('span', null,
                        h('strong', null, `v${rev.version}`),
                        ` · ${rev.actor} · `,
                        h('span', { className: 'ops-muted' }, String(rev.created_at || '').slice(0, 19).replace('T', ' ')),
                      ),
                      rev.version !== cockpit.version
                        ? h('button', {
                          type: 'button',
                          className: 'ops-btn',
                          style: { padding: '2px 8px', fontSize: '11px' },
                          disabled: busy,
                          onClick: () => handleAction(`回滚至 v${rev.version}`, async () => {
                            const r = await callRpc('rollback-cockpit', { targetVersion: rev.version })
                            return `已回滚并生成新头部版本 v${r.version}`
                          }),
                        }, '回滚至此版')
                        : h('span', { className: 'ops-badge', 'data-tone': 'ok' }, '当前生效'),
                    ),
                    h('div', { className: 'ops-muted', style: { marginTop: '4px' } }, rev.rationale),
                  )),
                ),
              ),
            ),
          )
        }

        const renderLearningTab = () => {
          const learning = data?.learning || { envFacts: [], cases: [], runbooks: [] }
          return h('div', { style: { display: 'grid', gap: '18px' } },
            h('div', { className: 'ops-card' },
              h('h2', { className: 'ops-section-title' },
                h('span', null, '向运维 Agent 现场教学 / 录入纠偏经验'),
                h('span', { className: 'ops-muted' }, '也可在 DSH 对话中直接口头指导 Agent，或在飞书发送 /teach <规则>'),
              ),
              h('div', { style: { display: 'grid', gap: '12px' } },
                h('div', { className: 'ops-field', style: { maxWidth: '340px' } },
                  h('label', null, '知识沉淀类型'),
                  h('select', {
                    className: 'ops-select',
                    value: learnKind,
                    onChange: e => setLearnKind(e.target.value),
                  },
                  h('option', { value: 'env_fact' }, '环境拓扑事实 / 运维禁忌铁律 (立即注入系统提示词与沙箱)'),
                  h('option', { value: 'case_lesson' }, '故障排障纠偏案例 (遇到相似告警自动召回)'),
                  h('option', { value: 'draft_runbook' }, '标准应急预案 SOP Runbook (自动绑定 L0 诊断步骤)'),
                  ),
                ),
                learnKind === 'env_fact' && h('div', { className: 'ops-field' },
                  h('label', null, '运维铁律或环境拓扑说明'),
                  h('textarea', {
                    className: 'ops-textarea',
                    placeholder: '例如：生产核心网关每周二 20:00-22:00 为发版窗口；遇到 502 先检查 upstream 连接池，严禁直接重启主 Nginx。',
                    value: learnForm.ruleText,
                    onChange: e => setLearnForm({ ...learnForm, ruleText: e.target.value }),
                  }),
                ),
                learnKind === 'case_lesson' && h('div', { className: 'ops-form-grid' },
                  h('div', { className: 'ops-field' },
                    h('label', null, '故障现象 / 告警关键词'),
                    h('input', {
                      className: 'ops-input',
                      placeholder: '例如：Redis 连接超时 / 内存突增',
                      value: learnForm.symptom,
                      onChange: e => setLearnForm({ ...learnForm, symptom: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'ops-field' },
                    h('label', null, '真实根因'),
                    h('input', {
                      className: 'ops-input',
                      placeholder: '例如：批处理消费者未释放短连接',
                      value: learnForm.rootCause,
                      onChange: e => setLearnForm({ ...learnForm, rootCause: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'ops-field', style: { gridColumn: '1 / -1' } },
                    h('label', null, '人类纠偏指导（告诉 Agent 下次该怎么做）'),
                    h('textarea', {
                      className: 'ops-textarea',
                      placeholder: '例如：不要一上来就扩容内存，先检查客户端连接数分布并限制批处理并发。',
                      value: learnForm.humanCorrection,
                      onChange: e => setLearnForm({ ...learnForm, humanCorrection: e.target.value }),
                    }),
                  ),
                ),
                learnKind === 'draft_runbook' && h('div', { className: 'ops-form-grid' },
                  h('div', { className: 'ops-field' },
                    h('label', null, 'SOP 预案标题'),
                    h('input', {
                      className: 'ops-input',
                      placeholder: '例如：Systemd 日志膨胀自动取证与轮转 SOP',
                      value: learnForm.title,
                      onChange: e => setLearnForm({ ...learnForm, title: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'ops-field' },
                    h('label', null, '触发匹配词（逗号分隔）'),
                    h('input', {
                      className: 'ops-input',
                      placeholder: 'journal,日志,disk,磁盘',
                      value: learnForm.triggerPattern,
                      onChange: e => setLearnForm({ ...learnForm, triggerPattern: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'ops-field' },
                    h('label', null, '自动执行的 L0 只读诊断命令（每行一条）'),
                    h('textarea', {
                      className: 'ops-textarea',
                      value: learnForm.diagnosticCommands,
                      onChange: e => setLearnForm({ ...learnForm, diagnosticCommands: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'ops-field' },
                    h('label', null, '建议处置/恢复命令（受 L1/L2 门禁约束）'),
                    h('input', {
                      className: 'ops-input',
                      placeholder: '例如：journalctl --vacuum-size=500M',
                      value: learnForm.remediationCommand,
                      onChange: e => setLearnForm({ ...learnForm, remediationCommand: e.target.value }),
                    }),
                  ),
                ),
                h('div', null,
                  h('button', {
                    type: 'button',
                    className: 'ops-btn ops-btn-primary',
                    disabled: busy,
                    onClick: () => handleAction('保存教学经验', async () => {
                      await callRpc('record-learning', {
                        kind: learnKind,
                        ...learnForm,
                        diagnosticCommands: learnForm.diagnosticCommands.split('\n').map(s => s.trim()).filter(Boolean),
                      })
                      setLearnForm({
                        ...learnForm,
                        ruleText: '',
                        symptom: '',
                        rootCause: '',
                        humanCorrection: '',
                        title: '',
                        triggerPattern: '',
                        remediationCommand: '',
                      })
                      return '人类教学经验已写入持久化记忆库并即时生效'
                    }),
                  }, '沉淀至 Agent 记忆库'),
                ),
              ),
            ),

            h('div', { className: 'ops-two-col' },
              h('div', { className: 'ops-card' },
                h('h2', { className: 'ops-section-title' },
                  h('span', null, 'SOP 应急预案库（含 Agent 提炼草稿转正）'),
                  h('span', { className: 'ops-badge', 'data-tone': 'info' }, `${learning.runbooks.length} 个`),
                ),
                h('div', { className: 'ops-list' },
                  learning.runbooks.map(rb => h('div', { key: rb.id, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                      h('strong', null, rb.title),
                      h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
                        h('span', { className: 'ops-badge', 'data-tone': rb.status === 'verified' ? 'ok' : 'warn' },
                          rb.status === 'verified' ? '已审核生效' : 'Agent草稿待审'),
                        rb.status !== 'verified' ? h('button', {
                          type: 'button',
                          className: 'ops-btn ops-btn-primary',
                          style: { padding: '2px 8px', fontSize: '11px' },
                          onClick: () => handleAction('审核转正 SOP', async () => {
                            await callRpc('promote-runbook', { runbookId: rb.id, status: 'verified' })
                            return `预案《${rb.title}》已转正生效`
                          }),
                        }, '批准转正') : null,
                      ),
                    ),
                    h('div', { className: 'ops-muted', style: { marginTop: '4px' } }, `触发词：${rb.triggerPattern} · 来源：${rb.author}`),
                    h('div', { className: 'ops-muted', style: { marginTop: '4px' } },
                      'L0 取证：', h('span', { className: 'ops-code' }, (rb.diagnosticCommands || []).join(' ; ') || '无')),
                    rb.remediationCommand
                      ? h('div', { className: 'ops-muted', style: { marginTop: '4px' } },
                        '恢复指令：', h('span', { className: 'ops-code' }, rb.remediationCommand))
                      : null,
                  )),
                ),
              ),

              h('div', { className: 'ops-card' },
                h('h2', { className: 'ops-section-title' },
                  h('span', null, '已验证运维铁律 & 历史纠偏案例库'),
                  h('span', { className: 'ops-badge', 'data-tone': 'ok' }, `${learning.envFacts.length + learning.cases.length} 条`),
                ),
                h('div', { className: 'ops-list' },
                  learning.envFacts.map(f => h('div', { key: f.id, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                      h('span', { className: 'ops-badge', 'data-tone': f.verified ? 'ok' : 'warn' },
                        f.verified ? '铁律已生效' : '待人工确认'),
                      !f.verified ? h('button', {
                        type: 'button',
                        className: 'ops-btn ops-btn-primary',
                        style: { padding: '2px 8px', fontSize: '11px' },
                        onClick: () => handleAction('确认环境铁律', async () => {
                          await callRpc('verify-fact', { factId: f.id, verified: true })
                          return '已确认为正式环境铁律'
                        }),
                      }, '确认生效') : h('span', { className: 'ops-muted' }, f.taughtBy),
                    ),
                    h('div', { style: { marginTop: '6px' } }, f.ruleText),
                  )),
                  learning.cases.map(c => h('div', { key: c.id, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
                      h('strong', null, `案例：${c.symptom}`),
                      h('span', { className: 'ops-badge' }, `召回 ${c.hitCount || 0} 次`),
                    ),
                    h('div', { style: { marginTop: '4px', fontSize: '12px' } }, `人类纠偏：${c.humanCorrection}`),
                  )),
                ),
              ),
            ),
          )
        }

        const renderOrchestrationTab = () => {
          const tasks = data?.tasks || []
          const targets = data?.targets || []
          const targetFacts = data?.targetFacts || []
          const pendingFacts = targetFacts.filter(f => f.status === 'candidate' || f.status === 'conflict')

          return h('div', { className: 'ops-two-col' },
            h('div', { className: 'ops-card' },
              h('h2', { className: 'ops-section-title' },
                h('span', null, '多步任务编排、阶段门禁与断点续跑 (Task / Step DAG)'),
                h('span', { className: 'ops-badge', 'data-tone': 'info' }, `${tasks.length} 个任务`),
              ),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' } },
                h('button', {
                  type: 'button',
                  className: 'ops-btn ops-btn-primary',
                  disabled: busy,
                  onClick: () => handleAction('启动凭据安全轮换多步编排', async () => {
                    const r = await callRpc('start-workflow', {
                      templateId: 'tpl-credential-rotation',
                      env: 'prod-aliyun',
                      targetRef: 'sec:prod-aliyun/oss-config-key',
                      title: '轮换阿里云生产 OSS 对象存储访问密钥 (新增→灰度→探活→退役)',
                    })
                    return `已启动 5 步凭据安全轮换流水线 ${r.task.id}（已完成前置备份并停在阶段门禁）`
                  }),
                }, '🔑 启动凭据安全轮换模板'),
                h('button', {
                  type: 'button',
                  className: 'ops-btn',
                  disabled: busy,
                  onClick: () => handleAction('启动域名平滑切换多步编排', async () => {
                    const r = await callRpc('start-workflow', {
                      templateId: 'tpl-domain-switch',
                      env: 'prod-aliyun',
                      targetRef: 'dom:prod-aliyun/api-gateway',
                      title: '生产 API 主域名与 TLS 证书平滑切换 (新入口→探活→切流→退役)',
                    })
                    return `已启动 5 步域名切换流水线 ${r.task.id}（当前状态：${r.task.status}）`
                  }),
                }, '🌐 启动域名/证书切换模板'),
              ),
              h('div', { className: 'ops-list' },
                tasks.length === 0
                  ? h('div', { className: 'ops-muted' }, '暂无多步编排任务。可通过飞书发送“轮转 oss 配置密钥”或点击上方标准模板启动。')
                  : tasks.map(tsk => h('div', { key: tsk.id, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
                      h('strong', null, `${tsk.id} · ${tsk.title}`),
                      h('span', {
                        className: 'ops-badge',
                        'data-tone': tsk.status === 'completed' ? 'ok' : (tsk.status === 'waiting_human' ? 'warn' : (tsk.status === 'rolled_back' || tsk.status === 'failed' ? 'err' : 'info')),
                      }, `${tsk.status} · ${tsk.env}`),
                    ),
                    h('div', { style: { marginTop: '8px', display: 'grid', gap: '5px' } },
                      (tsk.steps || []).map(st => h('div', { key: st.id, style: { fontSize: '12px', padding: '5px 8px', borderRadius: '6px', background: 'var(--dsw-alias-bg-layer-1)' } },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '6px' } },
                          h('span', null, `Step ${st.stepIndex} [${st.phase}] ${st.name}`),
                          h('span', { className: 'ops-code', style: { fontSize: '10.5px' } }, `${st.gateType} · ${st.status}`),
                        ),
                        st.snapshotDiff
                          ? h('div', { className: 'ops-muted', style: { fontSize: '11px', marginTop: '2px' } }, `快照 Diff：${st.snapshotDiff.summary}`)
                          : null,
                      )),
                    ),
                    tsk.status !== 'completed' && tsk.status !== 'rolled_back'
                      ? h('div', { style: { marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '6px' } },
                        h('button', {
                          type: 'button',
                          className: 'ops-btn',
                          style: { padding: '2px 8px', fontSize: '11px' },
                          disabled: busy,
                          onClick: () => handleAction('从 Checkpoint 断点续跑', async () => {
                            const r = await callRpc('resume-workflow', { taskId: tsk.id })
                            return `任务 ${r.id} 已从断点续跑，当前状态：${r.status}`
                          }),
                        }, '▶ 断点续跑'),
                        h('button', {
                          type: 'button',
                          className: 'ops-btn',
                          style: { padding: '2px 8px', fontSize: '11px' },
                          disabled: busy,
                          onClick: () => handleAction('人工接管任务', async () => {
                            await callRpc('intervene-workflow', { taskId: tsk.id, action: 'takeover', comment: '驾驶舱人工接管' })
                            return `任务 ${tsk.id} 已切换至人工接管暂停状态`
                          }),
                        }, '✋ 人工接管'),
                        h('button', {
                          type: 'button',
                          className: 'ops-btn ops-btn-danger',
                          style: { padding: '2px 8px', fontSize: '11px' },
                          disabled: busy,
                          onClick: () => handleAction('执行逆序回滚', async () => {
                            await callRpc('intervene-workflow', { taskId: tsk.id, action: 'rollback', comment: '驾驶舱人工触发回滚' })
                            return `任务 ${tsk.id} 已按备份恢复命令完成回滚`
                          }),
                        }, '↩ 一键回滚'),
                      )
                      : null,
                  )),
              ),
            ),

            h('div', { className: 'ops-card' },
              h('h2', { className: 'ops-section-title' },
                h('span', null, '统一运维目标与环境资产模型 (别名归一 & 候选事实晋升)'),
                h('span', { className: 'ops-badge', 'data-tone': pendingFacts.length > 0 ? 'warn' : 'ok' },
                  `${targets.length} 对象 · ${pendingFacts.length} 待审事实`),
              ),
              pendingFacts.length > 0 ? h('div', { className: 'ops-list', style: { marginBottom: '14px' } },
                pendingFacts.map(fc => h('div', { key: fc.id, className: 'ops-list-item' },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                    h('strong', { style: { fontSize: '12px' } }, `${fc.subjectName} · ${fc.factKey} = ${JSON.stringify(fc.factValue)}`),
                    h('span', { className: 'ops-badge', 'data-tone': fc.status === 'conflict' ? 'err' : 'warn' },
                      fc.status === 'conflict' ? '⚠️ 冲突待裁决' : '候选待确认'),
                  ),
                  fc.conflictWith
                    ? h('div', { style: { fontSize: '11.5px', marginTop: '4px', color: 'var(--dsw-alias-state-error-primary)' } },
                      `与现有已验证值冲突：当前为 ${JSON.stringify(fc.conflictWith.existingValue)}`)
                    : null,
                  h('div', { style: { marginTop: '6px', display: 'flex', gap: '6px' } },
                    h('button', {
                      type: 'button',
                      className: 'ops-btn ops-btn-primary',
                      style: { padding: '2px 8px', fontSize: '11px' },
                      disabled: busy,
                      onClick: () => handleAction('晋升候选环境事实', async () => {
                        await callRpc('review-target-fact', { factId: fc.id, decision: 'verify' })
                        return `事实 ${fc.factKey} 已晋升写入统一目标模型`
                      }),
                    }, '批准晋升'),
                    h('button', {
                      type: 'button',
                      className: 'ops-btn ops-btn-danger',
                      style: { padding: '2px 8px', fontSize: '11px' },
                      disabled: busy,
                      onClick: () => handleAction('驳回候选事实', async () => {
                        await callRpc('review-target-fact', { factId: fc.id, decision: 'reject' })
                        return '已驳回该候选事实'
                      }),
                    }, '驳回'),
                  ),
                )),
              ) : null,
              h('div', { className: 'ops-list' },
                targets.map(tg => h('div', { key: tg.id, className: 'ops-list-item' },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' } },
                    h('strong', { style: { fontSize: '12px' } }, `[${tg.kind}] ${tg.name}`),
                    h('span', { className: 'ops-code', style: { fontSize: '11px' } }, tg.id),
                  ),
                  h('div', { className: 'ops-muted', style: { marginTop: '4px', fontSize: '11px' } },
                    `环境: ${tg.env} · 别名: ${(tg.aliases || []).slice(0, 5).join(', ') || '无'}${tg.attributes?.owner ? ` · Owner: ${tg.attributes.owner}` : ''}`),
                  tg.attributes?.ref
                    ? h('div', { className: 'ops-muted', style: { marginTop: '2px', fontSize: '11px' } },
                      `SecretRef: ${tg.attributes.ref} (零明文引用 · 消费者: ${(tg.attributes.consumers || []).join(', ')})`)
                    : null,
                )),
              ),
            ),
          )
        }

        const renderSecurityTab = () => {
          const approvals = data?.approvals || []
          const chainStatus = data?.auditChainStatus || { valid: true, totalEvents: 0, headHash: '' }
          const lifecycleEvents = data?.lifecycleEvents || []
          const secretBindings = data?.secretBindings || []
          const capabilities = data?.capabilities || []

          return h('div', { style: { display: 'grid', gap: '18px' } },
            h('div', { className: 'ops-two-col' },
              h('div', { className: 'ops-card' },
                h('h2', { className: 'ops-section-title' },
                  h('span', null, '高危动作与阶段门禁队列 (Lockout Guard + Four-Eyes + 一次性签名)'),
                  h('span', { className: 'ops-badge', 'data-tone': pendingApprovals > 0 ? 'warn' : 'ok' },
                    `${pendingApprovals} 待审批`),
                ),
                h('div', { className: 'ops-list' },
                  approvals.length === 0
                    ? h('div', { className: 'ops-muted' }, '当前没有挂起的高危命令。所有 L0 只读诊断自动放行，未登记能力默认拒绝。')
                    : approvals.map(apr => h('div', { key: apr.id, className: 'ops-list-item' },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
                        h('strong', null, `${apr.id} · ${apr.env} / ${apr.targetRef}`),
                        h('span', {
                          className: 'ops-badge',
                          'data-tone': apr.status === 'approved' ? 'ok' : ((apr.status === 'pending' || apr.status === 'awaiting_second_approver') ? 'warn' : 'err'),
                        }, `${apr.riskTier} · ${apr.status}${apr.requireFourEyes ? ` (四眼 ${(apr.confirmations || []).length}/2)` : ''}`),
                      ),
                      h('div', { style: { margin: '8px 0 6px' } }, h('span', { className: 'ops-code' }, apr.command)),
                      h('div', { className: 'ops-muted' }, `原因：${apr.reason}`),
                      apr.blastRadius ? h('div', { className: 'ops-muted', style: { fontSize: '11px', marginTop: '3px' } }, `爆炸半径：${apr.blastRadius}`) : null,
                      apr.rollbackPlan ? h('div', { className: 'ops-muted', style: { fontSize: '11px', marginTop: '2px' } }, `回滚预案：${apr.rollbackPlan}`) : null,
                      apr.displayDigestSha256 ? h('div', { className: 'ops-muted', style: { fontSize: '11px', marginTop: '2px' } }, `展示内容不可抵赖哈希：${apr.displayDigestSha256.slice(0, 20)}…`) : null,
                      apr.snapshotDiff ? h('div', { style: { fontSize: '11.5px', marginTop: '4px', color: 'var(--dsw-alias-link)' } }, `前后快照 Diff：${apr.snapshotDiff.summary}`) : null,
                      (apr.status === 'pending' || apr.status === 'awaiting_second_approver') ? h('div', { style: { marginTop: '10px', display: 'grid', gap: '8px' } },
                        h('input', {
                          className: 'ops-input',
                          placeholder: '审批意见（若点击驳回，填写的理由将自动转化为 Agent 的排障纠偏案例！）',
                          value: approvalNotes[apr.id] || '',
                          onChange: e => setApprovalNotes({ ...approvalNotes, [apr.id]: e.target.value }),
                        }),
                        h('div', { style: { display: 'flex', gap: '8px' } },
                          h('button', {
                            type: 'button',
                            className: 'ops-btn ops-btn-primary',
                            disabled: busy,
                            onClick: () => handleAction('签名批准执行', async () => {
                              const r = await callRpc('decide-approval', {
                                approvalId: apr.id,
                                decision: 'approve',
                                comment: approvalNotes[apr.id] || '',
                              })
                              return r.message
                            }),
                          }, apr.requireFourEyes ? '提交批准签名 (双人四眼)' : '签名批准并下发执行'),
                          h('button', {
                            type: 'button',
                            className: 'ops-btn ops-btn-danger',
                            disabled: busy,
                            onClick: () => handleAction('驳回高危命令', async () => {
                              const r = await callRpc('decide-approval', {
                                approvalId: apr.id,
                                decision: 'reject',
                                comment: approvalNotes[apr.id] || '',
                              })
                              return r.message
                            }),
                          }, '驳回并沉淀纠偏'),
                        ),
                      ) : (
                        apr.executionResult?.execution?.stdout
                          ? h('pre', { className: 'ops-code', style: { marginTop: '8px', padding: '8px', whiteSpace: 'pre-wrap' } },
                            apr.executionResult.execution.stdout)
                          : null
                      ),
                    )),
                ),
              ),

              h('div', { className: 'ops-card' },
                h('h2', { className: 'ops-section-title' },
                  h('span', null, '全生命周期 SHA-256 哈希链不可抵赖审计流'),
                  h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
                    h('span', { className: 'ops-badge', 'data-tone': chainStatus.valid ? 'ok' : 'err' },
                      chainStatus.valid ? `链校验通过 (${chainStatus.totalEvents} 条)` : '⚠️ 检测到篡改'),
                    h('button', {
                      type: 'button',
                      className: 'ops-btn',
                      style: { padding: '2px 8px', fontSize: '11px' },
                      disabled: busy,
                      onClick: () => handleAction('归档并交叉校验今日审计日志', async () => {
                        const r = await callRpc('archive-audit', {})
                        return `已归档 ${r.archived.manifest.eventCount} 条事件并完成 SHA-256 交叉校验 (${r.verified.valid ? 'VALID' : 'MISMATCH'})`
                      }),
                    }, '归档今日 JSONL'),
                  ),
                ),
                h('div', { className: 'ops-list' },
                  lifecycleEvents.slice(0, 14).map(ev => h('div', { key: ev.seq, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px' } },
                      h('strong', null, `#${ev.seq} ${ev.action}`),
                      h('span', { className: 'ops-muted' }, `${ev.actor.id} · ${String(ev.createdAt || '').slice(11, 19)}`),
                    ),
                    h('div', { className: 'ops-muted', style: { marginTop: '3px', fontSize: '11px' } },
                      `target=${ev.target.env || '-'}/${ev.target.ref || '-'} · hash=${ev.hash.slice(0, 14)}…`),
                  )),
                ),
              ),
            ),

            h('div', { className: 'ops-two-col' },
              h('div', { className: 'ops-card' },
                h('h2', { className: 'ops-section-title' },
                  h('span', null, 'SecretRef 下游凭据消费者台账（按消费者独立吊销 · 零明文）'),
                  h('span', { className: 'ops-badge', 'data-tone': 'info' }, `${secretBindings.length} 项绑定`),
                ),
                h('div', { className: 'ops-list' },
                  secretBindings.map(sb => h('div', { key: sb.id, className: 'ops-list-item', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                    h('div', null,
                      h('strong', { style: { fontSize: '12px' } }, `${sb.consumer} → ${sb.secretRef}`),
                      h('div', { className: 'ops-muted', style: { fontSize: '11px' } }, `${sb.env} · ${sb.systemKind} · ${sb.permissionScope}`),
                    ),
                    sb.status === 'active'
                      ? h('button', {
                          type: 'button',
                          className: 'ops-btn ops-btn-danger',
                          style: { padding: '2px 8px', fontSize: '11px' },
                          disabled: busy,
                          onClick: () => handleAction('独立吊销消费者凭据授权', async () => {
                            await callRpc('revoke-secret-consumer', { secretRef: sb.secretRef, consumer: sb.consumer })
                            return `已独立吊销消费者 ${sb.consumer} 对 ${sb.secretRef} 的访问权限`
                          }),
                        }, '吊销该消费者')
                      : h('span', { className: 'ops-badge', 'data-tone': 'err' }, '已吊销'),
                  )),
                ),
              ),

              h('div', { className: 'ops-card' },
                h('h2', { className: 'ops-section-title' },
                  h('span', null, 'Capability 最小权限白名单（未登记能力默认拒绝）'),
                  h('span', { className: 'ops-badge', 'data-tone': 'ok' }, `${capabilities.length} 项能力`),
                ),
                h('div', { className: 'ops-list' },
                  capabilities.map(cp => h('div', { key: cp.id, className: 'ops-list-item' },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '6px' } },
                      h('strong', { style: { fontSize: '12px' } }, cp.id),
                      h('span', { className: 'ops-badge' }, `${cp.riskTier} · ${cp.requiresApproval ? '需审批' : '自动/SOP'}`),
                    ),
                    h('div', { className: 'ops-muted', style: { fontSize: '11px', marginTop: '3px' } },
                      `${cp.description} | 允许环境: ${cp.allowedEnvs.join(', ')} | Namespace: ${cp.allowedNamespaces.join(', ')}`),
                  )),
                ),
              ),
            ),
          )
        }

        const renderConfigTab = () => {
          if (!draftSettings) return null
          const sbs = draftSettings.sandboxes || []
          const feishu = draftSettings.feishu || {}

          const updateSandboxRow = (idx, patch) => {
            const next = sbs.map((item, i) => (i === idx ? { ...item, ...patch } : item))
            setDraftSettings({ ...draftSettings, sandboxes: next })
          }

          return h('div', { style: { display: 'grid', gap: '18px' } },
            // 1. Autonomy & Attention-Budget Policy
            h('div', { className: 'ops-card' },
              h('h2', { className: 'ops-section-title' }, h('span', null, '1. 主动准入策略与静默巡检配置 (Attention Budget & Mandate)')),
              h('div', { className: 'ops-form-grid' },
                h('div', { className: 'ops-field' },
                  h('label', null, '主动事件准入模式 (针对监控告警与定时巡检)'),
                  h('select', {
                    className: 'ops-select',
                    value: draftSettings.admissionMode,
                    onChange: e => setDraftSettings({ ...draftSettings, admissionMode: e.target.value }),
                  },
                  h('option', { value: 'off' }, 'off — 关闭主动触发（仅响应飞书显式 @点名）'),
                  h('option', { value: 'observe' }, 'observe — 观察模式（默认推荐：记录 would_accept 到驾驶舱，不打扰群聊）'),
                  h('option', { value: 'auto' }, 'auto — 自动主动模式（告警/异常自动进沙箱初筛并推送飞书简报）'),
                  ),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '白名单群内纯文本运维需求自动触发（无需 @ 机器人）'),
                  h('select', {
                    className: 'ops-select',
                    value: feishu.demandAutoAdmit === false ? 'off' : 'on',
                    onChange: e => setDraftSettings({
                      ...draftSettings,
                      feishu: { ...feishu, demandAutoAdmit: e.target.value !== 'off' },
                    }),
                  },
                  h('option', { value: 'on' }, 'on — 识别到检查/排查/重启等运维需求即按显式请求进入沙箱（推荐）'),
                  h('option', { value: 'off' }, 'off — 仅 @ 机器人或私聊消息才触发，群内纯文本只记录不执行'),
                  ),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '定时静默巡检间隔（秒，正常时零打扰）'),
                  h('input', {
                    type: 'number',
                    min: 30,
                    className: 'ops-input',
                    value: draftSettings.patrolIntervalSec,
                    onChange: e => setDraftSettings({ ...draftSettings, patrolIntervalSec: Number(e.target.value) || 180 }),
                  }),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '外部监控告警 Webhook 鉴权 Token'),
                  h('input', {
                    type: 'password',
                    className: 'ops-input',
                    value: draftSettings.alertWebhookSecret || '',
                    onChange: e => setDraftSettings({ ...draftSettings, alertWebhookSecret: e.target.value }),
                  }),
                  h('span', { className: 'ops-muted', style: { fontSize: '11px' } },
                    '告警推送地址：POST /webhooks/feishu-ops/alerts (Header: X-Ops-Alert-Token)'),
                ),
              ),
            ),

            // 2. Isolated VM / Container Sandbox Fleet
            h('div', { className: 'ops-card' },
              h('div', { className: 'ops-section-title' },
                h('span', null, '2. 独立沙箱环境节点管理（支持 Docker 容器沙箱 与 KVM/云主机 VM 沙箱）'),
                h('button', {
                  type: 'button',
                  className: 'ops-btn',
                  onClick: () => setDraftSettings({
                    ...draftSettings,
                    sandboxes: [
                      ...sbs,
                      {
                        id: `sandbox-${Date.now().toString().slice(-4)}`,
                        name: '新独立沙箱节点',
                        kind: 'vm',
                        endpointUrl: 'http://127.0.0.1:18791',
                        sharedSecret: '',
                        enabled: true,
                      },
                    ],
                  }),
                }, '+ 新增容器 / VM 沙箱节点'),
              ),
              h('div', { className: 'ops-list' },
                sbs.map((sb, idx) => h('div', { key: sb.id, className: 'ops-list-item' },
                  h('div', { className: 'ops-form-grid' },
                    h('div', { className: 'ops-field' },
                      h('label', null, '节点 ID 与名称'),
                      h('input', {
                        className: 'ops-input',
                        value: sb.name,
                        onChange: e => updateSandboxRow(idx, { name: e.target.value }),
                      }),
                    ),
                    h('div', { className: 'ops-field' },
                      h('label', null, '沙箱隔离形态'),
                      h('select', {
                        className: 'ops-select',
                        value: sb.kind,
                        onChange: e => updateSandboxRow(idx, { kind: e.target.value }),
                      },
                      h('option', { value: 'container' }, 'Container 容器沙箱 (Docker / Podman / K8s Pod)'),
                      h('option', { value: 'vm' }, 'VM 虚拟机沙箱 (KVM / Firecracker / 独立云主机)'),
                      ),
                    ),
                    h('div', { className: 'ops-field' },
                      h('label', null, '沙箱守护进程地址 (Endpoint URL)'),
                      h('input', {
                        className: 'ops-input',
                        value: sb.endpointUrl,
                        onChange: e => updateSandboxRow(idx, { endpointUrl: e.target.value }),
                      }),
                    ),
                    h('div', { className: 'ops-field' },
                      h('label', null, '双向零信任 HMAC 共享密钥 (SANDBOX_SHARED_SECRET)'),
                      h('input', {
                        type: 'password',
                        className: 'ops-input',
                        value: sb.sharedSecret,
                        onChange: e => updateSandboxRow(idx, { sharedSecret: e.target.value }),
                      }),
                    ),
                  ),
                  h('div', { style: { marginTop: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                    h('button', {
                      type: 'button',
                      role: 'switch',
                      'aria-checked': String(Boolean(sb.enabled)),
                      className: 'ops-btn',
                      onClick: () => updateSandboxRow(idx, { enabled: !sb.enabled }),
                    }, sb.enabled ? '● 已启用该沙箱节点' : '○ 已停用该沙箱节点'),
                    sbs.length > 1 ? h('button', {
                      type: 'button',
                      className: 'ops-btn ops-btn-danger',
                      onClick: () => setDraftSettings({
                        ...draftSettings,
                        sandboxes: sbs.filter((_, i) => i !== idx),
                      }),
                    }, '移除节点') : null,
                  ),
                )),
              ),
            ),

            // 3. Feishu Bot Residency Config
            h('div', { className: 'ops-card' },
              h('div', { className: 'ops-section-title' },
                h('span', null, '3. 飞书机器人入驻配置 (事件回调 URL: POST /webhooks/feishu-ops/events)'),
                h('button', {
                  type: 'button',
                  className: 'ops-btn',
                  disabled: busy,
                  onClick: () => handleAction('发送飞书连通性测试卡片', async () => {
                    const r = await callRpc('test-feishu', {})
                    return r.delivered
                      ? `测试卡片已成功通过 ${r.channel} 送达飞书`
                      : `已生成测试卡片演练记录 (${r.channel}，填入飞书凭证保存后即可真实推送)`
                  }),
                }, '发送飞书测试卡片'),
              ),
              h('div', { className: 'ops-form-grid' },
                h('div', { className: 'ops-field' },
                  h('label', null, '飞书接入模式'),
                  h('select', {
                    className: 'ops-select',
                    value: feishu.mode || 'long_connection',
                    onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, mode: e.target.value } }),
                  },
                  h('option', { value: 'long_connection' }, '官方长连接 / 应用机器人 API 模式'),
                  h('option', { value: 'webhook_callback' }, 'HTTP 事件订阅回调 (/webhooks/feishu-ops/events)'),
                  h('option', { value: 'custom_bot_only' }, '仅群自定义机器人签名 Webhook 推送'),
                  ),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '飞书自建应用 App ID'),
                  h('input', {
                    className: 'ops-input',
                    placeholder: 'cli_a6xxxxxxxxxxxx',
                    value: feishu.appId || '',
                    onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, appId: e.target.value } }),
                  }),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '飞书自建应用 App Secret'),
                  h('input', {
                    type: 'password',
                    className: 'ops-input',
                    value: feishu.appSecret || '',
                    onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, appSecret: e.target.value } }),
                  }),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '事件订阅 Verification Token'),
                  h('input', {
                    className: 'ops-input',
                    value: feishu.verificationToken || '',
                    onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, verificationToken: e.target.value } }),
                  }),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '默认汇报飞书群 Chat ID (oc_xxx)'),
                  h('input', {
                    className: 'ops-input',
                    placeholder: 'oc_xxxxxxxxxxxxxxxx',
                    value: feishu.defaultChatId || '',
                    onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, defaultChatId: e.target.value } }),
                  }),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '可选：飞书群自定义机器人 Webhook URL (免建应用快速推送)'),
                  h('input', {
                    className: 'ops-input',
                    placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
                    value: feishu.customWebhookUrl || '',
                    onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, customWebhookUrl: e.target.value } }),
                  }),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '可选：群自定义机器人签名密钥'),
                  h('input', {
                    type: 'password',
                    className: 'ops-input',
                    value: feishu.customWebhookSecret || '',
                    onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, customWebhookSecret: e.target.value } }),
                  }),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '授权触发人 OpenID 白名单（逗号分隔，留空不限）'),
                  h('input', {
                    className: 'ops-input',
                    placeholder: 'ou_xxx1, ou_xxx2',
                    value: Array.isArray(feishu.allowedOpenIds) ? feishu.allowedOpenIds.join(', ') : '',
                    onChange: e => setDraftSettings({
                      ...draftSettings,
                      feishu: {
                        ...feishu,
                        allowedOpenIds: e.target.value.split(',').map(s => s.trim()).filter(Boolean),
                      },
                    }),
                  }),
                ),
                h('div', { className: 'ops-field' },
                  h('label', null, '授权飞书群 Chat ID 白名单（逗号分隔，留空不限）'),
                  h('input', {
                    className: 'ops-input',
                    placeholder: 'oc_xxx1, oc_xxx2',
                    value: Array.isArray(feishu.allowedChatIds) ? feishu.allowedChatIds.join(', ') : '',
                    onChange: e => setDraftSettings({
                      ...draftSettings,
                      feishu: {
                        ...feishu,
                        allowedChatIds: e.target.value.split(',').map(s => s.trim()).filter(Boolean),
                      },
                    }),
                  }),
                ),
              ),
              h('div', { style: { marginTop: '14px' } },
                h('button', {
                  type: 'button',
                  className: 'ops-btn ops-btn-primary',
                  disabled: busy,
                  onClick: () => handleAction('保存全部配置', async () => {
                    const saved = await callRpc('save-settings', { patch: draftSettings })
                    setDraftSettings(saved)
                    return '沙箱节点、准入策略与飞书配置已持久化生效'
                  }),
                }, '保存配置并重载巡检策略'),
              ),
            ),
          )
        }

        return h('div', { className: 'ops-cockpit-root' },
          h('style', null, STYLES),
          h('header', { className: 'ops-cockpit-header' },
            h('div', { className: 'ops-cockpit-title-row' },
              h('button', {
                type: 'button',
                className: 'ops-btn',
                onClick: () => ctx.layout.selectPanel(null),
              }, `← ${t('backToChat')}`),
              h('div', null,
                h('h1', null, cockpit?.spec?.title || '飞书主动运维驾驶舱'),
                h('p', { className: 'ops-cockpit-sub' },
                  cockpit?.spec?.subtitle || '独立容器/VM 沙箱隔离 · Agent 自演进视图 · 人机协同持续成长'),
              ),
            ),
            h('div', { className: 'ops-cockpit-actions' },
              h('button', {
                type: 'button',
                className: 'ops-btn',
                disabled: busy || loading,
                onClick: () => void loadOverview(true),
              }, t('refresh')),
              h('button', {
                type: 'button',
                className: 'ops-btn',
                disabled: busy,
                onClick: () => handleAction('执行静默巡检', async () => {
                  const r = await callRpc('run-patrol', {})
                  return r.healthy
                    ? '静默巡检完成：所有沙箱指标均在阈值内，保持零打扰（已记入审计日志）'
                    : `巡检发现 ${r.breaches.length} 项阈值越界，已按准入策略处理`
                }),
              }, t('runPatrol')),
              h('button', {
                type: 'button',
                className: 'ops-btn ops-btn-primary',
                disabled: busy,
                onClick: () => handleAction('模拟外部告警演练', async () => {
                  const r = await callRpc('simulate-alert', {
                    sandboxId: currentNode?.id,
                    title: 'Alertmanager: DiskAndVarLogGrowth (/var/log 日志快速增长告警)',
                  })
                  return r.observeRecorded
                    ? `当前处于 observe 观察模式：已记录 would_accept 工单 ${r.ticketId}（可在配置切为 auto 体验自动排障与驾驶舱自进化）`
                    : `告警已准入派单 (${r.ticketId})，沙箱已完成取证分析`
                }),
              }, t('simAlert')),
            ),
          ),

          h('nav', { className: 'ops-tabs', role: 'tablist' },
            [
              { id: 'cockpit', label: t('tabCockpit'), badge: cockpit ? `v${cockpit.version}` : null },
              {
                id: 'orchestration',
                label: t('tabOrchestration'),
                badge: `${(data?.tasks || []).length} 任务 / ${(data?.targets || []).length} 资产`,
              },
              {
                id: 'learning',
                label: t('tabLearning'),
                badge: data?.learning ? `${data.learning.runbooks.length} SOP` : null,
              },
              {
                id: 'security',
                label: t('tabSecurity'),
                badge: pendingApprovals > 0 ? `${pendingApprovals} 待批` : null,
                tone: pendingApprovals > 0 ? 'warn' : null,
              },
              { id: 'config', label: t('tabConfig'), badge: `${sandboxes.length} 节点` },
            ].map(tab => h('button', {
              key: tab.id,
              type: 'button',
              role: 'tab',
              className: 'ops-tab',
              'aria-selected': String(activeTab === tab.id),
              onClick: () => setActiveTab(tab.id),
            },
            h('span', null, tab.label),
            tab.badge ? h('span', { className: 'ops-badge', 'data-tone': tab.tone || undefined }, tab.badge) : null)),
          ),

          h('main', { className: 'ops-body' },
            notice ? h('div', { className: 'ops-banner' },
              h('span', null, notice),
              h('button', {
                type: 'button',
                className: 'ops-btn',
                style: { padding: '2px 8px' },
                onClick: () => setNotice(''),
              }, '关闭'),
            ) : null,
            loading && !data ? h('div', { className: 'ops-muted' }, '正在同步独立沙箱探针与驾驶舱版本...') : null,
            activeTab === 'cockpit' && renderCockpitTab(),
            activeTab === 'orchestration' && renderOrchestrationTab(),
            activeTab === 'learning' && renderLearningTab(),
            activeTab === 'security' && renderSecurityTab(),
            activeTab === 'config' && renderConfigTab(),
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
