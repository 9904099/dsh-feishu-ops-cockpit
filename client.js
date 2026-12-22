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
        tabScreen: '态势大屏',
        tabGuardrails: '护栏审计',
        tabSettings: '配置记忆',
      },
      en: {
        navLabel: 'SRE Cockpit',
        backToChat: 'Back',
        refresh: 'Refresh',
        runPatrol: 'Patrol',
        simAlert: 'Drill',
        tabScreen: 'Live Screen',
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

      /* Unified Single-Row Top Command Bar (46px, zero extra vertical bloat) */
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

      /* Compact Segmented Nav Tabs inside Topbar */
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
        max-width: 195px;
        padding: 3px 7px;
        font-size: 11.5px;
      }
      .sre-textarea { min-height: 64px; resize: vertical; }

      /* Badges & Typography */
      .sre-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1.5px 6px;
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

      /* Floating Non-Layout-Shifting Toast */
      .sre-toast {
        position: absolute;
        top: 52px;
        right: 16px;
        z-index: 40;
        max-width: 420px;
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

      /* Single-Screen Telemetry Frame (态势大屏) */
      .sre-screen-viewport {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        padding: 8px 16px 12px;
        gap: 8px;
        overflow: hidden;
      }

      /* Compact Four Golden Signals Ribbon (~72px height) */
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

      /* 1-Line Horizontal Watchboard Pill Bar (replaces tall 2-row widget grid!) */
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

      /* Main Split Workspace: Left DSH Chat Dialog + Right 2-Item Feishu Stream */
      .sre-workspace-split {
        flex: 1;
        min-height: 0;
        display: grid;
        grid-template-columns: minmax(0, 1.44fr) minmax(0, 1fr);
        gap: 12px;
        overflow: hidden;
      }

      /* LEFT PANE: DSH-Style Native Chat Dialog */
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
        max-width: 190px;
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

      /* Scrollable DSH Conversation Canvas (matching 图2) */
      .sre-dialog-messages {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 16px 20px;
        display: flex;
        flex-direction: column;
        gap: 18px;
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

      /* 1-Line Collapsible Thought & Tool Rows (matching 图2) */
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

      /* Native Rich Markdown Typography inside Dialog & Cards */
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
      .sre-md-h {
        font-weight: 650;
        line-height: 1.35;
        margin-top: 2px;
      }
      .sre-md-list {
        margin: 0;
        padding-inline-start: 20px;
        display: grid;
        gap: 4px;
      }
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
        padding: 9px 11px;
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

      /* Inline Approval Card inside Dialog */
      .sre-approval-inline {
        padding: 10px 12px;
        border-radius: 10px;
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, var(--dsw-alias-bg-base));
        display: grid;
        gap: 7px;
      }

      /* Pinned Bottom DSH-Style Rounded Composer (matching 图2) */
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
        min-height: 38px;
        max-height: 96px;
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
        transition: opacity 120ms ease;
      }
      .sre-send-circle:disabled {
        opacity: 0.32;
        cursor: default;
      }

      /* RIGHT PANE: Clean 2-Item-Per-Demand Feishu Stream */
      .sre-stream-pane {
        height: 100%;
        min-height: 0;
        display: flex;
        flex-direction: column;
        border-radius: 12px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        overflow: hidden;
      }
      .sre-stream-list {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 12px 13px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .sre-demand-pair {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding-bottom: 13px;
        border-bottom: 0.5px dashed var(--dsw-alias-border-l1);
      }
      .sre-demand-pair:last-child {
        border-bottom: 0;
        padding-bottom: 0;
      }
      .sre-feishu-user-item {
        padding: 8px 11px;
        border-radius: 9px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
        display: grid;
        gap: 4px;
        cursor: pointer;
      }
      .sre-feishu-card-item {
        margin-inline-start: 14px;
        border-radius: 10px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-base);
        overflow: hidden;
        cursor: pointer;
        transition: border-color 120ms ease;
      }
      .sre-feishu-card-item:hover, .sre-feishu-user-item:hover {
        border-color: color-mix(in srgb, var(--dsw-alias-link) 45%, var(--dsw-alias-border-l1));
      }
      .sre-feishu-card-item[data-selected="true"] {
        border-color: var(--dsw-alias-link);
      }
      .sre-feishu-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 11px;
        font-size: 11.5px;
        font-weight: 600;
        border-bottom: 0.5px solid var(--dsw-alias-border-l1);
      }
      .sre-feishu-card-head[data-tone="ok"] {
        color: var(--dsw-alias-state-success-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, var(--dsw-alias-bg-base));
      }
      .sre-feishu-card-head[data-tone="warn"] {
        color: var(--dsw-alias-state-warn-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, var(--dsw-alias-bg-base));
      }
      .sre-feishu-card-head[data-tone="err"] {
        color: var(--dsw-alias-state-error-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, var(--dsw-alias-bg-base));
      }
      .sre-feishu-card-head[data-tone="info"] {
        color: var(--dsw-alias-link);
        background: color-mix(in srgb, var(--dsw-alias-link) 10%, var(--dsw-alias-bg-base));
      }
      .sre-feishu-card-body {
        padding: 8px 11px;
        display: grid;
        gap: 6px;
      }
      .sre-avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        font-size: 10px;
        font-weight: 600;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
      }

      /* Scrollable Secondary Views (护栏审计 & 配置记忆) inside the 100vh Frame */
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

      /* Modal Overlay for Postmortem Preview */
      .sre-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 60;
        background: rgba(0, 0, 0, 0.48);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
      }
      .sre-modal-card {
        width: min(760px, 94vw);
        max-height: 82vh;
        border-radius: 12px;
        border: 0.5px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
        background: var(--dsw-alias-bg-base);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        box-shadow: 0 16px 42px rgba(0, 0, 0, 0.36);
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
      if (tier === 'L2_HIGH_RISK') return '需人工确认'
      if (tier === 'L1_CONTROLLED') return '低风险受控'
      return '只读检查'
    }

    /**
     * Separate any `<think>...</think>` or leaked English tool-planning monologue
     * (including historical tickets already stored in SQLite!) out of visible prose.
     */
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

      // Clean leading English scratchpad before `Summary of findings:` / Chinese summary
      const summaryLeadMatch = text.match(/^([\s\S]{15,600}?\bHmm,\b[\s\S]*?)\n+(Summary of findings:|排查结论[:：]|结论[:：])/i)
      if (summaryLeadMatch) {
        reasonParts.push(summaryLeadMatch[1].trim())
        text = text.slice(summaryLeadMatch[1].length).trim()
        text = text.replace(/^Summary of findings:\s*/i, '**排查结论**\n')
      }

      // Clean trailing English tool-planning monologue (`I should:\n - distill_ops_knowledge...`)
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

    /**
     * Safe inline Markdown parser -> React elements (`**bold**`, `` `code` ``, `[text](https://...)`).
     */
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

    /**
     * Pure-React Native Markdown Renderer (supports fenced code blocks, GFM pipe tables,
     * headings, ordered/unordered lists, blockquotes, bold, and inline code pills).
     */
    function RichMarkdown({ text, compact = false, maxBlocks = 0 }) {
      const raw = String(text ?? '').trim()
      if (!raw) return null

      const lines = raw.replace(/\r\n/g, '\n').split('\n')
      const blocks = []
      let i = 0

      while (i < lines.length) {
        const line = lines[i]
        const trimmed = line.trim()

        if (!trimmed) {
          i++
          continue
        }

        // 1. Fenced code block ```lang ... ```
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

        // 2. GFM Pipe Table `| a | b |\n|---|---|\n| 1 | 2 |`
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

        // 3. Heading `#`, `##`, `###`, `####`
        const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
        if (hMatch) {
          const lvl = hMatch[1].length
          const fs = compact ? '12.5px' : (lvl === 1 ? '15px' : (lvl === 2 ? '14px' : '13.5px'))
          blocks.push(h('div', { key: `h-${blocks.length}`, className: 'sre-md-h', style: { fontSize: fs } },
            renderInlineMarkdown(hMatch[2], `hd-${blocks.length}`)))
          i++
          continue
        }

        // 4. Blockquote `> ...`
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

        // 5. Unordered list `- `, `* `, `• `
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

        // 6. Ordered list `1. `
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

        // 7. Regular paragraph (collect consecutive plain lines)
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

    /**
     * Hydrate clean DSH-style conversation turns for any ticket (new multi-turn or legacy single-turn).
     */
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
      const turns = [
        {
          id: `u-${ticket.id}`,
          role: 'user',
          text: userText,
          createdAt: ticket.createdAt,
        },
      ]

      const rawAssistant = ticket.diagnosis?.rootCause || ticket.diagnosis?.summary || ticket.diagnosis?.note || ''
      if (rawAssistant || (ticket.diagnosis?.executedSteps || []).length > 0 || ticket.diagnosis?.approvalId) {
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

    /**
     * Clean legacy stream card text so even pre-upgrade DB records render crisp conclusions
     * without raw `** 📌 现场态势摘要**`, `[飞书主动运维排障报告...]`, or leaked CoT.
     */
    function cleanStreamConclusionText(rawCardText, linkedTicket) {
      if (linkedTicket) {
        if (linkedTicket.status === 'queued' || linkedTicket.status === 'running') {
          return `正在排查：${linkedTicket.title}`
        }
        if (linkedTicket.status === 'awaiting_approval') {
          const reason = linkedTicket.diagnosis?.proposedAction?.reason || linkedTicket.diagnosis?.summary || '需要人工确认一项受控操作后继续'
          const cleaned = splitProseAndLeakedReasoning(reason).visibleText
          return cleaned.slice(0, 220)
        }
        const diagProse = linkedTicket.diagnosis?.rootCause || linkedTicket.diagnosis?.summary || ''
        if (diagProse) {
          return splitProseAndLeakedReasoning(diagProse).visibleText.slice(0, 320)
        }
      }

      let txt = String(rawCardText ?? '')
      txt = txt.replace(/^\[[^\]]+\]\s*/gm, '')
      txt = txt.replace(/```[\s\S]*?```/g, '')
      txt = txt.replace(/\*\*\s*[📌🎯🔎🛡️✅❌]+\s*[^*\n]+\*\*/g, '')
      txt = splitProseAndLeakedReasoning(txt).visibleText
      return txt.trim().slice(0, 280) || '处理完成'
    }

    /**
     * Build the strict 2-Item-Per-Demand Feishu Stream:
     * Each Feishu demand produces strictly:
     *   [1] 用户提需求 (`inbound`)
     *   [2] 唯一回复卡片 (`outbound`, evolving in-place from 排查中 -> 待确认 -> 最终结论)
     */
    function buildFeishuDemandPairs(feishuMessages = [], ticketsById = {}) {
      const latestOutboundByTicket = {}
      for (const msg of feishuMessages) {
        if (msg.direction === 'outbound' && msg.ticketId) {
          latestOutboundByTicket[msg.ticketId] = msg
        }
      }

      const pairs = []
      const seenTickets = new Set()

      for (const msg of feishuMessages) {
        if (msg.direction !== 'inbound') continue
        if (msg.agentAction === 'silent' || msg.agentAction === 'command') continue

        const tk = msg.ticketId ? ticketsById[msg.ticketId] : null
        if (msg.ticketId) seenTickets.add(msg.ticketId)
        const outMsg = msg.ticketId ? latestOutboundByTicket[msg.ticketId] : null

        let cardStage = { label: '🔍 排查中', tone: 'info' }
        if (tk) {
          if (tk.status === 'awaiting_approval') {
            cardStage = { label: '🛡️ 待人工确认', tone: 'warn' }
          } else if (tk.status === 'resolved') {
            const sev = tk.diagnosis?.severity || 'normal'
            cardStage = sev === 'critical'
              ? { label: '🔴 故障结论', tone: 'err' }
              : (sev === 'warning' ? { label: '🟠 异常结论', tone: 'warn' } : { label: '✅ 最终结论', tone: 'ok' })
          } else if (tk.status === 'failed') {
            cardStage = { label: '❌ 排查异常', tone: 'err' }
          }
        } else if (outMsg?.agentAction === 'awaiting_approval' || msg.agentAction === 'awaiting_approval') {
          cardStage = { label: '🛡️ 待人工确认', tone: 'warn' }
        } else if (outMsg) {
          cardStage = { label: '✅ 最终结论', tone: 'ok' }
        }

        const conclusionText = cleanStreamConclusionText(outMsg?.contentText || '', tk)

        pairs.push({
          id: msg.id,
          ticketId: msg.ticketId || '',
          dshSessionId: tk?.dshSessionId || msg.dshSessionId || '',
          userMessage: msg,
          replyCard: (tk || outMsg) ? {
            stage: cardStage,
            summaryText: conclusionText,
            updatedAt: tk?.updatedAt || outMsg?.createdAt || msg.createdAt,
          } : null,
        })
      }

      // Also include any Feishu-sourced tickets whose inbound message aged out of the 60-msg window
      for (const tk of Object.values(ticketsById)) {
        if (tk.source !== 'feishu' || tk.status === 'silent_ignored' || seenTickets.has(tk.id)) continue
        const sev = tk.diagnosis?.severity || 'normal'
        const stage = tk.status === 'awaiting_approval'
          ? { label: '🛡️ 待人工确认', tone: 'warn' }
          : (tk.status === 'resolved'
              ? (sev === 'critical' ? { label: '🔴 故障结论', tone: 'err' } : (sev === 'warning' ? { label: '🟠 异常结论', tone: 'warn' } : { label: '✅ 最终结论', tone: 'ok' }))
              : { label: '🔍 排查中', tone: 'info' })
        pairs.push({
          id: `pair-${tk.id}`,
          ticketId: tk.id,
          dshSessionId: tk.dshSessionId || '',
          userMessage: {
            id: `in-${tk.id}`,
            senderName: tk.senderId || '飞书用户',
            contentText: tk.observedPayload?.observed_text || tk.title,
            imageKeys: tk.observedPayload?.imageKeys || [],
            createdAt: tk.createdAt,
          },
          replyCard: {
            stage,
            summaryText: cleanStreamConclusionText('', tk),
            updatedAt: tk.updatedAt,
          },
        })
      }

      return pairs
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
        const [selectedTicketId, setSelectedTicketId] = useState(null) // null = auto-pick latest, '' = New Chat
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
        const [learnForm, setLearnForm] = useState({
          ruleText: '',
          symptom: '',
          rootCause: '',
          humanCorrection: '',
        })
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

        useEffect(() => {
          if (!notice) return undefined
          const timer = setTimeout(() => setNotice(''), 4500)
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
                prompt: `协同处理运维单 ${res.ticketId || ticketId}（独立工作目录：${res.workspacePath}），请先读取 incidents/${res.ticketId || ticketId}.md 与 ops_cockpit_read。`,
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
        const effectiveTicketId = selectedTicketId === null
          ? (allTickets[0]?.id || '')
          : selectedTicketId
        const activeTicket = effectiveTicketId ? (ticketsById[effectiveTicketId] || null) : null
        const activeTurns = buildDialogTurnsForTicket(activeTicket)

        useEffect(() => {
          const el = dialogScrollRef.current
          if (el) {
            el.scrollTop = el.scrollHeight
          }
        }, [effectiveTicketId, activeTurns.length, chatSending])

        const cockpit = data?.cockpit
        const sandboxes = data?.sandboxStates || []
        const currentNode = sandboxes.find(s => s.id === selectedSandboxId) || sandboxes[0] || null
        const metrics = currentNode?.snapshot?.metrics || {}
        const history = currentNode?.history || []
        const pendingApprovals = data?.pendingApprovalsCount || 0
        const approvalsById = Object.fromEntries((data?.approvals || []).map(a => [a.id, a]))
        const modelCatalog = data?.modelCatalog || { providers: [], cockpitModel: { mode: 'default' } }

        const rttMs = Number(metrics['golden.rtt_ms'] ?? metrics['golden.latency_ms'] ?? 0)
        const errorSignals = Number(metrics['golden.error_signals'] ?? 0)
        const satMax = Number(metrics['golden.saturation_pct'] ?? 0)
        let globalStatus = 'nominal'
        let globalStatusLabel = '核心平稳'
        if (!currentNode?.online || errorSignals > 0 || satMax >= 90 || allTickets.some(tk => tk.status !== 'resolved' && tk.diagnosis?.severity === 'critical')) {
          globalStatus = 'critical'
          globalStatusLabel = !currentNode?.online ? '节点离线' : '异常活跃'
        } else if (pendingApprovals > 0 || satMax >= 75 || rttMs >= 300) {
          globalStatus = 'warning'
          globalStatusLabel = pendingApprovals > 0 ? `${pendingApprovals} 项待确认` : '负载偏高'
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

        // ── VIEW 1: Single-Screen SRE Cockpit + Left DSH Chat Dialog + Right 2-Item Feishu Stream ──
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

          const demandPairs = buildFeishuDemandPairs(data?.feishuMessages || [], ticketsById)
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
                      `僵尸 ${metrics['errors.zombie_procs'] ?? 0} · 失败探针 ${metrics['errors.failed_probes'] ?? 0} · 待批 ${pendingApprovals}`),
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

            // 3. Split Main Workspace: Left DSH Chat Dialog + Right 2-Item Feishu Stream
            h('div', { className: 'sre-workspace-split' },
              // ── LEFT PANE: DSH-Style Native Chat Dialog Workbench (像图2的对话框) ──
              h('section', { className: 'sre-dialog-pane', 'aria-label': '运维智能体对话工作台' },
                // Thread Selector Bar
                h('div', { className: 'sre-dialog-header' },
                  h('div', { className: 'sre-thread-pills' },
                    h('button', {
                      type: 'button',
                      className: 'sre-thread-pill',
                      'data-active': String(!activeTicket),
                      onClick: () => setSelectedTicketId(''),
                    }, '+ 新对话'),
                    allTickets.slice(0, 12).map((tk) => {
                      const dot = tk.status === 'awaiting_approval'
                        ? '🟠'
                        : (tk.diagnosis?.severity === 'critical' && tk.status !== 'resolved' ? '🔴' : '🟢')
                      return h('button', {
                        key: tk.id,
                        type: 'button',
                        className: 'sre-thread-pill',
                        'data-active': String(activeTicket?.id === tk.id),
                        title: `${tk.title} (${tk.id})`,
                        onClick: () => setSelectedTicketId(tk.id),
                      },
                      h('span', { style: { fontSize: '9px' } }, dot),
                      h('span', { className: 'sre-thread-pill-label' }, tk.title))
                    }),
                  ),
                  activeTicket ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 } },
                    h('button', {
                      type: 'button',
                      className: 'sre-btn',
                      title: '生成脱敏事后复盘报告',
                      disabled: busy,
                      onClick: () => handleAction(`生成复盘报告`, async () => {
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

                // Scrollable Chat Conversation Area
                h('div', { className: 'sre-dialog-messages', ref: dialogScrollRef },
                  !activeTicket && !chatSending
                    ? h('div', { style: { margin: 'auto', maxWidth: '480px', textAlign: 'center', display: 'grid', gap: '12px', padding: '16px' } },
                      h('div', { style: { fontSize: '15px', fontWeight: 600 } }, '运维智能体工作台'),
                      h('div', { className: 'sre-muted', style: { lineHeight: 1.6 } },
                        '像日常 DSH 对话一样直接描述运维需求或继续追问。只读检查一步直通，受控变更会在对话内请求您的批准。'),
                      h('div', { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '7px' } },
                        [
                          '检查当前节点黄金四大指标与高负载进程',
                          '查证 tier0.dev 当前解析与 HTTPS 访问是否可用',
                          '排查根分区与日志目录空间占用明细',
                        ].map(q => h('button', {
                          key: q,
                          type: 'button',
                          className: 'sre-btn',
                          onClick: () => void sendDialogMessage(q),
                        }, q)),
                      ),
                    )
                    : activeTurns.map((turn, idx) => {
                      if (turn.role === 'user') {
                        const srcTag = activeTicket?.source === 'feishu' && idx === 0 ? '飞书群' : '工作台'
                        return h('div', { key: turn.id || idx, className: 'sre-user-turn' },
                          h('div', { className: 'sre-user-bubble' }, turn.text),
                          h('span', { className: 'sre-muted sre-mono', style: { fontSize: '10.5px' } },
                            `${String(turn.createdAt || '').slice(11, 16) || '刚刚'} · ${srcTag}`),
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
                        // 1. Collapsed 1-Line Thought Process (`⚛ 思考 · ...`)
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

                        // 2. Clean Rendered Rich Markdown Body
                        h(RichMarkdown, { text: turn.text }),

                        // 3. Collapsed 1-Line Tool Trace (`✦ 工具调用 · ...`)
                        steps.length > 0 ? h('div', null,
                          h('button', {
                            type: 'button',
                            className: 'sre-fold-row',
                            onClick: () => setExpandedTools({ ...expandedTools, [turnKey]: !toolsOpen }),
                          },
                          h('span', null, '✦ 工具调用 ·'),
                          h('span', { className: 'sre-fold-preview' },
                            `已执行 ${okSteps.length || steps.length} 项检查（${firstToolDesc}）`),
                          h('span', { style: { fontSize: '10px' } }, toolsOpen ? '▾' : '▸')),
                          toolsOpen ? h('div', { className: 'sre-fold-body', style: { display: 'grid', gap: '5px' } },
                            steps.map((s, si) => h('div', { key: si, className: 'sre-mono' },
                              `${s.ok === false ? '✕' : '✓'} ${s.reason ? `${s.reason} — ` : ''}${s.command}`,
                              s.stdout ? h('div', { className: 'sre-muted', style: { paddingInlineStart: '14px' } },
                                String(s.stdout).trim().slice(0, 220)) : null))) : null,
                        ) : null,

                        // 4. Clean Inline Confirmation Card (when waiting for human approval)
                        showPendingApproval ? h('div', { className: 'sre-approval-inline' },
                          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                            h('strong', { style: { fontSize: '12.5px' } },
                              turnApproval.requireFourEyes
                                ? `🔒 双人四眼确认 (${(turnApproval.confirmations || []).length}/2)`
                                : `🛡️ 待确认操作 · ${humanizeRisk(turnApproval.riskTier)}`),
                            h('span', { className: 'sre-badge', 'data-tone': 'warn' }, turnApproval.id),
                          ),
                          turnApproval.reason
                            ? h('div', { style: { fontSize: '12.5px' } }, `操作目的：${turnApproval.reason}`)
                            : null,
                          h('pre', { className: 'sre-md-pre' }, turnApproval.command),
                          h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
                            h('input', {
                              className: 'sre-input',
                              style: { flex: '1 1 180px' },
                              placeholder: '可选：补充指点或驳回原因（智能体将即时读取续跑）',
                              value: approvalNotes[turnApproval.id] || '',
                              onChange: e => setApprovalNotes({ ...approvalNotes, [turnApproval.id]: e.target.value }),
                            }),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn sre-btn-success',
                              disabled: busy,
                              onClick: () => handleAction('批准执行并继续排查', async () => {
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
                              onClick: () => handleAction('驳回操作并指点智能体', async () => {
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

                  // Optimistic in-flight message while sending
                  chatSending ? h(React.Fragment, null,
                    optimisticUserMsg ? h('div', { className: 'sre-user-turn' },
                      h('div', { className: 'sre-user-bubble' }, optimisticUserMsg)) : null,
                    h('div', { className: 'sre-muted', style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                      '✦ 运维智能体正在连接沙箱思考与取证…'),
                  ) : null,
                ),

                // Pinned Bottom DSH-Style Rounded Chat Input Composer (matching 图2)
                h('div', { className: 'sre-composer-wrap' },
                  h('div', { className: 'sre-composer-box' },
                    h('textarea', {
                      className: 'sre-composer-input',
                      rows: 2,
                      placeholder: activeTicket
                        ? '继续追问或下达下一步运维指令（Enter 发送，Shift+Enter 换行）…'
                        : '向运维智能体描述排查需求或运维指令（Enter 发送，Shift+Enter 换行）…',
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
                          title: '开启新对话',
                          onClick: () => setSelectedTicketId(''),
                        }, '+'),
                        h('span', { className: 'sre-badge' }, '🛡️ 写操作需确认'),
                        currentNode ? h('span', { className: 'sre-badge' }, `🖥 ${currentNode.name}`) : null,
                      ),
                      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 } },
                        h('span', { className: 'sre-muted', style: { fontSize: '11px' } }, `✦ ${activeModelShort}`),
                        h('button', {
                          type: 'button',
                          className: 'sre-send-circle',
                          title: '发送 (Enter)',
                          disabled: chatSending || busy || !chatInput.trim(),
                          onClick: () => void sendDialogMessage(),
                        }, '↑'),
                      ),
                    ),
                  ),
                ),
              ),

              // ── RIGHT PANE: Clean 2-Item-Per-Demand Feishu Stream (1.用户提需求 -> 2.唯一演进卡片结论) ──
              h('section', { className: 'sre-stream-pane', 'aria-label': '飞书群需求对话流' },
                h('div', { className: 'sre-dialog-header' },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                    h('strong', { style: { fontSize: '12.5px' } }, '💬 飞书群需求流'),
                    h('span', { className: 'sre-badge', 'data-tone': 'info' }, `${demandPairs.length} 组`),
                  ),
                  h('span', { className: 'sre-muted', style: { fontSize: '11px' } },
                    '用户提需求 → 卡片演进结论'),
                ),

                h('div', { className: 'sre-stream-list' },
                  demandPairs.length === 0
                    ? h('div', { className: 'sre-muted', style: { margin: 'auto', padding: '24px 12px', textAlign: 'center', lineHeight: 1.6 } },
                      '等待飞书群运维需求流入… 群内每条运维需求仅呈现「用户原话 + 唯一演进回复卡片（最终结论）」两条清爽记录，闲聊与刷屏日志已自动过滤。')
                    : [...demandPairs].reverse().map((pair) => {
                      const uMsg = pair.userMessage
                      const card = pair.replyCard
                      const isSelected = Boolean(pair.ticketId && activeTicket?.id === pair.ticketId)

                      return h('div', { key: pair.id, className: 'sre-demand-pair' },
                        // Item 1: 用户提需求
                        h('div', {
                          className: 'sre-feishu-user-item',
                          onClick: () => { if (pair.ticketId) setSelectedTicketId(pair.ticketId) },
                        },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                            h('span', { className: 'sre-avatar' }, String(uMsg.senderName || 'U').slice(0, 2).toUpperCase()),
                            h('strong', { style: { fontSize: '12px' } }, uMsg.senderName || '飞书用户'),
                            uMsg.imageKeys?.length > 0
                              ? h('span', { className: 'sre-badge', 'data-tone': 'info' }, `🖼️ ${uMsg.imageKeys.length} 图`)
                              : null,
                          ),
                          h('span', { className: 'sre-muted sre-mono' }, String(uMsg.createdAt || '').slice(11, 19)),
                        ),
                        h('div', { style: { fontSize: '12.5px', lineHeight: 1.5, wordBreak: 'break-word' } }, uMsg.contentText)),

                        // Item 2: 唯一演进回复卡片（原位更新至最终结论）
                        card ? h('div', {
                          className: 'sre-feishu-card-item',
                          'data-selected': String(isSelected),
                          onClick: () => { if (pair.ticketId) setSelectedTicketId(pair.ticketId) },
                        },
                        h('div', { className: 'sre-feishu-card-head', 'data-tone': card.stage.tone },
                          h('span', null, `运维智能体卡片 · ${card.stage.label}`),
                          h('span', { className: 'sre-mono', style: { fontWeight: 400, opacity: 0.85 } },
                            String(card.updatedAt || '').slice(11, 19)),
                        ),
                        h('div', { className: 'sre-feishu-card-body' },
                          h(RichMarkdown, { text: card.summaryText, compact: true, maxBlocks: 4 }),
                          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '3px', borderTop: '0.5px solid var(--dsw-alias-border-l1)' } },
                            h('span', { className: 'sre-muted', style: { fontSize: '10.5px' } },
                              isSelected ? '已在左侧对话框展开' : '点击在左侧对话框继续跟进'),
                            h('button', {
                              type: 'button',
                              className: 'sre-btn',
                              style: { padding: '1px 7px', fontSize: '10.5px' },
                              disabled: busy,
                              onClick: (e) => {
                                e.stopPropagation()
                                void jumpToDshOpsSession({ ticketId: pair.ticketId, feishuRecordId: uMsg.id })
                              },
                            }, pair.dshSessionId ? '↗ 打开 DSH 会话' : '↗ 转 DSH 会话'),
                          ),
                        )) : null,
                      )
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
                    h('h2', { className: 'sre-panel-title' }, '🛡️ 受控操作审批门禁（支持审批后原会话唤醒续跑）'),
                    h('span', { className: 'sre-badge', 'data-tone': pendingApprovals > 0 ? 'warn' : 'ok' },
                      `${pendingApprovals} 待确认`),
                  ),
                  h('div', { style: { display: 'grid', gap: '9px' } },
                    approvals.length === 0
                      ? h('div', { className: 'sre-muted' }, '当前无挂起的受控写操作。只读检查一步直通，写操作在此拦截并等待确认。')
                      : approvals.map(apr => h('div', { key: apr.id, className: 'sre-feishu-user-item', style: { cursor: 'default' } },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
                          h('strong', { style: { fontSize: '12px' } }, `${apr.id} · ${apr.targetRef}`),
                          h('span', {
                            className: 'sre-badge',
                            'data-tone': apr.status === 'approved' ? 'ok' : ((apr.status === 'pending' || apr.status === 'awaiting_second_approver') ? 'warn' : 'err'),
                          }, `${humanizeRisk(apr.riskTier)} · ${apr.status}`),
                        ),
                        h('div', { style: { fontSize: '12px' } }, `操作目的：${apr.reason}`),
                        h('pre', { className: 'sre-md-pre' }, apr.command),
                        apr.snapshotDiff ? h('div', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-link)' } }, `前后快照对比：${apr.snapshotDiff.summary}`) : null,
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
                            }, '✅ 批准并唤醒智能体'),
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
                    h('h2', { className: 'sre-panel-title' }, '⛓️ SHA-256 哈希链审计账本'),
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
                    lifecycleEvents.map(ev => h('div', { key: ev.seq, className: 'sre-feishu-user-item', style: { cursor: 'default' } },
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
                    h('label', null, '飞书需求转 DSH 会话的独立工作目录'),
                    h('input', {
                      className: 'sre-input',
                      placeholder: data?.opsWorkspaceDir || '默认 ~/.dsh/ops-workspaces/feishu-ops',
                      value: draftSettings.opsWorkspaceDir || '',
                      onChange: e => setDraftSettings({ ...draftSettings, opsWorkspaceDir: e.target.value }),
                    }),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '飞书需求自动准备独立目录 DSH 会话'),
                    h('select', {
                      className: 'sre-select',
                      value: draftSettings.autoCreateDshSession === false ? 'off' : 'on',
                      onChange: e => setDraftSettings({ ...draftSettings, autoCreateDshSession: e.target.value !== 'off' }),
                    },
                    h('option', { value: 'on' }, '开启 — 收到需求即准备独立目录会话（推荐）'),
                    h('option', { value: 'off' }, '按需 — 点击打开 DSH 会话时再创建')),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '监控告警与巡检准入模式'),
                    h('select', {
                      className: 'sre-select',
                      value: draftSettings.admissionMode,
                      onChange: e => setDraftSettings({ ...draftSettings, admissionMode: e.target.value }),
                    },
                    h('option', { value: 'off' }, 'off — 仅响应飞书与对话需求'),
                    h('option', { value: 'observe' }, 'observe — 观察模式（记录大屏不推群）'),
                    h('option', { value: 'auto' }, 'auto — 自动排障并推送飞书卡片')),
                  ),
                  h('div', { className: 'sre-field' },
                    h('label', null, '群内未 @ 消息智能识别运维需求'),
                    h('select', {
                      className: 'sre-select',
                      value: feishu.demandAutoAdmit === false ? 'off' : 'on',
                      onChange: e => setDraftSettings({ ...draftSettings, feishu: { ...feishu, demandAutoAdmit: e.target.value !== 'off' } }),
                    },
                    h('option', { value: 'on' }, '开启 — 闲聊自动静音过滤，运维需求主动接单'),
                    h('option', { value: 'off' }, '关闭 — 仅 @机器人 或私聊才接单')),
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
                    sbs.map((sb, idx) => h('div', { key: sb.id, className: 'sre-feishu-user-item', style: { cursor: 'default' } },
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
                    pendingFacts.map(fc => h('div', { key: fc.id, className: 'sre-feishu-user-item', style: { cursor: 'default' } },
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
                    learning.envFacts.map(f => h('div', { key: f.id, className: 'sre-feishu-user-item', style: { cursor: 'default', fontSize: '12px' } }, `📌 ${f.ruleText}`)),
                    targets.map(tg => h('div', { key: tg.id, className: 'sre-feishu-user-item', style: { cursor: 'default', fontSize: '12px' } },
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
                  { id: 'screen', label: t('tabScreen') },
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
                className: 'sre-btn sre-btn-primary',
                disabled: busy,
                onClick: () => handleAction('演练告警', async () => {
                  const r = await callRpc('simulate-alert', {
                    sandboxId: currentNode?.id,
                    title: 'Alertmanager: /var/log 日志空间快速增长告警',
                  })
                  if (r.ticketId) setSelectedTicketId(r.ticketId)
                  return r.observeRecorded
                    ? `已记录候选单 ${r.ticketId}`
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
            ? h('div', { className: 'sre-muted', style: { margin: 'auto' } }, '正在连接沙箱同步黄金四大指标与实时对话…')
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
