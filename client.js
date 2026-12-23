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
        navLabel: '运维监控大屏',
        backToChat: '返回',
        refresh: '刷新',
        runPatrol: '巡检',
        simAlert: '演练',
        tabScreen: '态势与工单',
        tabGuardrails: '护栏审计',
        tabSettings: '配置记忆',
      },
      en: {
        navLabel: 'SRE Cockpit',
        backToChat: 'Back',
        refresh: 'Refresh',
        runPatrol: 'Patrol',
        simAlert: 'Drill',
        tabScreen: 'Cockpit & Tickets',
        tabGuardrails: 'Guardrails',
        tabSettings: 'Settings',
      },
    }

    const STYLES = `
      .sre-root {
        box-sizing: border-box;
        height: 100%;
        max-height: 100vh;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font-size: var(--dsh-content-font-size, 13px);
        line-height: 1.5;
        position: relative;
      }
      .sre-root * { box-sizing: border-box; }
      .sre-root :is(button, input, select, textarea):focus-visible {
        outline: 2px solid var(--dsw-alias-link);
        outline-offset: 1px;
      }

      /* Unified Single-Row Top Command Bar (46px) */
      .sre-topbar {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        min-height: 46px;
        padding: 6px 16px;
        padding-inline-start: calc(16px + var(--dsh-frame-leading-clearance, 0px));
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
        background: color-mix(in srgb, var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)) 92%, transparent);
        backdrop-filter: blur(12px);
        z-index: 15;
      }
      .sre-brand {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .sre-brand::-webkit-scrollbar { display: none; }
      .sre-brand h1 {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        letter-spacing: -0.01em;
        white-space: nowrap;
      }
      .sre-controls {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      /* Compact Segmented Nav Tabs */
      .sre-seg-tabs {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 2px;
        border-radius: 8px;
        background: var(--dsw-alias-bg-base);
        border: 0.5px solid var(--dsw-alias-border-l1);
      }
      .sre-seg-tab {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 9px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
      }
      .sre-seg-tab[aria-selected="true"] {
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        font-weight: 600;
      }

      /* Status Beacon */
      .sre-beacon {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 2px 9px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        border: 0.5px solid var(--dsw-alias-border-l1);
      }
      .sre-beacon[data-status="nominal"] {
        color: var(--dsw-alias-state-success-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, var(--dsw-alias-bg-base));
        border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 34%, transparent);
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
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: currentColor;
      }

      /* Buttons & Inputs */
      .sre-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        padding: 4px 9px;
        border-radius: 7px;
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 11.5px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 120ms ease, border-color 120ms ease;
      }
      .sre-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); }
      .sre-btn:disabled { opacity: 0.48; cursor: default; }
      .sre-btn-primary {
        border-color: color-mix(in srgb, var(--dsw-alias-link) 45%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-link) 13%, var(--dsw-alias-bg-base));
        color: var(--dsw-alias-link);
      }
      .sre-btn-primary:hover:not(:disabled) {
        background: color-mix(in srgb, var(--dsw-alias-link) 20%, var(--dsw-alias-bg-base));
      }
      .sre-btn-success {
        border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 48%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, var(--dsw-alias-bg-base));
        color: var(--dsw-alias-state-success-primary);
        font-weight: 600;
      }
      .sre-btn-success:hover:not(:disabled) {
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 22%, var(--dsw-alias-bg-base));
      }
      .sre-btn-danger {
        border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent);
        color: var(--dsw-alias-state-error-primary);
      }
      .sre-input, .sre-select, .sre-textarea {
        width: 100%;
        padding: 5px 9px;
        border-radius: 7px;
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 12px;
      }
      .sre-select-compact {
        width: auto;
        max-width: 185px;
        padding: 3px 7px;
        font-size: 11.5px;
      }
      .sre-textarea { min-height: 64px; resize: vertical; }

      /* Badges & Typography */
      .sre-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1.5px 6.5px;
        border-radius: 5px;
        font-size: 10.5px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        white-space: nowrap;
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
      .sre-muted { color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
      .sre-mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
      }

      /* Floating Toast */
      .sre-toast {
        position: absolute;
        top: 52px;
        right: 16px;
        z-index: 45;
        max-width: 440px;
        padding: 7px 12px;
        border-radius: 8px;
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-link) 42%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 94%, var(--dsw-alias-bg-base));
        backdrop-filter: blur(10px);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
        font-size: 12px;
        display: flex;
        align-items: center;
        gap: 10px;
      }

      /* Single-Screen Telemetry Frame */
      .sre-screen-viewport {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        padding: 8px 16px 12px;
        gap: 8px;
        overflow: hidden;
      }

      /* Compact Four Golden Signals Ribbon */
      .sre-golden-grid {
        flex-shrink: 0;
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
      }
      .sre-golden-card {
        position: relative;
        overflow: hidden;
        border-radius: 10px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        padding: 8px 12px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 4px;
      }
      .sre-golden-card::before {
        content: '';
        position: absolute;
        inset-inline: 0;
        top: 0;
        height: 2px;
        background: var(--sre-accent, var(--dsw-alias-state-success-primary));
      }
      .sre-golden-card[data-tone="ok"] { --sre-accent: var(--dsw-alias-state-success-primary); }
      .sre-golden-card[data-tone="warn"] { --sre-accent: var(--dsw-alias-state-warn-primary); }
      .sre-golden-card[data-tone="err"] { --sre-accent: var(--dsw-alias-state-error-primary); }
      .sre-golden-label {
        font-size: 10.5px;
        font-weight: 600;
        letter-spacing: 0.03em;
        color: var(--dsw-alias-label-secondary);
      }
      .sre-golden-val {
        font-size: 20px;
        font-weight: 650;
        line-height: 1.1;
        font-variant-numeric: tabular-nums;
      }
      .sre-golden-unit {
        font-size: 11px;
        font-weight: 400;
        margin-inline-start: 3px;
        color: var(--dsw-alias-label-secondary);
      }
      .sre-sat-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 4px 10px;
      }
      .sre-mini-bar-row {
        display: grid;
        grid-template-columns: 30px 1fr 34px;
        align-items: center;
        gap: 5px;
        font-size: 10.5px;
        font-variant-numeric: tabular-nums;
      }
      .sre-meter {
        height: 4px;
        border-radius: 99px;
        background: var(--dsw-alias-bg-base);
        overflow: hidden;
      }
      .sre-meter > span { display: block; height: 100%; border-radius: inherit; }

      /* 1-Line Horizontal Watchboard Pill Bar */
      .sre-watch-strip {
        flex-shrink: 0;
        position: relative;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 4px 8px;
        border-radius: 8px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
      }
      .sre-watch-track {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .sre-watch-track::-webkit-scrollbar { display: none; }
      .sre-watch-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: 6px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
        font-size: 11px;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .sre-watch-lock {
        border: 0;
        background: none;
        padding: 0 1px;
        cursor: pointer;
        font-size: 10px;
        opacity: 0.65;
      }
      .sre-watch-lock:hover { opacity: 1; }
      .sre-popover {
        position: absolute;
        top: calc(100% + 4px);
        right: 0;
        z-index: 30;
        width: 360px;
        max-width: 90vw;
        padding: 10px 12px;
        border-radius: 10px;
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
        display: grid;
        gap: 6px;
      }

      /* Main Split Workspace: Left Interactive Dialog Workbench + Right Ops Ticket Center */
      .sre-workspace-split {
        flex: 1;
        min-height: 0;
        display: grid;
        grid-template-columns: minmax(0, 1.42fr) minmax(0, 1fr);
        gap: 12px;
        overflow: hidden;
      }

      /* LEFT PANE: Interactive Dialog & Solution Execution Workbench */
      .sre-dialog-pane {
        height: 100%;
        min-height: 0;
        display: flex;
        flex-direction: column;
        border-radius: 12px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
        overflow: hidden;
      }
      .sre-dialog-header {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 12px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
      }
      .sre-thread-pills {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 5px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .sre-thread-pills::-webkit-scrollbar { display: none; }
      .sre-thread-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        max-width: 195px;
        padding: 3px 9px;
        border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 11.5px;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .sre-thread-pill:hover { color: var(--dsw-alias-label-primary); }
      .sre-thread-pill[data-active="true"] {
        border-color: color-mix(in srgb, var(--dsw-alias-link) 48%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-link) 12%, var(--dsw-alias-bg-base));
        color: var(--dsw-alias-label-primary);
        font-weight: 600;
      }
      .sre-thread-pill-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      /* Scrollable DSH Conversation Canvas */
      .sre-dialog-messages {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 16px 20px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .sre-user-turn {
        align-self: flex-end;
        max-width: 82%;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 4px;
      }
      .sre-user-bubble {
        padding: 9px 14px;
        border-radius: 16px 16px 4px 16px;
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        border: 0.5px solid var(--dsw-alias-border-l1);
        color: var(--dsw-alias-label-primary);
        font-size: 13.5px;
        line-height: 1.55;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .sre-assistant-turn {
        align-self: stretch;
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
      }

      /* 1-Line Collapsible Thought & Tool Rows */
      .sre-fold-row {
        display: flex;
        align-items: center;
        gap: 6px;
        width: 100%;
        padding: 2px 0;
        border: 0;
        background: none;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        text-align: left;
        cursor: pointer;
        min-width: 0;
      }
      .sre-fold-row:hover { color: var(--dsw-alias-label-primary); }
      .sre-fold-preview {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        opacity: 0.85;
      }
      .sre-fold-body {
        margin-inline-start: 7px;
        padding: 6px 11px;
        border-inline-start: 2px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.55;
        white-space: pre-wrap;
        word-break: break-word;
      }

      /* Native Rich Markdown Typography */
      .sre-md {
        display: flex;
        flex-direction: column;
        gap: 8px;
        font-size: 13.5px;
        line-height: 1.65;
        color: var(--dsw-alias-label-primary);
        word-break: break-word;
      }
      .sre-md-compact {
        font-size: 12.5px;
        line-height: 1.55;
        gap: 5px;
      }
      .sre-md p { margin: 0; }
      .sre-md-h { font-weight: 650; line-height: 1.35; margin-top: 2px; }
      .sre-md-list { margin: 0; padding-inline-start: 20px; display: grid; gap: 4px; }
      .sre-md-quote {
        margin: 0;
        padding: 6px 11px;
        border-inline-start: 2.5px solid var(--dsw-alias-link);
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 65%, transparent);
        border-radius: 0 6px 6px 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12.5px;
      }
      .sre-md-inline-code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 0.88em;
        padding: 1.5px 6px;
        margin: 0 1px;
        border-radius: 5px;
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        border: 0.5px solid var(--dsw-alias-border-l1);
      }
      .sre-md-pre {
        margin: 0;
        padding: 8px 10px;
        border-radius: 8px;
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        border: 0.5px solid var(--dsw-alias-border-l1);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11.5px;
        line-height: 1.5;
        overflow-x: auto;
        white-space: pre-wrap;
        word-break: break-all;
      }
      .sre-md-table-wrap {
        overflow-x: auto;
        border-radius: 8px;
        border: 0.5px solid var(--dsw-alias-border-l1);
      }
      .sre-md-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        line-height: 1.45;
      }
      .sre-md-table th, .sre-md-table td {
        padding: 6px 10px;
        text-align: left;
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
      }
      .sre-md-table th {
        font-weight: 600;
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        color: var(--dsw-alias-label-secondary);
      }
      .sre-md-table tr:last-child td { border-bottom: 0; }

      /* Ticket Review Gate Box & Solution Confirmation Card inside Dialog */
      .sre-review-box {
        padding: 13px 15px;
        border-radius: 11px;
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 6%, var(--dsw-alias-bg-base));
        display: grid;
        gap: 10px;
      }
      .sre-solution-box {
        padding: 13px 15px;
        border-radius: 11px;
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 5%, var(--dsw-alias-bg-base));
        display: grid;
        gap: 10px;
      }
      .sre-req-confirm-box {
        padding: 12px 14px;
        border-radius: 11px;
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 48%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, var(--dsw-alias-bg-base));
        display: grid;
        gap: 9px;
      }
      .sre-approval-inline {
        padding: 10px 12px;
        border-radius: 10px;
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, var(--dsw-alias-bg-base));
        display: grid;
        gap: 7px;
      }

      /* Pinned Bottom DSH-Style Rounded Composer */
      .sre-composer-wrap {
        flex-shrink: 0;
        padding: 6px 14px 12px;
        background: var(--dsw-alias-bg-base);
      }
      .sre-composer-box {
        border-radius: 15px;
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        padding: 9px 12px 7px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        transition: border-color 140ms ease;
      }
      .sre-composer-box:focus-within {
        border-color: color-mix(in srgb, var(--dsw-alias-link) 65%, var(--dsw-alias-border-l1));
      }
      .sre-composer-input {
        width: 100%;
        min-height: 36px;
        max-height: 92px;
        padding: 0;
        border: 0;
        outline: none !important;
        resize: none;
        background: transparent;
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        line-height: 1.5;
      }
      .sre-composer-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .sre-send-circle {
        width: 27px;
        height: 27px;
        border-radius: 50%;
        border: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: var(--dsw-alias-link);
        color: #fff;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        flex-shrink: 0;
      }
      .sre-send-circle:disabled { opacity: 0.32; cursor: default; }

      /* RIGHT PANE: Ops Ticket Center (运维工单面板) */
      .sre-tickets-pane {
        height: 100%;
        min-height: 0;
        display: flex;
        flex-direction: column;
        border-radius: 12px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        overflow: hidden;
      }
      .sre-ticket-filter-bar {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 6px 11px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
        overflow-x: auto;
        scrollbar-width: none;
      }
      .sre-ticket-filter-bar::-webkit-scrollbar { display: none; }
      .sre-filter-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 9px;
        border-radius: 999px;
        border: 0.5px solid transparent;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 11.5px;
        cursor: pointer;
        white-space: nowrap;
      }
      .sre-filter-chip[data-active="true"] {
        border-color: var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        color: var(--dsw-alias-label-primary);
        font-weight: 600;
      }
      .sre-ticket-list {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 9px;
      }
      .sre-ticket-card {
        border-radius: 10px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        border-inline-start: 3px solid var(--sre-tk-accent, var(--dsw-alias-border-l2));
        background: var(--dsw-alias-bg-base);
        padding: 10px 12px;
        display: grid;
        gap: 7px;
        cursor: pointer;
        transition: border-color 120ms ease, background-color 120ms ease;
      }
      .sre-ticket-card:hover {
        border-color: color-mix(in srgb, var(--dsw-alias-link) 40%, var(--dsw-alias-border-l1));
      }
      .sre-ticket-card[data-selected="true"] {
        border-color: var(--dsw-alias-link);
        background: color-mix(in srgb, var(--dsw-alias-link) 4%, var(--dsw-alias-bg-base));
      }
      .sre-ticket-card[data-stage="pending_review"] { --sre-tk-accent: var(--dsw-alias-state-warn-primary); }
      .sre-ticket-card[data-stage="awaiting_requester"] { --sre-tk-accent: var(--dsw-alias-state-warn-primary); }
      .sre-ticket-card[data-stage="planning"], .sre-ticket-card[data-stage="plan_ready"], .sre-ticket-card[data-stage="executing"] {
        --sre-tk-accent: var(--dsw-alias-link);
      }
      .sre-ticket-card[data-stage="archived"] { --sre-tk-accent: var(--dsw-alias-state-success-primary); opacity: 0.9; }
      .sre-ticket-card[data-stage="dismissed"] { --sre-tk-accent: var(--dsw-alias-border-l2); opacity: 0.72; }

      /* Scrollable Secondary Views */
      .sre-scroll-page {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 14px 18px 28px;
      }
      .sre-page-inner {
        max-width: 1360px;
        margin: 0 auto;
        display: grid;
        gap: 14px;
      }
      .sre-panel {
        border: 0.5px solid var(--dsw-alias-border-l1);
        border-radius: 11px;
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        padding: 13px 15px;
      }
      .sre-panel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin: 0 0 10px;
      }
      .sre-panel-title {
        margin: 0;
        font-size: 13px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 7px;
      }
      .sre-two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
      .sre-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 11px; }
      .sre-field { display: grid; gap: 4px; }
      .sre-field label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-weight: 500; }

      /* Modals (Feishu QR Binding + Chat Checkbox Scope & Postmortem) */
      .sre-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 60;
        background: rgba(0, 0, 0, 0.52);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
      }
      .sre-modal-card {
        width: min(720px, 95vw);
        max-height: 86vh;
        border-radius: 13px;
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        box-shadow: 0 18px 46px rgba(0, 0, 0, 0.38);
      }
      .sre-scope-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 8px 11px;
        border-radius: 8px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        cursor: pointer;
        user-select: none;
      }
      .sre-scope-row[data-checked="true"] {
        border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, var(--dsw-alias-bg-base));
      }

      @media (max-width: 1020px) {
        .sre-golden-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .sre-workspace-split { grid-template-columns: minmax(0, 1fr); }
        .sre-two-col { grid-template-columns: minmax(0, 1fr); }
      }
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

    function Sparkline({ points = [], tone = 'ok', width = 68, height = 22 }) {
      const nums = points.filter(v => typeof v === 'number' && Number.isFinite(v))
      if (nums.length < 2) {
        return h('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': true },
          h('line', {
            x1: 2,
            y1: height - 5,
            x2: width - 2,
            y2: height - 5,
            stroke: 'var(--dsw-alias-border-l2)',
            strokeDasharray: '3 3',
            strokeWidth: 1.2,
          }))
      }
      const min = Math.min(...nums)
      const max = Math.max(...nums)
      const span = max - min || 1
      const pad = 2.5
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
          strokeWidth: 1.7,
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

    function humanizeRisk(tier) {
      if (tier === 'L3_CRITICAL') return '高风险（双人确认）'
      if (tier === 'L2_HIGH_RISK') return '受控变更'
      if (tier === 'L1_CONTROLLED') return '低风险受控'
      return '只读检查'
    }

    function getTicketStatusMeta(status, ticket = null) {
      switch (status) {
        case 'pending_review':
        case 'observed_would_accept':
          return { label: '待核实接单', dot: '🟠', tone: 'warn', stage: 'pending_review', isPendingReview: true, isAwaitingRequester: false, isArchived: false }
        case 'planning':
        case 'running':
        case 'queued':
          return { label: '已接单 · 生成方案中', dot: '🔵', tone: 'info', stage: 'planning', isPendingReview: false, isAwaitingRequester: false, isArchived: false }
        case 'awaiting_requester':
          return { label: '待需求方确认', dot: '🟡', tone: 'warn', stage: 'awaiting_requester', isPendingReview: false, isAwaitingRequester: true, isArchived: false }
        case 'plan_ready': {
          const confirmed = ticket?.pendingConfirmation?.status === 'answered'
          return {
            label: confirmed ? '需求方已确认 · 待执行' : '待确认执行',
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
          return { label: '执行与回执中', dot: '⚡', tone: 'info', stage: 'executing', isPendingReview: false, isAwaitingRequester: false, isArchived: false }
        case 'archived':
        case 'resolved':
          return { label: '已完结归档', dot: '🟢', tone: 'ok', stage: 'archived', isPendingReview: false, isAwaitingRequester: false, isArchived: true }
        case 'dismissed':
          return { label: '已忽略归档', dot: '⚪', tone: undefined, stage: 'dismissed', isPendingReview: false, isAwaitingRequester: false, isArchived: true }
        default:
          return { label: status || '未知状态', dot: '⚪', tone: undefined, stage: 'planning', isPendingReview: false, isAwaitingRequester: false, isArchived: false }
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

      const summaryLeadMatch = text.match(/^([\s\S]{15,600}?\bHmm,\b[\s\S]*?)\n+(Summary of findings:|排查结论[:：]|结论[:：])/i)
      if (summaryLeadMatch) {
        reasonParts.push(summaryLeadMatch[1].trim())
        text = text.slice(summaryLeadMatch[1].length).trim()
        text = text.replace(/^Summary of findings:\s*/i, '**排查结论**\n')
      }

      const tailLeakIdx = text.search(/\n+(?:I should:\s*\n|Let's think:\s*\n|Better:\s*a probe\b)/i)
      if (tailLeakIdx > 15) {
        reasonParts.push(text.slice(tailLeakIdx).trim())
        text = text.slice(0, tailLeakIdx).trim()
      }

      return {
        visibleText: text || (reasonParts.length > 0 ? '已完成检查。' : ''),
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

    function RichMarkdown({ text, compact = false, maxBlocks = 0 }) {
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
          if (!compact) {
            blocks.push(h('pre', { key: `pre-${blocks.length}`, className: 'sre-md-pre' }, codeLines.join('\n')))
          }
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
                  h('tr', null, headers.map((hdr, hi) => h('th', { key: hi }, renderInlineMarkdown(hdr, `th-${hi}`))))),
                h('tbody', null,
                  rows.map((r, ri) => h('tr', { key: ri },
                    headers.map((_, ci) => h('td', { key: ci }, renderInlineMarkdown(r[ci] || '', `td-${ri}-${ci}`)))))),
              )),
          )
          continue
        }

        const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
        if (hMatch) {
          const lvl = hMatch[1].length
          const fs = compact ? '12.5px' : (lvl === 1 ? '15px' : (lvl === 2 ? '14px' : '13.5px'))
          blocks.push(h('div', { key: `h-${blocks.length}`, className: 'sre-md-h', style: { fontSize: fs } },
            renderInlineMarkdown(hMatch[2], `hd-${blocks.length}`)))
          i++
          continue
        }

        if (trimmed.startsWith('>')) {
          const qLines = []
          while (i < lines.length && lines[i].trim().startsWith('>')) {
            qLines.push(lines[i].trim().replace(/^>\s?/, ''))
            i++
          }
          blocks.push(h('blockquote', { key: `q-${blocks.length}`, className: 'sre-md-quote' },
            renderInlineMarkdown(qLines.join(' '), `qt-${blocks.length}`)))
          continue
        }

        if (/^[-*•]\s+/.test(trimmed)) {
          const items = []
          while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
            items.push(lines[i].trim().replace(/^[-*•]\s+/, ''))
            i++
          }
          blocks.push(h('ul', { key: `ul-${blocks.length}`, className: 'sre-md-list' },
            items.map((it, idx) => h('li', { key: idx }, renderInlineMarkdown(it, `uli-${blocks.length}-${idx}`)))))
          continue
        }

        if (/^\d+\.\s+/.test(trimmed)) {
          const items = []
          while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
            items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
            i++
          }
          blocks.push(h('ol', { key: `ol-${blocks.length}`, className: 'sre-md-list' },
            items.map((it, idx) => h('li', { key: idx }, renderInlineMarkdown(it, `oli-${blocks.length}-${idx}`)))))
          continue
        }

        const pLines = []
        while (
          i < lines.length
          && lines[i].trim()
          && !lines[i].trim().startsWith('```')
          && !/^#{1,4}\s+/.test(lines[i].trim())
          && !lines[i].trim().startsWith('>')
          && !/^[-*•]\s+/.test(lines[i].trim())
          && !/^\d+\.\s+/.test(lines[i].trim())
          && !(lines[i].trim().startsWith('|') && /^\|[\s:|-]+\|$/.test((lines[i + 1] || '').trim()))
        ) {
          pLines.push(lines[i].trim())
          i++
        }
        blocks.push(h('p', { key: `p-${blocks.length}` },
          pLines.map((pl, pi) => h(React.Fragment, { key: pi },
            pi > 0 ? h('br') : null,
            renderInlineMarkdown(pl, `pl-${blocks.length}-${pi}`)))))
      }

      const visible = maxBlocks > 0 ? blocks.slice(0, maxBlocks) : blocks
      return h('div', { className: `sre-md ${compact ? 'sre-md-compact' : ''}` }, visible)
    }

    function buildDialogTurnsForTicket(ticket) {
      if (!ticket) return []
      if (Array.isArray(ticket.chatTurns) && ticket.chatTurns.length > 0) {
        return ticket.chatTurns.map((turn) => {
          if (turn.role === 'user') return turn
          const cleaned = splitProseAndLeakedReasoning(turn.text, turn.reasoningText)
          return {
            ...turn,
            text: cleaned.visibleText,
            reasoningText: cleaned.reasoningText,
          }
        })
      }

      const userText = ticket.observedPayload?.observed_text || ticket.title || ''
      const turns = [{ id: `u-${ticket.id}`, role: 'user', text: userText, createdAt: ticket.createdAt }]
      const rawAssistant = ticket.diagnosis?.rootCause || ticket.diagnosis?.summary || ticket.diagnosis?.note || ''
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
      return turns
    }

    function createClientComponent(ctx) {
      const t = ctx.locale.bind(LOCALE_NS)

      return function MainCockpitPage() {
        const [activeTab, setActiveTab] = useState('screen')
        const [data, setData] = useState(null)
        const [loading, setLoading] = useState(true)
        const [busy, setBusy] = useState(false)
        const [chatSending, setChatSending] = useState(false)
        const [optimisticUserMsg, setOptimisticUserMsg] = useState('')
        const [notice, setNotice] = useState('')
        const [selectedSandboxId, setSelectedSandboxId] = useState('')
        const [selectedTicketId, setSelectedTicketId] = useState(null) // null = auto-pick active, '' = New Chat
        const [ticketFilter, setTicketFilter] = useState('active') // 'pending' | 'in_progress' | 'active' | 'archived'
        const [acceptNoteDrafts, setAcceptNoteDrafts] = useState({})
        const [replyDraftEdits, setReplyDraftEdits] = useState({})
        const [chatInput, setChatInput] = useState('')
        const [expandedThoughts, setExpandedThoughts] = useState({})
        const [expandedTools, setExpandedTools] = useState({})
        const [showUnreadyProbes, setShowUnreadyProbes] = useState(false)
        const [showHistoryPopover, setShowHistoryPopover] = useState(false)
        const [approvalNotes, setApprovalNotes] = useState({})
        const [postmortemPreview, setPostmortemPreview] = useState(null)
        const [draftSettings, setDraftSettings] = useState(null)
        const [showMemoryDrawer, setShowMemoryDrawer] = useState(false)
        const [learnKind, setLearnKind] = useState('env_fact')
        const [learnForm, setLearnForm] = useState({ ruleText: '', symptom: '', humanCorrection: '' })

        // Feishu QR Binding & Monitored Chat Checkbox Modal State
        const [showFeishuModal, setShowFeishuModal] = useState(false)
        const [qrState, setQrState] = useState(null)
        const [scopeTypeFilter, setScopeTypeFilter] = useState('p2p') // Default highlight 'p2p' / 'all' | 'p2p' | 'group'
        const [scopeSearch, setScopeSearch] = useState('')
        const [manualTargetForm, setManualTargetForm] = useState({ chatType: 'p2p', id: '', name: '' })
        const [autoSyncedModalOnce, setAutoSyncedModalOnce] = useState(false)

        // Interactive Requester Confirmation Composer State (per ticket)
        const [openConfirmComposers, setOpenConfirmComposers] = useState({})
        const [confirmQuestionDrafts, setConfirmQuestionDrafts] = useState({})
        const [confirmOptionsDrafts, setConfirmOptionsDrafts] = useState({})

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
          }, 10000)
          return () => clearInterval(timer)
        }, [loadOverview])

        // Live QR Scan Polling while Feishu Onboarding Modal has an active Bot QR or Personal Account User-Directory QR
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
                setNotice('🎉 飞书机器人扫码成功！已自动同步可私聊用户与群聊列表')
                await loadOverview(false)
              }
              if (userPolling && latest?.userAuthSession?.status === 'authorized') {
                setNotice('🎉 个人飞书账号授权成功！已罗列该账号下全部可见私聊用户')
                await loadOverview(false)
              }
            } catch {
              // ignore transient poll error
            }
          }, 1800)
          return () => clearInterval(timer)
        }, [showFeishuModal, qrState?.qrSession?.status, qrState?.userAuthSession?.status, callRpc, loadOverview])

        // Automatically sync all private-chat users & groups when opening the modal on an already-bound bot
        useEffect(() => {
          if (!showFeishuModal || autoSyncedModalOnce) return
          if (!data?.feishuBinding?.bound) return
          setAutoSyncedModalOnce(true)
          void (async () => {
            try {
              await callRpc('feishu-sync-chats', {})
              await loadOverview(false)
            } catch {
              // ignore silent auto-sync error
            }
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
            await loadOverview(true)
          } catch (err) {
            setNotice(`${label}失败：${String(err.message || err)}`)
          } finally {
            setBusy(false)
          }
        }

        const jumpToDshOpsSession = async ({ ticketId = '', feishuRecordId = '' }) => {
          await handleAction('正在打开独立目录 DSH 会话', async () => {
            const res = await callRpc('open-dsh-ops-session', { ticketId, feishuRecordId })
            const uiWs = ctx.get?.('uiWorkspace')
            if (res.sessionId && uiWs && typeof uiWs.openSession === 'function') {
              uiWs.openSession(res.sessionId)
              ctx.layout.selectPanel(null)
              return `已打开独立运维工作区会话 ${res.sessionId}`
            }
            if (uiWs && typeof uiWs.startSession === 'function') {
              uiWs.startSession(res.workspaceId || undefined, {
                prompt: `协同处理运维工单 ${res.ticketId || ticketId}（独立工作目录：${res.workspacePath}），请先读取 incidents/${res.ticketId || ticketId}.md 与 ops_cockpit_read。`,
                whenDraftExists: 'replace',
              })
              ctx.layout.selectPanel(null)
              return `已切入 DSH 运维会话（工作区：${res.workspacePath}）`
            }
            return `独立运维工作区现场单已就绪：${res.briefPath || res.workspacePath}`
          })
        }

        const allTickets = (data?.tickets || []).filter(tk => tk.status !== 'silent_ignored')
        const ticketsById = Object.fromEntries(allTickets.map(tk => [tk.id, tk]))
        const activeCandidates = allTickets.filter(tk => !getTicketStatusMeta(tk.status).isArchived)
        const effectiveTicketId = selectedTicketId === null
          ? (activeCandidates[0]?.id || allTickets[0]?.id || '')
          : selectedTicketId
        const activeTicket = effectiveTicketId ? (ticketsById[effectiveTicketId] || null) : null
        const activeTurns = buildDialogTurnsForTicket(activeTicket)

        useEffect(() => {
          const el = dialogScrollRef.current
          if (el) {
            el.scrollTop = el.scrollHeight
          }
        }, [effectiveTicketId, activeTurns.length, activeTicket?.status, chatSending])

        const cockpit = data?.cockpit
        const sandboxes = data?.sandboxStates || []
        const currentNode = sandboxes.find(s => s.id === selectedSandboxId) || sandboxes[0] || null
        const metrics = currentNode?.snapshot?.metrics || {}
        const history = currentNode?.history || []
        const pendingApprovals = data?.pendingApprovalsCount || 0
        const approvalsById = Object.fromEntries((data?.approvals || []).map(a => [a.id, a]))
        const modelCatalog = data?.modelCatalog || { providers: [], cockpitModel: { mode: 'default' } }
        const feishuBinding = qrState || data?.feishuBinding || { bound: false, wsState: 'idle' }
        const feishuTargets = data?.feishuChatTargets || []
        const monitoredTargetsCount = feishuTargets.filter(it => it.monitored).length
        const counts = data?.ticketCounts || { pendingReview: 0, inProgress: 0, archived: 0, total: 0 }

        const rttMs = Number(metrics['golden.rtt_ms'] ?? metrics['golden.latency_ms'] ?? 0)
        const errorSignals = Number(metrics['golden.error_signals'] ?? 0)
        const satMax = Number(metrics['golden.saturation_pct'] ?? 0)
        let globalStatus = 'nominal'
        let globalStatusLabel = '核心平稳'
        if (!currentNode?.online || errorSignals > 0 || satMax >= 90) {
          globalStatus = 'critical'
          globalStatusLabel = !currentNode?.online ? '节点离线' : '异常活跃'
        } else if (counts.pendingReview > 0 || counts.inProgress > 0 || pendingApprovals > 0 || satMax >= 75) {
          globalStatus = 'warning'
          globalStatusLabel = counts.pendingReview > 0
            ? `${counts.pendingReview} 单待核实接单`
            : (counts.inProgress > 0 ? `${counts.inProgress} 单处理中` : '负载偏高')
        }

        const currentModelValue = modelCatalog.cockpitModel?.mode === 'custom' && modelCatalog.cockpitModel?.provider && modelCatalog.cockpitModel?.model
          ? `${modelCatalog.cockpitModel.provider}::${modelCatalog.cockpitModel.model}`
          : 'default'
        const defSel = modelCatalog.defaultSelection
        const activeModelShort = (() => {
          const raw = modelCatalog.activeSelection?.model || defSel?.model || '默认模型'
          const segs = String(raw).split('/')
          return segs[segs.length - 1]
        })()
        const modelOptions = [
          {
            value: 'default',
            label: defSel ? `默认 (${defSel.model})` : '跟随 DSH 默认模型',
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
          void handleAction('切换驾驶舱模型', async () => {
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

        const onAcceptTicket = async (tk, note = '') => {
          setSelectedTicketId(tk.id)
          await handleAction(`核实接单 ${tk.id} 并自动生成解决方案`, async () => {
            const res = await callRpc('accept-ticket', {
              ticketId: tk.id,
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
          await handleAction(
            keepInteractive ? `执行当前阶段步骤 (${tk.id})` : `确认执行方案并回复需求方 (${tk.id})`,
            async () => {
              const res = await callRpc('confirm-execute-ticket', {
                ticketId: tk.id,
                customReplyText: customReply,
                keepInteractive,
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
            : (aiConf?.question || `工单「${tk.title}」已生成处理方案（${tk.solutionPlan?.summary || '请查看'}），请确认是否继续执行？`)).trim()
          const rawOpts = confirmOptionsDrafts[confKey] !== undefined
            ? confirmOptionsDrafts[confKey]
            : ((aiConf?.options && aiConf.options.length > 0) ? aiConf.options.join(', ') : '✅ 确认继续执行, ✖ 暂不执行')
          const options = String(rawOpts)
            .split(/[,，\n]/)
            .map(s => s.trim())
            .filter(Boolean)

          await handleAction(`向飞书需求方发送确认项 (${tk.id})`, async () => {
            const res = await callRpc('send-requester-confirmation', {
              ticketId: tk.id,
              question,
              options,
            })
            setOpenConfirmComposers({ ...openConfirmComposers, [tk.id]: false })
            return res.message
          })
        }

        const onDismissTicket = async (tk) => {
          await handleAction(`忽略并归档工单 ${tk.id}`, async () => {
            const res = await callRpc('dismiss-ticket', { ticketId: tk.id })
            if (selectedTicketId === tk.id) setSelectedTicketId(null)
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
              sandboxId: currentNode?.id || '',
            })
            if (res?.ticketId) {
              setSelectedTicketId(res.ticketId)
            }
            await loadOverview(true)
          } catch (err) {
            setNotice(`发送失败：${String(err.message || err)}`)
          } finally {
            setOptimisticUserMsg('')
            setChatSending(false)
          }
        }

        // ── MODAL: Feishu QR-Code Binding + Full Account Private-Chat Users & Groups Checkbox Picker ──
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
              // Modal Header
              h('div', { className: 'sre-dialog-header', style: { padding: '10px 16px' } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                  h('strong', { style: { fontSize: '13.5px' } }, '📱 飞书扫码绑定与私聊/群聊侦听勾选'),
                  feishuBinding.bound
                    ? h('span', { className: 'sre-badge', 'data-tone': 'ok' },
                        `已绑定 · ${feishuBinding.wsState === 'connected' ? '长连接实时在线' : (feishuBinding.wsEnabled ? '长连接就绪' : 'Webhook 模式')}`)
                    : h('span', { className: 'sre-badge', 'data-tone': 'warn' }, '未绑定飞书机器人'),
                ),
                h('button', { type: 'button', className: 'sre-btn', onClick: () => setShowFeishuModal(false) }, '完成关闭'),
              ),

              // Modal Body
              h('div', { style: { padding: '14px 18px 18px', overflowY: 'auto', display: 'grid', gap: '12px' } },
                // Step 1: Feishu QR Binding Card
                h('div', { className: 'sre-panel', style: { padding: '11px 14px' } },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                    h('div', null,
                      h('div', { style: { fontSize: '13px', fontWeight: 600 } },
                        feishuBinding.bound
                          ? `1. 已连接飞书机器人：${feishuBinding.botName || feishuBinding.appId}`
                          : '1. 手机飞书扫码一键创建 / 绑定运维机器人（免公网 IP 长连接）'),
                      h('div', { className: 'sre-muted', style: { marginTop: '2px' } },
                        feishuBinding.bound
                          ? `App ID: ${feishuBinding.appId} · WebSocket 长连接双向收发消息与确认卡片`
                          : '手机飞书扫码确认后即自动开通机器人、建立长连接并拉取全部私聊用户与群聊列表'),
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
                              const st = await callRpc('feishu-qr-start', { botName: 'DSH 运维工单智能体' })
                              setQrState(st)
                            },
                          }, feishuBinding.bound ? '📱 重新扫码更换机器人' : '📱 生成二维码扫码绑定'),
                      h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        onClick: () => {
                          setShowFeishuModal(false)
                          setActiveTab('settings')
                        },
                      }, '手动凭证配置'),
                    ),
                  ),

                  // Bot QR Code Display Panel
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
                        h('img', { src: qr.qrSvgDataUrl, alt: '飞书扫码二维码', width: 168, height: 168 }))
                    : h('div', { className: 'sre-muted' }, '正在生成飞书授权二维码…'),
                  h('div', { style: { maxWidth: '330px', display: 'grid', gap: '7px' } },
                    h('div', { style: { fontSize: '13px', fontWeight: 600 } },
                      qr.mode === 'upgrade_scopes' ? '请用手机飞书扫码确认补齐通讯录权限' : '请使用手机「飞书」扫一扫'),
                    h('div', { className: 'sre-muted', style: { lineHeight: 1.55 } },
                      qr.mode === 'upgrade_scopes'
                        ? '扫码确认后将为当前机器人开通通讯录读取权限，自动枚举企业内全部可私聊用户。'
                        : '扫码点击确认后，系统自动完成凭证下发、启动长连接并罗列全部私聊用户与群聊。'),
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                      h('span', { className: 'sre-badge', 'data-tone': 'info' },
                        qr.status === 'polling' ? '⏳ 等待手机飞书确认中…' : '📱 二维码已就绪'),
                      qr.qrUrl
                        ? h('a', { href: qr.qrUrl, target: '_blank', rel: 'noopener noreferrer', style: { fontSize: '11.5px', color: 'var(--dsw-alias-link)' } },
                            '↗ 或在浏览器打开授权链接')
                        : null,
                    ),
                  )) : null,
                ),

                // Step 2: Full Account Private-Chat Users (`👤 私聊`) & Group Chats (`👥 群聊`) Checkbox Selector
                h('div', { className: 'sre-panel', style: { padding: '12px 14px', display: 'grid', gap: '10px' } },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                    h('div', null,
                      h('div', { style: { fontSize: '13px', fontWeight: 600 } },
                        `2. 勾选指定侦听的私聊用户与群聊（已勾选 ${monitoredTargetsCount} 个 · 共发现 ${p2pTargets.length} 位私聊用户 / ${groupTargets.length} 个群）`),
                      h('div', { className: 'sre-muted' },
                        '自动合并通讯录可见成员、所有同群同事与个人账号可见联系人；仅已勾选的私聊用户或群聊会自动识别生成运维工单。'),
                    ),
                    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                      h('button', {
                        type: 'button',
                        className: 'sre-btn sre-btn-primary',
                        disabled: busy,
                        onClick: () => handleAction('全量同步飞书私聊用户与群聊列表', async () => {
                          const r = await callRpc('feishu-sync-chats', {})
                          return `已同步 ${r.p2pCount} 位可私聊用户与 ${r.groupCount} 个飞书群`
                        }),
                      }, '🔄 同步全部私聊用户与群聊'),
                    ),
                  ),

                  // Optional Scope Expansion Bar when enterprise restricts app contact scope or user wants personal-account directory
                  feishuBinding.bound ? h('div', {
                    style: {
                      padding: '8px 10px',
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
                      ? '🟢 已授权读取个人飞书账号可见联系人（支持全量同事罗列与远程搜人）'
                      : '💡 如果部分未进群的同事未显示在私聊列表中，可扫码授权读取您飞书账号下的全部可见联系人：'),
                  h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                    uQrActive
                      ? h('button', {
                          type: 'button',
                          className: 'sre-btn sre-btn-danger',
                          onClick: async () => {
                            const st = await callRpc('feishu-user-oauth-cancel', {})
                            setQrState(st)
                          },
                        }, '取消账号授权扫码')
                      : h('button', {
                          type: 'button',
                          className: 'sre-btn',
                          disabled: busy,
                          onClick: () => handleAction('生成个人飞书账号联系人读取二维码', async () => {
                            const st = await callRpc('feishu-user-oauth-start', {})
                            setQrState(st)
                            return '请用手机飞书扫码授权读取本账号可见联系人'
                          }),
                        }, feishuBinding.hasUserDirectoryToken ? '👤 重新扫码刷新账号联系人' : '👤 扫码加载本账号全部可见用户'),
                    !qrActive ? h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      disabled: busy,
                      onClick: async () => {
                        const st = await callRpc('feishu-qr-start', {
                          botName: feishuBinding.botName || 'DSH 运维工单智能体',
                          existingAppId: feishuBinding.appId,
                        })
                        setQrState(st)
                      },
                    }, '🔑 扫码补齐机器人通讯录权限') : null,
                  )) : null,

                  // Personal Account OAuth Device-Code QR Panel when active
                  uQrActive ? h('div', {
                    style: {
                      padding: '12px',
                      borderRadius: '10px',
                      background: 'var(--dsw-alias-bg-base)',
                      border: '0.5px solid var(--dsw-alias-link)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '16px',
                      flexWrap: 'wrap',
                    },
                  },
                  uQr.qrSvgDataUrl
                    ? h('div', { style: { padding: '8px', borderRadius: '10px', background: '#ffffff', border: '1px solid #e5e7eb', lineHeight: 0 } },
                        h('img', { src: uQr.qrSvgDataUrl, alt: '个人飞书账号联系人授权二维码', width: 156, height: 156 }))
                    : null,
                  h('div', { style: { maxWidth: '330px', display: 'grid', gap: '6px' } },
                    h('strong', { style: { fontSize: '12.5px' } }, '手机飞书扫码：同步本账号下所有可私聊联系人'),
                    h('div', { className: 'sre-muted' }, '授权后将立即把您飞书账号组织架构可见范围内的所有同事罗列到下方「👤 私聊」列表中供直接勾选。'),
                    uQr.qrUrl
                      ? h('a', { href: uQr.qrUrl, target: '_blank', rel: 'noopener noreferrer', style: { fontSize: '11.5px', color: 'var(--dsw-alias-link)' } },
                          '↗ 或在浏览器打开飞书授权页')
                      : null,
                  )) : null,

                  // Filter, Search & Batch Toggle Toolbar
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                    h('div', { className: 'sre-seg-tabs' },
                      [
                        { id: 'p2p', label: `👤 私聊用户 (${p2pTargets.length})` },
                        { id: 'group', label: `👥 群聊 (${groupTargets.length})` },
                        { id: 'all', label: `全部 (${feishuTargets.length})` },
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
                        style: { width: '185px' },
                        placeholder: '按姓名 / 部门 / 群名筛选…',
                        value: scopeSearch,
                        onChange: e => setScopeSearch(e.target.value),
                        onKeyDown: (e) => {
                          if (e.key === 'Enter' && scopeSearch.trim() && feishuBinding.hasUserDirectoryToken) {
                            void handleAction(`搜索飞书用户 "${scopeSearch.trim()}"`, async () => {
                              const r = await callRpc('feishu-search-users', { keyword: scopeSearch.trim() })
                              return `远程匹配到 ${r.remoteFound} 位飞书用户`
                            })
                          }
                        },
                      }),
                      feishuBinding.hasUserDirectoryToken && scopeSearch.trim()
                        ? h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            disabled: busy,
                            onClick: () => handleAction(`搜索飞书用户 "${scopeSearch.trim()}"`, async () => {
                              const r = await callRpc('feishu-search-users', { keyword: scopeSearch.trim() })
                              return `远程匹配到 ${r.remoteFound} 位飞书用户`
                            }),
                          }, '🔍 远端搜人')
                        : null,
                    ),
                    filteredTargets.length > 0 ? h('div', { style: { display: 'flex', gap: '5px' } },
                      h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        onClick: () => handleAction('全选当前列表', async () => {
                          await callRpc('feishu-toggle-monitor', {
                            items: filteredTargets.map(it => ({ targetKey: it.targetKey, monitored: true })),
                          })
                          return `已批量勾选 ${filteredTargets.length} 项`
                        }),
                      }, '全选当前'),
                      h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        onClick: () => handleAction('清空当前列表勾选', async () => {
                          await callRpc('feishu-toggle-monitor', {
                            items: filteredTargets.map(it => ({ targetKey: it.targetKey, monitored: false })),
                          })
                          return '已取消当前列表勾选'
                        }),
                      }, '清空当前'),
                    ) : null,
                  ),

                  // Checkbox List of Private-Chat Users & Group Chats
                  h('div', { style: { maxHeight: '250px', overflowY: 'auto', display: 'grid', gap: '6px' } },
                    filteredTargets.length === 0
                      ? h('div', { className: 'sre-muted', style: { padding: '18px 10px', textAlign: 'center' } },
                        scopeTypeFilter === 'p2p'
                          ? '正在等待同步私聊用户… 点击右上角「🔄 同步全部私聊用户与群聊」或「👤 扫码加载本账号全部可见用户」即可自动罗列所有同事供勾选。'
                          : '暂无匹配的会话记录，点击「🔄 同步全部私聊用户与群聊」刷新。')
                      : filteredTargets.map((target) => {
                        const cleanDisplayName = String(target.name || target.chatId || target.userOpenId)
                          .replace(/^私聊\s*·\s*/, '')
                        const subInfo = target.lastMessagePreview
                          ? `最近消息：${target.lastMessagePreview}`
                          : (target.subtitle || target.chatId || target.userOpenId)
                        return h('label', {
                          key: target.targetKey,
                          className: 'sre-scope-row',
                          'data-checked': String(Boolean(target.monitored)),
                        },
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 } },
                          h('input', {
                            type: 'checkbox',
                            checked: Boolean(target.monitored),
                            onChange: async (e) => {
                              const checked = e.target.checked
                              await callRpc('feishu-toggle-monitor', { targetKey: target.targetKey, monitored: checked })
                              await loadOverview(false)
                            },
                          }),
                          target.avatarUrl
                            ? h('img', {
                                src: target.avatarUrl,
                                alt: '',
                                width: 24,
                                height: 24,
                                style: { borderRadius: '50%', flexShrink: 0 },
                              })
                            : h('span', { className: 'sre-badge', 'data-tone': target.chatType === 'p2p' ? 'info' : undefined },
                                target.chatType === 'p2p' ? '👤 私聊' : '👥 群聊'),
                          h('div', { style: { minWidth: 0 } },
                            h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                              h('span', { style: { fontSize: '12.5px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                                cleanDisplayName),
                              target.avatarUrl
                                ? h('span', { className: 'sre-badge', style: { fontSize: '10px' } }, target.chatType === 'p2p' ? '私聊' : '群聊')
                                : null,
                            ),
                            h('div', { className: 'sre-muted', style: { fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                              subInfo),
                          ),
                        ),
                        h('span', { className: 'sre-badge', 'data-tone': target.monitored ? 'ok' : undefined },
                          target.monitored ? '🟢 侦听建单中' : '未勾选'))
                      }),
                  ),

                  // Tucked-away Advanced Manual ID Add
                  h('details', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)' } },
                    h('summary', { style: { cursor: 'pointer', padding: '2px 0' } }, '高级：手动通过 OpenID / 群 Chat ID 添加'),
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
                        style: { width: '140px' },
                        placeholder: '显示名称（可选）',
                        value: manualTargetForm.name,
                        onChange: e => setManualTargetForm({ ...manualTargetForm, name: e.target.value }),
                      }),
                      h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        disabled: busy || !manualTargetForm.id.trim(),
                        onClick: () => handleAction('添加并勾选侦听目标', async () => {
                          await callRpc('feishu-add-target', {
                            chatType: manualTargetForm.chatType,
                            id: manualTargetForm.id.trim(),
                            name: manualTargetForm.name.trim(),
                            monitored: true,
                          })
                          setManualTargetForm({ ...manualTargetForm, id: '', name: '' })
                          return '已添加并开启侦听'
                        }),
                      }, '+ 添加并勾选'),
                    ),
                  ),
                ),
              ),
            ),
          )
        }

        // ── VIEW 1: Single-Screen SRE Cockpit + Left Interactive Solution Workbench + Right Ops Ticket Center ──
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
          const readyWidgets = []
          const unreadyWidgets = []
          for (const w of customWidgets) {
            const rawVal = metrics[w.metricKey] ?? currentNode?.snapshot?.customProbes?.[w.metricKey]?.value
            if (rawVal !== undefined && rawVal !== null) readyWidgets.push({ w, rawVal })
            else unreadyWidgets.push({ w, rawVal: null })
          }
          const displayedWidgets = showUnreadyProbes ? [...readyWidgets, ...unreadyWidgets] : readyWidgets

          const filteredTickets = allTickets.filter((tk) => {
            const meta = getTicketStatusMeta(tk.status, tk)
            if (ticketFilter === 'pending') return meta.isPendingReview
            if (ticketFilter === 'awaiting_requester') return meta.isAwaitingRequester
            if (ticketFilter === 'in_progress') return !meta.isPendingReview && !meta.isArchived
            if (ticketFilter === 'archived') return meta.isArchived
            return !meta.isArchived // 'active'
          })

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
            && (openConfirmComposers[activeTicket.id] || (aiReqConfirm && openConfirmComposers[activeTicket.id] !== false)),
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

          return h('div', { className: 'sre-screen-viewport' },
            // 1. Compact Four Golden Signals Ribbon
            h('section', { className: 'sre-golden-grid', 'aria-label': 'SRE 黄金四大指标' },
              h('div', { className: 'sre-golden-card', 'data-tone': latencyTone },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { className: 'sre-golden-label' }, '① 响应延迟 LATENCY'),
                  h('span', { className: 'sre-badge', 'data-tone': latencyTone }, currentNode?.online ? 'RTT' : '离线'),
                ),
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '8px' } },
                  h('div', null,
                    h('div', { className: 'sre-golden-val' },
                      currentNode?.online ? rttMs : '—',
                      h('span', { className: 'sre-golden-unit' }, 'ms')),
                    h('div', { className: 'sre-muted', style: { fontSize: '10.5px' } },
                      `探针 ${metrics['golden.latency_ms'] ?? '—'}ms · 运行 ${metrics['sys.uptime_hours'] ?? '—'}h`),
                  ),
                  h(Sparkline, { points: history.map(p => p.latencyMs), tone: latencyTone }),
                ),
              ),

              h('div', { className: 'sre-golden-card', 'data-tone': 'ok' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { className: 'sre-golden-label' }, '② 流量与连接 TRAFFIC'),
                  h('span', { className: 'sre-badge', 'data-tone': 'info' }, `监听 ${listenSocks}`),
                ),
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '8px' } },
                  h('div', null,
                    h('div', { className: 'sre-golden-val' },
                      currentNode?.online ? trafficConns : '—',
                      h('span', { className: 'sre-golden-unit' }, '活跃连接')),
                    h('div', { className: 'sre-muted', style: { fontSize: '10.5px' } },
                      `↓ ${rxKbps} KB/s · ↑ ${txKbps} KB/s`),
                  ),
                  h(Sparkline, { points: history.map(p => p.trafficConns + p.listeningSockets), tone: 'ok' }),
                ),
              ),

              h('div', { className: 'sre-golden-card', 'data-tone': errTone },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { className: 'sre-golden-label' }, '③ 错误与异常 ERRORS'),
                  h('span', { className: 'sre-badge', 'data-tone': errTone },
                    errorSignals === 0 ? '0 异常' : `${errorSignals} 异常`),
                ),
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '8px' } },
                  h('div', null,
                    h('div', { className: 'sre-golden-val' },
                      currentNode?.online ? errorSignals : '—',
                      h('span', { className: 'sre-golden-unit' }, '信号')),
                    h('div', { className: 'sre-muted', style: { fontSize: '10.5px' } },
                      `僵尸 ${metrics['errors.zombie_procs'] ?? 0} · 失败探针 ${metrics['errors.failed_probes'] ?? 0} · 待接单 ${counts.pendingReview}`),
                  ),
                  h(Sparkline, { points: history.map(p => p.errors), tone: errTone }),
                ),
              ),

              h('div', { className: 'sre-golden-card', 'data-tone': satTone },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { className: 'sre-golden-label' }, '④ 资源饱和度 SATURATION'),
                  h('span', { className: 'sre-badge', 'data-tone': satTone }, `峰值 ${satMax}%`),
                ),
                h('div', { className: 'sre-sat-grid' },
                  [
                    { label: 'CPU', val: cpuPct, warn: 75, crit: 90 },
                    { label: '内存', val: memPct, warn: 80, crit: 92 },
                    { label: '磁盘', val: diskPct, warn: 80, crit: 90 },
                    { label: 'Inode', val: inodePct, warn: 75, crit: 90 },
                  ].map(row => h('div', { key: row.label, className: 'sre-mini-bar-row' },
                    h('span', { className: 'sre-muted', style: { fontSize: '10.5px' } }, row.label),
                    h('div', { className: 'sre-meter' },
                      h('span', { style: { width: `${Math.min(100, Math.max(3, row.val))}%`, background: meterColor(row.val, row.warn, row.crit) } })),
                    h('span', { className: 'sre-mono', style: { textAlign: 'right' } }, `${row.val}%`),
                  )),
                ),
              ),
            ),

            // 2. 1-Line Self-Evolving Watchboard Pill Bar
            h('section', { className: 'sre-watch-strip', 'aria-label': '智能体自进化盯盘探针条' },
              h('span', { className: 'sre-badge', 'data-tone': 'info', style: { flexShrink: 0 } },
                `🧭 盯盘 v${cockpit?.version || 1}`),
              h('div', { className: 'sre-watch-track' },
                displayedWidgets.map(({ w, rawVal }) => {
                  const num = typeof rawVal === 'number' ? rawVal : null
                  let tone = 'ok'
                  if (rawVal === null) tone = undefined
                  else if (num !== null && typeof w.critThreshold === 'number' && num >= w.critThreshold) tone = 'err'
                  else if (num !== null && typeof w.warnThreshold === 'number' && num >= w.warnThreshold) tone = 'warn'
                  const shortTitle = String(w.title || w.metricKey).replace(/\s*[（(][^）)]*[）)]/g, '').slice(0, 16)
                  return h('div', {
                    key: w.id,
                    className: 'sre-watch-pill',
                    title: `${w.title} (${w.metricKey})`,
                  },
                  w.definedBy === 'agent' ? h('span', { style: { color: 'var(--dsw-alias-link)', fontSize: '10px' } }, '✨') : null,
                  h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, shortTitle),
                  h('span', { className: 'sre-badge', 'data-tone': tone },
                    rawVal !== null ? `${rawVal}${w.unit || ''}` : '未采集'),
                  h('button', {
                    type: 'button',
                    className: 'sre-watch-lock',
                    title: w.lockedByHuman ? '已锁定，点击解锁' : '点击锁定防止 AI 覆盖',
                    disabled: busy,
                    onClick: () => handleAction(w.lockedByHuman ? '解锁探针' : '锁定探针', async () => {
                      await callRpc('evolve-cockpit', {
                        rationale: `${w.lockedByHuman ? '解锁' : '锁定'}探针 ${w.title}`,
                        operations: [{ kind: 'toggle_lock_widget', widgetId: w.id, locked: !w.lockedByHuman }],
                      })
                    }),
                  }, w.lockedByHuman ? '🔒' : '🔓'))
                }),
                unreadyWidgets.length > 0
                  ? h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      style: { padding: '2px 7px', fontSize: '10.5px' },
                      onClick: () => setShowUnreadyProbes(!showUnreadyProbes),
                    }, showUnreadyProbes ? '隐藏未采集项' : `+${unreadyWidgets.length} 项未采集`)
                  : null,
              ),
              h('button', {
                type: 'button',
                className: 'sre-btn',
                style: { padding: '2px 8px', fontSize: '11px', flexShrink: 0 },
                onClick: () => setShowHistoryPopover(!showHistoryPopover),
              }, `回滚 (${(data?.cockpitHistory || []).length})`),

              showHistoryPopover ? h('div', { className: 'sre-popover' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('strong', { style: { fontSize: '12px' } }, '监控大屏自进化版本记录'),
                  h('button', { type: 'button', className: 'sre-btn', style: { padding: '1px 6px', fontSize: '11px' }, onClick: () => setShowHistoryPopover(false) }, '关闭'),
                ),
                (data?.cockpitHistory || []).slice(0, 6).map(rev => h('div', {
                  key: rev.version,
                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '11.5px' },
                },
                h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                  `v${rev.version} · ${rev.rationale}`),
                rev.version !== cockpit?.version
                  ? h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      style: { padding: '1px 7px', fontSize: '10.5px' },
                      disabled: busy,
                      onClick: () => {
                        setShowHistoryPopover(false)
                        void handleAction(`回滚大屏至 v${rev.version}`, async () => {
                          await callRpc('rollback-cockpit', { targetVersion: rev.version })
                          return `已回滚至 v${rev.version}`
                        })
                      },
                    }, '回滚')
                  : h('span', { className: 'sre-badge', 'data-tone': 'ok' }, '当前'))),
              ) : null,
            ),

            // 3. Split Main Workspace: Left Interactive Solution Dialog + Right Ops Ticket Center
            h('div', { className: 'sre-workspace-split' },
              // ── LEFT PANE: Interactive Dialog & Solution Execution Workbench ──
              h('section', { className: 'sre-dialog-pane', 'aria-label': '工单交互对话与方案执行工作台' },
                h('div', { className: 'sre-dialog-header' },
                  h('div', { className: 'sre-thread-pills' },
                    h('button', {
                      type: 'button',
                      className: 'sre-thread-pill',
                      'data-active': String(!activeTicket),
                      onClick: () => setSelectedTicketId(''),
                    }, '+ 新对话'),
                    allTickets.slice(0, 12).map((tk) => {
                      const st = getTicketStatusMeta(tk.status, tk)
                      return h('button', {
                        key: tk.id,
                        type: 'button',
                        className: 'sre-thread-pill',
                        'data-active': String(activeTicket?.id === tk.id),
                        title: `[${st.label}] ${tk.title} (${tk.id})`,
                        onClick: () => setSelectedTicketId(tk.id),
                      },
                      h('span', { style: { fontSize: '9px' } }, st.dot),
                      h('span', { className: 'sre-thread-pill-label' }, tk.title))
                    }),
                  ),
                  activeTicket ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 } },
                    h('span', { className: 'sre-badge', 'data-tone': activeMeta?.tone }, activeMeta?.label),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      title: '生成脱敏事后复盘报告',
                      disabled: busy,
                      onClick: () => handleAction('生成复盘报告', async () => {
                        const pm = await callRpc('export-postmortem', { ticketId: activeTicket.id })
                        setPostmortemPreview(pm)
                        return `已生成 ${activeTicket.id} 复盘报告`
                      }),
                    }, '📑 复盘'),
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-primary',
                      disabled: busy,
                      onClick: () => void jumpToDshOpsSession({ ticketId: activeTicket.id }),
                    }, activeTicket.dshSessionId ? '↗ 打开 DSH 会话' : '↗ 独立目录 DSH 会话'),
                  ) : null,
                ),

                // Scrollable Dialog Body
                h('div', { className: 'sre-dialog-messages', ref: dialogScrollRef },
                  !activeTicket && !chatSending
                    ? h('div', { style: { margin: 'auto', maxWidth: '490px', textAlign: 'center', display: 'grid', gap: '12px', padding: '16px' } },
                      h('div', { style: { fontSize: '15px', fontWeight: 600 } }, '运维工单协同与交互工作台'),
                      h('div', { className: 'sre-muted', style: { lineHeight: 1.65 } },
                        '右侧侦听飞书私聊或群聊自动生成「待核实接单」工单；点击核实接单后，在此自动只读取证并生成解决方案，人工确认执行后将自动回复需求方飞书工单卡片并归档。'),
                      h('div', { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '7px' } },
                        [
                          '巡检当前节点黄金四大指标与高负载进程',
                          '查证 tier0.dev 当前解析与 HTTPS 访问是否可用',
                          '检查根分区与 /var/log 目录空间占用明细',
                        ].map(q => h('button', {
                          key: q,
                          type: 'button',
                          className: 'sre-btn',
                          onClick: () => void sendDialogMessage(q),
                        }, q)),
                      ),
                    )
                    : h(React.Fragment, null,
                      // Conversation Turns
                      activeTurns.map((turn, idx) => {
                        if (turn.role === 'user') {
                          const srcLabel = activeTicket?.source === 'feishu' && idx === 0
                            ? `${activeTicket.chatName || '飞书'} · ${activeTicket.requesterName || '需求方'}`
                            : '运维工作台'
                          return h('div', { key: turn.id || idx, className: 'sre-user-turn' },
                            h('div', { className: 'sre-user-bubble' }, turn.text),
                            h('span', { className: 'sre-muted sre-mono', style: { fontSize: '10.5px' } },
                              `${String(turn.createdAt || '').slice(11, 16) || '刚刚'} · ${srcLabel}`),
                          )
                        }

                        const turnKey = turn.id || `turn-${idx}`
                        const thoughtOpen = Boolean(expandedThoughts[turnKey])
                        const toolsOpen = Boolean(expandedTools[turnKey])
                        const steps = Array.isArray(turn.toolSteps) ? turn.toolSteps : []
                        const okSteps = steps.filter(s => s.ok !== false)
                        const firstToolDesc = steps[0]?.reason || steps[0]?.command || '沙箱现场取证'
                        const isLastTurn = idx === activeTurns.length - 1
                        const turnApproval = (turn.approvalId && approvalsById[turn.approvalId])
                          || (isLastTurn ? pendingTicketApproval : null)
                        const showPendingApproval = turnApproval
                          && (turnApproval.status === 'pending' || turnApproval.status === 'awaiting_second_approver')

                        return h('div', { key: turnKey, className: 'sre-assistant-turn' },
                          turn.reasoningText ? h('div', null,
                            h('button', {
                              type: 'button',
                              className: 'sre-fold-row',
                              onClick: () => setExpandedThoughts({ ...expandedThoughts, [turnKey]: !thoughtOpen }),
                            },
                            h('span', null, '⚛ 思考 ·'),
                            h('span', { className: 'sre-fold-preview' }, turn.reasoningText.replace(/\s+/g, ' ').slice(0, 88)),
                            h('span', { style: { fontSize: '10px' } }, thoughtOpen ? '▾' : '▸')),
                            thoughtOpen ? h('div', { className: 'sre-fold-body' }, turn.reasoningText) : null,
                          ) : null,

                          h(RichMarkdown, { text: turn.text }),

                          steps.length > 0 ? h('div', null,
                            h('button', {
                              type: 'button',
                              className: 'sre-fold-row',
                              onClick: () => setExpandedTools({ ...expandedTools, [turnKey]: !toolsOpen }),
                            },
                            h('span', null, '✦ 只读取证与执行 ·'),
                            h('span', { className: 'sre-fold-preview' },
                              `共 ${okSteps.length || steps.length} 项（${firstToolDesc}）`),
                            h('span', { style: { fontSize: '10px' } }, toolsOpen ? '▾' : '▸')),
                            toolsOpen ? h('div', { className: 'sre-fold-body', style: { display: 'grid', gap: '5px' } },
                              steps.map((s, si) => h('div', { key: si, className: 'sre-mono' },
                                `${s.ok === false ? '✕' : '✓'} ${s.reason ? `${s.reason} — ` : ''}${s.command}`,
                                s.stdout ? h('div', { className: 'sre-muted', style: { paddingInlineStart: '14px' } },
                                  String(s.stdout).trim().slice(0, 220)) : null))) : null,
                          ) : null,

                          // Legacy Alertmanager / Patrol direct approval bar
                          showPendingApproval ? h('div', { className: 'sre-approval-inline' },
                            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                              h('strong', { style: { fontSize: '12.5px' } },
                                `🛡️ 待确认操作 · ${humanizeRisk(turnApproval.riskTier)}`),
                              h('span', { className: 'sre-badge', 'data-tone': 'warn' }, turnApproval.id),
                            ),
                            turnApproval.reason ? h('div', { style: { fontSize: '12.5px' } }, `操作目的：${turnApproval.reason}`) : null,
                            h('pre', { className: 'sre-md-pre' }, turnApproval.command),
                            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
                              h('input', {
                                className: 'sre-input',
                                style: { flex: '1 1 180px' },
                                placeholder: '可选：补充指点或驳回原因',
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
                              }, '✅ 批准执行'),
                              h('button', {
                                type: 'button',
                                className: 'sre-btn sre-btn-danger',
                                disabled: busy,
                                onClick: () => handleAction('驳回操作', async () => {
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

                      // STAGE 1 GATE: Human Demand Verification & Accept Box (`pending_review`)
                      activeTicket && activeMeta?.isPendingReview ? h('div', { className: 'sre-review-box' },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                          h('strong', { style: { fontSize: '13px' } }, '🟠 第一步：人工核实工单需求并接单'),
                          h('span', { className: 'sre-badge', 'data-tone': 'warn' },
                            `${activeTicket.chatType === 'p2p' ? '👤 私聊来源' : '👥 群聊来源'} · ${activeTicket.chatName || activeTicket.chatId}`),
                        ),
                        h('div', { className: 'sre-muted', style: { lineHeight: 1.55 } },
                          '核实该飞书消息确属需要处理的运维需求后点击「核实并接单」：智能体将立即在隔离沙箱执行只读取证、开启交互对话并生成待确认解决方案（接单前不会执行任何沙箱操作或骚扰提单人）。'),
                        h('input', {
                          className: 'sre-input',
                          placeholder: '可选：补充接单核实备注或排查约束（例如“仅核查连通性，不要重启服务”）…',
                          value: acceptNoteDrafts[activeTicket.id] || '',
                          onChange: e => setAcceptNoteDrafts({ ...acceptNoteDrafts, [activeTicket.id]: e.target.value }),
                        }),
                        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
                          h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            disabled: busy,
                            onClick: () => void onDismissTicket(activeTicket),
                          }, '✖ 忽略并归档'),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-primary',
                            style: { padding: '5px 14px', fontWeight: 600 },
                            disabled: busy,
                            onClick: () => void onAcceptTicket(activeTicket, acceptNoteDrafts[activeTicket.id] || ''),
                          }, '✅ 核实需求并接单（自动生成解决方案）'),
                        ),
                      ) : null,

                      // STAGE 2: Planning Indicator (`planning`)
                      activeTicket && activeTicket.status === 'planning' ? h('div', { className: 'sre-muted', style: { padding: '8px 2px' } },
                        '✦ 已接单！运维智能体正在连接隔离沙箱执行只读取证并生成解决方案…') : null,

                      // STAGE 2.5: Waiting for Requester Confirmation in Feishu (`awaiting_requester`)
                      activeTicket && activeTicket.status === 'awaiting_requester' ? h('div', { className: 'sre-req-confirm-box' },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                          h('strong', { style: { fontSize: '13px' } }, '🟡 等待飞书需求提出方确认中'),
                          h('span', { className: 'sre-badge', 'data-tone': 'warn' },
                            `已发往：${activeTicket.requesterName || activeTicket.chatName || '需求方'}`),
                        ),
                        h('div', { style: { fontSize: '12.5px', lineHeight: 1.55 } },
                          `确认问题：${activeTicket.pendingConfirmation?.question || ''}`),
                        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
                          (activeTicket.pendingConfirmation?.options || []).map((opt, oi) => h('span', {
                            key: oi,
                            className: 'sre-badge',
                            'data-tone': 'info',
                          }, `选项 ${oi + 1}：${opt}`)),
                        ),
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                          h('span', { className: 'sre-muted' },
                            '💡 需求方在飞书卡片点击按钮或直接回复文字后，确认结果将自动回流至本对话并实时更新执行方案。'),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            disabled: busy,
                            onClick: () => setOpenConfirmComposers({ ...openConfirmComposers, [activeTicket.id]: !openConfirmComposers[activeTicket.id] }),
                          }, openConfirmComposers[activeTicket.id] ? '收起修改' : '🔄 修改并重发确认项'),
                        ),
                        openConfirmComposers[activeTicket.id] ? h('div', { style: { display: 'grid', gap: '7px', paddingTop: '6px', borderTop: '0.5px solid var(--dsw-alias-border-l1)' } },
                          h('textarea', {
                            className: 'sre-textarea',
                            value: currentConfirmQuestion,
                            onChange: e => setConfirmQuestionDrafts({ ...confirmQuestionDrafts, [draftKey]: e.target.value }),
                          }),
                          h('input', {
                            className: 'sre-input',
                            placeholder: '确认按钮选项（逗号分隔）',
                            value: currentConfirmOptions,
                            onChange: e => setConfirmOptionsDrafts({ ...confirmOptionsDrafts, [draftKey]: e.target.value }),
                          }),
                          h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-primary',
                              disabled: busy,
                              onClick: () => void onSendRequesterConfirmation(activeTicket),
                            }, '📨 重新发送确认卡片给需求方')),
                        ) : null,
                      ) : null,

                      // Interactive Requester Confirmation Composer (`📨 向需求方发送确认项`) during `plan_ready`
                      activeTicket && activeTicket.status === 'plan_ready' && showReqConfirmComposer ? h('div', { className: 'sre-req-confirm-box' },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                          h('strong', { style: { fontSize: '13px' } },
                            aiReqConfirm ? '📨 智能体建议先向需求提出方确认以下事项' : '📨 向飞书需求提出方发送确认卡片'),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn',
                            onClick: () => setOpenConfirmComposers({ ...openConfirmComposers, [activeTicket.id]: false }),
                          }, '暂不发确认'),
                        ),
                        h('div', { className: 'sre-field' },
                          h('label', null, '发给需求方的确认说明 / 问题：'),
                          h('textarea', {
                            className: 'sre-textarea',
                            style: { minHeight: '54px' },
                            value: currentConfirmQuestion,
                            onChange: e => setConfirmQuestionDrafts({ ...confirmQuestionDrafts, [draftKey]: e.target.value }),
                          }),
                        ),
                        h('div', { className: 'sre-field' },
                          h('label', null, '飞书卡片可点击确认按钮（用逗号分隔 2~5 个选项，需求方也可直接打字回复）：'),
                          h('input', {
                            className: 'sre-input',
                            value: currentConfirmOptions,
                            onChange: e => setConfirmOptionsDrafts({ ...confirmOptionsDrafts, [draftKey]: e.target.value }),
                          }),
                        ),
                        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } },
                          h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-primary',
                            style: { fontWeight: 600 },
                            disabled: busy || chatSending,
                            onClick: () => void onSendRequesterConfirmation(activeTicket),
                          }, '📨 发送飞书确认卡片给需求方'),
                        ),
                      ) : null,

                      // STAGE 3 GATE: Structured Solution Plan & Human Confirm Execute Button (`plan_ready`)
                      activeTicket && activeTicket.status === 'plan_ready' && activePlan ? h('div', { className: 'sre-solution-box' },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                          h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' } },
                            h('strong', { style: { fontSize: '13px' } }, '📋 待确认解决方案'),
                            activeTicket.pendingConfirmation?.status === 'answered'
                              ? h('span', { className: 'sre-badge', 'data-tone': 'ok' },
                                  `✅ 需求方已确认：${String(activeTicket.pendingConfirmation.answerSummary || '').slice(0, 32)}`)
                              : null,
                          ),
                          h('span', { className: 'sre-badge', 'data-tone': activePlanCommands.length > 0 ? 'warn' : 'ok' },
                            activePlanCommands.length > 0
                              ? `含 ${activePlanCommands.length} 项待执行命令`
                              : '纯只读核查结论（无状态变更命令）'),
                        ),
                        h('div', { style: { fontSize: '12.5px', fontWeight: 500 } }, `方案摘要：${activePlan.summary}`),

                        activePlanCommands.length > 0
                          ? h('div', { style: { display: 'grid', gap: '6px' } },
                            activePlanCommands.map((cmd, ci) => h('div', { key: ci, style: { display: 'grid', gap: '3px' } },
                              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px' } },
                                h('span', null, `步骤 ${ci + 1}：${cmd.reason || '执行工单操作'}`),
                                h('span', { className: 'sre-badge', 'data-tone': cmd.riskTier === 'L0_READONLY' ? 'ok' : 'warn' },
                                  humanizeRisk(cmd.riskTier)),
                              ),
                              h('pre', { className: 'sre-md-pre' }, cmd.command))))
                          : null,

                        h('div', { className: 'sre-field' },
                          h('label', null,
                            activeTicket.source === 'feishu'
                              ? '📨 办结后自动回应给飞书需求方工单卡片的结单内容（可编辑微调）：'
                              : '📝 工单归档结论摘要（可编辑微调）：'),
                          h('textarea', {
                            className: 'sre-textarea',
                            style: { minHeight: '56px' },
                            value: currentReplyDraft,
                            onChange: e => setReplyDraftEdits({ ...replyDraftEdits, [draftKey]: e.target.value }),
                          }),
                        ),

                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                          h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
                            (activeTicket.source === 'feishu' || activeTicket.chatId) && !showReqConfirmComposer
                              ? h('button', {
                                  type: 'button',
                                  className: 'sre-btn',
                                  disabled: busy || chatSending,
                                  onClick: () => setOpenConfirmComposers({ ...openConfirmComposers, [activeTicket.id]: true }),
                                }, '📨 发确认项给需求方')
                              : null,
                            activePlanCommands.length > 0
                              ? h('button', {
                                  type: 'button',
                                  className: 'sre-btn',
                                  title: '先在沙箱执行当前命令并将回显输出到对话中，暂不结单归档，便于分步排查与再次向需求方确认',
                                  disabled: busy || chatSending,
                                  onClick: () => void onConfirmExecuteTicket(activeTicket, { keepInteractive: true }),
                                }, '⚡ 执行步骤并继续交互')
                              : null,
                          ),
                          h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-success',
                            style: { padding: '6px 14px', fontSize: '12.5px' },
                            disabled: busy || chatSending,
                            onClick: () => void onConfirmExecuteTicket(activeTicket, { keepInteractive: false }),
                          }, activeTicket.source === 'feishu'
                            ? (activePlanCommands.length > 0 ? '🚀 确认执行并办结回执（归档）' : '📨 确认结论并办结回执（归档）')
                            : (activePlanCommands.length > 0 ? '🚀 确认执行并归档工单' : '📦 确认结论并归档工单')),
                        ),
                      ) : null,

                      // Optimistic in-flight dialog message
                      chatSending ? h(React.Fragment, null,
                        optimisticUserMsg ? h('div', { className: 'sre-user-turn' },
                          h('div', { className: 'sre-user-bubble' }, optimisticUserMsg)) : null,
                        h('div', { className: 'sre-muted' }, '✦ 运维智能体正在思考并更新解决方案…'),
                      ) : null,
                    ),
                ),

                // Pinned Bottom DSH-Style Rounded Composer
                h('div', { className: 'sre-composer-wrap' },
                  h('div', { className: 'sre-composer-box' },
                    h('textarea', {
                      className: 'sre-composer-input',
                      rows: 2,
                      disabled: Boolean(activeTicket && activeMeta?.isPendingReview),
                      placeholder: activeTicket && activeMeta?.isPendingReview
                        ? '请先点击上方「✅ 核实需求并接单」，接单后即可在此与智能体交互调整方案…'
                        : (activeTicket
                            ? '继续在对话中补充要求、追问细节或让智能体调整执行方案（Enter 发送，Shift+Enter 换行）…'
                            : '直接输入运维需求新建交互工单（Enter 发送，Shift+Enter 换行）…'),
                      value: chatInput,
                      onChange: e => setChatInput(e.target.value),
                      onKeyDown: (e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
                          e.preventDefault()
                          void sendDialogMessage()
                        }
                      },
                    }),
                    h('div', { className: 'sre-composer-bar' },
                      h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flexWrap: 'wrap' } },
                        h('button', {
                          type: 'button',
                          className: 'sre-btn',
                          style: { padding: '2px 7px', borderRadius: '999px' },
                          title: '新建工作台对话工单',
                          onClick: () => setSelectedTicketId(''),
                        }, '+'),
                        h('span', { className: 'sre-badge' }, '🛡️ 接单规划 → 确认执行 → 自动回执归档'),
                        currentNode ? h('span', { className: 'sre-badge' }, `🖥 ${currentNode.name}`) : null,
                      ),
                      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 } },
                        h('span', { className: 'sre-muted', style: { fontSize: '11px' } }, `✦ ${activeModelShort}`),
                        h('button', {
                          type: 'button',
                          className: 'sre-send-circle',
                          title: '发送 (Enter)',
                          disabled: chatSending || busy || !chatInput.trim() || Boolean(activeTicket && activeMeta?.isPendingReview),
                          onClick: () => void sendDialogMessage(),
                        }, '↑'),
                      ),
                    ),
                  ),
                ),
              ),

              // ── RIGHT PANE: Feishu Ops Ticket Center (`🎫 运维工单中心`) ──
              h('section', { className: 'sre-tickets-pane', 'aria-label': '飞书运维工单中心' },
                // Ticket Center Header
                h('div', { className: 'sre-dialog-header' },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                    h('strong', { style: { fontSize: '12.5px' } }, '🎫 运维工单'),
                    h('span', { className: 'sre-badge', 'data-tone': feishuBinding.bound ? 'ok' : 'warn' },
                      feishuBinding.bound ? `侦听 ${monitoredTargetsCount} 会话` : '待绑定飞书'),
                  ),
                  h('button', {
                    type: 'button',
                    className: `sre-btn ${feishuBinding.bound ? '' : 'sre-btn-primary'}`,
                    style: { padding: '2px 8px', fontSize: '11px' },
                    onClick: () => setShowFeishuModal(true),
                  }, feishuBinding.bound ? '📱 侦听范围勾选' : '📱 扫码绑定飞书'),
                ),

                // Status Filter Tabs
                h('div', { className: 'sre-ticket-filter-bar' },
                  [
                    { id: 'active', label: '待办', count: counts.pendingReview + counts.inProgress, tone: counts.pendingReview > 0 ? 'warn' : 'info' },
                    { id: 'pending', label: '待接单', count: counts.pendingReview, tone: 'warn' },
                    { id: 'awaiting_requester', label: '待需求方确认', count: counts.awaitingRequester || 0, tone: 'warn' },
                    { id: 'in_progress', label: '方案/执行', count: counts.inProgress, tone: 'info' },
                    { id: 'archived', label: '已归档', count: counts.archived, tone: 'ok' },
                  ].map(f => h('button', {
                    key: f.id,
                    type: 'button',
                    className: 'sre-filter-chip',
                    'data-active': String(ticketFilter === f.id),
                    onClick: () => setTicketFilter(f.id),
                  },
                  h('span', null, f.label),
                  f.count > 0 ? h('span', { className: 'sre-badge', 'data-tone': f.tone }, String(f.count)) : null)),
                ),

                // Scrollable Ticket Cards
                h('div', { className: 'sre-ticket-list' },
                  filteredTickets.length === 0
                    ? h('div', { className: 'sre-muted', style: { margin: 'auto', padding: '22px 14px', textAlign: 'center', lineHeight: 1.65, display: 'grid', gap: '10px' } },
                      h('div', null,
                        ticketFilter === 'archived'
                          ? '暂无已归档工单。工单确认执行并自动回执飞书需求方后将自动归档至此。'
                          : (feishuBinding.bound
                              ? `当前无待办运维工单。正在实时侦听已勾选的 ${monitoredTargetsCount} 个飞书私聊/群聊，识别到运维需求后将自动在此生成工单卡片。`
                              : '尚未绑定飞书或勾选侦听会话。点击下方按钮即可用手机飞书扫码一键绑定并勾选侦听的私聊或群聊。')),
                      !feishuBinding.bound || monitoredTargetsCount === 0
                        ? h('div', null,
                          h('button', {
                            type: 'button',
                            className: 'sre-btn sre-btn-primary',
                            onClick: () => setShowFeishuModal(true),
                          }, feishuBinding.bound ? '☑️ 勾选侦听的私聊与群聊' : '📱 扫码绑定飞书并勾选侦听范围'))
                        : null)
                    : filteredTickets.map((tk) => {
                      const st = getTicketStatusMeta(tk.status, tk)
                      const isSelected = activeTicket?.id === tk.id
                      const rawReq = tk.observedPayload?.observed_text || tk.title
                      const imgCount = tk.observedPayload?.imageKeys?.length || 0
                      const cmdCount = tk.solutionPlan?.commands?.length || 0

                      return h('div', {
                        key: tk.id,
                        className: 'sre-ticket-card',
                        'data-stage': st.stage,
                        'data-selected': String(isSelected),
                        onClick: () => setSelectedTicketId(tk.id),
                      },
                      // Card Row 1: Ticket ID + Source Badge + Status Badge
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                        h('div', { style: { display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 } },
                          h('span', { className: 'sre-mono sre-muted' }, tk.id),
                          h('span', { className: 'sre-badge' },
                            tk.source === 'feishu'
                              ? `${tk.chatType === 'p2p' ? '👤' : '👥'} ${String(tk.chatName || tk.requesterName || '飞书').slice(0, 14)}`
                              : (tk.source === 'cockpit-chat' ? '💬 工作台' : '🔔 监控告警')),
                          imgCount > 0 ? h('span', { className: 'sre-badge', 'data-tone': 'info' }, `🖼️ ${imgCount}图`) : null,
                        ),
                        h('span', { className: 'sre-badge', 'data-tone': st.tone }, `${st.dot} ${st.label}`),
                      ),

                      // Card Row 2: Demand Title & Raw Snippet
                      h('div', { style: { fontSize: '12.5px', fontWeight: 600, lineHeight: 1.4 } }, tk.title),
                      rawReq && rawReq !== tk.title
                        ? h('div', {
                            className: 'sre-muted',
                            style: {
                              fontSize: '11.5px',
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            },
                          }, rawReq)
                        : null,

                      // Card Row 3: Stage-Specific Preview & Actions
                      st.isPendingReview
                        ? h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', paddingTop: '3px', borderTop: '0.5px solid var(--dsw-alias-border-l1)' } },
                          h('span', { className: 'sre-muted sre-mono', style: { fontSize: '10.5px' } },
                            `提单: ${tk.requesterName || '用户'} · ${String(tk.createdAt || '').slice(11, 19)}`),
                          h('div', { style: { display: 'flex', gap: '5px' } },
                            h('button', {
                              type: 'button',
                              className: 'sre-btn',
                              style: { padding: '2px 7px', fontSize: '11px' },
                              disabled: busy,
                              onClick: (e) => { e.stopPropagation(); void onDismissTicket(tk) },
                            }, '忽略'),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-primary',
                              style: { padding: '2px 9px', fontSize: '11px', fontWeight: 600 },
                              disabled: busy,
                              onClick: (e) => { e.stopPropagation(); void onAcceptTicket(tk) },
                            }, '✅ 核实接单'),
                          ))
                        : null,

                      tk.status === 'planning'
                        ? h('div', { className: 'sre-muted', style: { fontSize: '11px' } }, '✦ 正在只读取证并生成解决方案…')
                        : null,

                      tk.status === 'awaiting_requester'
                        ? h('div', { className: 'sre-muted', style: { fontSize: '11px', color: 'var(--dsw-alias-state-warn-primary)' } },
                            `🟡 已发送确认卡片，等待 ${tk.requesterName || '需求方'} 在飞书确认…`)
                        : null,

                      tk.status === 'plan_ready'
                        ? h('div', { style: { display: 'grid', gap: '6px', paddingTop: '4px', borderTop: '0.5px solid var(--dsw-alias-border-l1)' } },
                          h('div', { className: 'sre-muted', style: { fontSize: '11px' } },
                            `📋 方案：${tk.solutionPlan?.summary || '已生成待确认方案'}${cmdCount > 0 ? `（${cmdCount} 条命令）` : ''}`),
                          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                            h('span', { className: 'sre-muted', style: { fontSize: '10.5px' } },
                              isSelected ? '已在左侧展开交互方案' : '点击在左侧对话调整'),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-success',
                              style: { padding: '2px 9px', fontSize: '11px' },
                              disabled: busy,
                              onClick: (e) => { e.stopPropagation(); void onConfirmExecuteTicket(tk) },
                            }, cmdCount > 0 ? '🚀 确认执行并回执' : '📨 确认结论并回执'),
                          ))
                        : null,

                      st.isArchived
                        ? h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '3px', borderTop: '0.5px solid var(--dsw-alias-border-l1)', fontSize: '10.5px' } },
                          h('span', { className: 'sre-muted' },
                            tk.executionSummary?.feishuDelivery?.delivered
                              ? '📨 已自动回应需求方飞书卡片'
                              : (tk.status === 'dismissed' ? '已人工忽略关闭' : '已办结归档')),
                          h('span', { className: 'sre-muted sre-mono' },
                            String(tk.archivedAt || tk.updatedAt || '').slice(11, 19)),
                        )
                        : null)
                    }),
                ),
              ),
            ),
          )
        }

        // ── VIEW 2: Orthogonal Guardrails & SHA-256 Hash-Chain Audit ──────────
        const renderGuardrailsTab = () => {
          const approvals = data?.approvals || []
          const chainStatus = data?.auditChainStatus || { valid: true, totalEvents: 0 }
          const lifecycleEvents = data?.lifecycleEvents || []

          return h('div', { className: 'sre-scroll-page' },
            h('div', { className: 'sre-page-inner' },
              h('div', { className: 'sre-two-col' },
                h('div', { className: 'sre-panel' },
                  h('div', { className: 'sre-panel-head' },
                    h('h2', { className: 'sre-panel-title' }, '🛡️ 受控操作授权记录与门禁'),
                    h('span', { className: 'sre-badge', 'data-tone': pendingApprovals > 0 ? 'warn' : 'ok' },
                      `${pendingApprovals} 待确认`),
                  ),
                  h('div', { style: { display: 'grid', gap: '9px' } },
                    approvals.length === 0
                      ? h('div', { className: 'sre-muted' }, '当前无挂起审批项。工单确认执行签发的一次性 V2 HMAC 授权令牌均自动留痕于此。')
                      : approvals.map(apr => h('div', { key: apr.id, className: 'sre-ticket-card', style: { cursor: 'default' } },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
                          h('strong', { style: { fontSize: '12px' } }, `${apr.id} · ${apr.targetRef}`),
                          h('span', {
                            className: 'sre-badge',
                            'data-tone': apr.status === 'approved' ? 'ok' : ((apr.status === 'pending' || apr.status === 'awaiting_second_approver') ? 'warn' : 'err'),
                          }, `${humanizeRisk(apr.riskTier)} · ${apr.status}`),
                        ),
                        h('div', { style: { fontSize: '12px' } }, `操作目的：${apr.reason}`),
                        h('pre', { className: 'sre-md-pre' }, apr.command),
                        (apr.status === 'pending' || apr.status === 'awaiting_second_approver')
                          ? h('div', { style: { display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' } },
                            h('input', {
                              className: 'sre-input',
                              style: { flex: '1 1 160px' },
                              placeholder: '可选：审批备注或驳回指点意见',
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
                            }, '✅ 批准执行'),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-danger',
                              disabled: busy,
                              onClick: () => handleAction('驳回操作', async () => {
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
                    h('h2', { className: 'sre-panel-title' }, '⛓️ SHA-256 哈希链不可抵赖审计账本'),
                    h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
                      h('span', { className: 'sre-badge', 'data-tone': chainStatus.valid ? 'ok' : 'err' },
                        chainStatus.valid ? `哈希链完整 (${chainStatus.totalEvents})` : '⚠️ 校验异常'),
                      h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        disabled: busy,
                        onClick: () => handleAction('归档今日审计账本', async () => {
                          const r = await callRpc('archive-audit', {})
                          return `已归档 ${r.archived.manifest.eventCount} 条记录`
                        }),
                      }, '归档 JSONL'),
                    ),
                  ),
                  h('div', { style: { display: 'grid', gap: '7px', maxHeight: '520px', overflowY: 'auto' } },
                    lifecycleEvents.map(ev => h('div', { key: ev.seq, className: 'sre-ticket-card', style: { cursor: 'default' } },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px' } },
                        h('strong', null, `#${ev.seq} ${ev.action}`),
                        h('span', { className: 'sre-muted sre-mono' }, `${ev.actor.id} · ${String(ev.createdAt || '').slice(11, 19)}`),
                      ),
                      h('div', { className: 'sre-muted sre-mono' },
                        `对象=${ev.target.ref || '-'} · 哈希=${ev.hash.slice(0, 16)}…`),
                    )),
                  ),
                ),
              ),
            ),
          )
        }

        // ── VIEW 3: Config & Distilled Memory ─────────────────────────────────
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

          return h('div', { className: 'sre-scroll-page' },
            h('div', { className: 'sre-page-inner' },
              h('div', { className: 'sre-panel' },
                h('div', { className: 'sre-panel-head' },
                  h('h2', { className: 'sre-panel-title' }, '1. 运维智能体模型自选、独立 DSH 工作区与巡检策略'),
                ),
                h('div', { className: 'sre-form-grid' },
                  h('div', { className: 'sre-field' },
                    h('label', null, '驾驶舱专属多模态/推理模型'),
                    h('select', {
                      className: 'sre-select',
                      value: currentModelValue,
                      onChange: e => onQuickModelChange(e.target.value),
                    }, modelOptions.map(opt => h('option', { key: opt.value, value: opt.value }, opt.label))),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '工单转 DSH 会话的独立工作目录'),
                    h('input', {
                      className: 'sre-input',
                      placeholder: data?.opsWorkspaceDir || '默认 ~/.dsh/ops-workspaces/feishu-ops',
                      value: draftSettings.opsWorkspaceDir || '',
                      onChange: e => setDraftSettings({ ...draftSettings, opsWorkspaceDir: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '接单时自动准备独立目录 DSH 会话'),
                    h('select', {
                      className: 'sre-select',
                      value: draftSettings.autoCreateDshSession === false ? 'off' : 'on',
                      onChange: e => setDraftSettings({ ...draftSettings, autoCreateDshSession: e.target.value !== 'off' }),
                    },
                    h('option', { value: 'on' }, '开启 — 接单即准备独立目录会话（推荐）'),
                    h('option', { value: 'off' }, '按需 — 点击打开 DSH 会话时再创建')),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '外部监控告警与静默巡检准入模式'),
                    h('select', {
                      className: 'sre-select',
                      value: draftSettings.admissionMode,
                      onChange: e => setDraftSettings({ ...draftSettings, admissionMode: e.target.value }),
                    },
                    h('option', { value: 'off' }, 'off — 仅处理飞书侦听工单'),
                    h('option', { value: 'observe' }, 'observe — 观察模式（生成待核实工单）'),
                    h('option', { value: 'auto' }, 'auto — 自动初筛诊断模式')),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '已勾选侦听群内未 @ 消息自动识别需求建单'),
                    h('select', {
                      className: 'sre-select',
                      value: feishu.demandAutoAdmit === false ? 'off' : 'on',
                      onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, demandAutoAdmit: e.target.value !== 'off' } }),
                    },
                    h('option', { value: 'on' }, '开启 — 闲聊自动过滤，运维需求自动生成待核实工单'),
                    h('option', { value: 'off' }, '关闭 — 群内仅 @机器人 时生成工单（私聊不受影响）')),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '静默巡检周期（秒） / 告警 Token'),
                    h('div', { style: { display: 'flex', gap: '8px' } },
                      h('input', {
                        type: 'number',
                        min: 30,
                        className: 'sre-input',
                        style: { width: '90px' },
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

              h('div', { className: 'sre-two-col' },
                h('div', { className: 'sre-panel' },
                  h('div', { className: 'sre-panel-head' },
                    h('h2', { className: 'sre-panel-title' }, '2. 独立容器 / VM 沙箱节点'),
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
                  h('div', { style: { display: 'grid', gap: '9px' } },
                    sbs.map((sb, idx) => h('div', { key: sb.id, className: 'sre-ticket-card', style: { cursor: 'default' } },
                      h('div', { className: 'sre-form-grid' },
                        h('div', { className: 'sre-field' },
                          h('label', null, '节点名称'),
                          h('input', { className: 'sre-input', value: sb.name, onChange: e => updateSandboxRow(idx, { name: e.target.value }) }),
                        ),
                        h('div', { className: 'sre-field' },
                          h('label', null, '形态'),
                          h('select', { className: 'sre-select', value: sb.kind, onChange: e => updateSandboxRow(idx, { kind: e.target.value }) },
                            h('option', { value: 'container' }, '容器 Container'),
                            h('option', { value: 'vm' }, '虚拟机 VM')),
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
                    h('h2', { className: 'sre-panel-title' }, '3. 飞书绑定与高级凭证配置'),
                    h('div', { style: { display: 'flex', gap: '6px' } },
                      h('button', {
                        type: 'button',
                        className: 'sre-btn sre-btn-primary',
                        onClick: () => setShowFeishuModal(true),
                      }, '📱 扫码绑定与勾选侦听'),
                      h('button', {
                        type: 'button',
                        className: 'sre-btn',
                        disabled: busy,
                        onClick: () => handleAction('发送飞书连通性测试卡片', async () => {
                          const r = await callRpc('test-feishu', {})
                          return r.delivered ? `已通过 ${r.channel} 送达飞书` : `演练完成 (${r.channel})`
                        }),
                      }, '测试卡片'),
                    ),
                  ),
                  h('div', { className: 'sre-form-grid' },
                    h('div', { className: 'sre-field' },
                      h('label', null, 'App ID（扫码后自动填入）'),
                      h('input', { className: 'sre-input', placeholder: 'cli_xxx', value: feishu.appId || '', onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, appId: e.target.value } }) }),
                    ),
                    h('div', { className: 'sre-field' },
                      h('label', null, 'App Secret（扫码后自动填入）'),
                      h('input', { type: 'password', className: 'sre-input', value: feishu.appSecret || '', onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, appSecret: e.target.value } }) }),
                    ),
                    h('div', { className: 'sre-field' },
                      h('label', null, '事件接收通道'),
                      h('select', {
                        className: 'sre-select',
                        value: feishu.wsEnabled ? 'ws' : 'webhook',
                        onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, wsEnabled: e.target.value === 'ws' } }),
                      },
                      h('option', { value: 'ws' }, 'WebSocket 长连接（推荐 · 免公网 IP）'),
                      h('option', { value: 'webhook' }, 'HTTP Webhook 回调模式')),
                    ),
                    h('div', { className: 'sre-field' },
                      h('label', null, 'Webhook Verification Token（仅 Webhook 模式需填）'),
                      h('input', { className: 'sre-input', value: feishu.verificationToken || '', onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, verificationToken: e.target.value } }) }),
                    ),
                  ),
                  h('div', { style: { marginTop: '12px' } },
                    h('button', {
                      type: 'button',
                      className: 'sre-btn sre-btn-primary',
                      disabled: busy,
                      onClick: () => handleAction('保存全部配置', async () => {
                        const saved = await callRpc('save-settings', { patch: draftSettings })
                        setDraftSettings(saved)
                        return '配置已持久化生效'
                      }),
                    }, '保存全部配置'),
                  ),
                ),
              ),

              h('div', { className: 'sre-panel' },
                h('div', { className: 'sre-panel-head', style: { marginBottom: showMemoryDrawer ? '10px' : 0 } },
                  h('div', { className: 'sre-panel-title' },
                    h('span', null, '🧠 环境拓扑记忆、运维铁律与预案库'),
                    h('span', { className: 'sre-badge' },
                      `拓扑 ${targets.length} · 铁律 ${learning.envFacts.length} · 案例 ${learning.cases.length} · SOP ${learning.runbooks.length}`),
                    pendingFacts.length > 0
                      ? h('span', { className: 'sre-badge', 'data-tone': 'warn' }, `${pendingFacts.length} 待确认`)
                      : null,
                  ),
                  h('button', {
                    type: 'button',
                    className: 'sre-btn',
                    onClick: () => setShowMemoryDrawer(!showMemoryDrawer),
                  }, showMemoryDrawer ? '收起' : '展开管理'),
                ),
                showMemoryDrawer ? h('div', { className: 'sre-two-col' },
                  h('div', { style: { display: 'grid', gap: '7px' } },
                    pendingFacts.map(fc => h('div', { key: fc.id, className: 'sre-ticket-card', style: { cursor: 'default' } },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
                        h('strong', { style: { fontSize: '12px' } }, `${fc.subjectName} · ${fc.factKey} = ${JSON.stringify(fc.factValue)}`),
                        h('span', { className: 'sre-badge', 'data-tone': 'warn' }, fc.status),
                      ),
                      h('div', { style: { display: 'flex', gap: '6px' } },
                        h('button', {
                          type: 'button',
                          className: 'sre-btn sre-btn-primary',
                          onClick: () => handleAction('确认拓扑记忆', () => callRpc('review-target-fact', { factId: fc.id, decision: 'verify' })),
                        }, '确认采纳'),
                        h('button', {
                          type: 'button',
                          className: 'sre-btn sre-btn-danger',
                          onClick: () => handleAction('忽略候选记忆', () => callRpc('review-target-fact', { factId: fc.id, decision: 'reject' })),
                        }, '忽略'),
                      ),
                    )),
                    learning.envFacts.map(f => h('div', { key: f.id, className: 'sre-ticket-card', style: { cursor: 'default', fontSize: '12px' } }, `📌 ${f.ruleText}`)),
                    targets.map(tg => h('div', { key: tg.id, className: 'sre-ticket-card', style: { cursor: 'default', fontSize: '12px' } },
                      `🗺️ [${tg.kind}] ${tg.name} (${tg.env}) — 别名: ${(tg.aliases || []).join(', ') || '无'}`)),
                  ),
                  h('div', { style: { display: 'grid', gap: '7px', alignContent: 'start' } },
                    h('select', { className: 'sre-select', value: learnKind, onChange: e => setLearnKind(e.target.value) },
                      h('option', { value: 'env_fact' }, '录入运维禁忌铁律 / 环境约定'),
                      h('option', { value: 'case_lesson' }, '录入排障纠偏经验')),
                    learnKind === 'env_fact'
                      ? h('textarea', {
                          className: 'sre-textarea',
                          placeholder: '输入需永久遵循的运维约定…',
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
                        return '已写入运维记忆库'
                      }),
                    }, '保存至记忆库'),
                  ),
                ) : null,
              ),
            ),
          )
        }

        return h('div', { className: 'sre-root' },
          h('style', null, STYLES),

          // Unified Single-Row Top Command Bar (46px)
          h('header', { className: 'sre-topbar' },
            h('div', { className: 'sre-brand' },
              h('button', {
                type: 'button',
                className: 'sre-btn',
                onClick: () => ctx.layout.selectPanel(null),
              }, `← ${t('backToChat')}`),
              h('h1', null, '主动运维驾驶舱'),
              h('span', { className: 'sre-beacon', 'data-status': globalStatus },
                h('span', { className: 'sre-dot' }),
                globalStatusLabel),
              h('div', { className: 'sre-seg-tabs', role: 'tablist' },
                [
                  { id: 'screen', label: t('tabScreen'), badge: counts.pendingReview > 0 ? String(counts.pendingReview) : '', tone: 'warn' },
                  { id: 'guardrails', label: t('tabGuardrails'), badge: pendingApprovals > 0 ? String(pendingApprovals) : '', tone: 'warn' },
                  { id: 'settings', label: t('tabSettings') },
                ].map(tab => h('button', {
                  key: tab.id,
                  type: 'button',
                  role: 'tab',
                  className: 'sre-seg-tab',
                  'aria-selected': String(activeTab === tab.id),
                  onClick: () => setActiveTab(tab.id),
                },
                h('span', null, tab.label),
                tab.badge ? h('span', { className: 'sre-badge', 'data-tone': tab.tone }, tab.badge) : null)),
              ),
            ),

            h('div', { className: 'sre-controls' },
              h('button', {
                type: 'button',
                className: `sre-btn ${feishuBinding.bound ? '' : 'sre-btn-primary'}`,
                onClick: () => setShowFeishuModal(true),
              }, feishuBinding.bound
                ? `🟢 飞书已绑定 (${monitoredTargetsCount})`
                : '📱 扫码绑定飞书'),

              sandboxes.length > 0
                ? h('select', {
                    className: 'sre-select sre-select-compact',
                    'aria-label': '切换目标监控节点',
                    value: currentNode?.id || '',
                    onChange: e => setSelectedSandboxId(e.target.value),
                  }, sandboxes.map(sb => h('option', { key: sb.id, value: sb.id },
                    `🖥 ${sb.name}${sb.online ? '' : ' (离线)'}`)))
                : null,

              h('select', {
                className: 'sre-select sre-select-compact',
                'aria-label': '选择驾驶舱模型',
                value: currentModelValue,
                onChange: e => onQuickModelChange(e.target.value),
              }, modelOptions.map(opt => h('option', { key: opt.value, value: opt.value }, `✦ ${opt.label}`))),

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
                onClick: () => handleAction('静默巡检', async () => {
                  const r = await callRpc('run-patrol', {})
                  return r.healthy ? '巡检通过：全部黄金指标正常' : `巡检发现 ${r.breaches.length} 项越界`
                }),
              }, t('runPatrol')),
              h('button', {
                type: 'button',
                className: 'sre-btn',
                disabled: busy,
                onClick: () => handleAction('演练告警', async () => {
                  const r = await callRpc('simulate-alert', {
                    sandboxId: currentNode?.id,
                    title: 'Alertmanager: /var/log 日志空间快速增长告警',
                  })
                  if (r.ticketId) setSelectedTicketId(r.ticketId)
                  return r.observeRecorded
                    ? `已生成待核实工单 ${r.ticketId}`
                    : `已接单处置 (${r.ticketId})`
                }),
              }, t('simAlert')),
            ),
          ),

          // Non-shifting floating toast
          notice ? h('div', { className: 'sre-toast' },
            h('span', null, notice),
            h('button', { type: 'button', className: 'sre-btn', style: { padding: '1px 6px', fontSize: '10.5px' }, onClick: () => setNotice('') }, '×'),
          ) : null,

          // Feishu QR Binding & Monitored Chat Checkbox Scope Modal
          renderFeishuScopeModal(),

          // Postmortem Modal Overlay
          postmortemPreview ? h('div', { className: 'sre-modal-backdrop', onClick: () => setPostmortemPreview(null) },
            h('div', { className: 'sre-modal-card', onClick: e => e.stopPropagation() },
              h('div', { className: 'sre-dialog-header' },
                h('strong', { style: { fontSize: '13px' } }, `📑 事后复盘报告 (${postmortemPreview.bundle?.ticketId || ''})`),
                h('button', { type: 'button', className: 'sre-btn', onClick: () => setPostmortemPreview(null) }, '关闭'),
              ),
              h('div', { style: { padding: '16px 20px', overflowY: 'auto' } },
                h(RichMarkdown, { text: postmortemPreview.markdown || '' })),
            )) : null,

          // Active Viewport Body
          loading && !data
            ? h('div', { className: 'sre-muted', style: { margin: 'auto' } }, '正在连接沙箱同步黄金四大指标与运维工单…')
            : (activeTab === 'screen'
                ? renderScreenTab()
                : (activeTab === 'guardrails' ? renderGuardrailsTab() : renderSettingsTab())),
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
