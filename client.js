window.__ModuleLoader__.load({
  id: 'dsh-feishu-ops-cockpit',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef } = React

    const PANEL_ID = 'feishu-ops-cockpit'
    const LOCALE_NS = 'feishuOpsCockpit'

    const DICTIONARIES = {
      zh: {
        navLabel: '运维工单工作台',
        backToChat: '返回',
        refresh: '刷新',
        runPatrol: '立即巡检',
        tabWorkbench: '🎫 工单工作台',
        tabProjects: '🧠 项目全景大脑',
        tabPatrols: '🛡️ 持续巡检与审计',
        tabSettings: '⚙️ 接入与角色配置',
      },
      en: {
        navLabel: 'Ops Workbench',
        backToChat: 'Back',
        refresh: 'Refresh',
        runPatrol: 'Run Patrol',
        tabWorkbench: '🎫 Ticket Workbench',
        tabProjects: '🧠 Project Brain',
        tabPatrols: '🛡️ Patrols & Audit',
        tabSettings: '⚙️ Intake & Persona',
      },
    }

    const STYLES = [
      '.sre-root {',
      '  box-sizing: border-box;',
      '  height: 100%;',
      '  max-height: 100vh;',
      '  overflow: hidden;',
      '  display: flex;',
      '  flex-direction: column;',
      '  background: var(--dsw-alias-bg-base);',
      '  color: var(--dsw-alias-label-primary);',
      '  font-size: var(--dsh-content-font-size, 13px);',
      '  line-height: 1.5;',
      '  position: relative;',
      '}',
      '.sre-root * { box-sizing: border-box; }',
      '.sre-root :is(button, input, select, textarea):focus-visible {',
      '  outline: 2px solid var(--dsw-alias-link);',
      '  outline-offset: 1px;',
      '}',
      '.sre-topbar {',
      '  flex-shrink: 0;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  min-height: 46px;',
      '  padding: 5px 14px;',
      '  padding-inline-start: calc(14px + var(--dsh-frame-leading-clearance, 0px));',
      '  border-bottom: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: color-mix(in srgb, var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)) 92%, transparent);',
      '  backdrop-filter: blur(12px);',
      '  z-index: 15;',
      '}',
      '.sre-topbar-left {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  min-width: 0;',
      '  overflow-x: auto;',
      '  scrollbar-width: none;',
      '}',
      '.sre-topbar-left::-webkit-scrollbar { display: none; }',
      '.sre-topbar-right {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-shrink: 0;',
      '}',
      '.sre-persona-pill {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 3px 10px;',
      '  border-radius: 999px;',
      '  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-link) 42%, var(--dsw-alias-border-l1));',
      '  background: color-mix(in srgb, var(--dsw-alias-link) 10%, var(--dsw-alias-bg-base));',
      '  color: var(--dsw-alias-label-primary);',
      '  font: inherit;',
      '  font-size: 12px;',
      '  font-weight: 600;',
      '  cursor: pointer;',
      '  white-space: nowrap;',
      '}',
      '.sre-persona-pill:hover { background: color-mix(in srgb, var(--dsw-alias-link) 17%, var(--dsw-alias-bg-base)); }',
      '.sre-seg-tabs {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 2px;',
      '  padding: 2px;',
      '  border-radius: 8px;',
      '  background: var(--dsw-alias-bg-base);',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '}',
      '.sre-seg-tab {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  padding: 3px 9px;',
      '  border: 0;',
      '  border-radius: 6px;',
      '  background: transparent;',
      '  color: var(--dsw-alias-label-secondary);',
      '  font: inherit;',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  cursor: pointer;',
      '  white-space: nowrap;',
      '}',
      '.sre-seg-tab[aria-selected="true"] {',
      '  background: var(--dsw-alias-bg-layer-1);',
      '  color: var(--dsw-alias-label-primary);',
      '  font-weight: 600;',
      '}',
      '.sre-btn {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 4px;',
      '  padding: 4px 9px;',
      '  border-radius: 7px;',
      '  border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));',
      '  background: var(--dsw-alias-bg-base);',
      '  color: var(--dsw-alias-label-primary);',
      '  font: inherit;',
      '  font-size: 11.5px;',
      '  font-weight: 500;',
      '  cursor: pointer;',
      '  white-space: nowrap;',
      '  transition: background-color 120ms ease, border-color 120ms ease;',
      '}',
      '.sre-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); }',
      '.sre-btn:disabled { opacity: 0.48; cursor: default; }',
      '.sre-btn-primary {',
      '  border-color: color-mix(in srgb, var(--dsw-alias-link) 45%, transparent);',
      '  background: color-mix(in srgb, var(--dsw-alias-link) 13%, var(--dsw-alias-bg-base));',
      '  color: var(--dsw-alias-link);',
      '  font-weight: 600;',
      '}',
      '.sre-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-link) 20%, var(--dsw-alias-bg-base)); }',
      '.sre-btn-success {',
      '  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 48%, transparent);',
      '  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, var(--dsw-alias-bg-base));',
      '  color: var(--dsw-alias-state-success-primary);',
      '  font-weight: 600;',
      '}',
      '.sre-btn-success:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 22%, var(--dsw-alias-bg-base)); }',
      '.sre-btn-warn {',
      '  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, transparent);',
      '  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 13%, var(--dsw-alias-bg-base));',
      '  color: var(--dsw-alias-state-warn-primary);',
      '  font-weight: 600;',
      '}',
      '.sre-btn-danger {',
      '  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent);',
      '  color: var(--dsw-alias-state-error-primary);',
      '}',
      '.sre-input, .sre-select, .sre-textarea {',
      '  width: 100%;',
      '  padding: 5px 9px;',
      '  border-radius: 7px;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: var(--dsw-alias-bg-base);',
      '  color: var(--dsw-alias-label-primary);',
      '  font: inherit;',
      '  font-size: 12px;',
      '}',
      '.sre-select-compact { width: auto; max-width: 196px; padding: 3px 7px; font-size: 11.5px; }',
      '.sre-textarea { min-height: 68px; resize: vertical; line-height: 1.5; }',
      '.sre-badge {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  padding: 1px 7px;',
      '  border-radius: 999px;',
      '  font-size: 10.5px;',
      '  font-weight: 600;',
      '  white-space: nowrap;',
      '  background: var(--dsw-alias-bg-layer-1);',
      '  color: var(--dsw-alias-label-secondary);',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '}',
      '.sre-badge[data-tone="ok"] {',
      '  color: var(--dsw-alias-state-success-primary);',
      '  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent);',
      '  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 30%, transparent);',
      '}',
      '.sre-badge[data-tone="warn"] {',
      '  color: var(--dsw-alias-state-warn-primary);',
      '  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 13%, transparent);',
      '  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, transparent);',
      '}',
      '.sre-badge[data-tone="err"] {',
      '  color: var(--dsw-alias-state-error-primary);',
      '  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 13%, transparent);',
      '  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, transparent);',
      '}',
      '.sre-badge[data-tone="info"] {',
      '  color: var(--dsw-alias-link);',
      '  background: color-mix(in srgb, var(--dsw-alias-link) 12%, transparent);',
      '  border-color: color-mix(in srgb, var(--dsw-alias-link) 30%, transparent);',
      '}',
      '.sre-muted { color: var(--dsw-alias-label-secondary); font-size: 11.5px; }',
      '.sre-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11.5px; }',

      /* 3-Column Single-Screen Ops Ticket Workbench */
      '.sre-workbench {',
      '  flex: 1;',
      '  min-height: 0;',
      '  display: grid;',
      '  grid-template-columns: 280px minmax(0, 1fr) 328px;',
      '  overflow: hidden;',
      '}',
      '.sre-workbench[data-right-collapsed="true"] {',
      '  grid-template-columns: 280px minmax(0, 1fr) 0px;',
      '}',
      '.sre-col-left {',
      '  min-height: 0;',
      '  display: flex;',
      '  flex-direction: column;',
      '  border-inline-end: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: color-mix(in srgb, var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)) 55%, var(--dsw-alias-bg-base));',
      '}',
      '.sre-col-center {',
      '  min-height: 0;',
      '  min-width: 0;',
      '  display: flex;',
      '  flex-direction: column;',
      '  background: var(--dsw-alias-bg-base);',
      '}',
      '.sre-col-right {',
      '  min-height: 0;',
      '  display: flex;',
      '  flex-direction: column;',
      '  border-inline-start: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: color-mix(in srgb, var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)) 45%, var(--dsw-alias-bg-base));',
      '  overflow: hidden;',
      '}',

      /* Queue Cards */
      '.sre-queue-head {',
      '  flex-shrink: 0;',
      '  padding: 10px 11px 8px;',
      '  border-bottom: 0.5px solid var(--dsw-alias-border-l1);',
      '  display: grid;',
      '  gap: 7px;',
      '}',
      '.sre-queue-pills {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  gap: 4px;',
      '}',
      '.sre-filter-pill {',
      '  padding: 2px 7px;',
      '  border-radius: 6px;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: var(--dsw-alias-bg-base);',
      '  color: var(--dsw-alias-label-secondary);',
      '  font: inherit;',
      '  font-size: 11px;',
      '  cursor: pointer;',
      '}',
      '.sre-filter-pill[data-active="true"] {',
      '  border-color: var(--dsw-alias-link);',
      '  color: var(--dsw-alias-link);',
      '  background: color-mix(in srgb, var(--dsw-alias-link) 11%, var(--dsw-alias-bg-base));',
      '  font-weight: 600;',
      '}',
      '.sre-queue-list {',
      '  flex: 1;',
      '  min-height: 0;',
      '  overflow-y: auto;',
      '  padding: 8px 10px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 7px;',
      '}',
      '.sre-ticket-card {',
      '  border-radius: 9px;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  border-inline-start: 3px solid var(--sre-tk-accent, var(--dsw-alias-border-l2));',
      '  background: var(--dsw-alias-bg-base);',
      '  padding: 8px 10px;',
      '  display: grid;',
      '  gap: 5px;',
      '  cursor: pointer;',
      '  transition: border-color 120ms ease, background-color 120ms ease;',
      '}',
      '.sre-ticket-card:hover { border-color: color-mix(in srgb, var(--dsw-alias-link) 45%, var(--dsw-alias-border-l1)); }',
      '.sre-ticket-card[data-selected="true"] {',
      '  border-color: var(--dsw-alias-link);',
      '  background: color-mix(in srgb, var(--dsw-alias-link) 6%, var(--dsw-alias-bg-base));',
      '}',
      '.sre-ticket-card[data-prio="P1"] { --sre-tk-accent: var(--dsw-alias-state-error-primary); }',
      '.sre-ticket-card[data-prio="P2"] { --sre-tk-accent: var(--dsw-alias-state-warn-primary); }',
      '.sre-ticket-card[data-stage="archived"] { --sre-tk-accent: var(--dsw-alias-state-success-primary); opacity: 0.86; }',
      '.sre-ticket-card[data-stage="dismissed"] { --sre-tk-accent: var(--dsw-alias-border-l2); opacity: 0.68; }',
      '.sre-clamp-2 {',
      '  display: -webkit-box;',
      '  -webkit-line-clamp: 2;',
      '  -webkit-box-orient: vertical;',
      '  overflow: hidden;',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '  line-height: 1.4;',
      '}',

      /* Center Ticket Header, Timeline & Composer */
      '.sre-tk-header {',
      '  flex-shrink: 0;',
      '  padding: 9px 14px;',
      '  border-bottom: 0.5px solid var(--dsw-alias-border-l1);',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 50%, var(--dsw-alias-bg-base));',
      '}',
      '.sre-timeline {',
      '  flex: 1;',
      '  min-height: 0;',
      '  overflow-y: auto;',
      '  padding: 14px 18px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 12px;',
      '}',
      '.sre-user-turn {',
      '  align-self: flex-end;',
      '  max-width: 84%;',
      '  display: flex;',
      '  flex-direction: column;',
      '  align-items: flex-end;',
      '  gap: 3px;',
      '}',
      '.sre-user-bubble {',
      '  padding: 8px 12px;',
      '  border-radius: 12px 12px 3px 12px;',
      '  background: color-mix(in srgb, var(--dsw-alias-link) 13%, var(--dsw-alias-bg-layer-1));',
      '  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-link) 30%, var(--dsw-alias-border-l1));',
      '  font-size: 12.5px;',
      '  white-space: pre-wrap;',
      '  word-break: break-word;',
      '}',
      '.sre-assistant-turn {',
      '  display: grid;',
      '  gap: 7px;',
      '  padding: 10px 13px;',
      '  border-radius: 11px;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: color-mix(in srgb, var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)) 65%, var(--dsw-alias-bg-base));',
      '}',
      '.sre-fold-row {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  max-width: 100%;',
      '  padding: 2px 8px;',
      '  border-radius: 6px;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: var(--dsw-alias-bg-base);',
      '  color: var(--dsw-alias-label-secondary);',
      '  font: inherit;',
      '  font-size: 11px;',
      '  cursor: pointer;',
      '}',
      '.sre-fold-preview { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 420px; }',
      '.sre-fold-body {',
      '  margin-top: 5px;',
      '  padding: 8px 10px;',
      '  border-radius: 7px;',
      '  background: var(--dsw-alias-bg-base);',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  font-size: 11.5px;',
      '  color: var(--dsw-alias-label-secondary);',
      '  white-space: pre-wrap;',
      '  max-height: 220px;',
      '  overflow-y: auto;',
      '}',
      '.sre-action-box {',
      '  border-radius: 11px;',
      '  padding: 12px 14px;',
      '  display: grid;',
      '  gap: 9px;',
      '  border: 1px solid color-mix(in srgb, var(--dsw-alias-link) 38%, var(--dsw-alias-border-l1));',
      '  background: color-mix(in srgb, var(--dsw-alias-link) 5%, var(--dsw-alias-bg-base));',
      '}',
      '.sre-action-box[data-tone="warn"] {',
      '  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, var(--dsw-alias-border-l1));',
      '  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 6%, var(--dsw-alias-bg-base));',
      '}',
      '.sre-composer {',
      '  flex-shrink: 0;',
      '  padding: 9px 14px 11px;',
      '  border-top: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: var(--dsw-alias-bg-base);',
      '  display: flex;',
      '  gap: 8px;',
      '  align-items: flex-end;',
      '}',
      '.sre-composer textarea {',
      '  flex: 1;',
      '  min-height: 38px;',
      '  max-height: 110px;',
      '  padding: 7px 10px;',
      '  border-radius: 9px;',
      '  border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));',
      '  background: var(--dsw-alias-bg-layer-1);',
      '  color: var(--dsw-alias-label-primary);',
      '  font: inherit;',
      '  font-size: 12.5px;',
      '  resize: none;',
      '}',

      /* Right Context & Induction Column */
      '.sre-right-head {',
      '  flex-shrink: 0;',
      '  padding: 8px 11px;',
      '  border-bottom: 0.5px solid var(--dsw-alias-border-l1);',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 6px;',
      '}',
      '.sre-right-body {',
      '  flex: 1;',
      '  min-height: 0;',
      '  overflow-y: auto;',
      '  padding: 10px 11px 16px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '}',
      '.sre-mini-card {',
      '  border-radius: 9px;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: var(--dsw-alias-bg-base);',
      '  padding: 9px 11px;',
      '  display: grid;',
      '  gap: 6px;',
      '}',
      '.sre-redline-box {',
      '  border-radius: 9px;',
      '  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l1));',
      '  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, var(--dsw-alias-bg-base));',
      '  padding: 8px 10px;',
      '  display: grid;',
      '  gap: 4px;',
      '}',
      '.sre-progress-track {',
      '  height: 6px;',
      '  border-radius: 999px;',
      '  background: var(--dsw-alias-bg-layer-1);',
      '  overflow: hidden;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '}',
      '.sre-progress-fill {',
      '  display: block;',
      '  height: 100%;',
      '  border-radius: 999px;',
      '  background: var(--dsw-alias-state-success-primary);',
      '  transition: width 220ms ease;',
      '}',

      /* Guided Onboarding Studio */
      '.sre-onboarding-studio {',
      '  flex: 1;',
      '  min-height: 0;',
      '  display: grid;',
      '  grid-template-columns: minmax(0, 1fr) 360px;',
      '  overflow: hidden;',
      '}',
      '.sre-onboarding-main {',
      '  min-height: 0;',
      '  overflow-y: auto;',
      '  padding: 18px 24px 28px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 14px;',
      '}',
      '.sre-onboarding-preview {',
      '  min-height: 0;',
      '  overflow-y: auto;',
      '  padding: 16px 16px 24px;',
      '  border-inline-start: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: color-mix(in srgb, var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)) 65%, var(--dsw-alias-bg-base));',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 11px;',
      '}',
      '.sre-step-bar {',
      '  display: grid;',
      '  grid-template-columns: repeat(4, minmax(0, 1fr));',
      '  gap: 8px;',
      '}',
      '.sre-step-item {',
      '  padding: 8px 10px;',
      '  border-radius: 9px;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: var(--dsw-alias-bg-layer-1);',
      '  cursor: pointer;',
      '  text-align: left;',
      '  font: inherit;',
      '  color: var(--dsw-alias-label-secondary);',
      '}',
      '.sre-step-item[data-active="true"] {',
      '  border-color: var(--dsw-alias-link);',
      '  background: color-mix(in srgb, var(--dsw-alias-link) 11%, var(--dsw-alias-bg-base));',
      '  color: var(--dsw-alias-label-primary);',
      '}',

      /* Secondary Scroll Pages & Markdown */
      '.sre-scroll-page { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 18px 28px; }',
      '.sre-page-inner { max-width: 1340px; margin: 0 auto; display: grid; gap: 14px; }',
      '.sre-panel {',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  border-radius: 11px;',
      '  background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));',
      '  padding: 13px 15px;',
      '}',
      '.sre-panel-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }',
      '.sre-panel-title { margin: 0; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 7px; }',
      '.sre-two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }',
      '.sre-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }',
      '.sre-field { display: grid; gap: 4px; }',
      '.sre-field label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-weight: 500; }',
      '.sre-md-body { display: grid; gap: 6px; font-size: 12.5px; line-height: 1.58; word-break: break-word; }',
      '.sre-md-p { margin: 0; }',
      '.sre-md-h { margin: 3px 0 0; font-size: 13px; font-weight: 600; }',
      '.sre-md-ul { margin: 0; padding-inline-start: 18px; display: grid; gap: 3px; }',
      '.sre-md-pre {',
      '  margin: 0;',
      '  padding: 8px 10px;',
      '  border-radius: 7px;',
      '  background: var(--dsw-alias-bg-base);',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;',
      '  font-size: 11.5px;',
      '  overflow-x: auto;',
      '  white-space: pre-wrap;',
      '}',
      '.sre-md-inline-code {',
      '  padding: 1px 5px;',
      '  border-radius: 4px;',
      '  background: var(--dsw-alias-bg-base);',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;',
      '  font-size: 11.5px;',
      '}',
      '.sre-md-table-wrap { overflow-x: auto; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-l1); }',
      '.sre-md-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }',
      '.sre-md-table th, .sre-md-table td { padding: 5px 8px; border-bottom: 0.5px solid var(--dsw-alias-border-l1); text-align: left; }',
      '.sre-md-table th { background: var(--dsw-alias-bg-base); font-weight: 600; }',

      /* Modals & Toast */
      '.sre-modal-backdrop {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 60;',
      '  background: rgba(0, 0, 0, 0.52);',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  padding: 20px;',
      '}',
      '.sre-modal-card {',
      '  width: min(740px, 95vw);',
      '  max-height: 86vh;',
      '  border-radius: 13px;',
      '  border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));',
      '  background: var(--dsw-alias-bg-base);',
      '  display: flex;',
      '  flex-direction: column;',
      '  overflow: hidden;',
      '  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.38);',
      '}',
      '.sre-scope-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  padding: 7px 10px;',
      '  border-radius: 8px;',
      '  border: 0.5px solid var(--dsw-alias-border-l1);',
      '  background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));',
      '  cursor: pointer;',
      '  user-select: none;',
      '}',
      '.sre-scope-row[data-checked="true"] {',
      '  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, var(--dsw-alias-border-l1));',
      '  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, var(--dsw-alias-bg-base));',
      '}',
      '.sre-toast {',
      '  position: fixed;',
      '  bottom: 16px;',
      '  right: 18px;',
      '  z-index: 80;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  padding: 8px 13px;',
      '  border-radius: 9px;',
      '  border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));',
      '  background: var(--dsw-alias-bg-layer-1);',
      '  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.28);',
      '  font-size: 12px;',
      '  max-width: 440px;',
      '}',
      '@media (max-width: 1060px) {',
      '  .sre-workbench { grid-template-columns: 240px minmax(0, 1fr); }',
      '  .sre-col-right { display: none; }',
      '  .sre-onboarding-studio { grid-template-columns: minmax(0, 1fr); }',
      '  .sre-two-col { grid-template-columns: minmax(0, 1fr); }',
      '}',
    ].join('\n')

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
        h('rect', { x: 2.5, y: 3.5, width: 19, height: 15, rx: 2.5 }),
        h('path', { d: 'M7 9h10' }),
        h('path', { d: 'M7 13h6' }),
        h('circle', { cx: 16.5, cy: 13.5, r: 1.5 }),
      )
    }

    function humanizeRisk(tier) {
      if (tier === 'L3_CRITICAL') return '高危（双人确认）'
      if (tier === 'L2_HIGH_RISK') return '受控变更'
      if (tier === 'L1_CONTROLLED') return '低风险受控'
      return 'L0 只读'
    }

    function humanizeTicketType(type) {
      switch (type) {
        case 'change': return '变更'
        case 'request': return '请求'
        case 'inquiry': return '咨询'
        case 'patrol': return '巡检预警'
        default: return '故障排障'
      }
    }

    function humanizeInductionKind(kind) {
      switch (kind) {
        case 'asset': return '🗺️ 资产拓扑'
        case 'sop': return '⚡ 标准 SOP'
        case 'redline': return '🚫 运维红线'
        case 'patrol': return '🛡️ 持续巡检'
        default: return '📖 档案补充'
      }
    }

    function getTicketStatusMeta(status, ticket = null) {
      switch (status) {
        case 'pending_review':
        case 'observed_would_accept':
          return { label: '待核实接单', dot: '🟠', tone: 'warn', stage: 'pending_review', isPendingReview: true, isAwaitingRequester: false, isArchived: false }
        case 'planning':
        case 'running':
        case 'queued':
          return { label: '取证与方案生成中', dot: '🔵', tone: 'info', stage: 'planning', isPendingReview: false, isAwaitingRequester: false, isArchived: false }
        case 'awaiting_requester':
          return { label: '待需求方确认', dot: '🟡', tone: 'warn', stage: 'awaiting_requester', isPendingReview: false, isAwaitingRequester: true, isArchived: false }
        case 'plan_ready': {
          const confirmed = ticket?.pendingConfirmation?.status === 'answered'
          return {
            label: confirmed ? '需求方已确认 · 待执行' : '方案就绪 · 待确认执行',
            dot: '🟣',
            tone: confirmed ? 'ok' : 'info',
            stage: 'plan_ready',
            isPendingReview: false,
            isAwaitingRequester: false,
            isArchived: false,
          }
        }
        case 'awaiting_approval':
          return { label: '待人工审批', dot: '🟠', tone: 'warn', stage: 'plan_ready', isPendingReview: false, isAwaitingRequester: false, isArchived: false }
        case 'executing':
          return { label: '沙箱执行中', dot: '⚡', tone: 'info', stage: 'executing', isPendingReview: false, isAwaitingRequester: false, isArchived: false }
        case 'archived':
        case 'resolved':
          return {
            label: ticket?.requesterVerified ? '已验收完结' : '已办结归档',
            dot: '🟢',
            tone: 'ok',
            stage: 'archived',
            isPendingReview: false,
            isAwaitingRequester: false,
            isArchived: true,
          }
        case 'dismissed':
          return { label: '已忽略关闭', dot: '⚪', tone: undefined, stage: 'dismissed', isPendingReview: false, isAwaitingRequester: false, isArchived: true }
        default:
          return { label: status || '处理中', dot: '⚪', tone: undefined, stage: 'planning', isPendingReview: false, isAwaitingRequester: false, isArchived: false }
      }
    }

    function splitProseAndLeakedReasoning(rawText, explicitReasoning = '') {
      let text = String(rawText ?? '')
      const reasonParts = []
      if (explicitReasoning && String(explicitReasoning).trim()) {
        reasonParts.push(String(explicitReasoning).trim())
      }
      text = text.replace(/<think>([\s\S]*?)<\/think>/gi, (_, inner) => {
        if (inner && inner.trim()) reasonParts.push(inner.trim())
        return ''
      }).trim()
      const tailLeakIdx = text.search(/\n+(?:I should:\s*\n|Let's think:\s*\n|Better:\s*a probe\b)/i)
      if (tailLeakIdx > 15) {
        reasonParts.push(text.slice(tailLeakIdx).trim())
        text = text.slice(0, tailLeakIdx).trim()
      }
      return {
        visibleText: text || (reasonParts.length > 0 ? '已完成现场检查。' : ''),
        reasoningText: reasonParts.join('\n\n'),
      }
    }

    function renderInlineMarkdown(line, keyPrefix = 'in') {
      const str = String(line ?? '')
      if (!str) return null
      const tokenRe = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g
      const parts = str.split(tokenRe)
      return parts.map((part, idx) => {
        if (!part) return null
        const k = `${keyPrefix}-${idx}`
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return h('strong', { key: k }, part.slice(2, -2))
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return h('code', { key: k, className: 'sre-md-inline-code' }, part.slice(1, -1))
        }
        const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
        if (linkMatch) {
          return h('a', {
            key: k,
            href: linkMatch[2],
            target: '_blank',
            rel: 'noopener noreferrer',
            style: { color: 'var(--dsw-alias-link)', textDecoration: 'underline' },
          }, linkMatch[1])
        }
        return part
      })
    }

    function RichMarkdown({ text }) {
      const raw = String(text ?? '').trim()
      if (!raw) return null
      const lines = raw.replace(/\r\n/g, '\n').split('\n')
      const blocks = []
      let i = 0

      while (i < lines.length) {
        const line = lines[i]
        const trimmed = line.trim()
        if (!trimmed) { i++; continue }

        if (trimmed.startsWith('```')) {
          const codeLines = []
          i++
          while (i < lines.length && !lines[i].trim().startsWith('```')) {
            codeLines.push(lines[i])
            i++
          }
          if (i < lines.length) i++
          blocks.push(h('pre', { key: `pre-${blocks.length}`, className: 'sre-md-pre' }, codeLines.join('\n')))
          continue
        }

        const nextTrimmed = (lines[i + 1] || '').trim()
        if (trimmed.startsWith('|') && trimmed.endsWith('|') && /^\|[\s:|-]+\|$/.test(nextTrimmed)) {
          const headers = trimmed.split('|').slice(1, -1).map(c => c.trim())
          i += 2
          const rows = []
          while (i < lines.length && lines[i].trim().startsWith('|')) {
            rows.push(lines[i].trim().split('|').slice(1, -1).map(c => c.trim()))
            i++
          }
          blocks.push(
            h('div', { key: `tbl-${blocks.length}`, className: 'sre-md-table-wrap' },
              h('table', { className: 'sre-md-table' },
                h('thead', null,
                  h('tr', null, headers.map((hd, hi) => h('th', { key: hi }, renderInlineMarkdown(hd, `th-${hi}`))))),
                h('tbody', null,
                  rows.map((r, ri) => h('tr', { key: ri },
                    r.map((cell, ci) => h('td', { key: ci }, renderInlineMarkdown(cell, `td-${ri}-${ci}`)))))))),
          )
          continue
        }

        const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
        if (headingMatch) {
          blocks.push(h('div', { key: `h-${blocks.length}`, className: 'sre-md-h' }, renderInlineMarkdown(headingMatch[2], `h-${i}`)))
          i++
          continue
        }

        if (/^([-*•]|\d+\.)\s+/.test(trimmed)) {
          const items = []
          while (i < lines.length && /^([-*•]|\d+\.)\s+/.test(lines[i].trim())) {
            const itemText = lines[i].trim().replace(/^([-*•]|\d+\.)\s+/, '')
            items.push(h('li', { key: `li-${i}` }, renderInlineMarkdown(itemText, `li-${i}`)))
            i++
          }
          blocks.push(h('ul', { key: `ul-${blocks.length}`, className: 'sre-md-ul' }, items))
          continue
        }

        blocks.push(h('p', { key: `p-${blocks.length}`, className: 'sre-md-p' }, renderInlineMarkdown(trimmed, `p-${i}`)))
        i++
      }

      return h('div', { className: 'sre-md-body' }, blocks)
    }

    function buildDialogTurnsForTicket(ticket, optimisticUserMsg = '') {
      if (!ticket) {
        return optimisticUserMsg
          ? [{ id: 'opt-u', role: 'user', text: optimisticUserMsg, createdAt: new Date().toISOString() }]
          : []
      }
      if (Array.isArray(ticket.chatTurns) && ticket.chatTurns.length > 0) {
        const mapped = ticket.chatTurns.map((turn, idx) => {
          if (turn.role === 'user') return turn
          const cleaned = splitProseAndLeakedReasoning(turn.text, turn.reasoningText)
          return {
            ...turn,
            id: turn.id || `turn-${idx}`,
            text: cleaned.visibleText,
            reasoningText: cleaned.reasoningText,
          }
        })
        if (optimisticUserMsg) {
          mapped.push({ id: 'opt-u', role: 'user', text: optimisticUserMsg, createdAt: new Date().toISOString() })
        }
        return mapped
      }
      const userText = ticket.observedPayload?.observed_text || ticket.title
      const turns = [{ id: `u-${ticket.id}`, role: 'user', text: userText, createdAt: ticket.createdAt }]
      const rawAssistant = ticket.diagnosis?.rootCause || ticket.diagnosis?.summary || ''
      if (rawAssistant && ticket.status !== 'pending_review') {
        const cleaned = splitProseAndLeakedReasoning(rawAssistant, ticket.diagnosis?.reasoningText || '')
        turns.push({
          id: `a-${ticket.id}`,
          role: 'assistant',
          text: cleaned.visibleText,
          reasoningText: cleaned.reasoningText,
          toolSteps: ticket.diagnosis?.executedSteps || [],
          approvalId: ticket.diagnosis?.approvalId || null,
          model: ticket.diagnosis?.model || ticket.diagnosis?.engineMode || '',
          createdAt: ticket.updatedAt || ticket.createdAt,
        })
      }
      if (optimisticUserMsg) {
        turns.push({ id: 'opt-u', role: 'user', text: optimisticUserMsg, createdAt: new Date().toISOString() })
      }
      return turns
    }

    const SAMPLE_DOC_TEMPLATE = [
      '# 电商核心交易系统 — 运维交接手册',
      '- 负责人：陈工',
      '- 生产主域名：https://tier0.dev',
      '- 应用与配置路径：/etc/nginx/nginx.conf, /var/log/nginx',
      '- 核心组件：nginx, node, redis, docker',
      '',
      '## 运维红线',
      '- 严禁未经业务负责人确认直接删除 /data/archive 归档目录',
      '- 禁止在工作日晚高峰 (19:00-22:00) 直接重启核心网关容器',
      '',
      '## 磁盘高水位排查与清理 SOP',
      '```bash',
      'df -h',
      'du -sh /var/log /tmp',
      '```',
    ].join('\n')

    function createClientComponent(ctx) {
      const t = ctx.locale.bind(LOCALE_NS)

      return function MainOpsWorkbenchPage() {
        const [activeTab, setActiveTab] = useState('workbench')
        const [data, setData] = useState(null)
        const [loading, setLoading] = useState(true)
        const [busy, setBusy] = useState(false)
        const [chatSending, setChatSending] = useState(false)
        const [optimisticUserMsg, setOptimisticUserMsg] = useState('')
        const [notice, setNotice] = useState('')

        // Project & Onboarding Studio state
        const [selectedProjectFilter, setSelectedProjectFilter] = useState('ALL')
        const [activeBrainProjectId, setActiveBrainProjectId] = useState('')
        const [showOnboardingStudio, setShowOnboardingStudio] = useState(false)
        const [skipAutoOnboarding, setSkipAutoOnboarding] = useState(false)
        const [onboardingStep, setOnboardingStep] = useState(1)
        const [onboardingProjectId, setOnboardingProjectId] = useState('')
        const [onboardingChatInput, setOnboardingChatInput] = useState('')
        const [onboardingChatLog, setOnboardingChatLog] = useState([])
        const [onboardingForm, setOnboardingForm] = useState({
          engineerName: '灵枢',
          name: '',
          env: 'prod',
          owner: '',
          domainsText: '',
          description: '',
          sandboxIds: [],
          feishuTargetKeys: [],
          docsText: '',
          localDirPath: '',
        })

        // Workbench 3-Column State
        const [selectedTicketId, setSelectedTicketId] = useState(null)
        const [ticketFilter, setTicketFilter] = useState('pending') // 'pending' | 'in_progress' | 'awaiting_requester' | 'archived' | 'all'
        const [ticketSearch, setTicketSearch] = useState('')
        const [rightColCollapsed, setRightColCollapsed] = useState(false)
        const [rightColTab, setRightColTab] = useState('context') // 'context' | 'inductions'
        const [acceptNoteDrafts, setAcceptNoteDrafts] = useState({})
        const [sendAcceptAckMap, setSendAcceptAckMap] = useState({})
        const [replyDraftEdits, setReplyDraftEdits] = useState({})
        const [uncheckedInductionIds, setUncheckedInductionIds] = useState({})
        const [manualInductionForm, setManualInductionForm] = useState({ kind: 'redline', title: '', summary: '' })
        const [chatInput, setChatInput] = useState('')
        const [expandedThoughts, setExpandedThoughts] = useState({})
        const [expandedTools, setExpandedTools] = useState({})
        const [approvalNotes, setApprovalNotes] = useState({})
        const [postmortemPreview, setPostmortemPreview] = useState(null)

        // New Ticket Modal State
        const [showNewTicketModal, setShowNewTicketModal] = useState(false)
        const [newTicketForm, setNewTicketForm] = useState({
          title: '',
          detail: '',
          projectId: '',
          ticketType: 'incident',
          priority: 'P2',
          autoAccept: true,
        })

        // Requester Confirmation Composer State
        const [openConfirmComposers, setOpenConfirmComposers] = useState({})
        const [confirmQuestionDrafts, setConfirmQuestionDrafts] = useState({})
        const [confirmOptionsDrafts, setConfirmOptionsDrafts] = useState({})

        // Project Brain Tab Forms
        const [showImportModal, setShowImportModal] = useState(false)
        const [importForm, setImportForm] = useState({ rawText: '', localDirPath: '' })
        const [newAssetForm, setNewAssetForm] = useState({ kind: 'domain', name: '', value: '' })
        const [newSopForm, setNewSopForm] = useState({ title: '', triggerPattern: '', diagnosticCmd: '', remediationCmd: '', notes: '' })
        const [newRedlineText, setNewRedlineText] = useState('')
        const [newPatrolForm, setNewPatrolForm] = useState({ projectId: '', name: '', kind: 'http_url', target: '' })

        // Persona & Settings Drafts
        const [personaDraft, setPersonaDraft] = useState(null)
        const [draftSettings, setDraftSettings] = useState(null)

        // Feishu QR Binding & Monitored Chat Checkbox Modal State
        const [showFeishuModal, setShowFeishuModal] = useState(false)
        const [qrState, setQrState] = useState(null)
        const [scopeTypeFilter, setScopeTypeFilter] = useState('all')
        const [scopeSearch, setScopeSearch] = useState('')
        const [manualTargetForm, setManualTargetForm] = useState({ chatType: 'p2p', id: '', name: '' })
        const [autoSyncedModalOnce, setAutoSyncedModalOnce] = useState(false)

        const dialogScrollRef = useRef(null)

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
            if (view.feishuBinding) setQrState(view.feishuBinding)
            setDraftSettings(prev => prev ?? view.settings)
            setPersonaDraft(prev => prev ?? view.engineer?.profile)
            if (!activeBrainProjectId && view.projects?.[0]?.id) {
              setActiveBrainProjectId(view.projects[0].id)
            }
            if (onboardingForm.sandboxIds.length === 0 && view.sandboxStates?.[0]?.id) {
              setOnboardingForm(prev => ({
                ...prev,
                engineerName: view.engineer?.profile?.name || prev.engineerName,
                sandboxIds: [view.sandboxStates[0].id],
                feishuTargetKeys: (view.feishuChatTargets || []).filter(it => it.monitored).map(it => it.targetKey),
              }))
            }
          } catch (err) {
            setNotice(`同步工作台数据失败：${String(err.message || err)}`)
          } finally {
            setLoading(false)
          }
        }, [callRpc, activeBrainProjectId, onboardingForm.sandboxIds.length])

        useEffect(() => {
          void loadOverview(true)
          const timer = setInterval(() => {
            void loadOverview(false)
          }, 10000)
          return () => clearInterval(timer)
        }, [loadOverview])

        // Poll Feishu QR binding / personal directory OAuth status while modal is open
        useEffect(() => {
          if (!showFeishuModal) return undefined
          const botQrSt = qrState?.qrSession?.status
          const userQrSt = qrState?.userAuthSession?.status
          const botPolling = botQrSt === 'starting' || botQrSt === 'qr_ready' || botQrSt === 'polling'
          const userPolling = userQrSt === 'starting' || userQrSt === 'qr_ready' || userQrSt === 'polling'
          if (!botPolling && !userPolling) return undefined

          const timer = setInterval(async () => {
            try {
              const latest = await callRpc('feishu-qr-status', {})
              setQrState(latest)
              if (botPolling && latest?.qrSession?.status === 'bound') {
                setNotice('🎉 飞书机器人扫码绑定成功！已自动同步可私聊用户与群聊列表')
                await loadOverview(false)
              }
              if (userPolling && latest?.userAuthSession?.status === 'authorized') {
                setNotice('🎉 个人飞书账号授权成功！已罗列可见私聊联系人')
                await loadOverview(false)
              }
            } catch {
              // ignore transient poll errors
            }
          }, 1800)
          return () => clearInterval(timer)
        }, [showFeishuModal, qrState?.qrSession?.status, qrState?.userAuthSession?.status, callRpc, loadOverview])

        useEffect(() => {
          if (!showFeishuModal || autoSyncedModalOnce) return
          if (!data?.feishuBinding?.bound) return
          setAutoSyncedModalOnce(true)
          void (async () => {
            try {
              await callRpc('feishu-sync-chats', {})
              await loadOverview(false)
            } catch { /* ignore */ }
          })()
        }, [showFeishuModal, autoSyncedModalOnce, data?.feishuBinding?.bound, callRpc, loadOverview])

        useEffect(() => {
          if (!notice) return undefined
          const timer = setTimeout(() => setNotice(''), 4800)
          return () => clearTimeout(timer)
        }, [notice])

        const handleAction = async (label, fn) => {
          setBusy(true)
          setNotice(`${label}...`)
          try {
            const msg = await fn()
            setNotice(msg || `${label}已完成`)
            await loadOverview(false)
          } catch (err) {
            setNotice(`${label}失败：${String(err.message || err)}`)
          } finally {
            setBusy(false)
          }
        }

        const jumpToDshOpsSession = async ({ ticketId = '', feishuRecordId = '' }) => {
          await handleAction('正在打开项目独立目录 DSH 深度协同会话', async () => {
            const res = await callRpc('open-dsh-ops-session', { ticketId, feishuRecordId })
            const uiWs = ctx.get?.('uiWorkspace')
            if (res.sessionId && uiWs && typeof uiWs.openSession === 'function') {
              uiWs.openSession(res.sessionId)
              ctx.layout.selectPanel(null)
              return `已切入项目独立目录 DSH 会话 ${res.sessionId}`
            }
            if (uiWs && typeof uiWs.startSession === 'function') {
              uiWs.startSession(res.workspaceId || undefined, {
                prompt: `协同处理运维工单 ${res.ticketId || ticketId}（独立项目目录：${res.workspacePath}），请先阅读目录下的 OPS.md 与 incidents/${res.ticketId || ticketId}.md。`,
                whenDraftExists: 'replace',
              })
              ctx.layout.selectPanel(null)
              return `已打开独立项目工作区：${res.workspacePath}`
            }
            return `项目独立工作目录档案已就绪：${res.briefPath || res.workspacePath}`
          })
        }

        const engineer = data?.engineer || {
          profile: { name: '灵枢', roleTitle: '驻场虚拟运维工程师', avatarEmoji: '🧑‍💻', workingStyle: '' },
          badge: 'Lv.1',
          title: '见习驻场工程师',
          exp: 0,
          nextLevelExp: 100,
          progressPct: 0,
          stats: {},
          recentGrowthEvents: [],
        }
        const engineerName = engineer.profile?.name || '灵枢'
        const projects = data?.projects || []
        const projectsById = Object.fromEntries(projects.map(p => [p.id, p]))
        const sandboxes = data?.sandboxStates || []
        const sandboxesById = Object.fromEntries(sandboxes.map(s => [s.id, s]))
        const feishuBinding = qrState || data?.feishuBinding || { bound: false, wsState: 'idle' }
        const feishuTargets = data?.feishuChatTargets || []
        const monitoredTargetsCount = feishuTargets.filter(it => it.monitored).length
        const approvalsById = Object.fromEntries((data?.approvals || []).map(a => [a.id, a]))

        // Auto-enter Guided Onboarding Studio on fresh initialization (`projects.length === 0`) unless skipped
        const isGuidedMode = showOnboardingStudio || (!loading && data && projects.length === 0 && !skipAutoOnboarding)

        // Filter tickets by selected project
        const allVisibleTickets = (data?.tickets || []).filter(tk => tk.status !== 'silent_ignored')
        const projectScopedTickets = selectedProjectFilter === 'ALL'
          ? allVisibleTickets
          : allVisibleTickets.filter(tk => tk.projectId === selectedProjectFilter)

        const scopedCounts = {
          pending: projectScopedTickets.filter(tk => getTicketStatusMeta(tk.status, tk).isPendingReview).length,
          awaiting_requester: projectScopedTickets.filter(tk => getTicketStatusMeta(tk.status, tk).isAwaitingRequester).length,
          in_progress: projectScopedTickets.filter((tk) => {
            const m = getTicketStatusMeta(tk.status, tk)
            return !m.isPendingReview && !m.isArchived
          }).length,
          archived: projectScopedTickets.filter(tk => getTicketStatusMeta(tk.status, tk).isArchived).length,
          all: projectScopedTickets.length,
        }

        // Auto-pick best default filter if 'pending' is empty but 'in_progress' has tickets
        const effectiveFilter = (ticketFilter === 'pending' && scopedCounts.pending === 0 && scopedCounts.in_progress > 0)
          ? 'in_progress'
          : (ticketFilter === 'pending' && scopedCounts.pending === 0 && scopedCounts.in_progress === 0 && scopedCounts.archived > 0 ? 'all' : ticketFilter)

        const filteredQueueTickets = projectScopedTickets.filter((tk) => {
          const meta = getTicketStatusMeta(tk.status, tk)
          if (effectiveFilter === 'pending' && !meta.isPendingReview) return false
          if (effectiveFilter === 'awaiting_requester' && !meta.isAwaitingRequester) return false
          if (effectiveFilter === 'in_progress' && (meta.isPendingReview || meta.isArchived)) return false
          if (effectiveFilter === 'archived' && !meta.isArchived) return false
          if (ticketSearch.trim()) {
            const q = ticketSearch.trim().toLowerCase()
            return String(tk.id || '').toLowerCase().includes(q)
              || String(tk.title || '').toLowerCase().includes(q)
              || String(tk.requesterName || '').toLowerCase().includes(q)
              || String(tk.chatName || '').toLowerCase().includes(q)
          }
          return true
        })

        const ticketsById = Object.fromEntries(allVisibleTickets.map(tk => [tk.id, tk]))
        const defaultCandidate = projectScopedTickets.find(tk => !getTicketStatusMeta(tk.status, tk).isArchived) || projectScopedTickets[0] || null
        const effectiveTicketId = selectedTicketId === null
          ? (defaultCandidate?.id || '')
          : selectedTicketId
        const activeTicket = effectiveTicketId ? (ticketsById[effectiveTicketId] || null) : null
        const activeTurns = buildDialogTurnsForTicket(activeTicket, optimisticUserMsg)
        const activeTicketProject = (activeTicket?.projectId && projectsById[activeTicket.projectId])
          || (selectedProjectFilter !== 'ALL' ? projectsById[selectedProjectFilter] : projects[0])
          || null

        useEffect(() => {
          const el = dialogScrollRef.current
          if (el) el.scrollTop = el.scrollHeight
        }, [effectiveTicketId, activeTurns.length, activeTicket?.status, chatSending])

        // Automatically switch Right Column to Inductions tab if new pending inductions arrive
        const pendingInductions = (activeTicket?.inductions || []).filter(i => i.status === 'pending')

        // Model selector options
        const modelCatalog = data?.modelCatalog || { providers: [], cockpitModel: { mode: 'default' } }
        const currentModelValue = modelCatalog.cockpitModel?.mode === 'custom' && modelCatalog.cockpitModel?.provider && modelCatalog.cockpitModel?.model
          ? `${modelCatalog.cockpitModel.provider}::${modelCatalog.cockpitModel.model}`
          : 'default'
        const defSel = modelCatalog.defaultSelection
        const modelOptions = [
          { value: 'default', label: defSel ? `默认 (${String(defSel.model).split('/').pop()})` : '跟随 DSH 默认模型' },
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
          void handleAction('切换虚拟运维工程师模型', async () => {
            if (val === 'default') {
              await callRpc('select-cockpit-model', { mode: 'default' })
              return '已切换为跟随 DSH 默认模型'
            }
            const [provider, ...rest] = val.split('::')
            const model = rest.join('::')
            await callRpc('select-cockpit-model', { mode: 'custom', provider, model })
            return `已切换至 ${provider}/${model}`
          })
        }

        // Launch Guided Onboarding for a brand-new project
        const startNewProjectOnboarding = () => {
          setOnboardingProjectId('')
          setOnboardingStep(1)
          setOnboardingChatLog([])
          setOnboardingForm({
            engineerName,
            name: '',
            env: 'prod',
            owner: '',
            domainsText: '',
            description: '',
            sandboxIds: sandboxes[0]?.id ? [sandboxes[0].id] : [],
            feishuTargetKeys: feishuTargets.filter(it => it.monitored).map(it => it.targetKey),
            docsText: '',
            localDirPath: '',
          })
          setShowOnboardingStudio(true)
        }

        // Ticket Actions
        const onAcceptTicket = async (tk) => {
          const note = acceptNoteDrafts[tk.id] || ''
          const sendAck = sendAcceptAckMap[tk.id] !== undefined
            ? Boolean(sendAcceptAckMap[tk.id])
            : Boolean(engineer.profile?.sendAcceptAckDefault)
          setSelectedTicketId(tk.id)
          await handleAction(`${engineerName} 接单并结合项目记忆排查 (${tk.id})`, async () => {
            const res = await callRpc('accept-ticket', {
              ticketId: tk.id,
              projectId: tk.projectId || activeTicketProject?.id || '',
              sendAcceptAck: sendAck,
              operatorNote: note,
            })
            return res.message
          })
        }

        const onConfirmExecuteTicket = async (tk, { keepInteractive = false } = {}) => {
          const draftKey = `${tk.id}:${tk.solutionPlan?.generatedAt || ''}`
          const customReply = replyDraftEdits[draftKey] !== undefined
            ? replyDraftEdits[draftKey]
            : (tk.solutionPlan?.replyDraft || '')
          const checkedIndIds = (tk.inductions || [])
            .filter(ind => ind.status === 'pending' && !uncheckedInductionIds[ind.id])
            .map(ind => ind.id)

          await handleAction(
            keepInteractive ? `分步执行并继续交互 (${tk.id})` : `确认执行并回执归档 (${tk.id})`,
            async () => {
              const res = await callRpc('confirm-execute-ticket', {
                ticketId: tk.id,
                customReplyText: customReply,
                keepInteractive,
                applyInductionIds: keepInteractive ? [] : checkedIndIds,
              })
              return res.message
            },
          )
        }

        const onSendRequesterConfirmation = async (tk) => {
          const aiConf = tk.solutionPlan?.requesterConfirmation
          const confKey = `${tk.id}:${tk.solutionPlan?.generatedAt || ''}`
          const question = (confirmQuestionDrafts[confKey] !== undefined
            ? confirmQuestionDrafts[confKey]
            : (aiConf?.question || `已排查「${tk.title}」，拟按方案「${tk.solutionPlan?.summary || '执行处理'}」推进，请确认是否继续？`)).trim()
          const rawOpts = confirmOptionsDrafts[confKey] !== undefined
            ? confirmOptionsDrafts[confKey]
            : ((aiConf?.options && aiConf.options.length > 0) ? aiConf.options.join(', ') : '✅ 确认继续执行, ✖ 暂不执行')
          const options = String(rawOpts).split(/[,，\n]/).map(s => s.trim()).filter(Boolean)

          await handleAction(`向飞书需求方发送确认卡片 (${tk.id})`, async () => {
            const res = await callRpc('send-requester-confirmation', {
              ticketId: tk.id,
              question,
              options,
            })
            setOpenConfirmComposers({ ...openConfirmComposers, [tk.id]: false })
            return res.message
          })
        }

        const sendDialogMessage = async (presetText = '') => {
          const text = String(presetText || chatInput).trim()
          if (!text || chatSending || busy) return
          if (!presetText) setChatInput('')
          setOptimisticUserMsg(text)
          setChatSending(true)
          try {
            const res = await callRpc('chat-workbench', {
              ticketId: activeTicket ? activeTicket.id : '',
              text,
              projectId: activeTicket?.projectId || (selectedProjectFilter !== 'ALL' ? selectedProjectFilter : (projects[0]?.id || '')),
              sandboxId: activeTicket?.sandboxId || sandboxes[0]?.id || '',
            })
            if (res?.ticketId) setSelectedTicketId(res.ticketId)
            await loadOverview(false)
          } catch (err) {
            setNotice(`发送失败：${String(err.message || err)}`)
          } finally {
            setOptimisticUserMsg('')
            setChatSending(false)
          }
        }

        // ── MODAL 1: Feishu QR Binding & Full Account P2P/Group Checkbox Scope ──
        const renderFeishuScopeModal = () => {
          if (!showFeishuModal) return null
          const qr = feishuBinding?.qrSession
          const qrActive = qr && (qr.status === 'starting' || qr.status === 'qr_ready' || qr.status === 'polling')
          const uQr = feishuBinding?.userAuthSession
          const uQrActive = uQr && (uQr.status === 'starting' || uQr.status === 'qr_ready' || uQr.status === 'polling')
          const p2pTargets = feishuTargets.filter(it => it.chatType === 'p2p')
          const groupTargets = feishuTargets.filter(it => it.chatType !== 'p2p')

          const filteredTargets = feishuTargets.filter((it) => {
            if (scopeTypeFilter === 'p2p' && it.chatType !== 'p2p') return false
            if (scopeTypeFilter === 'group' && it.chatType === 'p2p') return false
            if (scopeSearch.trim()) {
              const q = scopeSearch.trim().toLowerCase()
              return String(it.name || '').toLowerCase().includes(q)
                || String(it.subtitle || '').toLowerCase().includes(q)
                || String(it.chatId || '').toLowerCase().includes(q)
                || String(it.userOpenId || '').toLowerCase().includes(q)
            }
            return true
          })

          return h('div', { className: 'sre-modal-backdrop', onClick: () => setShowFeishuModal(false) },
            h('div', { className: 'sre-modal-card', onClick: e => e.stopPropagation() },
              h('div', { className: 'sre-tk-header', style: { padding: '10px 16px' } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                  h('strong', { style: { fontSize: '13.5px' } }, '📱 飞书扫码绑定与私聊/群聊工单侦听范围'),
                  feishuBinding.bound
                    ? h('span', { className: 'sre-badge', 'data-tone': 'ok' },
                        `已绑定 · ${feishuBinding.wsState === 'connected' ? '长连接实时在线' : (feishuBinding.wsEnabled ? '长连接就绪' : 'Webhook 模式')}`)
                    : h('span', { className: 'sre-badge', 'data-tone': 'warn' }, '未绑定飞书机器人'),
                ),
                h('button', { type: 'button', className: 'sre-btn', onClick: () => setShowFeishuModal(false) }, '完成关闭'),
              ),
              h('div', { style: { padding: '14px 18px 18px', overflowY: 'auto', display: 'grid', gap: '12px' } },
                h('div', { className: 'sre-panel', style: { padding: '11px 14px' } },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                    h('div', null,
                      h('div', { style: { fontSize: '13px', fontWeight: 600 } },
                        feishuBinding.bound
                          ? `1. 已连接飞书机器人：${feishuBinding.botName || feishuBinding.appId}`
                          : '1. 手机飞书扫码一键创建 / 绑定运维机器人（免公网 IP 长连接）'),
                      h('div', { className: 'sre-muted', style: { marginTop: '2px' } },
                        feishuBinding.bound
                          ? `App ID: ${feishuBinding.appId} · WebSocket 长连接双向接收需求与推送确认/完结卡片`
                          : '扫码确认后自动开通机器人、建立长连接并拉取全部私聊同事与群聊列表'),
                    ),
                    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                      qrActive
                        ? h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-danger',
                            onClick: async () => {
                              const st = await callRpc('feishu-qr-cancel', {})
                              setQrState(st)
                            },
                          }, '取消扫码')
                        : h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-primary',
                            disabled: busy,
                            onClick: async () => {
                              const st = await callRpc('feishu-qr-start', { botName: `${engineerName} · 运维工单助手` })
                              setQrState(st)
                            },
                          }, feishuBinding.bound ? '📱 重新扫码更换机器人' : '📱 生成二维码扫码绑定'),
                    ),
                  ),
                  qrActive ? h('div', {
                    style: {
                      marginTop: '10px',
                      padding: '12px',
                      borderRadius: '10px',
                      background: 'var(--dsw-alias-bg-base)',
                      border: '0.5px solid var(--dsw-alias-border-l1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '16px',
                      flexWrap: 'wrap',
                    },
                  },
                  qr.qrSvgDataUrl
                    ? h('div', { style: { padding: '8px', borderRadius: '10px', background: '#ffffff', border: '1px solid #e5e7eb', lineHeight: 0 } },
                        h('img', { src: qr.qrSvgDataUrl, alt: '飞书扫码二维码', width: 164, height: 164 }))
                    : h('div', { className: 'sre-muted' }, '正在生成飞书授权二维码…'),
                  h('div', { style: { maxWidth: '330px', display: 'grid', gap: '7px' } },
                    h('strong', { style: { fontSize: '13px' } },
                      qr.mode === 'upgrade_scopes' ? '请用手机飞书扫码补齐通讯录权限' : '请使用手机「飞书」扫一扫'),
                    h('div', { className: 'sre-muted' }, '扫码点击确认后，系统自动下发凭证、启动双向长连接并罗列可私聊用户与群聊。'),
                    qr.qrUrl
                      ? h('a', { href: qr.qrUrl, target: '_blank', rel: 'noopener noreferrer', style: { fontSize: '11.5px', color: 'var(--dsw-alias-link)' } },
                          '↗ 或在浏览器打开授权链接')
                      : null,
                  )) : null,
                ),

                h('div', { className: 'sre-panel', style: { padding: '12px 14px', display: 'grid', gap: '10px' } },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                    h('div', null,
                      h('div', { style: { fontSize: '13px', fontWeight: 600 } },
                        `2. 勾选侦听的私聊用户与群聊（已勾选 ${monitoredTargetsCount} 个 · ${p2pTargets.length} 位私聊 / ${groupTargets.length} 个群）`),
                      h('div', { className: 'sre-muted' }, '仅对已勾选会话自动识别运维需求并生成工单；还可在项目配置中将会话绑定到对应业务项目。'),
                    ),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-primary',
                      disabled: busy,
                      onClick: () => handleAction('同步飞书全部私聊用户与群聊', async () => {
                        const r = await callRpc('feishu-sync-chats', {})
                        return `已同步 ${r.p2pCount} 位私聊用户与 ${r.groupCount} 个群聊`
                      }),
                    }, '🔄 同步全部私聊与群聊'),
                  ),

                  feishuBinding.bound ? h('div', {
                    style: {
                      padding: '7px 10px',
                      borderRadius: '8px',
                      background: 'var(--dsw-alias-bg-base)',
                      border: '0.5px solid var(--dsw-alias-border-l1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      flexWrap: 'wrap',
                    },
                  },
                  h('span', { className: 'sre-muted', style: { fontSize: '11.5px' } },
                    feishuBinding.hasUserDirectoryToken
                      ? '🟢 已授权读取个人账号可见联系人（支持全量同事罗列与远端搜人）'
                      : '💡 如需罗列尚未进群的组织架构同事，可扫码授权读取个人飞书可见联系人：'),
                  h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                    uQrActive
                      ? h('button', {
                          type: 'button',
                          className: 'sre-btn sre-btn-danger',
                          onClick: async () => {
                            const st = await callRpc('feishu-user-oauth-cancel', {})
                            setQrState(st)
                          },
                        }, '取消授权扫码')
                      : h('button', {
                          type: 'button',
                          className: 'sre-btn',
                          disabled: busy,
                          onClick: () => handleAction('生成个人账号联系人读取二维码', async () => {
                            const st = await callRpc('feishu-user-oauth-start', {})
                            setQrState(st)
                            return '请用手机飞书扫码授权读取可见联系人'
                          }),
                        }, feishuBinding.hasUserDirectoryToken ? '👤 刷新账号联系人' : '👤 扫码加载本账号全部可见用户'),
                    !qrActive ? h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      disabled: busy,
                      onClick: async () => {
                        const st = await callRpc('feishu-qr-start', {
                          botName: feishuBinding.botName || `${engineerName} · 运维工单助手`,
                          existingAppId: feishuBinding.appId,
                        })
                        setQrState(st)
                      },
                    }, '🔑 补齐机器人通讯录权限') : null,
                  )) : null,

                  uQrActive ? h('div', {
                    style: {
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: 'var(--dsw-alias-bg-base)',
                      border: '0.5px solid var(--dsw-alias-link)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '14px',
                      flexWrap: 'wrap',
                    },
                  },
                  uQr.qrSvgDataUrl
                    ? h('div', { style: { padding: '6px', borderRadius: '8px', background: '#ffffff', lineHeight: 0 } },
                        h('img', { src: uQr.qrSvgDataUrl, alt: '个人账号联系人授权二维码', width: 144, height: 144 }))
                    : null,
                  h('div', { style: { maxWidth: '330px', display: 'grid', gap: '5px' } },
                    h('strong', { style: { fontSize: '12.5px' } }, '手机飞书扫码：加载本账号可见私聊联系人'),
                    h('div', { className: 'sre-muted' }, '授权后自动把组织架构内可见同事全部同步进下方私聊勾选列表。'),
                    uQr.qrUrl
                      ? h('a', { href: uQr.qrUrl, target: '_blank', rel: 'noopener noreferrer', style: { fontSize: '11.5px', color: 'var(--dsw-alias-link)' } },
                          '↗ 或在浏览器打开飞书授权页')
                      : null,
                  )) : null,

                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                    h('div', { className: 'sre-seg-tabs' },
                      [
                        { id: 'all', label: `全部 (${feishuTargets.length})` },
                        { id: 'p2p', label: `👤 私聊 (${p2pTargets.length})` },
                        { id: 'group', label: `👥 群聊 (${groupTargets.length})` },
                      ].map(tab => h('button', {
                        key: tab.id,
                        type: 'button',
                        className: 'sre-seg-tab',
                        'aria-selected': String(scopeTypeFilter === tab.id),
                        onClick: () => setScopeTypeFilter(tab.id),
                      }, tab.label)),
                    ),
                    h('div', { style: { display: 'flex', gap: '5px', alignItems: 'center' } },
                      h('input', {
                        className: 'sre-input',
                        style: { width: '180px' },
                        placeholder: '筛选姓名 / 部门 / 群名…',
                        value: scopeSearch,
                        onChange: e => setScopeSearch(e.target.value),
                      }),
                      feishuBinding.hasUserDirectoryToken && scopeSearch.trim()
                        ? h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            disabled: busy,
                            onClick: () => handleAction(`远端搜索 "${scopeSearch.trim()}"`, async () => {
                              const r = await callRpc('feishu-search-users', { keyword: scopeSearch.trim() })
                              return `匹配到 ${r.remoteFound} 位飞书用户`
                            }),
                          }, '🔍 远端搜人')
                        : null,
                      filteredTargets.length > 0 ? h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        onClick: () => handleAction('全选当前列表', async () => {
                          await callRpc('feishu-toggle-monitor', {
                            items: filteredTargets.map(it => ({ targetKey: it.targetKey, monitored: true })),
                          })
                          return `已勾选 ${filteredTargets.length} 项`
                        }),
                      }, '全选') : null,
                      filteredTargets.length > 0 ? h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        onClick: () => handleAction('清空当前勾选', async () => {
                          await callRpc('feishu-toggle-monitor', {
                            items: filteredTargets.map(it => ({ targetKey: it.targetKey, monitored: false })),
                          })
                          return '已清空当前列表勾选'
                        }),
                      }, '清空') : null,
                    ),
                  ),

                  h('div', { style: { maxHeight: '240px', overflowY: 'auto', display: 'grid', gap: '6px' } },
                    filteredTargets.length === 0
                      ? h('div', { className: 'sre-muted', style: { padding: '16px', textAlign: 'center' } }, '暂无匹配会话，点击右上角「🔄 同步全部私聊与群聊」刷新。')
                      : filteredTargets.map((target) => {
                        const cleanName = String(target.name || target.chatId || target.userOpenId).replace(/^私聊\s*·\s*/, '')
                        const subInfo = target.lastMessagePreview
                          ? `最近消息：${target.lastMessagePreview}`
                          : (target.subtitle || target.chatId || target.userOpenId)
                        return h('label', {
                          key: target.targetKey,
                          className: 'sre-scope-row',
                          'data-checked': String(Boolean(target.monitored)),
                        },
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 } },
                          h('input', {
                            type: 'checkbox',
                            checked: Boolean(target.monitored),
                            onChange: async (e) => {
                              await callRpc('feishu-toggle-monitor', { targetKey: target.targetKey, monitored: e.target.checked })
                              await loadOverview(false)
                            },
                          }),
                          h('span', { className: 'sre-badge', 'data-tone': target.chatType === 'p2p' ? 'info' : undefined },
                            target.chatType === 'p2p' ? '👤 私聊' : '👥 群聊'),
                          h('div', { style: { minWidth: 0 } },
                            h('div', { style: { fontSize: '12.5px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, cleanName),
                            h('div', { className: 'sre-muted', style: { fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, subInfo),
                          ),
                        ),
                        h('span', { className: 'sre-badge', 'data-tone': target.monitored ? 'ok' : undefined },
                          target.monitored ? '🟢 侦听建单中' : '未勾选'))
                      }),
                  ),

                  h('details', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)' } },
                    h('summary', { style: { cursor: 'pointer' } }, '手动通过 OpenID / 群 Chat ID 添加'),
                    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' } },
                      h('select', {
                        className: 'sre-select',
                        style: { width: '110px' },
                        value: manualTargetForm.chatType,
                        onChange: e => setManualTargetForm({ ...manualTargetForm, chatType: e.target.value }),
                      },
                      h('option', { value: 'p2p' }, '👤 私聊用户'),
                      h('option', { value: 'group' }, '👥 飞书群聊')),
                      h('input', {
                        className: 'sre-input',
                        style: { flex: '1 1 160px' },
                        placeholder: manualTargetForm.chatType === 'p2p' ? '用户 OpenID (ou_xxx)' : '群 Chat ID (oc_xxx)',
                        value: manualTargetForm.id,
                        onChange: e => setManualTargetForm({ ...manualTargetForm, id: e.target.value }),
                      }),
                      h('input', {
                        className: 'sre-input',
                        style: { width: '130px' },
                        placeholder: '备注名称',
                        value: manualTargetForm.name,
                        onChange: e => setManualTargetForm({ ...manualTargetForm, name: e.target.value }),
                      }),
                      h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        disabled: busy || !manualTargetForm.id.trim(),
                        onClick: () => handleAction('添加侦听目标', async () => {
                          await callRpc('feishu-add-target', {
                            chatType: manualTargetForm.chatType,
                            id: manualTargetForm.id.trim(),
                            name: manualTargetForm.name.trim(),
                            monitored: true,
                          })
                          setManualTargetForm({ ...manualTargetForm, id: '', name: '' })
                          return '已添加并开启侦听'
                        }),
                      }, '+ 添加'),
                    ),
                  ),
                ),
              ),
            ),
          )
        }

        // ── MODAL 2: Manual New Ops Ticket ──
        const renderNewTicketModal = () => {
          if (!showNewTicketModal) return null
          return h('div', { className: 'sre-modal-backdrop', onClick: () => setShowNewTicketModal(false) },
            h('div', { className: 'sre-modal-card', style: { width: 'min(560px, 95vw)' }, onClick: e => e.stopPropagation() },
              h('div', { className: 'sre-tk-header' },
                h('strong', { style: { fontSize: '13.5px' } }, '🎫 新建运维工单'),
                h('button', { type: 'button', className: 'sre-btn', onClick: () => setShowNewTicketModal(false) }, '关闭'),
              ),
              h('div', { style: { padding: '14px 16px', display: 'grid', gap: '10px' } },
                h('div', { className: 'sre-form-grid' },
                  h('div', { className: 'sre-field' },
                    h('label', null, '归属项目'),
                    h('select', {
                      className: 'sre-select',
                      value: newTicketForm.projectId || (selectedProjectFilter !== 'ALL' ? selectedProjectFilter : (projects[0]?.id || '')),
                      onChange: e => setNewTicketForm({ ...newTicketForm, projectId: e.target.value }),
                    },
                    h('option', { value: '' }, '自动根据描述识别匹配项目'),
                    projects.map(p => h('option', { key: p.id, value: p.id }, `${p.name} (${p.env})`))),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '工单类型'),
                    h('select', {
                      className: 'sre-select',
                      value: newTicketForm.ticketType,
                      onChange: e => setNewTicketForm({ ...newTicketForm, ticketType: e.target.value }),
                    },
                    h('option', { value: 'incident' }, '故障排障'),
                    h('option', { value: 'change' }, '变更操作'),
                    h('option', { value: 'request' }, '服务请求'),
                    h('option', { value: 'inquiry' }, '状态/架构咨询')),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '优先级'),
                    h('select', {
                      className: 'sre-select',
                      value: newTicketForm.priority,
                      onChange: e => setNewTicketForm({ ...newTicketForm, priority: e.target.value }),
                    },
                    h('option', { value: 'P1' }, 'P1 紧急'),
                    h('option', { value: 'P2' }, 'P2 常规'),
                    h('option', { value: 'P3' }, 'P3 咨询/优化')),
                  ),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '工单标题 / 核心诉求'),
                  h('input', {
                    className: 'sre-input',
                    placeholder: '例如：核查 https://tier0.dev 线上可用性与网关延迟，或排查 /var/log 空间激增',
                    value: newTicketForm.title,
                    onChange: e => setNewTicketForm({ ...newTicketForm, title: e.target.value }),
                  }),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '补充现象或约束说明（可选）'),
                  h('textarea', {
                    className: 'sre-textarea',
                    placeholder: '可填写报错信息、影响范围或特殊操作要求…',
                    value: newTicketForm.detail,
                    onChange: e => setNewTicketForm({ ...newTicketForm, detail: e.target.value }),
                  }),
                ),
                h('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' } },
                  h('input', {
                    type: 'checkbox',
                    checked: newTicketForm.autoAccept,
                    onChange: e => setNewTicketForm({ ...newTicketForm, autoAccept: e.target.checked }),
                  }),
                  `建单后立即交由虚拟工程师「${engineerName}」只读取证并生成解决方案`,
                ),
                h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } },
                  h('button', { type: 'button', className: 'sre-btn', onClick: () => setShowNewTicketModal(false) }, '取消'),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy || !newTicketForm.title.trim(),
                    onClick: () => handleAction('创建运维工单', async () => {
                      const res = await callRpc('ticket-create', {
                        ...newTicketForm,
                        projectId: newTicketForm.projectId || (selectedProjectFilter !== 'ALL' ? selectedProjectFilter : (projects[0]?.id || '')),
                      })
                      setShowNewTicketModal(false)
                      setNewTicketForm({ ...newTicketForm, title: '', detail: '' })
                      if (res.ticketId) setSelectedTicketId(res.ticketId)
                      return res.message || `已创建工单 ${res.ticketId}`
                    }),
                  }, '🚀 创建工单'),
                ),
              ),
            ),
          )
        }

        // ── GUIDED ONBOARDING STUDIO: Virtual Ops Engineer Interactive Project Creation ──
        const renderGuidedOnboardingStudio = () => {
          const onboardingProj = (onboardingProjectId && projectsById[onboardingProjectId]) || projects[0] || null
          const mastery = onboardingProj?.mastery || {
            score: onboardingForm.name.trim() ? 15 : 0,
            masteryStage: '准备接管',
            dimensions: [
              { key: 'dossier', label: '业务定位与架构档案', ready: false, detail: '待立项输入' },
              { key: 'domains', label: '入口域名与核心接口', ready: false, detail: '待填写或自动探测' },
              { key: 'nodes', label: '运行环境与服务拓扑', ready: false, detail: '待绑定并上机摸底' },
              { key: 'paths', label: '部署、配置与日志路径', ready: false, detail: '待探查或导入文档' },
              { key: 'channels', label: '负责人与飞书需求渠道', ready: false, detail: '待勾选关联会话' },
              { key: 'sops', label: '标准排障与恢复 SOP', ready: false, detail: '待导入或工单归纳' },
              { key: 'redlines', label: '运维红线与操作禁忌', ready: false, detail: '待明确禁忌红线' },
              { key: 'patrols', label: '7×24 持续运维巡检', ready: false, detail: '待开启自动守护' },
            ],
            blindSpots: [],
          }

          const ensureOnboardingProjectSaved = async (completeOnboarding = false) => {
            const domains = onboardingForm.domainsText
              .split(/[,，\s\n]+/)
              .map(s => s.trim())
              .filter(Boolean)
            if (onboardingForm.engineerName.trim() && onboardingForm.engineerName.trim() !== engineerName) {
              await callRpc('engineer-profile-save', { patch: { name: onboardingForm.engineerName.trim() } })
            }
            const saved = await callRpc('project-upsert', {
              project: {
                id: onboardingProj?.id || onboardingProjectId || '',
                name: onboardingForm.name.trim() || onboardingProj?.name || '核心业务项目',
                env: onboardingForm.env || 'prod',
                owner: onboardingForm.owner.trim() || onboardingProj?.owner || '',
                description: onboardingForm.description.trim() || onboardingProj?.description || '',
                domains: domains.length > 0 ? domains : (onboardingProj?.domains || []),
                sandboxIds: onboardingForm.sandboxIds.length > 0 ? onboardingForm.sandboxIds : (sandboxes[0]?.id ? [sandboxes[0].id] : []),
                feishuTargetKeys: onboardingForm.feishuTargetKeys,
                completeOnboarding,
              },
            })
            setOnboardingProjectId(saved.id)
            setActiveBrainProjectId(saved.id)
            return saved
          }

          const sendOnboardingChat = async () => {
            const text = onboardingChatInput.trim()
            if (!text || busy) return
            setOnboardingChatInput('')
            setOnboardingChatLog(prev => [...prev, { role: 'user', text }])
            await handleAction(`${onboardingForm.engineerName || engineerName} 正在理解并建档`, async () => {
              const res = await callRpc('project-guided-chat', {
                projectId: onboardingProj?.id || onboardingProjectId || '',
                userText: text,
                engineerName: onboardingForm.engineerName.trim() || engineerName,
              })
              if (res.projectId) {
                setOnboardingProjectId(res.projectId)
                setActiveBrainProjectId(res.projectId)
                const p = res.projectBundle?.project
                if (p) {
                  setOnboardingForm(prev => ({
                    ...prev,
                    name: p.name || prev.name,
                    env: p.env || prev.env,
                    owner: p.owner || prev.owner,
                    description: p.description || prev.description,
                    domainsText: (p.domains || []).join(', ') || prev.domainsText,
                  }))
                }
              }
              setOnboardingChatLog(prev => [...prev, { role: 'assistant', text: res.engineerReply }])
              return `已归纳至项目记忆（当前熟悉度 ${res.mastery?.score || 0}%）`
            })
          }

          return h('div', { className: 'sre-onboarding-studio' },
            // Left Guided Conversation & Stepper
            h('div', { className: 'sre-onboarding-main' },
              // Engineer Greeting Card
              h('div', {
                className: 'sre-panel',
                style: {
                  background: 'color-mix(in srgb, var(--dsw-alias-link) 7%, var(--dsw-alias-bg-layer-1))',
                  borderColor: 'color-mix(in srgb, var(--dsw-alias-link) 32%, var(--dsw-alias-border-l1))',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '12px',
                  flexWrap: 'wrap',
                },
              },
              h('div', { style: { display: 'flex', gap: '12px', alignItems: 'flex-start', maxWidth: '680px' } },
                h('div', {
                  style: {
                    width: '40px',
                    height: '40px',
                    borderRadius: '11px',
                    background: 'var(--dsw-alias-bg-base)',
                    border: '0.5px solid var(--dsw-alias-border-l1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '21px',
                    flexShrink: 0,
                  },
                }, engineer.profile?.avatarEmoji || '🧑‍💻'),
                h('div', { style: { display: 'grid', gap: '4px' } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                    h('strong', { style: { fontSize: '14.5px' } },
                      `你好！我是你的驻场虚拟运维工程师「${onboardingForm.engineerName || engineerName}」`),
                    h('span', { className: 'sre-badge', 'data-tone': 'info' }, `${engineer.badge} · ${engineer.title}`),
                  ),
                  h('div', { className: 'sre-muted', style: { lineHeight: 1.6 } },
                    '我会持续运维你的目标项目并在每一次工单实战中成长。下面请带我完成目标项目的驻场交接——支持一句话对话自动提取、上机只读自动摸底、导入现有文档与绑定飞书入口，让我真正了解项目的一切！'),
                ),
              ),
              h('button', {
                type: 'button',
                className: 'sre-btn',
                onClick: () => {
                  setShowOnboardingStudio(false)
                  setSkipAutoOnboarding(true)
                },
              }, projects.length > 0 ? '返回工作台' : '稍后建档，先看工作台')),

              // 4-Step Guided Bar
              h('div', { className: 'sre-step-bar' },
                [
                  { step: 1, title: '① 角色与项目立项', sub: '名称 / 域名 / 自然语言交接' },
                  { step: 2, title: '② 连接环境与自动摸底', sub: '上机 L0 只读扫描拓扑' },
                  { step: 3, title: '③ 导入文档与操作红线', sub: '消化架构 / SOP / 禁忌' },
                  { step: 4, title: '④ 飞书入口与持续守护', sub: '勾选侦听会话 / 开启巡检' },
                ].map(st => h('button', {
                  key: st.step,
                  type: 'button',
                  className: 'sre-step-item',
                  'data-active': String(onboardingStep === st.step),
                  onClick: () => setOnboardingStep(st.step),
                },
                h('div', { style: { fontSize: '12px', fontWeight: 600 } }, st.title),
                h('div', { className: 'sre-muted', style: { fontSize: '10.5px', marginTop: '2px' } }, st.sub))),
              ),

              // Conversational Onboarding Log (if user talked to the Virtual Engineer)
              onboardingChatLog.length > 0 ? h('div', { style: { display: 'grid', gap: '8px' } },
                onboardingChatLog.map((m, idx) => m.role === 'user'
                  ? h('div', { key: idx, className: 'sre-user-turn' }, h('div', { className: 'sre-user-bubble' }, m.text))
                  : h('div', { key: idx, className: 'sre-assistant-turn' },
                      h('div', { style: { fontSize: '11.5px', fontWeight: 600, color: 'var(--dsw-alias-link)' } },
                        `${engineer.profile?.avatarEmoji || '🧑‍💻'} ${onboardingForm.engineerName || engineerName}`),
                      h(RichMarkdown, { text: m.text }))),
              ) : null,

              // Step 1 Content
              onboardingStep === 1 ? h('div', { className: 'sre-panel', style: { display: 'grid', gap: '12px' } },
                h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                  h('h3', { className: 'sre-panel-title' }, '第一步：定制你的虚拟工程师称呼 & 建立目标运维项目'),
                  h('span', { className: 'sre-badge', 'data-tone': 'info' }, '支持直接对话自动立项'),
                ),
                h('div', { className: 'sre-form-grid' },
                  h('div', { className: 'sre-field' },
                    h('label', null, '虚拟运维工程师名字（可自定义）'),
                    h('input', {
                      className: 'sre-input',
                      value: onboardingForm.engineerName,
                      onChange: e => setOnboardingForm({ ...onboardingForm, engineerName: e.target.value }),
                      placeholder: '如：灵枢 / 小维 / Atlas',
                    }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '目标运维项目名称 *'),
                    h('input', {
                      className: 'sre-input',
                      value: onboardingForm.name,
                      onChange: e => setOnboardingForm({ ...onboardingForm, name: e.target.value }),
                      placeholder: '如：电商核心交易系统 / 官网与控制台',
                    }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '环境属性'),
                    h('select', {
                      className: 'sre-select',
                      value: onboardingForm.env,
                      onChange: e => setOnboardingForm({ ...onboardingForm, env: e.target.value }),
                    },
                    h('option', { value: 'prod' }, '生产环境 (prod)'),
                    h('option', { value: 'staging' }, '预发/灰度 (staging)'),
                    h('option', { value: 'dev' }, '测试/开发 (dev)'),
                    h('option', { value: 'hybrid' }, '混合多环境 (hybrid)')),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '项目业务负责人 / 对接人'),
                    h('input', {
                      className: 'sre-input',
                      value: onboardingForm.owner,
                      onChange: e => setOnboardingForm({ ...onboardingForm, owner: e.target.value }),
                      placeholder: '如：陈工 / SRE 值班组',
                    }),
                  ),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '核心对外域名 / 健康检查 URL（多个用逗号分隔，虚拟工程师会自动探测并建立持续巡检）'),
                  h('input', {
                    className: 'sre-input',
                    value: onboardingForm.domainsText,
                    onChange: e => setOnboardingForm({ ...onboardingForm, domainsText: e.target.value }),
                    placeholder: '如：https://tier0.dev, https://api.example.com/healthz',
                  }),
                ),
                h('div', { className: 'sre-field' },
                  h('label', null, '核心业务定位说明'),
                  h('input', {
                    className: 'sre-input',
                    value: onboardingForm.description,
                    onChange: e => setOnboardingForm({ ...onboardingForm, description: e.target.value }),
                    placeholder: '一句话介绍该项目负责什么核心业务、上下游有哪些关键依赖…',
                  }),
                ),
                h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } },
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy || (!onboardingForm.name.trim() && !onboardingProj),
                    onClick: () => handleAction('保存项目立项档案', async () => {
                      const saved = await ensureOnboardingProjectSaved(false)
                      setOnboardingStep(2)
                      return `已建立项目「${saved.name}」，进入第二步环境连接与上机摸底`
                    }),
                  }, '保存并进入下一步：上机自动摸底 →'),
                ),
              ) : null,

              // Step 2 Content: Connect Sandbox & 1-Click Auto-Discovery
              onboardingStep === 2 ? h('div', { className: 'sre-panel', style: { display: 'grid', gap: '12px' } },
                h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                  h('h3', { className: 'sre-panel-title' }, `第二步：绑定运行节点 & 让「${onboardingForm.engineerName || engineerName}」上机只读摸底`),
                  h('span', { className: 'sre-badge', 'data-tone': 'ok' }, '严格 L0 只读探查 · 零风险'),
                ),
                h('div', { className: 'sre-muted' },
                  '勾选该项目关联的隔离容器/VM 沙箱或主机执行节点，点击下方摸底按钮：虚拟工程师会自动探查内核版本、已安装组件栈、活跃监听端口、关键日志/应用目录以及入口域名跳转链路，自动填充项目拓扑资产并生成推荐巡检项！'),
                h('div', { style: { display: 'grid', gap: '7px' } },
                  sandboxes.map((sb) => {
                    const checked = onboardingForm.sandboxIds.includes(sb.id)
                    return h('label', {
                      key: sb.id,
                      className: 'sre-scope-row',
                      'data-checked': String(checked),
                    },
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                      h('input', {
                        type: 'checkbox',
                        checked,
                        onChange: (e) => {
                          const next = e.target.checked
                            ? [...new Set([...onboardingForm.sandboxIds, sb.id])]
                            : onboardingForm.sandboxIds.filter(x => x !== sb.id)
                          setOnboardingForm({ ...onboardingForm, sandboxIds: next })
                        },
                      }),
                      h('strong', { style: { fontSize: '12.5px' } }, `🖥 ${sb.name}`),
                      h('span', { className: 'sre-mono sre-muted' }, `(${sb.kind} · ${sb.endpointUrl})`),
                    ),
                    h('span', { className: 'sre-badge', 'data-tone': sb.online ? 'ok' : 'err' },
                      sb.online ? `🟢 在线 (${sb.rttMs || 1}ms)` : '🔴 离线'))
                  }),
                ),
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                  h('button', { type: 'button', className: 'sre-btn', onClick: () => setOnboardingStep(1) }, '← 上一步'),
                  h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-success',
                      disabled: busy,
                      onClick: () => handleAction(`虚拟工程师「${onboardingForm.engineerName || engineerName}」上机只读摸底`, async () => {
                        const saved = await ensureOnboardingProjectSaved(false)
                        const extraDomains = onboardingForm.domainsText.split(/[,，\s\n]+/).map(s => s.trim()).filter(Boolean)
                        const scanRes = await callRpc('project-auto-scan', {
                          projectId: saved.id,
                          sandboxId: onboardingForm.sandboxIds[0] || '',
                          extraDomains,
                        })
                        setOnboardingChatLog(prev => [...prev, { role: 'assistant', text: scanRes.narrative }])
                        return `摸底完成：发现 ${scanRes.discoveredAssetsCount} 项拓扑资产，项目熟悉度升至 ${scanRes.mastery?.score || 0}%`
                      }),
                    }, `🔍 让「${onboardingForm.engineerName || engineerName}」立即上机只读摸底探查`),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-primary',
                      onClick: () => setOnboardingStep(3),
                    }, '下一步：导入文档与红线 →'),
                  ),
                ),
              ) : null,

              // Step 3 Content: Import Docs & Redlines
              onboardingStep === 3 ? h('div', { className: 'sre-panel', style: { display: 'grid', gap: '12px' } },
                h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                  h('h3', { className: 'sre-panel-title' }, '第三步：导入项目现有资料、架构说明与操作红线'),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    onClick: () => setOnboardingForm({ ...onboardingForm, docsText: SAMPLE_DOC_TEMPLATE }),
                  }, '填入示例交接文档'),
                ),
                h('div', { className: 'sre-muted' },
                  '直接粘贴项目 README、架构笔记、服务/目录清单或排障手册（也可填写当前工作区下的文档目录路径）。虚拟工程师会自动将其拆解归纳为结构化资产、标准 SOP 与操作红线！'),
                h('textarea', {
                  className: 'sre-textarea',
                  style: { minHeight: '150px' },
                  placeholder: '粘贴 Markdown / 架构说明 / 主机与目录清单 / 操作禁忌红线 / 常用排障命令…',
                  value: onboardingForm.docsText,
                  onChange: e => setOnboardingForm({ ...onboardingForm, docsText: e.target.value }),
                }),
                h('div', { className: 'sre-field' },
                  h('label', null, '或扫描本地工作区文档目录（可选，自动读取目录下的 Markdown/YAML 文档）'),
                  h('input', {
                    className: 'sre-input',
                    placeholder: '例如：/root/aiwork/my-service/docs',
                    value: onboardingForm.localDirPath,
                    onChange: e => setOnboardingForm({ ...onboardingForm, localDirPath: e.target.value }),
                  }),
                ),
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                  h('button', { type: 'button', className: 'sre-btn', onClick: () => setOnboardingStep(2) }, '← 上一步'),
                  h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-success',
                      disabled: busy || (!onboardingForm.docsText.trim() && !onboardingForm.localDirPath.trim()),
                      onClick: () => handleAction('消化归纳项目文档资料', async () => {
                        const saved = await ensureOnboardingProjectSaved(false)
                        const res = await callRpc('project-import-docs', {
                          projectId: saved.id,
                          rawText: onboardingForm.docsText,
                          localDirPath: onboardingForm.localDirPath,
                          sourceLabel: 'onboarding_import',
                        })
                        setOnboardingChatLog(prev => [...prev, {
                          role: 'assistant',
                          text: `我已消化吸收你导入的项目资料：提取 **${res.assetsCount} 项拓扑资产**、**${res.sopsCount} 套标准 SOP** 与 **${res.redlinesCount} 条运维红线**，项目熟悉度已达 **${res.mastery?.score || 0}%**！`,
                        }])
                        return `已归纳 ${res.assetsCount} 项资产、${res.sopsCount} 套 SOP、${res.redlinesCount} 条红线`
                      }),
                    }, '🧠 消化并归纳进项目全景记忆'),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-primary',
                      onClick: () => setOnboardingStep(4),
                    }, '下一步：绑定飞书入口与持续守护 →'),
                  ),
                ),
              ) : null,

              // Step 4 Content: Bind Feishu Intake & Continuous Patrols
              onboardingStep === 4 ? h('div', { className: 'sre-panel', style: { display: 'grid', gap: '12px' } },
                h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                  h('h3', { className: 'sre-panel-title' }, '第四步：绑定飞书需求入口 & 开启 7×24 持续巡检守护'),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    onClick: () => setShowFeishuModal(true),
                  }, feishuBinding.bound ? `🟢 已连接 ${feishuBinding.botName || feishuBinding.appId} · 管理全部会话` : '📱 扫码绑定飞书机器人'),
                ),
                h('div', { className: 'sre-muted' },
                  '勾选关联到本项目的飞书群聊或私聊同事——这些会话中提出的运维需求将自动生成本项目的运维工单，并直接挂载本项目的全景记忆、SOP 与红线！'),
                feishuTargets.length > 0
                  ? h('div', { style: { maxHeight: '165px', overflowY: 'auto', display: 'grid', gap: '6px' } },
                      feishuTargets.slice(0, 20).map((target) => {
                        const checked = onboardingForm.feishuTargetKeys.includes(target.targetKey)
                        return h('label', {
                          key: target.targetKey,
                          className: 'sre-scope-row',
                          'data-checked': String(checked),
                        },
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 } },
                          h('input', {
                            type: 'checkbox',
                            checked,
                            onChange: (e) => {
                              const next = e.target.checked
                                ? [...new Set([...onboardingForm.feishuTargetKeys, target.targetKey])]
                                : onboardingForm.feishuTargetKeys.filter(k => k !== target.targetKey)
                              setOnboardingForm({ ...onboardingForm, feishuTargetKeys: next })
                            },
                          }),
                          h('span', { className: 'sre-badge', 'data-tone': target.chatType === 'p2p' ? 'info' : undefined },
                            target.chatType === 'p2p' ? '👤 私聊' : '👥 群聊'),
                          h('span', { style: { fontSize: '12.5px', fontWeight: 600 } }, target.name || target.chatId || target.userOpenId),
                        ),
                        h('span', { className: 'sre-badge', 'data-tone': checked ? 'ok' : undefined },
                          checked ? '归属本项目' : '未关联'))
                      }))
                  : h('div', { className: 'sre-mini-card', style: { textAlign: 'center', padding: '14px' } },
                      h('span', { className: 'sre-muted' }, '当前尚未同步飞书会话，可点击右上角「📱 扫码绑定飞书机器人」一键接入，也可先完成建档后续再绑定。')),

                onboardingProj?.patrols?.length > 0 ? h('div', { style: { display: 'grid', gap: '6px' } },
                  h('div', { style: { fontSize: '12px', fontWeight: 600 } },
                    `🛡️ 已为本项目自动生成的 7×24 持续巡检守护项 (${onboardingProj.patrols.length} 项)`),
                  onboardingProj.patrols.map(pt => h('div', { key: pt.id, className: 'sre-scope-row', 'data-checked': String(pt.enabled) },
                    h('span', { style: { fontSize: '12px', fontWeight: 500 } }, `🟢 ${pt.name} (${pt.kind})`),
                    h('span', { className: 'sre-badge', 'data-tone': 'ok' }, `每 ${pt.intervalSec}s 静默守护`))),
                ) : null,

                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginTop: '4px' } },
                  h('button', { type: 'button', className: 'sre-btn', onClick: () => setOnboardingStep(3) }, '← 上一步'),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-success',
                    style: { padding: '6px 16px', fontSize: '12.5px' },
                    disabled: busy,
                    onClick: () => handleAction('完成驻场交接，开启持续运维', async () => {
                      const saved = await ensureOnboardingProjectSaved(true)
                      setSelectedProjectFilter(saved.id)
                      setShowOnboardingStudio(false)
                      setActiveTab('workbench')
                      return `🎉 驻场交接完成！「${onboardingForm.engineerName || engineerName}」已正式接管项目「${saved.name}」`
                    }),
                  }, `🚀 完成驻场交接，开启「${onboardingForm.name || onboardingProj?.name || '目标项目'}」持续运维`),
                ),
              ) : null,

              // Conversational Free-Form Onboarding Chat Bar (works on ANY step!)
              h('div', { className: 'sre-panel', style: { padding: '10px 13px', display: 'grid', gap: '7px' } },
                h('div', { style: { fontSize: '12px', fontWeight: 600 } },
                  `💬 直接用自然语言告诉「${onboardingForm.engineerName || engineerName}」关于项目的任何信息（自动识别立项、域名、路径、SOP 与操作红线）`),
                h('div', { style: { display: 'flex', gap: '8px' } },
                  h('input', {
                    className: 'sre-input',
                    placeholder: '例如：帮我接管星海网关生产环境，主域名 https://tier0.dev，负责人陈广正，日志在 /var/log/nginx，严禁删 /data/archive…',
                    value: onboardingChatInput,
                    onChange: e => setOnboardingChatInput(e.target.value),
                    onKeyDown: (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        void sendOnboardingChat()
                      }
                    },
                  }),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy || !onboardingChatInput.trim(),
                    onClick: () => void sendOnboardingChat(),
                  }, '发送交接'),
                ),
              ),
            ),

            // Right Live Project Brain Mastery Preview ("它了解项目的一切")
            h('aside', { className: 'sre-onboarding-preview' },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                h('strong', { style: { fontSize: '13px' } }, '🧠 项目全景记忆成型预览'),
                h('span', { className: 'sre-badge', 'data-tone': mastery.score >= 65 ? 'ok' : 'info' },
                  `${mastery.score}% · ${mastery.masteryStage}`),
              ),
              h('div', { className: 'sre-progress-track' },
                h('span', { className: 'sre-progress-fill', style: { width: `${Math.max(4, mastery.score)}%` } })),
              h('div', { className: 'sre-muted' },
                `项目：${onboardingProj?.name || onboardingForm.name || '待命名项目'} (${onboardingProj?.env || onboardingForm.env})`),

              h('div', { style: { display: 'grid', gap: '6px' } },
                (mastery.dimensions || []).map(dim => h('div', { key: dim.key, className: 'sre-mini-card', style: { padding: '7px 10px' } },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                    h('span', { style: { fontSize: '12px', fontWeight: 600 } },
                      `${dim.ready ? '✅' : (dim.partial ? '🟡' : '⚪')} ${dim.label}`),
                    h('span', { className: 'sre-muted', style: { fontSize: '10.5px' } }, `${dim.weight}%`),
                  ),
                  h('div', { className: 'sre-muted', style: { fontSize: '11px' } }, dim.detail))),
              ),

              onboardingProj?.redlines?.length > 0 ? h('div', { className: 'sre-redline-box' },
                h('strong', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-state-error-primary)' } },
                  `🚫 已牢记红线 (${onboardingProj.redlines.length})`),
                onboardingProj.redlines.slice(0, 3).map(r => h('div', { key: r.id, style: { fontSize: '11px' } }, `• ${r.ruleText}`)),
              ) : null,
            ),
          )
        }

        // ── VIEW 1: Single-Screen 3-Column Ops Ticket Workbench ──
        const renderWorkbenchTab = () => {
          const activeMeta = activeTicket ? getTicketStatusMeta(activeTicket.status, activeTicket) : null
          const activePlan = activeTicket?.solutionPlan || null
          const activePlanCommands = Array.isArray(activePlan?.commands) ? activePlan.commands : []
          const draftKey = activeTicket ? `${activeTicket.id}:${activePlan?.generatedAt || ''}` : ''
          const currentReplyDraft = activeTicket
            ? (replyDraftEdits[draftKey] !== undefined ? replyDraftEdits[draftKey] : (activePlan?.replyDraft || activeTicket.diagnosis?.rootCause || ''))
            : ''
          const aiReqConfirm = activePlan?.requesterConfirmation || null
          const showReqConfirmComposer = Boolean(
            activeTicket
            && (openConfirmComposers[activeTicket.id] || (aiReqConfirm && openConfirmComposers[activeTicket.id] !== false && activeTicket.status === 'plan_ready')),
          )
          const currentConfirmQuestion = activeTicket
            ? (confirmQuestionDrafts[draftKey] !== undefined
                ? confirmQuestionDrafts[draftKey]
                : (aiReqConfirm?.question || `已排查「${activeTicket.title}」，拟按方案「${activePlan?.summary || '执行处理'}」推进，请确认是否继续？`))
            : ''
          const currentConfirmOptions = activeTicket
            ? (confirmOptionsDrafts[draftKey] !== undefined
                ? confirmOptionsDrafts[draftKey]
                : ((aiReqConfirm?.options && aiReqConfirm.options.length > 0) ? aiReqConfirm.options.join(', ') : '✅ 确认继续执行, ✖ 暂不执行'))
            : ''

          const pendingTicketApproval = activeTicket?.diagnosis?.approvalId
            ? approvalsById[activeTicket.diagnosis.approvalId]
            : null

          const boundSandbox = (activeTicket?.sandboxId && sandboxesById[activeTicket.sandboxId])
            || (activeTicketProject?.sandboxIds?.[0] && sandboxesById[activeTicketProject.sandboxIds[0]])
            || sandboxes[0]
            || null
          const sbMetrics = boundSandbox?.snapshot?.metrics || {}
          const matchedSops = activeTicketProject
            ? (activeTicketProject.sops || []).filter((s) => {
                if (!activeTicket) return true
                const tokens = `${s.title},${s.triggerPattern}`.toLowerCase().split(/[\s,，;|/]+/).filter(x => x.length >= 2)
                const hay = `${activeTicket.title} ${activeTicket.observedPayload?.observed_text || ''}`.toLowerCase()
                return tokens.length === 0 || tokens.some(tk => hay.includes(tk))
              })
            : []
          const displaySops = matchedSops.length > 0 ? matchedSops : (activeTicketProject?.sops || []).slice(0, 3)
          const checkedPendingInductions = pendingInductions.filter(ind => !uncheckedInductionIds[ind.id])

          return h('div', { className: 'sre-workbench', 'data-right-collapsed': String(rightColCollapsed) },
            // ── LEFT COLUMN: Multi-Channel Ticket Triage Queue ──
            h('aside', { className: 'sre-col-left', 'aria-label': '运维工单分诊队列' },
              h('div', { className: 'sre-queue-head' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                  h('strong', { style: { fontSize: '12.5px' } }, '🎫 运维工单队列'),
                  h('div', { style: { display: 'flex', gap: '4px' } },
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-primary',
                      style: { padding: '2px 8px', fontSize: '11px' },
                      onClick: () => setShowNewTicketModal(true),
                    }, '+ 建单'),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      style: { padding: '2px 7px', fontSize: '11px' },
                      title: '模拟一条监控告警接入工单（测试指纹去重与项目归属）',
                      disabled: busy,
                      onClick: () => handleAction('模拟告警接入建单', async () => {
                        const r = await callRpc('simulate-alert', {
                          projectId: selectedProjectFilter !== 'ALL' ? selectedProjectFilter : (projects[0]?.id || ''),
                          title: 'Alertmanager: /var/log 日志分区增长超阈值 (>85%)',
                        })
                        if (r.ticketId) setSelectedTicketId(r.ticketId)
                        return r.deduplicated
                          ? `相同告警已防抖聚合至活跃工单 ${r.ticketId}`
                          : `已生成告警工单 ${r.ticketId}`
                      }),
                    }, '演练告警'),
                  ),
                ),
                h('input', {
                  className: 'sre-input',
                  style: { padding: '4px 8px', fontSize: '11.5px' },
                  placeholder: '搜索工单号 / 标题 / 提单人…',
                  value: ticketSearch,
                  onChange: e => setTicketSearch(e.target.value),
                }),
                h('div', { className: 'sre-queue-pills' },
                  [
                    { id: 'pending', label: `待核实 (${scopedCounts.pending})` },
                    { id: 'in_progress', label: `处理中 (${scopedCounts.in_progress})` },
                    { id: 'awaiting_requester', label: `待确认 (${scopedCounts.awaiting_requester})` },
                    { id: 'archived', label: `已办结 (${scopedCounts.archived})` },
                    { id: 'all', label: `全部 (${scopedCounts.all})` },
                  ].map(f => h('button', {
                    key: f.id,
                    type: 'button',
                    className: 'sre-filter-pill',
                    'data-active': String(effectiveFilter === f.id),
                    onClick: () => setTicketFilter(f.id),
                  }, f.label)),
                ),
              ),

              h('div', { className: 'sre-queue-list' },
                filteredQueueTickets.length === 0
                  ? h('div', { className: 'sre-muted', style: { padding: '24px 12px', textAlign: 'center', lineHeight: 1.6 } },
                      '当前筛选下暂无工单。飞书已勾选私聊/群聊中的运维诉求、监控告警与持续巡检异常都会自动在此生成工单。')
                  : filteredQueueTickets.map((tk) => {
                      const st = getTicketStatusMeta(tk.status, tk)
                      const tkProj = tk.projectId ? projectsById[tk.projectId] : null
                      const tkPendingInds = (tk.inductions || []).filter(i => i.status === 'pending').length
                      const srcIcon = tk.source === 'patrol' ? '🛡️' : (tk.source === 'alert-webhook' ? '🚨' : (tk.chatType === 'p2p' ? '👤' : '👥'))
                      return h('div', {
                        key: tk.id,
                        className: 'sre-ticket-card',
                        'data-selected': String(activeTicket?.id === tk.id),
                        'data-prio': tk.priority || 'P2',
                        'data-stage': st.stage,
                        onClick: () => setSelectedTicketId(tk.id),
                      },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px', flexWrap: 'wrap' } },
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 } },
                          h('span', { className: 'sre-mono sre-muted', style: { fontSize: '10.5px' } }, tk.id),
                          h('span', { className: 'sre-badge' }, humanizeTicketType(tk.ticketType)),
                          tkProj ? h('span', { className: 'sre-badge', 'data-tone': 'info' }, tkProj.name.slice(0, 10)) : null,
                        ),
                        h('span', { className: 'sre-badge', 'data-tone': st.tone }, `${st.dot} ${st.label}`),
                      ),
                      h('div', { className: 'sre-clamp-2' }, tk.title),
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                        h('span', { className: 'sre-muted', style: { fontSize: '10.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                          `${srcIcon} ${tk.requesterName || tk.chatName || tk.source} · ${String(tk.updatedAt || tk.createdAt || '').slice(11, 16)}`),
                        tkPendingInds > 0
                          ? h('span', { className: 'sre-badge', 'data-tone': 'info' }, `✨ +${tkPendingInds} 归纳`)
                          : null,
                      ))
                    }),
              ),
            ),

            // ── CENTER COLUMN: Virtual Engineer Collaborative Ticket Timeline ──
            h('section', { className: 'sre-col-center', 'aria-label': '虚拟运维工程师工单处置画布' },
              // Center Top Header
              h('div', { className: 'sre-tk-header' },
                activeTicket
                  ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0, flexWrap: 'wrap' } },
                      h('span', { className: 'sre-badge', 'data-tone': activeTicket.priority === 'P1' ? 'err' : 'info' },
                        `${activeTicket.priority || 'P2'} · ${humanizeTicketType(activeTicket.ticketType)}`),
                      h('strong', { style: { fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '340px' } },
                        activeTicket.title),
                      h('select', {
                        className: 'sre-select sre-select-compact',
                        title: '切换工单归属项目（自动挂载该项目全景记忆）',
                        value: activeTicket.projectId || '',
                        onChange: e => handleAction('切换工单归属项目', async () => {
                          await callRpc('ticket-update-meta', { ticketId: activeTicket.id, projectId: e.target.value })
                          return '已更新工单归属项目并挂载对应项目大脑'
                        }),
                      },
                      h('option', { value: '' }, '📦 未归属具体项目'),
                      projects.map(p => h('option', { key: p.id, value: p.id }, `📦 ${p.name} (${p.env})`))),
                    )
                  : h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                      h('strong', { style: { fontSize: '13px' } },
                        `${engineer.profile?.avatarEmoji || '🧑‍💻'} 与驻场虚拟运维工程师「${engineerName}」直接协同`),
                      h('span', { className: 'sre-muted' }, '从左侧选择工单，或在下方直接输入运维指令'),
                    ),

                h('div', { style: { display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0, flexWrap: 'wrap' } },
                  activeTicket && !activeMeta?.isPendingReview && !activeMeta?.isArchived ? h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    onClick: () => setOpenConfirmComposers({
                      ...openConfirmComposers,
                      [activeTicket.id]: !showReqConfirmComposer,
                    }),
                  }, '📨 发确认项给需求方') : null,

                  activeTicket ? h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    title: '将该工单的核验探测沉淀为所属项目的 7×24 持续巡检守护规则',
                    disabled: busy,
                    onClick: () => handleAction('沉淀为 7×24 持续巡检规则', async () => {
                      const pt = await callRpc('ticket-to-patrol', { ticketId: activeTicket.id })
                      return `已新增项目持续巡检守护：${pt.name}`
                    }),
                  }, '🛡️ 转巡检') : null,

                  activeTicket && activeMeta?.isArchived ? h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-warn',
                    disabled: busy,
                    onClick: () => handleAction(`重开工单 ${activeTicket.id}`, async () => {
                      const r = await callRpc('reopen-ticket', { ticketId: activeTicket.id })
                      return r.message
                    }),
                  }, '🔄 重开工单') : null,

                  activeTicket ? h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    disabled: busy,
                    onClick: () => handleAction('生成事后复盘报告', async () => {
                      const pm = await callRpc('export-postmortem', { ticketId: activeTicket.id })
                      setPostmortemPreview(pm)
                      return `已导出 ${activeTicket.id} 复盘报告`
                    }),
                  }, '📑 复盘') : null,

                  activeTicket ? h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy,
                    onClick: () => void jumpToDshOpsSession({ ticketId: activeTicket.id }),
                  }, activeTicket.dshSessionId ? '↗ 打开 DSH 会话' : '↗ 项目独立目录 DSH 会话') : null,

                  h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    title: rightColCollapsed ? '展开右侧项目记忆与知识归纳栏' : '折叠右侧栏',
                    onClick: () => setRightColCollapsed(!rightColCollapsed),
                  }, rightColCollapsed ? '⇤ 项目大脑' : '⇥'),
                ),
              ),

              // Unified Conversational & Ticket Workflow Timeline
              h('div', { className: 'sre-timeline', ref: dialogScrollRef },
                !activeTicket && !chatSending
                  ? h('div', { style: { margin: 'auto', maxWidth: '510px', textAlign: 'center', display: 'grid', gap: '12px', padding: '18px' } },
                      h('div', { style: { fontSize: '26px' } }, engineer.profile?.avatarEmoji || '🧑‍💻'),
                      h('div', { style: { fontSize: '15px', fontWeight: 600 } },
                        `驻场虚拟运维工程师「${engineerName}」随时待命`),
                      h('div', { className: 'sre-muted', style: { lineHeight: 1.65 } },
                        projects.length > 0
                          ? `当前已接管 ${projects.length} 个运维项目（掌握 ${engineer.stats?.assetsMastered || 0} 项拓扑资产、${engineer.stats?.sopsMastered || 0} 套 SOP 与 ${engineer.stats?.redlinesMastered || 0} 条红线）。可从左侧分诊队列核实接单，或点击下方快捷任务直接发起协同排障：`
                          : '尚未创建运维项目，建议点击顶部「+ 引导接入项目」让我先熟悉你的业务架构与环境。'),
                      h('div', { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '7px' } },
                        [
                          '核查 https://tier0.dev 域名解析、HTTPS 跳转与响应延迟',
                          '检查当前节点根分区、/var/log 与高内存进程状态',
                          '梳理当前项目的运维红线与认知盲区',
                        ].map(q => h('button', {
                          key: q,
                          type: 'button',
                          className: 'sre-btn',
                          onClick: () => void sendDialogMessage(q),
                        }, q)),
                      ),
                    )
                  : h(React.Fragment, null,
                      // 1. Timeline Turns
                      activeTurns.map((turn, idx) => {
                        if (turn.role === 'user') {
                          const srcLabel = activeTicket && idx === 0
                            ? `${activeTicket.chatName || activeTicket.source} · ${activeTicket.requesterName || '提出人'}`
                            : '协同对话'
                          const imgCount = idx === 0 ? (activeTicket?.observedPayload?.imageKeys?.length || 0) : 0
                          return h('div', { key: turn.id || idx, className: 'sre-user-turn' },
                            h('div', { className: 'sre-user-bubble' },
                              turn.text,
                              imgCount > 0 ? h('div', { style: { marginTop: '5px' } },
                                h('span', { className: 'sre-badge', 'data-tone': 'info' }, `🖼️ 附带 ${imgCount} 张现场截图（多模态已接入）`)) : null,
                            ),
                            h('span', { className: 'sre-muted sre-mono', style: { fontSize: '10.5px' } },
                              `${String(turn.createdAt || '').slice(11, 16) || '刚刚'} · ${srcLabel}`),
                          )
                        }

                        const turnKey = turn.id || `turn-${idx}`
                        const thoughtOpen = Boolean(expandedThoughts[turnKey])
                        const toolsOpen = Boolean(expandedTools[turnKey])
                        const steps = Array.isArray(turn.toolSteps) ? turn.toolSteps : []
                        const firstDesc = steps[0]?.reason || steps[0]?.command || '现场只读取证'
                        const isLastTurn = idx === activeTurns.length - 1
                        const turnApproval = (turn.approvalId && approvalsById[turn.approvalId])
                          || (isLastTurn ? pendingTicketApproval : null)
                        const showPendingApproval = turnApproval
                          && (turnApproval.status === 'pending' || turnApproval.status === 'awaiting_second_approver')

                        return h('div', { key: turnKey, className: 'sre-assistant-turn' },
                          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                            h('span', { style: { fontSize: '11.5px', fontWeight: 600, color: 'var(--dsw-alias-link)' } },
                              `${engineer.profile?.avatarEmoji || '🧑‍💻'} ${engineerName} · ${engineer.badge}`),
                            turn.model ? h('span', { className: 'sre-muted sre-mono', style: { fontSize: '10.5px' } },
                              String(turn.model).split('/').pop()) : null,
                          ),

                          turn.reasoningText ? h('div', null,
                            h('button', {
                              type: 'button',
                              className: 'sre-fold-row',
                              onClick: () => setExpandedThoughts({ ...expandedThoughts, [turnKey]: !thoughtOpen }),
                            },
                            h('span', null, '⚛ 思考过程 ·'),
                            h('span', { className: 'sre-fold-preview' }, turn.reasoningText.replace(/\s+/g, ' ').slice(0, 82)),
                            h('span', null, thoughtOpen ? '▾' : '▸')),
                            thoughtOpen ? h('div', { className: 'sre-fold-body' }, turn.reasoningText) : null,
                          ) : null,

                          h(RichMarkdown, { text: turn.text }),

                          steps.length > 0 ? h('div', null,
                            h('button', {
                              type: 'button',
                              className: 'sre-fold-row',
                              onClick: () => setExpandedTools({ ...expandedTools, [turnKey]: !toolsOpen }),
                            },
                            h('span', null, '✦ 现场取证与执行轨迹 ·'),
                            h('span', { className: 'sre-fold-preview' }, `共 ${steps.length} 步（${firstDesc}）`),
                            h('span', null, toolsOpen ? '▾' : '▸')),
                            toolsOpen ? h('div', { className: 'sre-fold-body', style: { display: 'grid', gap: '5px' } },
                              steps.map((s, si) => h('div', { key: si, className: 'sre-mono' },
                                `${s.ok === false ? '✕' : '✓'} ${s.reason ? `${s.reason} — ` : ''}${s.command}`,
                                s.stdout ? h('div', { className: 'sre-muted', style: { paddingInlineStart: '14px' } },
                                  String(s.stdout).trim().slice(0, 240)) : null))) : null,
                          ) : null,

                          showPendingApproval ? h('div', { className: 'sre-action-box', 'data-tone': 'warn' },
                            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                              h('strong', { style: { fontSize: '12.5px' } }, `🛡️ 待审批受控指令 · ${humanizeRisk(turnApproval.riskTier)}`),
                              h('span', { className: 'sre-badge', 'data-tone': 'warn' }, turnApproval.id),
                            ),
                            h('pre', { className: 'sre-md-pre' }, turnApproval.command),
                            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                              h('input', {
                                className: 'sre-input',
                                style: { flex: '1 1 180px' },
                                placeholder: '可选：补充审批意见或纠偏说明（驳回意见将自动记入经验库）',
                                value: approvalNotes[turnApproval.id] || '',
                                onChange: e => setApprovalNotes({ ...approvalNotes, [turnApproval.id]: e.target.value }),
                              }),
                              h('button', {
                                type: 'button',
                                className: 'sre-btn sre-btn-success',
                                disabled: busy,
                                onClick: () => handleAction('批准执行', async () => {
                                  const r = await callRpc('decide-approval', {
                                    approvalId: turnApproval.id,
                                    decision: 'approve',
                                    comment: approvalNotes[turnApproval.id] || '',
                                  })
                                  return r.message
                                }),
                              }, '✅ 批准放行'),
                              h('button', {
                                type: 'button',
                                className: 'sre-btn sre-btn-danger',
                                disabled: busy,
                                onClick: () => handleAction('驳回并教学纠偏', async () => {
                                  const r = await callRpc('decide-approval', {
                                    approvalId: turnApproval.id,
                                    decision: 'reject',
                                    comment: approvalNotes[turnApproval.id] || '',
                                  })
                                  return r.message
                                }),
                              }, '✖ 驳回'),
                            ),
                          ) : null,
                        )
                      }),

                      // 2. STAGE 1 GATE: Human Triage & Accept Box (`pending_review`)
                      activeTicket && activeMeta?.isPendingReview ? h('div', { className: 'sre-action-box', 'data-tone': 'warn' },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
                          h('strong', { style: { fontSize: '13px' } },
                            `🟠 第一步：人工核实工单需求并交由「${engineerName}」接单排查`),
                          h('span', { className: 'sre-badge', 'data-tone': 'info' },
                            activeTicketProject ? `已自动匹配项目：${activeTicketProject.name}` : '通用运维单'),
                        ),
                        h('div', { className: 'sre-muted' },
                          `核实接单后，「${engineerName}」将自动携带${activeTicketProject ? `《${activeTicketProject.name}》的全景拓扑、SOP 与红线` : '历史记忆'}执行只读取证并生成结构化解决方案。`),
                        h('input', {
                          className: 'sre-input',
                          placeholder: '可选：补充接单排查指示或约束（例如“仅核查连通性，不要重启进程”）…',
                          value: acceptNoteDrafts[activeTicket.id] || '',
                          onChange: e => setAcceptNoteDrafts({ ...acceptNoteDrafts, [activeTicket.id]: e.target.value }),
                        }),
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                          h('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', cursor: 'pointer' } },
                            h('input', {
                              type: 'checkbox',
                              checked: sendAcceptAckMap[activeTicket.id] !== undefined
                                ? Boolean(sendAcceptAckMap[activeTicket.id])
                                : Boolean(engineer.profile?.sendAcceptAckDefault),
                              onChange: e => setSendAcceptAckMap({ ...sendAcceptAckMap, [activeTicket.id]: e.target.checked }),
                            }),
                            '接单时同步向飞书提单人推送《工单已受理》状态卡',
                          ),
                          h('div', { style: { display: 'flex', gap: '7px' } },
                            h('button', {
                              type: 'button',
                              className: 'sre-btn',
                              disabled: busy,
                              onClick: () => handleAction(`忽略关闭工单 ${activeTicket.id}`, async () => {
                                const r = await callRpc('dismiss-ticket', { ticketId: activeTicket.id })
                                return r.message
                              }),
                            }, '⚪ 忽略关闭'),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-success',
                              disabled: busy,
                              onClick: () => void onAcceptTicket(activeTicket),
                            }, `✅ 核实并让「${engineerName}」接单排查`),
                          ),
                        ),
                      ) : null,

                      // 3. Awaiting Feishu Requester Confirmation Status Banner
                      activeTicket && activeMeta?.isAwaitingRequester ? h('div', { className: 'sre-action-box', 'data-tone': 'warn' },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                          h('strong', { style: { fontSize: '12.5px' } }, '⏳ 正在等待飞书需求提出方点击确认卡片或回复意见'),
                          h('span', { className: 'sre-badge', 'data-tone': 'warn' }, activeTicket.pendingConfirmation?.confirmId || '等待回复'),
                        ),
                        h('div', { style: { fontSize: '12px' } }, `已发送问题：${activeTicket.pendingConfirmation?.question || ''}`),
                        h('div', { className: 'sre-muted' },
                          `选项：${(activeTicket.pendingConfirmation?.options || []).map(o => `「${o}」`).join('  ')}（需求方在飞书点击任一按钮或直接引用回复文字后，将自动回流本工单并修订方案！）`),
                      ) : null,

                      // 4. Inline Requester Confirmation Card Composer
                      activeTicket && showReqConfirmComposer && !activeMeta?.isArchived ? h('div', { className: 'sre-action-box', 'data-tone': 'warn' },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                          h('strong', { style: { fontSize: '12.5px' } },
                            `📨 向飞书需求方（${activeTicket.requesterName || activeTicket.chatName || '提单人'}）发送交互确认卡片`),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            onClick: () => setOpenConfirmComposers({ ...openConfirmComposers, [activeTicket.id]: false }),
                          }, '收起'),
                        ),
                        h('div', { className: 'sre-field' },
                          h('label', null, '需需求方确认的问题或影响说明'),
                          h('textarea', {
                            className: 'sre-textarea',
                            style: { minHeight: '54px' },
                            value: currentConfirmQuestion,
                            onChange: e => setConfirmQuestionDrafts({ ...confirmQuestionDrafts, [draftKey]: e.target.value }),
                          }),
                        ),
                        h('div', { className: 'sre-field' },
                          h('label', null, '卡片可点击确认按钮（逗号分隔，最多 5 项）'),
                          h('input', {
                            className: 'sre-input',
                            value: currentConfirmOptions,
                            onChange: e => setConfirmOptionsDrafts({ ...confirmOptionsDrafts, [draftKey]: e.target.value }),
                          }),
                        ),
                        h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
                          h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-warn',
                            disabled: busy || !currentConfirmQuestion.trim(),
                            onClick: () => void onSendRequesterConfirmation(activeTicket),
                          }, '📨 立即发送确认卡至飞书'),
                        ),
                      ) : null,

                      // 5. STAGE 3 GATE: Solution Plan Confirmation & Execution Card (`plan_ready`)
                      activeTicket && activeTicket.status === 'plan_ready' && activePlan ? h('div', { className: 'sre-action-box' },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
                          h('strong', { style: { fontSize: '13px' } }, `🟣 待确认处置方案：${activePlan.summary || '已完成核查'}`),
                          h('span', { className: 'sre-badge', 'data-tone': activePlanCommands.length > 0 ? 'warn' : 'ok' },
                            activePlanCommands.length > 0 ? `含 ${activePlanCommands.length} 项待执行命令` : '纯只读核查结论'),
                        ),

                        activeTicket.pendingConfirmation?.status === 'answered' ? h('div', {
                          style: {
                            padding: '6px 10px',
                            borderRadius: '7px',
                            background: 'color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, var(--dsw-alias-bg-base))',
                            fontSize: '12px',
                          },
                        }, `✅ 需求方（${activeTicket.pendingConfirmation.answeredBy || '提单人'}）已确认：${activeTicket.pendingConfirmation.answerSummary}`) : null,

                        activePlanCommands.length > 0 ? h('div', { style: { display: 'grid', gap: '6px' } },
                          activePlanCommands.map((c, ci) => h('div', { key: ci, className: 'sre-mini-card', style: { padding: '7px 10px' } },
                            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                              h('span', { style: { fontSize: '12px', fontWeight: 600 } }, `${ci + 1}. ${c.reason || '执行步骤'}`),
                              h('span', { className: 'sre-badge', 'data-tone': c.riskTier === 'L0_READONLY' ? 'ok' : 'warn' }, humanizeRisk(c.riskTier)),
                            ),
                            h('pre', { className: 'sre-md-pre' }, c.command),
                            c.rollbackCommand ? h('div', { className: 'sre-muted', style: { fontSize: '11px' } }, `回滚预案：${c.rollbackCommand}`) : null)),
                        ) : null,

                        h('div', { className: 'sre-field' },
                          h('label', null, '完结回执内容（确认执行后将自动引用回复给飞书需求方，支持一键验收或重开）'),
                          h('textarea', {
                            className: 'sre-textarea',
                            value: currentReplyDraft,
                            onChange: e => setReplyDraftEdits({ ...replyDraftEdits, [draftKey]: e.target.value }),
                          }),
                        ),

                        pendingInductions.length > 0 ? h('div', {
                          style: {
                            padding: '7px 10px',
                            borderRadius: '8px',
                            background: 'var(--dsw-alias-bg-layer-1)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                            fontSize: '11.5px',
                          },
                        },
                        h('span', null,
                          `✨ 办结时将同步把已勾选的 ${checkedPendingInductions.length}/${pendingInductions.length} 项新知识归纳进项目大脑`),
                        h('button', {
                          type: 'button',
                          className: 'sre-btn',
                          style: { padding: '2px 7px', fontSize: '11px' },
                          onClick: () => {
                            setRightColCollapsed(false)
                            setRightColTab('inductions')
                          },
                        }, '查看/勾选归纳项 →')) : null,

                        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
                          !showReqConfirmComposer ? h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            disabled: busy,
                            onClick: () => setOpenConfirmComposers({ ...openConfirmComposers, [activeTicket.id]: true }),
                          }, '📨 先向需求方发确认卡') : null,

                          activePlanCommands.length > 0 ? h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-primary',
                            disabled: busy,
                            onClick: () => void onConfirmExecuteTicket(activeTicket, { keepInteractive: true }),
                          }, '⚡ 分步执行并继续交互') : null,

                          h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-success',
                            disabled: busy,
                            onClick: () => void onConfirmExecuteTicket(activeTicket, { keepInteractive: false }),
                          }, activePlanCommands.length > 0 ? '🚀 确认执行并回执办结' : '🚀 确认结论并发送飞书完结卡'),
                        ),
                      ) : null,

                      chatSending ? h('div', { className: 'sre-assistant-turn' },
                        h('span', { className: 'sre-muted' }, `⏳ 虚拟运维工程师「${engineerName}」正在结合项目全景记忆取证与思考…`)) : null,
                    ),
              ),

              // Bottom Conversational Composer
              h('div', { className: 'sre-composer' },
                h('textarea', {
                  placeholder: activeTicket
                    ? `与「${engineerName}」对话微调方案、补充排查线索，或交代项目新红线（如“记住：/data/archive 不能删”）… (Enter 发送)`
                    : `直接向「${engineerName}」下达排查或巡检任务… (Enter 发送，Shift+Enter 换行)`,
                  value: chatInput,
                  onChange: e => setChatInput(e.target.value),
                  onKeyDown: (e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void sendDialogMessage()
                    }
                  },
                }),
                h('button', {
                  type: 'button',
                  className: 'sre-btn sre-btn-primary',
                  style: { height: '38px', padding: '0 14px' },
                  disabled: chatSending || busy || !chatInput.trim(),
                  onClick: () => void sendDialogMessage(),
                }, chatSending ? '处理中…' : '发送'),
              ),
            ),

            // ── RIGHT COLUMN: Project Brain Context & Live Ticket Knowledge Induction ──
            !rightColCollapsed ? h('aside', { className: 'sre-col-right', 'aria-label': '项目全景记忆与本单知识归纳' },
              h('div', { className: 'sre-right-head' },
                h('div', { className: 'sre-seg-tabs', style: { width: '100%', justifyContent: 'space-between' } },
                  h('button', {
                    type: 'button',
                    className: 'sre-seg-tab',
                    style: { flex: 1, justifyContent: 'center' },
                    'aria-selected': String(rightColTab === 'context'),
                    onClick: () => setRightColTab('context'),
                  }, '🧠 项目全景记忆'),
                  h('button', {
                    type: 'button',
                    className: 'sre-seg-tab',
                    style: { flex: 1, justifyContent: 'center' },
                    'aria-selected': String(rightColTab === 'inductions'),
                    onClick: () => setRightColTab('inductions'),
                  }, `✨ 本单归纳 (${pendingInductions.length})`),
                ),
              ),

              rightColTab === 'context'
                ? h('div', { className: 'sre-right-body' },
                    activeTicketProject
                      ? h(React.Fragment, null,
                          // Project Mastery & Live Node Health Card
                          h('div', { className: 'sre-mini-card' },
                            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                              h('strong', { style: { fontSize: '12.5px' } }, `📦 ${activeTicketProject.name}`),
                              h('span', { className: 'sre-badge', 'data-tone': activeTicketProject.mastery?.score >= 65 ? 'ok' : 'info' },
                                `熟悉度 ${activeTicketProject.mastery?.score || 0}%`),
                            ),
                            h('div', { className: 'sre-progress-track' },
                              h('span', { className: 'sre-progress-fill', style: { width: `${Math.max(5, activeTicketProject.mastery?.score || 0)}%` } })),
                            activeTicketProject.description
                              ? h('div', { className: 'sre-muted', style: { fontSize: '11.5px' } }, activeTicketProject.description)
                              : null,
                            boundSandbox
                              ? h('div', {
                                  style: {
                                    marginTop: '3px',
                                    padding: '4px 7px',
                                    borderRadius: '6px',
                                    background: 'var(--dsw-alias-bg-layer-1)',
                                    fontSize: '11px',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                  },
                                },
                                h('span', null, `${boundSandbox.online ? '🟢' : '🔴'} ${boundSandbox.name.slice(0, 14)}`),
                                boundSandbox.online
                                  ? h('span', { className: 'sre-mono sre-muted' },
                                      `CPU ${sbMetrics['cpu.load_pct'] ?? 0}% · 存 ${sbMetrics['mem.used_pct'] ?? 0}% · 盘 ${sbMetrics['disk.root_used_pct'] ?? 0}%`)
                                  : h('span', { className: 'sre-muted' }, '离线'))
                              : null,
                          ),

                          // Operational Redlines
                          (activeTicketProject.redlines || []).length > 0 ? h('div', { className: 'sre-redline-box' },
                            h('strong', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-state-error-primary)' } },
                              `🚫 项目运维红线 (${activeTicketProject.redlines.length})`),
                            activeTicketProject.redlines.slice(0, 5).map(r => h('div', { key: r.id, style: { fontSize: '11.5px', lineHeight: 1.45 } },
                              `• ${r.ruleText}`)),
                          ) : null,

                          // Matched / Available Project SOPs
                          h('div', { className: 'sre-mini-card' },
                            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                              h('strong', { style: { fontSize: '12px' } }, '⚡ 推荐项目 SOP'),
                              h('button', {
                                type: 'button',
                                className: 'sre-btn',
                                style: { padding: '1px 6px', fontSize: '10.5px' },
                                onClick: () => {
                                  setActiveBrainProjectId(activeTicketProject.id)
                                  setActiveTab('projects')
                                },
                              }, '管理全景库'),
                            ),
                            displaySops.length === 0
                              ? h('div', { className: 'sre-muted' }, '暂无专属 SOP，工单处置后将自动提炼沉淀。')
                              : displaySops.map(sop => h('div', {
                                  key: sop.id,
                                  style: {
                                    padding: '6px 8px',
                                    borderRadius: '7px',
                                    background: 'var(--dsw-alias-bg-layer-1)',
                                    display: 'grid',
                                    gap: '4px',
                                  },
                                },
                                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' } },
                                  h('strong', { style: { fontSize: '11.5px' } }, sop.title),
                                  h('button', {
                                    type: 'button',
                                    className: 'sre-btn sre-btn-primary',
                                    style: { padding: '1px 6px', fontSize: '10.5px' },
                                    disabled: busy || chatSending,
                                    onClick: () => void sendDialogMessage(`请参考项目 SOP《${sop.title}》进行排查与方案设计（参考命令：${[...(sop.diagnosticCommands || []), ...(sop.remediationCommands || [])].join(' ; ')}）`),
                                  }, '套用'),
                                ),
                                sop.notes ? h('div', { className: 'sre-muted', style: { fontSize: '11px' } }, sop.notes.slice(0, 80)) : null)),
                          ),

                          // Key Topology Assets
                          h('div', { className: 'sre-mini-card' },
                            h('strong', { style: { fontSize: '12px' } },
                              `🗺️ 关键拓扑与路径 (${(activeTicketProject.assets || []).length})`),
                            (activeTicketProject.assets || []).length === 0
                              ? h('div', { className: 'sre-muted' }, '尚未导入拓扑资产，可点击上机摸底或导入文档。')
                              : (activeTicketProject.assets || []).slice(0, 10).map(a => h('div', {
                                  key: a.id,
                                  style: { fontSize: '11.5px', borderBottom: '0.5px solid var(--dsw-alias-border-l1)', paddingBottom: '4px' },
                                },
                                h('span', { className: 'sre-badge', style: { marginInlineEnd: '5px' } }, a.kind),
                                h('strong', null, `${a.name}: `),
                                h('span', { className: 'sre-muted' }, String(a.value).slice(0, 68)))),
                          ),

                          // Active Knowledge Blind Spots
                          (activeTicketProject.mastery?.blindSpots || []).length > 0 ? h('div', { className: 'sre-mini-card' },
                            h('strong', { style: { fontSize: '11.5px' } }, `❓ 「${engineerName}」待补齐的认知盲区`),
                            activeTicketProject.mastery.blindSpots.slice(0, 3).map((b, bi) => h('div', {
                              key: bi,
                              className: 'sre-muted',
                              style: { fontSize: '11px' },
                            }, `• ${b}`)),
                          ) : null,
                        )
                      : h('div', { className: 'sre-mini-card', style: { textAlign: 'center', padding: '18px 12px' } },
                          h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '尚未关联具体运维项目'),
                          h('div', { className: 'sre-muted' }, '创建并绑定项目后，「灵枢」将在此实时展示项目架构、红线、推荐 SOP 与资产拓扑。'),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-primary',
                            onClick: startNewProjectOnboarding,
                          }, '+ 引导创建目标运维项目')),
                  )
                : h('div', { className: 'sre-right-body' },
                    h('div', { className: 'sre-muted', style: { lineHeight: 1.5 } },
                      `工单处理中，「${engineerName}」自动捕获的新拓扑、路径、SOP 与操作红线会列在此处；办结工单时默认合入项目全景大脑。`),

                    !activeTicket
                      ? h('div', { className: 'sre-mini-card' }, h('span', { className: 'sre-muted' }, '请先在左侧选择一张工单以查看或添加本单知识归纳。'))
                      : h(React.Fragment, null,
                          pendingInductions.length > 0 ? h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-success',
                            disabled: busy || checkedPendingInductions.length === 0,
                            onClick: () => handleAction('合入已勾选项目知识归纳', async () => {
                              const r = await callRpc('ticket-induction-apply', {
                                ticketId: activeTicket.id,
                                inductionIds: checkedPendingInductions.map(i => i.id),
                                projectId: activeTicket.projectId || activeTicketProject?.id || '',
                              })
                              return `已将 ${r.appliedCount} 项实战知识正式合入项目全景大脑！`
                            }),
                          }, `🧠 立即合入已勾选 (${checkedPendingInductions.length}) 项至项目记忆`) : null,

                          (activeTicket.inductions || []).length === 0
                            ? h('div', { className: 'sre-mini-card' },
                                h('span', { className: 'sre-muted' }, '本单暂未产生待合入归纳项；可在排障对话中让虚拟工程师归纳，或在下方手动添加。'))
                            : (activeTicket.inductions || []).map((ind) => {
                                const isPending = ind.status === 'pending'
                                const checked = isPending && !uncheckedInductionIds[ind.id]
                                return h('div', { key: ind.id, className: 'sre-mini-card' },
                                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                                    h('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', cursor: isPending ? 'pointer' : 'default' } },
                                      isPending ? h('input', {
                                        type: 'checkbox',
                                        checked,
                                        onChange: e => setUncheckedInductionIds({
                                          ...uncheckedInductionIds,
                                          [ind.id]: !e.target.checked,
                                        }),
                                      }) : null,
                                      h('span', { className: 'sre-badge', 'data-tone': 'info' }, humanizeInductionKind(ind.kind)),
                                    ),
                                    h('span', { className: 'sre-badge', 'data-tone': ind.status === 'applied' ? 'ok' : undefined },
                                      ind.status === 'applied' ? '✅ 已入库' : (ind.status === 'dismissed' ? '已忽略' : '待合入')),
                                  ),
                                  h('strong', { style: { fontSize: '12px' } }, ind.title),
                                  ind.summary ? h('div', { className: 'sre-muted', style: { fontSize: '11.5px' } }, ind.summary) : null,
                                  ind.conflictHint ? h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-state-warn-primary)' } },
                                    `⚠️ 变更提示：${ind.conflictHint}`) : null,
                                  isPending ? h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '5px' } },
                                    h('button', {
                                      type: 'button',
                                      className: 'sre-btn',
                                      style: { padding: '1px 7px', fontSize: '10.5px' },
                                      disabled: busy,
                                      onClick: () => handleAction('忽略归纳项', async () => {
                                        await callRpc('ticket-induction-dismiss', { inductionId: ind.id })
                                        return '已忽略该归纳项'
                                      }),
                                    }, '忽略'),
                                    h('button', {
                                      type: 'button',
                                      className: 'sre-btn sre-btn-primary',
                                      style: { padding: '1px 7px', fontSize: '10.5px' },
                                      disabled: busy,
                                      onClick: () => handleAction('合入项目大脑', async () => {
                                        await callRpc('ticket-induction-apply', {
                                          ticketId: activeTicket.id,
                                          inductionIds: [ind.id],
                                          projectId: activeTicket.projectId || activeTicketProject?.id || '',
                                        })
                                        return `已将「${ind.title}」合入项目记忆库`
                                      }),
                                    }, '立即合入')) : null)
                              }),

                          // Quick Manual Induction Adder
                          h('div', { className: 'sre-mini-card', style: { marginTop: '4px' } },
                            h('strong', { style: { fontSize: '11.5px' } }, '+ 顺手记一条本单发现的项目知识'),
                            h('select', {
                              className: 'sre-select',
                              value: manualInductionForm.kind,
                              onChange: e => setManualInductionForm({ ...manualInductionForm, kind: e.target.value }),
                            },
                            h('option', { value: 'redline' }, '🚫 运维红线 / 操作禁忌'),
                            h('option', { value: 'asset' }, '🗺️ 服务 / 域名 / 目录资产'),
                            h('option', { value: 'dossier_note' }, '📖 业务架构补充说明')),
                            h('input', {
                              className: 'sre-input',
                              placeholder: manualInductionForm.kind === 'asset' ? '资产名（如 /data/logs 或 订单网关）' : '简明标题',
                              value: manualInductionForm.title,
                              onChange: e => setManualInductionForm({ ...manualInductionForm, title: e.target.value }),
                            }),
                            h('input', {
                              className: 'sre-input',
                              placeholder: '具体内容 / 路径 / 红线条文…',
                              value: manualInductionForm.summary,
                              onChange: e => setManualInductionForm({ ...manualInductionForm, summary: e.target.value }),
                            }),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn',
                              disabled: busy || !manualInductionForm.title.trim(),
                              onClick: () => handleAction('添加本单归纳项', async () => {
                                const k = manualInductionForm.kind
                                const title = manualInductionForm.title.trim()
                                const summary = manualInductionForm.summary.trim() || title
                                await callRpc('ticket-induction-stage', {
                                  ticketId: activeTicket.id,
                                  projectId: activeTicket.projectId || activeTicketProject?.id || '',
                                  kind: k,
                                  title,
                                  summary,
                                  payload: k === 'asset'
                                    ? { assetKind: title.startsWith('/') ? 'path' : 'service', name: title, value: summary }
                                    : (k === 'redline' ? { ruleText: summary } : { content: summary }),
                                })
                                setManualInductionForm({ ...manualInductionForm, title: '', summary: '' })
                                return '已加入本单待合入归纳清单'
                              }),
                            }, '+ 加入本单归纳'),
                          ),
                        ),
                  ),
            ) : null,
          )
        }

        // ── VIEW 2: Holistic Project Brain Center ("它了解项目的一切") ──
        const renderProjectsTab = () => {
          const curProj = projectsById[activeBrainProjectId] || projects[0] || null

          return h('div', { className: 'sre-scroll-page' },
            h('div', { className: 'sre-page-inner' },
              // Top Project Switcher & Onboarding Action Bar
              h('div', { className: 'sre-panel', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                  h('strong', { style: { fontSize: '13.5px' } }, `🧠 「${engineerName}」的项目全景大脑`),
                  projects.map(p => h('button', {
                    key: p.id,
                    type: 'button',
                    className: 'sre-filter-pill',
                    'data-active': String(curProj?.id === p.id),
                    onClick: () => setActiveBrainProjectId(p.id),
                  }, `📦 ${p.name} (${p.mastery?.score || 0}%)`)),
                ),
                h('div', { style: { display: 'flex', gap: '7px', flexWrap: 'wrap' } },
                  curProj ? h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-success',
                    disabled: busy,
                    onClick: () => handleAction(`对项目「${curProj.name}」执行上机只读摸底`, async () => {
                      const r = await callRpc('project-auto-scan', { projectId: curProj.id })
                      return `摸底完成：识别 ${r.discoveredAssetsCount} 项资产，熟悉度 ${r.mastery?.score || 0}%`
                    }),
                  }, '🔍 上机只读自动摸底') : null,
                  curProj ? h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    onClick: () => setShowImportModal(true),
                  }, '📥 导入文档 / 扫描本地目录') : null,
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    onClick: startNewProjectOnboarding,
                  }, '+ 引导接入新项目'),
                ),
              ),

              !curProj
                ? h('div', { className: 'sre-panel', style: { textAlign: 'center', padding: '32px' } },
                    h('p', null, '当前尚未创建任何目标运维项目。'),
                    h('button', { type: 'button', className: 'sre-btn sre-btn-primary', onClick: startNewProjectOnboarding }, '启动虚拟工程师引导建档'))
                : h(React.Fragment, null,
                    // 8-Dimension Mastery Overview Card
                    h('div', { className: 'sre-panel', style: { display: 'grid', gap: '10px' } },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                        h('div', null,
                          h('h3', { className: 'sre-panel-title', style: { fontSize: '15px' } },
                            `📦 ${curProj.name}`,
                            h('span', { className: 'sre-badge', 'data-tone': 'info' }, curProj.env),
                            h('span', { className: 'sre-badge', 'data-tone': curProj.mastery?.score >= 65 ? 'ok' : 'warn' },
                              `项目熟悉度 ${curProj.mastery?.score || 0}% · ${curProj.mastery?.masteryStage || ''}`),
                          ),
                          h('div', { className: 'sre-muted', style: { marginTop: '3px' } },
                            `负责人：${curProj.owner || '未填'} · 独立档案目录：${curProj.workspaceDir || data?.opsWorkspaceDir || ''} · 关联飞书会话 ${(curProj.feishuTargetKeys || []).length} 个`),
                        ),
                      ),
                      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' } },
                        (curProj.mastery?.dimensions || []).map(dim => h('div', { key: dim.key, className: 'sre-mini-card' },
                          h('div', { style: { fontSize: '12px', fontWeight: 600 } },
                            `${dim.ready ? '✅' : (dim.partial ? '🟡' : '⚪')} ${dim.label}`),
                          h('div', { className: 'sre-muted', style: { fontSize: '11px' } }, dim.detail)))),
                    ),

                    // Feishu Intake Channels Bound to This Project
                    h('div', { className: 'sre-panel', style: { display: 'grid', gap: '8px' } },
                      h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                        h('h3', { className: 'sre-panel-title' }, '💬 归属本项目的飞书需求入口（勾选后，来自该群/私聊的工单自动挂载本项目大脑）'),
                        h('button', { type: 'button', className: 'sre-btn', onClick: () => setShowFeishuModal(true) }, '管理全局飞书绑定'),
                      ),
                      feishuTargets.length === 0
                        ? h('div', { className: 'sre-muted' }, '尚未同步飞书会话，可点击右上角扫码绑定。')
                        : h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '7px' } },
                            feishuTargets.slice(0, 24).map((target) => {
                              const bound = (curProj.feishuTargetKeys || []).includes(target.targetKey)
                              return h('label', {
                                key: target.targetKey,
                                className: 'sre-scope-row',
                                style: { padding: '5px 10px' },
                                'data-checked': String(bound),
                              },
                              h('input', {
                                type: 'checkbox',
                                checked: bound,
                                onChange: e => handleAction('更新项目关联飞书入口', async () => {
                                  const nextKeys = e.target.checked
                                    ? [...new Set([...(curProj.feishuTargetKeys || []), target.targetKey])]
                                    : (curProj.feishuTargetKeys || []).filter(k => k !== target.targetKey)
                                  await callRpc('project-upsert', { project: { id: curProj.id, feishuTargetKeys: nextKeys } })
                                  return '已更新项目飞书路由绑定'
                                }),
                              }),
                              h('span', { style: { fontSize: '12px' } },
                                `${target.chatType === 'p2p' ? '👤' : '👥'} ${target.name || target.chatId || target.userOpenId}`))
                            })),
                    ),

                    h('div', { className: 'sre-two-col' },
                      // Assets Topology Card
                      h('div', { className: 'sre-panel', style: { display: 'grid', gap: '9px' } },
                        h('h3', { className: 'sre-panel-title' }, `🗺️ 结构化拓扑与资产清单 (${(curProj.assets || []).length})`),
                        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                          h('select', {
                            className: 'sre-select',
                            style: { width: '106px' },
                            value: newAssetForm.kind,
                            onChange: e => setNewAssetForm({ ...newAssetForm, kind: e.target.value }),
                          },
                          h('option', { value: 'domain' }, '域名/接口'),
                          h('option', { value: 'service' }, '服务/组件'),
                          h('option', { value: 'host' }, '主机/节点'),
                          h('option', { value: 'path' }, '部署路径'),
                          h('option', { value: 'log_path' }, '日志路径'),
                          h('option', { value: 'config' }, '配置文件'),
                          h('option', { value: 'contact' }, '联系人')),
                          h('input', {
                            className: 'sre-input',
                            style: { flex: '1 1 110px' },
                            placeholder: '名称',
                            value: newAssetForm.name,
                            onChange: e => setNewAssetForm({ ...newAssetForm, name: e.target.value }),
                          }),
                          h('input', {
                            className: 'sre-input',
                            style: { flex: '2 1 160px' },
                            placeholder: '地址 / 路径 / 说明',
                            value: newAssetForm.value,
                            onChange: e => setNewAssetForm({ ...newAssetForm, value: e.target.value }),
                          }),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-primary',
                            disabled: busy || !newAssetForm.name.trim() || !newAssetForm.value.trim(),
                            onClick: () => handleAction('新增项目资产', async () => {
                              await callRpc('project-asset-upsert', {
                                projectId: curProj.id,
                                kind: newAssetForm.kind,
                                name: newAssetForm.name.trim(),
                                value: newAssetForm.value.trim(),
                              })
                              setNewAssetForm({ ...newAssetForm, name: '', value: '' })
                              return '已记录至项目拓扑资产库'
                            }),
                          }, '+ 添加'),
                        ),
                        h('div', { style: { maxHeight: '240px', overflowY: 'auto', display: 'grid', gap: '6px' } },
                          (curProj.assets || []).map(a => h('div', {
                            key: a.id,
                            className: 'sre-mini-card',
                            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' },
                          },
                          h('div', { style: { minWidth: 0 } },
                            h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                              h('span', { className: 'sre-badge', 'data-tone': 'info' }, a.kind),
                              h('strong', { style: { fontSize: '12px' } }, a.name),
                              h('span', { className: 'sre-muted', style: { fontSize: '10.5px' } }, `(${a.source})`),
                            ),
                            h('div', { className: 'sre-muted', style: { fontSize: '11.5px', wordBreak: 'break-all' } }, a.value),
                          ),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            style: { padding: '1px 6px', fontSize: '10.5px' },
                            onClick: () => handleAction('删除资产', async () => {
                              await callRpc('project-asset-delete', { assetId: a.id })
                              return '已删除'
                            }),
                          }, '×')))),
                      ),

                      // Redlines & SOPs Card
                      h('div', { style: { display: 'grid', gap: '14px' } },
                        h('div', { className: 'sre-panel', style: { display: 'grid', gap: '8px' } },
                          h('h3', { className: 'sre-panel-title' }, `🚫 项目运维红线与操作禁忌 (${(curProj.redlines || []).length})`),
                          h('div', { style: { display: 'flex', gap: '6px' } },
                            h('input', {
                              className: 'sre-input',
                              placeholder: '新增项目红线（如：严禁清理 /data/archive 目录）…',
                              value: newRedlineText,
                              onChange: e => setNewRedlineText(e.target.value),
                            }),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-primary',
                              disabled: busy || !newRedlineText.trim(),
                              onClick: () => handleAction('添加运维红线', async () => {
                                await callRpc('project-redline-upsert', { projectId: curProj.id, ruleText: newRedlineText.trim() })
                                setNewRedlineText('')
                                return '已牢记该项目运维红线'
                              }),
                            }, '+ 添加'),
                          ),
                          (curProj.redlines || []).map(r => h('div', {
                            key: r.id,
                            className: 'sre-redline-box',
                            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' },
                          },
                          h('span', { style: { fontSize: '12px' } }, `🚫 ${r.ruleText}`),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            style: { padding: '1px 6px', fontSize: '10.5px' },
                            onClick: () => handleAction('移除红线', async () => {
                              await callRpc('project-redline-delete', { redlineId: r.id })
                              return '已移除'
                            }),
                          }, '×'))),
                        ),

                        h('div', { className: 'sre-panel', style: { display: 'grid', gap: '8px' } },
                          h('h3', { className: 'sre-panel-title' }, `⚡ 项目标准排障与恢复 SOP (${(curProj.sops || []).length})`),
                          h('div', { className: 'sre-form-grid' },
                            h('input', {
                              className: 'sre-input',
                              placeholder: 'SOP 标题（如：网关 502 应急排查）',
                              value: newSopForm.title,
                              onChange: e => setNewSopForm({ ...newSopForm, title: e.target.value }),
                            }),
                            h('input', {
                              className: 'sre-input',
                              placeholder: '触发关键词（如：502,网关,超时）',
                              value: newSopForm.triggerPattern,
                              onChange: e => setNewSopForm({ ...newSopForm, triggerPattern: e.target.value }),
                            }),
                            h('input', {
                              className: 'sre-input',
                              placeholder: '只读排查命令（分号分隔）',
                              value: newSopForm.diagnosticCmd,
                              onChange: e => setNewSopForm({ ...newSopForm, diagnosticCmd: e.target.value }),
                            }),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-primary',
                              disabled: busy || !newSopForm.title.trim(),
                              onClick: () => handleAction('保存项目 SOP', async () => {
                                await callRpc('project-sop-upsert', {
                                  projectId: curProj.id,
                                  title: newSopForm.title.trim(),
                                  triggerPattern: newSopForm.triggerPattern.trim() || newSopForm.title.trim(),
                                  diagnosticCommands: newSopForm.diagnosticCmd.split(';').map(s => s.trim()).filter(Boolean),
                                })
                                setNewSopForm({ title: '', triggerPattern: '', diagnosticCmd: '', remediationCmd: '', notes: '' })
                                return '已保存至项目 SOP 库'
                              }),
                            }, '+ 新增 SOP'),
                          ),
                          (curProj.sops || []).map(s => h('div', { key: s.id, className: 'sre-mini-card' },
                            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                              h('strong', { style: { fontSize: '12px' } }, `⚡ ${s.title}`),
                              h('button', {
                                type: 'button',
                                className: 'sre-btn',
                                style: { padding: '1px 6px', fontSize: '10.5px' },
                                onClick: () => handleAction('删除 SOP', async () => {
                                  await callRpc('project-sop-delete', { sopId: s.id })
                                  return '已删除'
                                }),
                              }, '×'),
                            ),
                            h('div', { className: 'sre-muted', style: { fontSize: '11px' } },
                              `触发词：${s.triggerPattern} · 排查命令：${(s.diagnosticCommands || []).join(' ; ') || '—'}`))),
                        ),
                      ),
                    ),

                    // Living Project Dossier (`OPS.md`)
                    h('div', { className: 'sre-panel', style: { display: 'grid', gap: '8px' } },
                      h('h3', { className: 'sre-panel-title' }, '📖 项目全景运维档案 (OPS.md · 同步写入项目独立工作区)'),
                      curProj.dossierMd
                        ? h(RichMarkdown, { text: curProj.dossierMd })
                        : h('div', { className: 'sre-muted' }, '暂无详细架构文本，点击上方「📥 导入文档 / 扫描本地目录」或「🔍 上机只读自动摸底」即可自动生成。'),
                    ),
                  ),
            ),

            // Docs Import Modal
            showImportModal && curProj ? h('div', { className: 'sre-modal-backdrop', onClick: () => setShowImportModal(false) },
              h('div', { className: 'sre-modal-card', onClick: e => e.stopPropagation() },
                h('div', { className: 'sre-tk-header' },
                  h('strong', { style: { fontSize: '13.5px' } }, `📥 向项目「${curProj.name}」导入文档或扫描目录`),
                  h('button', { type: 'button', className: 'sre-btn', onClick: () => setShowImportModal(false) }, '关闭'),
                ),
                h('div', { style: { padding: '14px 16px', display: 'grid', gap: '10px' } },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                    h('span', { className: 'sre-muted' }, `「${engineerName}」会自动从中拆解架构摘要、资产拓扑、SOP 与运维红线：`),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      onClick: () => setImportForm({ ...importForm, rawText: SAMPLE_DOC_TEMPLATE }),
                    }, '填入示例文档'),
                  ),
                  h('textarea', {
                    className: 'sre-textarea',
                    style: { minHeight: '180px' },
                    placeholder: '粘贴 Markdown / README / 架构文档 / 主机与路径列表 / 排障 SOP…',
                    value: importForm.rawText,
                    onChange: e => setImportForm({ ...importForm, rawText: e.target.value }),
                  }),
                  h('input', {
                    className: 'sre-input',
                    placeholder: '可选：或填写当前工作区下的文档目录路径（如 /root/aiwork/my-app/docs）',
                    value: importForm.localDirPath,
                    onChange: e => setImportForm({ ...importForm, localDirPath: e.target.value }),
                  }),
                  h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } },
                    h('button', { type: 'button', className: 'sre-btn', onClick: () => setShowImportModal(false) }, '取消'),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-success',
                      disabled: busy || (!importForm.rawText.trim() && !importForm.localDirPath.trim()),
                      onClick: () => handleAction('消化导入项目文档', async () => {
                        const r = await callRpc('project-import-docs', {
                          projectId: curProj.id,
                          rawText: importForm.rawText,
                          localDirPath: importForm.localDirPath,
                        })
                        setShowImportModal(false)
                        setImportForm({ rawText: '', localDirPath: '' })
                        return `已归纳 ${r.assetsCount} 项资产、${r.sopsCount} 套 SOP、${r.redlinesCount} 条红线（熟悉度 ${r.mastery?.score || 0}%）`
                      }),
                    }, '🧠 立即消化归纳'),
                  ),
                ),
              )) : null,
          )
        }

        // ── VIEW 3: Continuous Patrols & Security Audit ──
        const renderPatrolsTab = () => {
          const patrols = data?.projectPatrols || []
          const chain = data?.auditChainStatus || { valid: true, totalEvents: 0, headHash: '' }
          const auditEvents = data?.lifecycleEvents || []

          return h('div', { className: 'sre-scroll-page' },
            h('div', { className: 'sre-page-inner' },
              // Continuous Patrol Watchdogs
              h('div', { className: 'sre-panel', style: { display: 'grid', gap: '10px' } },
                h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                  h('h3', { className: 'sre-panel-title' },
                    `🛡️ 项目 7×24 持续运维巡检守护 (${patrols.length} 项 · 异常自动防抖生成项目工单)`),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-success',
                    disabled: busy,
                    onClick: () => handleAction('执行全量项目持续巡检', async () => {
                      const r = await callRpc('run-patrol', {})
                      return r.healthy
                        ? `巡检通过：共核验 ${r.checkedPatrols || 0} 项守护规则，全部健康`
                        : `巡检发现 ${r.breaches?.length || 0} 项异常，已自动关联生成运维工单！`
                    }),
                  }, '▶ 立即执行全部巡检'),
                ),

                // Quick Create Patrol Row
                h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                  h('select', {
                    className: 'sre-select',
                    style: { width: '150px' },
                    value: newPatrolForm.projectId || projects[0]?.id || '',
                    onChange: e => setNewPatrolForm({ ...newPatrolForm, projectId: e.target.value }),
                  },
                  h('option', { value: '' }, '选择归属项目'),
                  projects.map(p => h('option', { key: p.id, value: p.id }, p.name))),
                  h('select', {
                    className: 'sre-select',
                    style: { width: '136px' },
                    value: newPatrolForm.kind,
                    onChange: e => setNewPatrolForm({ ...newPatrolForm, kind: e.target.value }),
                  },
                  h('option', { value: 'http_url' }, '🌐 HTTP 域名探活'),
                  h('option', { value: 'sandbox_command' }, '🖥 沙箱 L0 命令')),
                  h('input', {
                    className: 'sre-input',
                    style: { flex: '1 1 160px' },
                    placeholder: '守护规则名称（如：官网首页 HTTPS 探活）',
                    value: newPatrolForm.name,
                    onChange: e => setNewPatrolForm({ ...newPatrolForm, name: e.target.value }),
                  }),
                  h('input', {
                    className: 'sre-input',
                    style: { flex: '2 1 200px' },
                    placeholder: newPatrolForm.kind === 'http_url' ? '目标 URL (如 https://tier0.dev)' : '只读 L0 命令 (如 df -h)',
                    value: newPatrolForm.target,
                    onChange: e => setNewPatrolForm({ ...newPatrolForm, target: e.target.value }),
                  }),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy || !newPatrolForm.name.trim() || !newPatrolForm.target.trim(),
                    onClick: () => handleAction('新增持续巡检规则', async () => {
                      await callRpc('project-patrol-upsert', {
                        projectId: newPatrolForm.projectId || projects[0]?.id || '',
                        name: newPatrolForm.name.trim(),
                        kind: newPatrolForm.kind,
                        config: newPatrolForm.kind === 'http_url'
                          ? { url: newPatrolForm.target.trim(), warnLatencyMs: 3500, critLatencyMs: 7500 }
                          : { command: newPatrolForm.target.trim() },
                        enabled: true,
                      })
                      setNewPatrolForm({ ...newPatrolForm, name: '', target: '' })
                      return '已开启新持续巡检守护项'
                    }),
                  }, '+ 新增守护'),
                ),

                patrols.length === 0
                  ? h('div', { className: 'sre-muted' }, '暂无持续巡检规则。在项目引导中执行上机摸底、导入域名，或在任意工单顶栏点击「🛡️ 转巡检」即可自动建立守护飞轮。')
                  : h('div', { style: { display: 'grid', gap: '7px' } },
                      patrols.map((pt) => {
                        const proj = pt.projectId ? projectsById[pt.projectId] : null
                        const stTone = pt.lastStatus === 'critical' ? 'err' : (pt.lastStatus === 'warning' ? 'warn' : (pt.lastStatus === 'healthy' ? 'ok' : undefined))
                        return h('div', {
                          key: pt.id,
                          className: 'sre-mini-card',
                          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
                        },
                        h('div', { style: { display: 'grid', gap: '2px' } },
                          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                            h('strong', { style: { fontSize: '12.5px' } }, pt.name),
                            proj ? h('span', { className: 'sre-badge', 'data-tone': 'info' }, proj.name) : null,
                            h('span', { className: 'sre-badge' }, pt.kind),
                            h('span', { className: 'sre-badge', 'data-tone': stTone },
                              `${pt.lastStatus || '待执行'}${pt.lastValue ? ` · ${pt.lastValue}` : ''}`),
                          ),
                          h('div', { className: 'sre-muted', style: { fontSize: '11.5px' } },
                            pt.lastDetail || (pt.config?.url ? `探测地址: ${pt.config.url}` : `检查指标/命令: ${pt.config?.metricKey || pt.config?.command || ''}`)),
                        ),
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                          pt.activeTicketId ? h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-warn',
                            onClick: () => {
                              setSelectedTicketId(pt.activeTicketId)
                              setActiveTab('workbench')
                            },
                          }, `查看关联工单 ${pt.activeTicketId}`) : null,
                          h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            onClick: () => handleAction(pt.enabled ? '暂停巡检项' : '启用巡检项', async () => {
                              await callRpc('project-patrol-upsert', { ...pt, enabled: !pt.enabled })
                              return pt.enabled ? '已暂停' : '已启用'
                            }),
                          }, pt.enabled ? '🟢 运行中' : '⚪ 已暂停'),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            onClick: () => handleAction('删除巡检项', async () => {
                              await callRpc('project-patrol-delete', { patrolId: pt.id })
                              return '已删除'
                            }),
                          }, '×'),
                        ))
                      })),
              ),

              // Immutable SHA-256 Audit Ledger & Guardrail Approvals
              h('div', { className: 'sre-two-col' },
                h('div', { className: 'sre-panel', style: 'display:grid;gap:8px' ? { display: 'grid', gap: '8px' } : null },
                  h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                    h('h3', { className: 'sre-panel-title' }, '🔐 SHA-256 防篡改审计哈希链'),
                    h('span', { className: 'sre-badge', 'data-tone': chain.valid ? 'ok' : 'err' },
                      chain.valid ? `✅ 完整性校验通过 (${chain.totalEvents} 条)` : '⚠️ 哈希链异常'),
                  ),
                  h('div', { className: 'sre-muted sre-mono' }, `链头摘要: ${(chain.headHash || '').slice(0, 32)}…`),
                  h('div', { style: { maxHeight: '280px', overflowY: 'auto', display: 'grid', gap: '5px' } },
                    auditEvents.slice(0, 25).map(ev => h('div', { key: ev.seq, className: 'sre-mini-card', style: { padding: '6px 9px' } },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' } },
                        h('strong', { className: 'sre-mono' }, `#${ev.seq} ${ev.action}`),
                        h('span', { className: 'sre-muted sre-mono' }, String(ev.createdAt || '').slice(11, 19)),
                      ),
                      h('div', { className: 'sre-muted', style: { fontSize: '11px' } },
                        `主体: ${ev.actorName || ev.actorId} · 对象: ${ev.targetRef || '-'} ${ev.ticketId ? `· 工单 ${ev.ticketId}` : ''}`)))),
                ),

                h('div', { className: 'sre-panel', style: { display: 'grid', gap: '8px' } },
                  h('h3', { className: 'sre-panel-title' }, `🛡️ 受控命令签名授权账本 (${(data?.approvals || []).length})`),
                  (data?.approvals || []).length === 0
                    ? h('div', { className: 'sre-muted' }, '暂无高危或受控变更命令执行记录（L0 只读探查无需审批直通）。')
                    : h('div', { style: { maxHeight: '300px', overflowY: 'auto', display: 'grid', gap: '6px' } },
                        (data?.approvals || []).slice(0, 20).map(apr => h('div', { key: apr.id, className: 'sre-mini-card' },
                          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                            h('strong', { className: 'sre-mono', style: { fontSize: '11.5px' } }, `${apr.id} · ${humanizeRisk(apr.riskTier)}`),
                            h('span', { className: 'sre-badge', 'data-tone': apr.status === 'approved' ? 'ok' : (apr.status === 'rejected' ? 'err' : 'warn') }, apr.status),
                          ),
                          h('div', { className: 'sre-mono', style: { fontSize: '11px', wordBreak: 'break-all' } }, apr.command),
                          h('div', { className: 'sre-muted', style: { fontSize: '11px' } },
                            `原因: ${apr.reason} ${apr.reviewer ? `· 审批人: ${apr.reviewer}` : ''}`)))),
                ),
              ),
            ),
          )
        }

        // ── VIEW 4: Virtual Engineer Persona, Growth Biography & Intake Settings ──
        const renderSettingsTab = () => {
          const pDraft = personaDraft || engineer.profile || {}
          const sDraft = draftSettings || data?.settings || {}

          return h('div', { className: 'sre-scroll-page' },
            h('div', { className: 'sre-page-inner' },
              // Card 1: Virtual Ops Engineer Persona & Growth Biography
              h('div', { className: 'sre-panel', style: { display: 'grid', gap: '12px' } },
                h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
                    h('span', { style: { fontSize: '24px' } }, pDraft.avatarEmoji || '🧑‍💻'),
                    h('div', null,
                      h('h3', { className: 'sre-panel-title', style: { fontSize: '14.5px' } },
                        `驻场虚拟运维工程师「${engineerName}」角色设定与成长履历`),
                      h('div', { className: 'sre-muted' },
                        `${engineer.badge} · ${engineer.title} · 累计经验 ${engineer.exp} EXP（距离下一等级 ${engineer.nextLevelTitle} 还需 ${Math.max(0, (engineer.nextLevelExp || 0) - (engineer.exp || 0))} EXP）`),
                    ),
                  ),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn sre-btn-primary',
                    disabled: busy,
                    onClick: () => handleAction('保存虚拟运维工程师设定', async () => {
                      await callRpc('engineer-profile-save', { patch: pDraft })
                      return '已更新虚拟运维工程师角色设定'
                    }),
                  }, '💾 保存角色设定'),
                ),

                h('div', { className: 'sre-progress-track' },
                  h('span', { className: 'sre-progress-fill', style: { width: `${Math.max(5, engineer.progressPct || 0)}%` } })),

                // Lifetime Growth Metrics
                h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px' } },
                  [
                    { label: '接管运维项目', val: `${engineer.stats?.projectsManaged || 0} 个` },
                    { label: '办结运维工单', val: `${engineer.stats?.ticketsResolved || 0} 单` },
                    { label: '掌握拓扑资产', val: `${engineer.stats?.assetsMastered || 0} 项` },
                    { label: '沉淀标准 SOP', val: `${engineer.stats?.sopsMastered || 0} 套` },
                    { label: '牢记操作红线', val: `${engineer.stats?.redlinesMastered || 0} 条` },
                    { label: '7×24 巡检守护', val: `${engineer.stats?.activePatrols || 0} 项` },
                  ].map(m => h('div', { key: m.label, className: 'sre-mini-card', style: { textAlign: 'center' } },
                    h('div', { style: { fontSize: '15px', fontWeight: 700 } }, m.val),
                    h('div', { className: 'sre-muted', style: { fontSize: '11px' } }, m.label)))),

                h('div', { className: 'sre-form-grid' },
                  h('div', { className: 'sre-field' },
                    h('label', null, '角色姓名'),
                    h('input', {
                      className: 'sre-input',
                      value: pDraft.name || '',
                      onChange: e => setPersonaDraft({ ...pDraft, name: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '职位头衔'),
                    h('input', {
                      className: 'sre-input',
                      value: pDraft.roleTitle || '',
                      onChange: e => setPersonaDraft({ ...pDraft, roleTitle: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '行事风格准则'),
                    h('input', {
                      className: 'sre-input',
                      value: pDraft.workingStyle || '',
                      onChange: e => setPersonaDraft({ ...pDraft, workingStyle: e.target.value }),
                    }),
                  ),
                ),

                h('div', { style: { display: 'flex', gap: '18px', flexWrap: 'wrap', fontSize: '12px' } },
                  h('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' } },
                    h('input', {
                      type: 'checkbox',
                      checked: pDraft.autoAskBlindSpots !== false,
                      onChange: e => setPersonaDraft({ ...pDraft, autoAskBlindSpots: e.target.checked }),
                    }),
                    '排障遇到项目档案未记载的盲区时，主动礼貌向人类追问并归纳',
                  ),
                  h('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' } },
                    h('input', {
                      type: 'checkbox',
                      checked: Boolean(pDraft.sendAcceptAckDefault),
                      onChange: e => setPersonaDraft({ ...pDraft, sendAcceptAckDefault: e.target.checked }),
                    }),
                    '核实接单时默认向飞书提单人发送《工单已受理》卡片',
                  ),
                ),

                (engineer.recentGrowthEvents || []).length > 0 ? h('div', { style: { display: 'grid', gap: '5px' } },
                  h('strong', { style: { fontSize: '12px' } }, '📈 近期成长与学习里程碑'),
                  engineer.recentGrowthEvents.slice(0, 6).map(ev => h('div', {
                    key: ev.id,
                    className: 'sre-mini-card',
                    style: { padding: '6px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' },
                  },
                  h('div', null,
                    h('strong', { style: { fontSize: '12px' } }, ev.title),
                    ev.detail ? h('span', { className: 'sre-muted', style: { marginInlineStart: '8px' } }, ev.detail) : null,
                  ),
                  h('span', { className: 'sre-badge', 'data-tone': 'ok' }, `+${ev.expDelta} EXP`))),
                ) : null,
              ),

              // Card 2: Feishu Intake & Execution Sandbox Settings
              h('div', { className: 'sre-two-col' },
                h('div', { className: 'sre-panel', style: { display: 'grid', gap: '10px' } },
                  h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                    h('h3', { className: 'sre-panel-title' }, '📱 飞书需求渠道接入'),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-primary',
                      onClick: () => setShowFeishuModal(true),
                    }, feishuBinding.bound ? '打开扫码与侦听会话勾选' : '📱 一键扫码绑定飞书'),
                  ),
                  h('div', { className: 'sre-muted' },
                    feishuBinding.bound
                      ? `已绑定机器人：${feishuBinding.botName || feishuBinding.appId} (${feishuBinding.appId}) · 已勾选侦听 ${monitoredTargetsCount} 个私聊/群聊`
                      : '推荐使用免公网 WebSocket 扫码一键创建绑定飞书运维机器人，并勾选需要自动建单的私聊同事与群聊。'),
                  h('div', { className: 'sre-form-grid' },
                    h('div', { className: 'sre-field' },
                      h('label', null, '飞书 App ID（手动配置可选）'),
                      h('input', {
                        className: 'sre-input',
                        value: sDraft.feishu?.appId || '',
                        onChange: e => setDraftSettings({ ...sDraft, feishu: { ...(sDraft.feishu || {}), appId: e.target.value } }),
                      }),
                    ),
                    h('div', { className: 'sre-field' },
                      h('label', null, '飞书 App Secret'),
                      h('input', {
                        type: 'password',
                        className: 'sre-input',
                        value: sDraft.feishu?.appSecret || '',
                        onChange: e => setDraftSettings({ ...sDraft, feishu: { ...(sDraft.feishu || {}), appSecret: e.target.value } }),
                      }),
                    ),
                  ),
                ),

                h('div', { className: 'sre-panel', style: { display: 'grid', gap: '10px' } },
                  h('div', { className: 'sre-panel-head', style: { marginBottom: 0 } },
                    h('h3', { className: 'sre-panel-title' }, '🖥 隔离执行沙箱节点与告警接入'),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-primary',
                      disabled: busy,
                      onClick: () => handleAction('保存接入与节点配置', async () => {
                        await callRpc('save-settings', { patch: sDraft })
                        return '配置已保存并生效'
                      }),
                    }, '💾 保存接入配置'),
                  ),
                  (sDraft.sandboxes || []).map((sb, idx) => h('div', { key: sb.id || idx, className: 'sre-mini-card' },
                    h('div', { className: 'sre-form-grid' },
                      h('div', { className: 'sre-field' },
                        h('label', null, '节点名称'),
                        h('input', {
                          className: 'sre-input',
                          value: sb.name || '',
                          onChange: (e) => {
                            const next = [...(sDraft.sandboxes || [])]
                            next[idx] = { ...sb, name: e.target.value }
                            setDraftSettings({ ...sDraft, sandboxes: next })
                          },
                        }),
                      ),
                      h('div', { className: 'sre-field' },
                        h('label', null, '沙箱 Agent 地址'),
                        h('input', {
                          className: 'sre-input',
                          value: sb.endpointUrl || '',
                          onChange: (e) => {
                            const next = [...(sDraft.sandboxes || [])]
                            next[idx] = { ...sb, endpointUrl: e.target.value }
                            setDraftSettings({ ...sDraft, sandboxes: next })
                          },
                        }),
                      ),
                      h('div', { className: 'sre-field' },
                        h('label', null, 'HMAC 共享密钥'),
                        h('input', {
                          type: 'password',
                          className: 'sre-input',
                          value: sb.sharedSecret || '',
                          onChange: (e) => {
                            const next = [...(sDraft.sandboxes || [])]
                            next[idx] = { ...sb, sharedSecret: e.target.value }
                            setDraftSettings({ ...sDraft, sandboxes: next })
                          },
                        }),
                      ),
                    ))),
                  h('div', { className: 'sre-form-grid' },
                    h('div', { className: 'sre-field' },
                      h('label', null, '持续巡检周期（秒）'),
                      h('input', {
                        type: 'number',
                        className: 'sre-input',
                        value: sDraft.patrolIntervalSec || 180,
                        onChange: e => setDraftSettings({ ...sDraft, patrolIntervalSec: Number(e.target.value) || 180 }),
                      }),
                    ),
                    h('div', { className: 'sre-field' },
                      h('label', null, 'Alertmanager 告警鉴权 Token'),
                      h('input', {
                        type: 'password',
                        className: 'sre-input',
                        value: sDraft.alertWebhookSecret || '',
                        onChange: e => setDraftSettings({ ...sDraft, alertWebhookSecret: e.target.value }),
                      }),
                    ),
                  ),
                ),
              ),
            ),
          )
        }

        return h('div', { className: 'sre-root' },
          h('style', null, STYLES),

          // Unified 46px Global Top Command Bar
          h('header', { className: 'sre-topbar' },
            h('div', { className: 'sre-topbar-left' },
              h('button', {
                type: 'button',
                className: 'sre-btn',
                onClick: () => ctx.layout.selectPanel(null),
              }, `← ${t('backToChat')}`),

              h('button', {
                type: 'button',
                className: 'sre-persona-pill',
                title: '点击查看驻场虚拟运维工程师成长履历与角色设定',
                onClick: () => {
                  setShowOnboardingStudio(false)
                  setActiveTab('settings')
                },
              },
              h('span', null, engineer.profile?.avatarEmoji || '🧑‍💻'),
              h('span', null, `${engineerName} · ${engineer.badge}`),
              h('span', { className: 'sre-muted', style: { fontSize: '11px', fontWeight: 500 } }, engineer.title)),

              projects.length > 0 ? h('select', {
                className: 'sre-select sre-select-compact',
                'aria-label': '切换目标运维项目',
                value: selectedProjectFilter,
                onChange: (e) => {
                  setSelectedProjectFilter(e.target.value)
                  if (e.target.value !== 'ALL') setActiveBrainProjectId(e.target.value)
                  setSelectedTicketId(null)
                },
              },
              h('option', { value: 'ALL' }, `📦 全部项目 (${projects.length})`),
              projects.map(p => h('option', { key: p.id, value: p.id },
                `📦 ${p.name} (熟悉度 ${p.mastery?.score || 0}%)`))) : null,

              h('button', {
                type: 'button',
                className: 'sre-btn sre-btn-primary',
                onClick: startNewProjectOnboarding,
              }, '+ 引导接入项目'),

              !isGuidedMode ? h('nav', { className: 'sre-seg-tabs', role: 'tablist' },
                [
                  { id: 'workbench', label: t('tabWorkbench') },
                  { id: 'projects', label: t('tabProjects') },
                  { id: 'patrols', label: t('tabPatrols') },
                  { id: 'settings', label: t('tabSettings') },
                ].map(tab => h('button', {
                  key: tab.id,
                  type: 'button',
                  role: 'tab',
                  className: 'sre-seg-tab',
                  'aria-selected': String(activeTab === tab.id),
                  onClick: () => setActiveTab(tab.id),
                }, tab.label)),
              ) : null,
            ),

            h('div', { className: 'sre-topbar-right' },
              h('button', {
                type: 'button',
                className: feishuBinding.bound ? 'sre-btn' : 'sre-btn sre-btn-primary',
                onClick: () => setShowFeishuModal(true),
              }, feishuBinding.bound
                ? `🟢 ${feishuBinding.botName || '飞书已连'} (${monitoredTargetsCount})`
                : '📱 扫码绑定飞书'),

              h('select', {
                className: 'sre-select sre-select-compact',
                'aria-label': '选择虚拟运维工程师模型',
                value: currentModelValue,
                onChange: e => onQuickModelChange(e.target.value),
              }, modelOptions.map(opt => h('option', { key: opt.value, value: opt.value }, `✦ ${opt.label}`))),

              h('button', {
                type: 'button',
                className: 'sre-btn',
                disabled: busy,
                onClick: () => handleAction('执行持续巡检', async () => {
                  const r = await callRpc('run-patrol', {
                    projectId: selectedProjectFilter !== 'ALL' ? selectedProjectFilter : '',
                  })
                  return r.healthy
                    ? '巡检通过：全部守护项健康'
                    : `巡检发现 ${r.breaches?.length || 0} 项越界，已自动同步工单`
                }),
              }, t('runPatrol')),

              h('button', {
                type: 'button',
                className: 'sre-btn',
                disabled: busy || loading,
                onClick: () => void loadOverview(true),
              }, t('refresh')),
            ),
          ),

          notice ? h('div', { className: 'sre-toast' },
            h('span', null, notice),
            h('button', { type: 'button', className: 'sre-btn', style: { padding: '1px 6px', fontSize: '10.5px' }, onClick: () => setNotice('') }, '×'),
          ) : null,

          renderFeishuScopeModal(),
          renderNewTicketModal(),

          postmortemPreview ? h('div', { className: 'sre-modal-backdrop', onClick: () => setPostmortemPreview(null) },
            h('div', { className: 'sre-modal-card', onClick: e => e.stopPropagation() },
              h('div', { className: 'sre-tk-header' },
                h('strong', { style: { fontSize: '13px' } }, `📑 事后复盘报告 (${postmortemPreview.bundle?.ticketId || ''})`),
                h('button', { type: 'button', className: 'sre-btn', onClick: () => setPostmortemPreview(null) }, '关闭'),
              ),
              h('div', { style: { padding: '16px 20px', overflowY: 'auto' } },
                h(RichMarkdown, { text: postmortemPreview.markdown || '' })),
            )) : null,

          loading && !data
            ? h('div', { className: 'sre-muted', style: { margin: 'auto' } }, `正在唤醒驻场虚拟运维工程师「${engineerName}」并加载项目全景大脑…`)
            : (isGuidedMode
                ? renderGuidedOnboardingStudio()
                : (activeTab === 'workbench'
                    ? renderWorkbenchTab()
                    : (activeTab === 'projects'
                        ? renderProjectsTab()
                        : (activeTab === 'patrols' ? renderPatrolsTab() : renderSettingsTab())))),
        )
      }
    }

    return {
      inject: ['slots', 'locale', 'layout', 'connection'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(LOCALE_NS, DICTIONARIES), 'feishu-ops-cockpit: locales')
        const t = ctx.locale.bind(LOCALE_NS)
        const MainOpsWorkbenchPage = createClientComponent(ctx)

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: LOCALE_NS,
        }, MainOpsWorkbenchPage))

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
