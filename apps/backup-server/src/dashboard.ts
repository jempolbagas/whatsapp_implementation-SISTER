export function renderBackupDashboardHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Backup Storage Console | wa-sister</title>
  <style>
    :root {
      /* Deep Ink Pine Header & Brand Surfaces */
      --bg-header: #0E221D;
      --bg-header-hover: #17332C;
      --header-border: #203D35;
      --header-text: #F2F7F5;
      --header-muted: #98B1A9;

      /* Architectural Alabaster & Workspace Surfaces */
      --bg-canvas: #F4F6F5;
      --bg-surface: #FFFFFF;
      --bg-subtle: #EAEFED;
      --border: #D9E2DE;
      --border-strong: #B4C2BC;

      /* Ink Text (WCAG AA >= 4.5:1) */
      --text-primary: #101A17;
      --text-secondary: #4B5D56;

      /* Signal Pine Accent */
      --accent: #0F6B4E;
      --accent-hover: #0B553E;

      /* Semantic Status Colors */
      --success: #0D5C40;
      --success-bg: #ECFDF5;
      --success-border: #A7E7CB;

      --danger: #B42318;
      --danger-bg: #FEF3F2;
      --danger-border: #FBCBC7;

      --warning: #92400E;
      --warning-bg: #FFFBEB;
      --warning-border: #FDE68A;

      /* Typography: 1 crisp sans family + tabular-nums, 3 body size steps */
      --font-sans: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      --text-heading: 1.0625rem;
      --text-body: 0.9375rem;
      --text-sm: 0.8125rem;

      --radius-sm: 8px;
      --radius-md: 12px;
      --radius-lg: 16px;
      --ease: cubic-bezier(0.22, 1, 0.36, 1);
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      min-block-size: 100%;
      font-family: var(--font-sans);
      font-size: 16px;
      line-height: 1.5;
      color: var(--text-primary);
      background-color: var(--bg-canvas);
      -webkit-font-smoothing: antialiased;
    }

    button, input {
      font: inherit;
      color: inherit;
    }

    button {
      cursor: pointer;
    }

    button:focus-visible,
    input:focus-visible,
    .table-wrapper:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .tabular {
      font-variant-numeric: tabular-nums;
    }

    .visually-hidden:where(:not(:focus-within, :active)) {
      position: absolute !important;
      clip-path: inset(50%) !important;
      overflow: hidden !important;
      width: 1px !important;
      height: 1px !important;
      margin: -1px !important;
      padding: 0 !important;
      border: 0 !important;
      white-space: nowrap !important;
    }

    [hidden] {
      display: none !important;
    }

    /* Header Bar */
    .topbar {
      position: sticky;
      inset-block-start: 0;
      z-index: 10;
      background-color: var(--bg-header);
      color: var(--header-text);
      border-block-end: 1px solid var(--header-border);
    }

    .topbar-inner {
      max-inline-size: 1120px;
      margin-inline: auto;
      padding: 14px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .brand-lockup {
      display: flex;
      align-items: center;
      gap: 12px;
      min-inline-size: 0;
    }

    .brand-mark {
      inline-size: 32px;
      block-size: 32px;
      border-radius: 8px;
      background-color: var(--accent);
      color: #FFFFFF;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .brand-title {
      font-size: 1.125rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--header-text);
      white-space: nowrap;
    }

    .brand-subtitle {
      font-size: var(--text-sm);
      color: var(--header-muted);
      margin-inline-start: 6px;
      font-weight: 400;
    }

    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .poll-toggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: var(--text-sm);
      color: var(--header-text);
      padding: 6px 12px;
      min-block-size: 36px;
      border-radius: var(--radius-sm);
      background-color: var(--bg-header-hover);
      border: 1px solid var(--header-border);
      cursor: pointer;
      user-select: none;
    }

    .poll-toggle input[type="checkbox"] {
      inline-size: 16px;
      block-size: 16px;
      accent-color: #34D399;
      margin: 0;
      cursor: pointer;
    }

    .btn-header {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-block-size: 36px;
      padding: 6px 14px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--header-border);
      background-color: transparent;
      color: var(--header-text);
      font-size: var(--text-sm);
      font-weight: 500;
      transition: background-color 160ms var(--ease), border-color 160ms var(--ease);
    }

    .btn-header:hover:not(:disabled) {
      background-color: var(--bg-header-hover);
      border-color: #2E564B;
    }

    .btn-header:focus-visible {
      outline: 2px solid #34D399;
      outline-offset: 2px;
    }

    /* Main Layout */
    main {
      max-inline-size: 1120px;
      margin-inline: auto;
      padding: 28px 24px 48px;
    }

    /* Unlock Screen */
    .unlock-shell {
      max-inline-size: 460px;
      margin: 48px auto 0;
      background-color: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: 32px;
    }

    .unlock-shell h1 {
      margin: 0 0 8px;
      font-size: 1.5rem;
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.25;
      color: var(--text-primary);
    }

    .unlock-copy {
      margin: 0 0 24px;
      font-size: var(--text-body);
      color: var(--text-secondary);
      max-inline-size: 65ch;
    }

    .field {
      margin-block-end: 18px;
    }

    .field label {
      display: block;
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--text-primary);
      margin-block-end: 4px;
    }

    .field-hint {
      display: block;
      font-size: var(--text-sm);
      color: var(--text-secondary);
      margin-block-end: 8px;
    }

    .password-row {
      display: flex;
      gap: 8px;
    }

    .input-text {
      flex: 1 1 auto;
      min-inline-size: 0;
      min-block-size: 42px;
      padding: 8px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-strong);
      background-color: var(--bg-surface);
      font-size: var(--text-body);
      color: var(--text-primary);
      transition: border-color 160ms var(--ease);
    }

    .input-text:hover {
      border-color: var(--text-secondary);
    }

    /* Buttons */
    .btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-block-size: 42px;
      padding: 10px 18px;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      background-color: var(--accent);
      color: #FFFFFF;
      font-size: var(--text-body);
      font-weight: 600;
      transition: background-color 160ms var(--ease), opacity 160ms var(--ease);
    }

    .btn-primary:hover:not(:disabled) {
      background-color: var(--accent-hover);
    }

    .btn-primary:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-block-size: 36px;
      padding: 6px 12px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background-color: var(--bg-surface);
      color: var(--text-primary);
      font-size: var(--text-sm);
      font-weight: 500;
      transition: background-color 160ms var(--ease), border-color 160ms var(--ease);
    }

    .btn-secondary:hover:not(:disabled) {
      background-color: var(--bg-subtle);
      border-color: var(--text-secondary);
    }

    .btn-secondary:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .btn-restore {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-block-size: 36px;
      padding: 6px 12px;
      border: 1px solid var(--accent);
      border-radius: var(--radius-sm);
      background-color: var(--success-bg);
      color: var(--success);
      font-size: var(--text-sm);
      font-weight: 600;
      transition: background-color 160ms var(--ease), color 160ms var(--ease);
    }

    .btn-restore:hover:not(:disabled) {
      background-color: var(--accent);
      color: #FFFFFF;
    }

    .btn-restore:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .btn-danger {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-block-size: 36px;
      padding: 6px 12px;
      border: 1px solid var(--danger-border);
      border-radius: var(--radius-sm);
      background-color: var(--danger-bg);
      color: var(--danger);
      font-size: var(--text-sm);
      font-weight: 600;
      transition: background-color 160ms var(--ease), border-color 160ms var(--ease), color 160ms var(--ease);
    }

    .btn-danger:hover:not(:disabled) {
      background-color: var(--danger);
      border-color: var(--danger);
      color: #FFFFFF;
    }

    .btn-danger:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .row-actions .btn-primary {
      min-block-size: 36px;
      padding: 6px 12px;
      font-size: var(--text-sm);
    }

    .unlock-submit {
      inline-size: 100%;
    }

    /* Alert & Status Banners */
    .banner {
      padding: 12px 16px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      font-size: var(--text-body);
      margin-block-end: 18px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }

    .banner-body {
      min-inline-size: 0;
      flex: 1 1 auto;
    }

    .banner-title {
      font-weight: 600;
      margin: 0 0 2px;
    }

    .banner-detail {
      margin: 0;
      font-size: var(--text-sm);
      overflow-wrap: anywhere;
    }

    .banner-success {
      background-color: var(--success-bg);
      border-color: var(--success-border);
      color: var(--success);
    }

    .banner-error {
      background-color: var(--danger-bg);
      border-color: var(--danger-border);
      color: var(--danger);
    }

    .banner-warning {
      background-color: var(--warning-bg);
      border-color: var(--warning-border);
      color: var(--warning);
    }

    .banner-dismiss {
      min-block-size: 28px;
      min-inline-size: 28px;
      padding: 2px 8px;
      border: 1px solid currentColor;
      border-radius: 6px;
      background: transparent;
      color: inherit;
      font-size: var(--text-sm);
      flex-shrink: 0;
    }

    /* Workspace Header */
    .workspace-header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-block-end: 20px;
    }

    .workspace-header h1 {
      margin: 0 0 4px;
      font-size: 1.625rem;
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.2;
      color: var(--text-primary);
    }

    .workspace-lead {
      margin: 0;
      font-size: var(--text-body);
      color: var(--text-secondary);
      max-inline-size: 65ch;
    }

    /* Status Strip (Flat surface with 1px dividers, no nested card cages) */
    .status-strip {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      background-color: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      margin-block-end: 24px;
      overflow: hidden;
    }

    .status-cell {
      padding: 18px 20px;
      min-inline-size: 0;
    }

    .status-cell + .status-cell {
      border-inline-start: 1px solid var(--border);
    }

    .status-label {
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--text-secondary);
      margin: 0 0 6px;
    }

    .status-value {
      font-size: var(--text-heading);
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 4px;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .status-value.ok {
      color: var(--success);
    }

    .status-value.bad {
      color: var(--danger);
    }

    .status-meta {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Snapshots & Requests Sections */
    .section-panel {
      background-color: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      overflow: hidden;
    }

    .section-panel + .section-panel {
      margin-block-start: 24px;
    }

    .section-head-title {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .panel-banner {
      margin: 16px 20px;
    }

    .section-head {
      padding: 18px 20px;
      border-block-end: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .section-head h2 {
      margin: 0;
      font-size: var(--text-heading);
      font-weight: 700;
      color: var(--text-primary);
    }

    .section-sub {
      margin: 2px 0 0;
      font-size: var(--text-sm);
      color: var(--text-secondary);
    }

    /* Responsive Table (modern-web-guidance: responsive-table + single-line-overflow) */
    .table-wrapper {
      overflow: auto;
      max-inline-size: 100%;
      max-block-size: min(560px, 65vh);
      container-type: inline-size;
    }

    .snapshots-table {
      inline-size: 100%;
      border-collapse: separate;
      border-spacing: 0;
      table-layout: fixed;
      text-align: start;
      font-size: var(--text-body);
    }

    .snapshots-table thead {
      position: sticky;
      inset-block-start: 0;
      z-index: 2;
      background-color: var(--bg-subtle);
    }

    .snapshots-table th,
    .snapshots-table td {
      padding: 12px 16px;
      border-block-end: 1px solid var(--border);
      vertical-align: middle;
    }

    .snapshots-table thead th {
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--text-secondary);
      text-align: start;
      white-space: nowrap;
    }

    .snapshots-table tbody tr:last-child th,
    .snapshots-table tbody tr:last-child td {
      border-block-end: 0;
    }

    .snapshots-table tbody tr:hover th,
    .snapshots-table tbody tr:hover td {
      background-color: #F8FAF9;
    }

    .col-file {
      inline-size: 40%;
    }

    .col-scope {
      inline-size: 10%;
    }

    .col-size {
      inline-size: 10%;
    }

    .col-modified {
      inline-size: 20%;
    }

    .col-actions {
      inline-size: 20%;
    }

    .col-req {
      inline-size: 42%;
    }

    .col-requested {
      inline-size: 30%;
    }

    .col-req-actions {
      inline-size: 28%;
    }

    .snapshots-table tbody th {
      position: sticky;
      inset-inline-start: 0;
      background-color: var(--bg-surface);
      font-weight: 600;
      color: var(--text-primary);
      text-align: start;
      z-index: 1;
    }

    /* Keeping the .json extension visible during single-line truncation */
    .filename-cell {
      display: flex;
      align-items: center;
      white-space: nowrap;
      min-inline-size: 0;
    }

    .filename-stem {
      overflow: hidden;
      text-overflow: ellipsis;
      min-inline-size: 0;
    }

    .filename-ext {
      flex-shrink: 0;
    }

    /* Semantic table status cells */
    .scope-status {
      display: inline-flex;
      align-items: center;
      padding: 2px 9px;
      border-radius: 6px;
      font-size: var(--text-sm);
      font-weight: 600;
      border: 1px solid transparent;
      white-space: nowrap;
    }

    .scope-full {
      background-color: var(--success-bg);
      border-color: var(--success-border);
      color: var(--success);
    }

    .scope-user {
      background-color: var(--bg-subtle);
      border-color: var(--border-strong);
      color: var(--text-primary);
    }

    .scope-error {
      background-color: var(--danger-bg);
      border-color: var(--danger-border);
      color: var(--danger);
    }

    .scope-warning {
      background-color: var(--warning-bg);
      border-color: var(--warning-border);
      color: var(--warning);
    }

    .recent-decisions {
      padding: 16px 20px 20px;
      border-block-start: 1px solid var(--border);
    }

    .recent-decisions h3 {
      margin: 0 0 10px;
      font-size: var(--text-sm);
      font-weight: 700;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .recent-list {
      list-style: none;
      margin: 0;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
    }

    .recent-list li {
      padding: 10px 12px;
      border-block-end: 1px solid var(--border);
      font-size: var(--text-sm);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .recent-list li:last-child {
      border-block-end: 0;
    }

    .recent-main {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      min-inline-size: 0;
    }

    .recent-detail {
      color: var(--text-secondary);
      overflow-wrap: anywhere;
    }

    .row-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .row-note {
      font-size: var(--text-sm);
      color: var(--text-secondary);
    }

    .inspect-more {
      margin-block-start: 10px;
    }

    .empty-state {
      padding: 40px 24px;
      text-align: center;
      color: var(--text-secondary);
      font-size: var(--text-body);
    }

    @container (width < 680px) {
      .snapshots-table,
      .snapshots-table thead,
      .snapshots-table tbody,
      .snapshots-table tr,
      .snapshots-table th,
      .snapshots-table td {
        display: block;
      }

      .snapshots-table {
        table-layout: auto;
        --label-2: "Scope";
        --label-3: "Size";
        --label-4: "Modified";
        --label-5: "Actions";
      }

      .requests-table {
        --label-2: "Requested (Cloud DB)";
        --label-3: "Actions";
      }

      .snapshots-table thead {
        display: none;
      }

      .snapshots-table tbody tr {
        border-block-end: 1px solid var(--border);
        padding-block-end: 8px;
      }

      .snapshots-table tbody tr:last-child {
        border-block-end: 0;
      }

      .snapshots-table tbody th {
        position: sticky;
        inset-block-start: 0;
        inset-inline-start: auto;
        z-index: 2;
        background-color: var(--bg-subtle);
        border-block-end: 1px solid var(--border);
        inline-size: 100%;
      }

      .snapshots-table tbody td {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        border-block-end: 0;
        padding: 8px 16px;
        inline-size: 100%;
      }

      .snapshots-table tbody td:nth-child(2)::before {
        content: var(--label-2);
        font-size: var(--text-sm);
        font-weight: 600;
        color: var(--text-secondary);
      }

      .snapshots-table tbody td:nth-child(3)::before {
        content: var(--label-3);
        font-size: var(--text-sm);
        font-weight: 600;
        color: var(--text-secondary);
      }

      .snapshots-table tbody td:nth-child(4)::before {
        content: var(--label-4);
        font-size: var(--text-sm);
        font-weight: 600;
        color: var(--text-secondary);
      }

      .snapshots-table tbody td:nth-child(5)::before {
        content: var(--label-5);
        font-size: var(--text-sm);
        font-weight: 600;
        color: var(--text-secondary);
      }
    }

    /* Native Modal <dialog> (modern-web-guidance: dialog) */
    dialog {
      padding: 0;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-lg);
      background-color: var(--bg-surface);
      color: var(--text-primary);
      inline-size: min(560px, calc(100vw - 32px));
      max-block-size: min(85vh, 720px);
      box-shadow: 0 20px 44px rgba(14, 34, 29, 0.22);
    }

    dialog.dialog-wide {
      inline-size: min(760px, calc(100vw - 32px));
    }

    dialog[open] {
      display: flex;
      flex-direction: column;
    }

    dialog:modal {
      overscroll-behavior: contain;
    }

    dialog::backdrop {
      background-color: rgba(14, 34, 29, 0.56);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .dialog-head {
      padding: 20px 24px 14px;
      border-block-end: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .dialog-head h1 {
      margin: 0;
      font-size: 1.125rem;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: var(--text-primary);
    }

    .dialog-body {
      padding: 18px 24px;
      overflow-y: auto;
      font-size: var(--text-body);
    }

    .dialog-body p {
      margin: 0 0 12px;
      color: var(--text-secondary);
      max-inline-size: 65ch;
    }

    .dialog-foot {
      padding: 14px 24px 20px;
      border-block-start: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
      flex-wrap: wrap;
    }

    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px 18px;
      margin-block-end: 18px;
      padding-block-end: 16px;
      border-block-end: 1px solid var(--border);
    }

    .meta-item-label {
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--text-secondary);
      margin: 0 0 2px;
    }

    .meta-item-val {
      font-size: var(--text-sm);
      color: var(--text-primary);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .inspect-heading {
      margin: 16px 0 8px;
      font-size: var(--text-body);
      font-weight: 700;
      color: var(--text-primary);
    }

    .inspect-list {
      list-style: none;
      margin: 0;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
    }

    .inspect-list li {
      padding: 10px 12px;
      border-block-end: 1px solid var(--border);
      font-size: var(--text-sm);
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .inspect-list li:last-child {
      border-block-end: 0;
    }

    .msg-body {
      color: var(--text-primary);
      overflow-wrap: anywhere;
      inline-size: 100%;
    }

    @media (max-width: 780px) {
      .topbar-inner {
        padding: 12px 16px;
      }

      main {
        padding: 20px 16px 40px;
      }

      .status-strip {
        grid-template-columns: 1fr;
      }

      .status-cell + .status-cell {
        border-inline-start: 0;
        border-block-start: 1px solid var(--border);
      }

      .meta-grid {
        grid-template-columns: 1fr;
      }
    }

    @media (pointer: coarse) {
      .btn-header,
      .btn-secondary,
      .btn-restore,
      .btn-danger,
      .row-actions .btn-primary,
      .poll-toggle {
        min-block-size: 44px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        transition-duration: 0.01ms !important;
        animation-duration: 0.01ms !important;
      }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand-lockup">
        <div class="brand-mark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
            <path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"></path>
            <path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"></path>
          </svg>
        </div>
        <div>
          <span class="brand-title">wa-sister</span>
          <span class="brand-subtitle">Backup Storage Node</span>
        </div>
      </div>

      <div id="topbar-controls" class="topbar-actions" hidden>
        <label class="poll-toggle" for="auto-refresh-checkbox">
          <input id="auto-refresh-checkbox" type="checkbox" checked>
          <span>Auto-refresh (3s)</span>
        </label>
        <button id="refresh-btn" type="button" class="btn-header">Refresh</button>
        <button id="lock-btn" type="button" class="btn-header">Lock</button>
      </div>
    </div>
  </header>

  <main>
    <div id="live-status" class="visually-hidden" aria-live="polite" aria-atomic="true"></div>

    <!-- Unlock View -->
    <section id="unlock-view" class="unlock-shell" aria-labelledby="unlock-heading">
      <h1 id="unlock-heading">Unlock backup storage console</h1>
      <p class="unlock-copy">
        Enter the Backup PC API key to inspect local disk snapshots, verify SHA-256 integrity, create full backups, or run disaster recovery.
      </p>

      <div id="unlock-error" class="banner banner-error" role="alert" hidden>
        <div class="banner-body">
          <p class="banner-title">Authentication failed</p>
          <p id="unlock-error-text" class="banner-detail"></p>
        </div>
      </div>

      <form id="unlock-form" novalidate>
        <div class="field">
          <label for="backup-key-input">Backup API key</label>
          <span id="backup-key-hint" class="field-hint">Stored in this tab's sessionStorage only and sent as x-backup-key.</span>
          <div class="password-row">
            <input
              id="backup-key-input"
              class="input-text"
              type="password"
              autocomplete="current-password"
              aria-describedby="backup-key-hint"
              required
            >
            <button id="toggle-key-btn" type="button" class="btn-secondary" aria-pressed="false">Show</button>
          </div>
        </div>
        <button id="unlock-submit-btn" type="submit" class="btn-primary unlock-submit">Unlock console</button>
      </form>
    </section>

    <!-- Unlocked Operations Workspace -->
    <div id="workspace-view" hidden>
      <div class="workspace-header">
        <div>
          <h1>Local disk snapshots and recovery</h1>
          <p class="workspace-lead">
            Snapshots are written directly to this computer's local disk and verified with SHA-256 before transactional Cloud DB restore.
          </p>
        </div>
        <button id="create-full-btn" type="button" class="btn-primary">Create full backup</button>
      </div>

      <div id="op-banner" class="banner" hidden>
        <div class="banner-body">
          <p id="op-banner-title" class="banner-title"></p>
          <p id="op-banner-detail" class="banner-detail tabular"></p>
        </div>
        <button id="op-banner-dismiss" type="button" class="banner-dismiss" aria-label="Dismiss notification">Close</button>
      </div>

      <div class="status-strip" aria-label="Node health summary">
        <div class="status-cell">
          <p class="status-label">Local backup storage</p>
          <p id="disk-status" class="status-value">Checking...</p>
          <p id="disk-path" class="status-meta tabular"></p>
        </div>
        <div class="status-cell">
          <p class="status-label">Cloud database (Neon)</p>
          <p id="db-status" class="status-value">Checking...</p>
          <p id="db-time" class="status-meta tabular"></p>
        </div>
        <div class="status-cell">
          <p class="status-label">Stored snapshots</p>
          <p id="snapshot-summary" class="status-value tabular">0 files</p>
          <p id="snapshot-meta" class="status-meta tabular">0 full, 0 user</p>
        </div>
      </div>

      <section class="section-panel" aria-labelledby="requests-heading">
        <div class="section-head">
          <div>
            <div class="section-head-title">
              <h2 id="requests-heading">User backup requests</h2>
              <span id="pending-requests-badge" class="scope-status scope-user tabular">0 pending</span>
            </div>
            <p class="section-sub">Approve to export an isolated user snapshot to local disk, or reject with an optional reason.</p>
          </div>
        </div>

        <div id="requests-error" class="banner banner-warning panel-banner" role="alert" hidden>
          <div class="banner-body">
            <p class="banner-title">Backup request queue unavailable</p>
            <p id="requests-error-text" class="banner-detail"></p>
          </div>
        </div>

        <div id="requests-empty" class="empty-state" hidden>
          No pending user backup requests.
        </div>

        <div id="pending-requests-table-region" tabindex="0" role="region" aria-labelledby="pending-requests-caption" class="table-wrapper" hidden>
          <table class="snapshots-table requests-table">
            <caption id="pending-requests-caption" class="visually-hidden">Pending user backup requests awaiting manager approval</caption>
            <thead>
              <tr>
                <th scope="col" class="col-req">Request</th>
                <th scope="col" class="col-requested">Requested (Cloud DB)</th>
                <th scope="col" class="col-req-actions">Actions</th>
              </tr>
            </thead>
            <tbody id="pending-requests-tbody"></tbody>
          </table>
        </div>

        <div id="recent-decisions-block" class="recent-decisions" hidden>
          <h3>Recent decisions</h3>
          <ul id="recent-decisions-list" class="recent-list"></ul>
        </div>
      </section>

      <section class="section-panel" aria-labelledby="snapshots-heading">
        <div class="section-head">
          <div>
            <h2 id="snapshots-heading">Snapshots on local disk</h2>
            <p id="last-synced-text" class="section-sub tabular">Waiting for first sync...</p>
          </div>
        </div>

        <div id="snapshots-empty" class="empty-state" hidden>
          No snapshot files found in the backup directory yet. Click Create full backup or trigger Backup My Data from a user client.
        </div>

        <div id="snapshots-table-region" tabindex="0" role="region" aria-labelledby="snapshots-caption" class="table-wrapper" hidden>
          <table class="snapshots-table">
            <caption id="snapshots-caption" class="visually-hidden">Stored backup snapshots on local disk</caption>
            <thead>
              <tr>
                <th scope="col" class="col-file">Snapshot file</th>
                <th scope="col" class="col-scope">Scope</th>
                <th scope="col" class="col-size">Size</th>
                <th scope="col" class="col-modified">Modified</th>
                <th scope="col" class="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody id="snapshots-tbody"></tbody>
          </table>
        </div>
      </section>
    </div>
  </main>

  <!-- Reject Backup Request Modal -->
  <dialog id="reject-dialog" closedby="any" aria-labelledby="reject-dialog-title">
    <div class="dialog-head">
      <h1 id="reject-dialog-title">Reject backup request</h1>
    </div>
    <form id="reject-form" method="dialog">
      <div class="dialog-body">
        <p id="reject-dialog-target">Reject pending user backup request.</p>
        <div class="field">
          <label for="reject-reason-input">Rejection reason (optional)</label>
          <span id="reject-reason-hint" class="field-hint">Shown to the requester in their chat app (max 200 characters).</span>
          <input
            id="reject-reason-input"
            class="input-text"
            type="text"
            maxlength="200"
            aria-describedby="reject-reason-hint"
            placeholder="e.g., Disk maintenance in progress"
            autofocus
          >
        </div>
      </div>
      <div class="dialog-foot">
        <button type="submit" value="cancel" class="btn-secondary" formnovalidate>Cancel</button>
        <button id="reject-confirm-btn" type="submit" value="confirm" class="btn-danger">Reject request</button>
      </div>
    </form>
  </dialog>

  <!-- Restore Confirmation Modal -->
  <dialog id="restore-dialog" closedby="any" aria-labelledby="restore-dialog-title">
    <div class="dialog-head">
      <h1 id="restore-dialog-title">Confirm full database restore</h1>
    </div>
    <div class="dialog-body">
      <p>
        Verifies SHA-256 integrity and restores missing users and messages into Neon without duplicating existing rows.
      </p>
      <p>
        Target file: <strong id="restore-filename" class="tabular"></strong>
      </p>
      <div id="restore-summary" class="meta-grid"></div>
      <p>
        Running restore twice on the same file is safe and verifies idempotency.
      </p>
    </div>
    <form method="dialog" class="dialog-foot">
      <button type="submit" value="cancel" class="btn-secondary" autofocus>Cancel</button>
      <button id="restore-confirm-btn" type="submit" value="confirm" class="btn-primary" disabled>Restore snapshot</button>
    </form>
  </dialog>

  <!-- Snapshot Inspector Modal -->
  <dialog id="inspect-dialog" class="dialog-wide" closedby="any" aria-labelledby="inspect-dialog-title">
    <div class="dialog-head">
      <h1 id="inspect-dialog-title">Snapshot inspection</h1>
      <form method="dialog">
        <button type="submit" value="close" class="btn-secondary" autofocus>Close</button>
      </form>
    </div>
    <div id="inspect-dialog-body" class="dialog-body"></div>
  </dialog>

  <script>
    (function () {
      const STORAGE_KEY = 'wa_sister_backup_api_key';
      const POLL_MS = 3000;

      const unlockView = document.getElementById('unlock-view');
      const workspaceView = document.getElementById('workspace-view');
      const topbarControls = document.getElementById('topbar-controls');
      const unlockForm = document.getElementById('unlock-form');
      const keyInput = document.getElementById('backup-key-input');
      const toggleKeyBtn = document.getElementById('toggle-key-btn');
      const unlockSubmitBtn = document.getElementById('unlock-submit-btn');
      const unlockError = document.getElementById('unlock-error');
      const unlockErrorText = document.getElementById('unlock-error-text');

      const autoRefreshCheckbox = document.getElementById('auto-refresh-checkbox');
      const refreshBtn = document.getElementById('refresh-btn');
      const lockBtn = document.getElementById('lock-btn');
      const createFullBtn = document.getElementById('create-full-btn');

      const opBanner = document.getElementById('op-banner');
      const opBannerTitle = document.getElementById('op-banner-title');
      const opBannerDetail = document.getElementById('op-banner-detail');
      const opBannerDismiss = document.getElementById('op-banner-dismiss');
      const liveStatus = document.getElementById('live-status');

      const diskStatus = document.getElementById('disk-status');
      const diskPath = document.getElementById('disk-path');
      const dbStatus = document.getElementById('db-status');
      const dbTime = document.getElementById('db-time');
      const snapshotSummary = document.getElementById('snapshot-summary');
      const snapshotMeta = document.getElementById('snapshot-meta');
      const lastSyncedText = document.getElementById('last-synced-text');
      const snapshotsEmpty = document.getElementById('snapshots-empty');
      const snapshotsTableRegion = document.getElementById('snapshots-table-region');
      const snapshotsTbody = document.getElementById('snapshots-tbody');

      const pendingRequestsBadge = document.getElementById('pending-requests-badge');
      const requestsError = document.getElementById('requests-error');
      const requestsErrorText = document.getElementById('requests-error-text');
      const requestsEmpty = document.getElementById('requests-empty');
      const pendingRequestsTableRegion = document.getElementById('pending-requests-table-region');
      const pendingRequestsTbody = document.getElementById('pending-requests-tbody');
      const recentDecisionsBlock = document.getElementById('recent-decisions-block');
      const recentDecisionsList = document.getElementById('recent-decisions-list');

      const rejectDialog = document.getElementById('reject-dialog');
      const rejectForm = document.getElementById('reject-form');
      const rejectDialogTarget = document.getElementById('reject-dialog-target');
      const rejectReasonInput = document.getElementById('reject-reason-input');
      const rejectConfirmBtn = document.getElementById('reject-confirm-btn');

      const restoreDialog = document.getElementById('restore-dialog');
      const restoreFilenameEl = document.getElementById('restore-filename');
      const restoreSummaryEl = document.getElementById('restore-summary');
      const restoreConfirmBtn = document.getElementById('restore-confirm-btn');
      const inspectDialog = document.getElementById('inspect-dialog');
      const inspectDialogTitle = document.getElementById('inspect-dialog-title');
      const inspectDialogBody = document.getElementById('inspect-dialog-body');

      let apiKey = '';
      let pollTimer = null;
      let isRefreshing = false;
      let pendingRefresh = false;
      let isRestoring = false;
      let sessionEpoch = 0;
      let inspectSeq = 0;
      let restoreInspectSeq = 0;
      let lastBackupsSignature = null;
      let lastRequestsSignature = null;
      let pendingRestoreFilename = null;
      let pendingRejectRequest = null;
      const decidingRequestIds = new Set();

      // Light-dismiss fallback for browsers without <dialog closedby="any">
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        const isOutside = (e, dialog) => {
          const r = dialog.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
          let pressedOutside = false;
          dialog.addEventListener('pointerdown', (e) => {
            pressedOutside = isOutside(e, dialog);
          });
          dialog.addEventListener('pointerup', (e) => {
            if (pressedOutside && isOutside(e, dialog)) dialog.close();
          });
        }
      }

      function announce(message) {
        liveStatus.textContent = '';
        requestAnimationFrame(() => {
          liveStatus.textContent = message;
        });
      }

      function formatBytes(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
      }

      function formatTimestamp(iso) {
        if (!iso) return 'Unavailable';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
          + ' (' + d.toISOString().slice(0, 19).replace('T', ' ') + 'Z)';
      }

      function inferScope(filename) {
        if (filename.startsWith('backup_full_')) return 'full';
        if (filename.startsWith('backup_user_')) return 'user';
        return 'other';
      }

      function showBanner(kind, title, detail) {
        opBanner.className = 'banner banner-' + kind;
        opBanner.setAttribute('role', kind === 'error' ? 'alert' : 'status');
        opBannerTitle.textContent = title;
        opBannerDetail.textContent = detail;
        opBanner.hidden = false;
        announce(title + '. ' + detail);
      }

      function hideBanner() {
        opBanner.hidden = true;
      }

      async function apiRequest(method, endpoint, body, keyOverride) {
        const key = keyOverride !== undefined ? keyOverride : apiKey;
        const headers = { 'x-backup-key': key };
        if (body !== undefined) {
          headers['content-type'] = 'application/json';
        }
        const res = await fetch(endpoint, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const data = await res.json().catch(() => ({ error: 'Invalid JSON response' }));
        return { status: res.status, ok: res.ok, data };
      }

      function stopPolling() {
        if (pollTimer !== null) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      }

      function startPolling() {
        stopPolling();
        if (apiKey && autoRefreshCheckbox.checked) {
          pollTimer = setInterval(() => {
            if (!document.hidden) {
              void refreshAll();
            }
          }, POLL_MS);
        }
      }

      function isValidHealthUnlock(res) {
        return (res.status === 200 || res.status === 503) && Boolean(res.data && typeof res.data.backupDirWritable === 'boolean');
      }

      function syncRestoreButtons() {
        for (const btn of snapshotsTbody.querySelectorAll('.btn-restore')) {
          btn.disabled = isRestoring;
        }
      }

      function syncRequestButtons() {
        for (const btn of pendingRequestsTbody.querySelectorAll('button[data-request-id]')) {
          const reqId = Number(btn.dataset.requestId);
          btn.disabled = decidingRequestIds.has(reqId);
        }
      }

      function lockConsole(reason) {
        sessionEpoch += 1;
        inspectSeq += 1;
        restoreInspectSeq += 1;
        stopPolling();
        apiKey = '';
        isRefreshing = false;
        pendingRefresh = false;
        isRestoring = false;
        lastBackupsSignature = null;
        lastRequestsSignature = null;
        pendingRestoreFilename = null;
        pendingRejectRequest = null;
        decidingRequestIds.clear();
        refreshBtn.disabled = false;
        refreshBtn.textContent = 'Refresh';
        createFullBtn.disabled = false;
        createFullBtn.textContent = 'Create full backup';
        unlockSubmitBtn.disabled = false;
        unlockSubmitBtn.textContent = 'Unlock console';
        sessionStorage.removeItem(STORAGE_KEY);
        if (rejectDialog.open) {
          rejectDialog.returnValue = '';
          rejectDialog.close();
        }
        if (restoreDialog.open) {
          restoreDialog.returnValue = '';
          restoreDialog.close();
        }
        if (inspectDialog.open) {
          inspectDialog.returnValue = '';
          inspectDialog.close();
        }
        pendingRequestsBadge.textContent = '0 pending';
        pendingRequestsBadge.className = 'scope-status scope-user tabular';
        pendingRequestsTbody.textContent = '';
        pendingRequestsTableRegion.hidden = true;
        requestsEmpty.hidden = true;
        requestsError.hidden = true;
        recentDecisionsList.textContent = '';
        recentDecisionsBlock.hidden = true;
        snapshotsTbody.textContent = '';
        snapshotsTableRegion.hidden = true;
        snapshotsEmpty.hidden = true;
        workspaceView.hidden = true;
        topbarControls.hidden = true;
        unlockView.hidden = false;
        hideBanner();
        document.title = 'Unlock Backup Storage Console | wa-sister';
        if (reason) {
          unlockErrorText.textContent = reason;
          unlockError.hidden = false;
        } else {
          unlockError.hidden = true;
        }
        keyInput.value = '';
        keyInput.focus();
      }

      function enterWorkspace(key, initialHealth) {
        sessionEpoch += 1;
        apiKey = key;
        createFullBtn.disabled = false;
        createFullBtn.textContent = 'Create full backup';
        unlockSubmitBtn.disabled = false;
        unlockSubmitBtn.textContent = 'Unlock console';
        sessionStorage.setItem(STORAGE_KEY, key);
        unlockError.hidden = true;
        unlockView.hidden = true;
        workspaceView.hidden = false;
        topbarControls.hidden = false;
        document.title = 'Backup Storage Console | wa-sister';
        if (initialHealth) {
          renderHealth(initialHealth);
        }
        void refreshAll();
        startPolling();
      }

      function renderHealth(health) {
        if (health.backupDirWritable) {
          diskStatus.textContent = 'Writable';
          diskStatus.className = 'status-value ok';
        } else {
          diskStatus.textContent = 'Unwritable';
          diskStatus.className = 'status-value bad';
        }
        diskPath.textContent = health.backupDir || 'Unknown directory';

        if (health.dbReachable) {
          dbStatus.textContent = 'Reachable';
          dbStatus.className = 'status-value ok';
          dbTime.textContent = 'Cloud clock: ' + formatTimestamp(health.cloudDbTime);
        } else {
          dbStatus.textContent = 'Unreachable (503)';
          dbStatus.className = 'status-value bad';
          dbTime.textContent = 'Check Neon connection or DATABASE_URL';
        }
      }

      function renderSnapshots(backups) {
        let fullCount = 0;
        let userCount = 0;
        let totalBytes = 0;
        for (const item of backups) {
          totalBytes += item.bytes;
          const scope = inferScope(item.filename);
          if (scope === 'full') fullCount += 1;
          else if (scope === 'user') userCount += 1;
        }

        snapshotSummary.textContent = backups.length + (backups.length === 1 ? ' file' : ' files');
        snapshotMeta.textContent = fullCount + ' full, ' + userCount + ' user (' + formatBytes(totalBytes) + ')';

        const signature = JSON.stringify(backups);
        if (signature === lastBackupsSignature) {
          return;
        }
        lastBackupsSignature = signature;

        snapshotsTbody.textContent = '';
        if (backups.length === 0) {
          snapshotsEmpty.hidden = false;
          snapshotsTableRegion.hidden = true;
          return;
        }

        snapshotsEmpty.hidden = true;
        snapshotsTableRegion.hidden = false;

        for (const item of backups) {
          const tr = document.createElement('tr');
          const scope = inferScope(item.filename);

          // Row header: filename with preserved .json extension
          const th = document.createElement('th');
          th.scope = 'row';
          const fileWrap = document.createElement('span');
          fileWrap.className = 'filename-cell tabular';
          const extIdx = item.filename.lastIndexOf('.');
          const stem = document.createElement('span');
          stem.className = 'filename-stem';
          if (extIdx > 0) {
            stem.textContent = item.filename.slice(0, extIdx);
            const ext = document.createElement('span');
            ext.className = 'filename-ext';
            ext.textContent = item.filename.slice(extIdx);
            fileWrap.append(stem, ext);
          } else {
            stem.textContent = item.filename;
            fileWrap.append(stem);
          }
          th.append(fileWrap);

          // Scope cell
          const tdScope = document.createElement('td');
          const scopeBadge = document.createElement('span');
          scopeBadge.className = 'scope-status ' + (scope === 'full' ? 'scope-full' : 'scope-user');
          scopeBadge.textContent = scope === 'full' ? 'Full' : scope === 'user' ? 'User' : 'File';
          tdScope.append(scopeBadge);

          // Size cell
          const tdSize = document.createElement('td');
          tdSize.className = 'tabular';
          tdSize.textContent = formatBytes(item.bytes);

          // Modified cell
          const tdModified = document.createElement('td');
          tdModified.className = 'tabular';
          tdModified.textContent = formatTimestamp(item.modifiedAt);

          // Actions cell
          const tdActions = document.createElement('td');
          const actionsWrap = document.createElement('div');
          actionsWrap.className = 'row-actions';

          const inspectBtn = document.createElement('button');
          inspectBtn.type = 'button';
          inspectBtn.className = 'btn-secondary';
          inspectBtn.textContent = 'Inspect';
          const inspectSr = document.createElement('span');
          inspectSr.className = 'visually-hidden';
          inspectSr.textContent = ' ' + item.filename;
          inspectBtn.append(inspectSr);
          inspectBtn.addEventListener('click', () => {
            void openInspector(item.filename);
          });
          actionsWrap.append(inspectBtn);

          if (scope === 'full') {
            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.className = 'btn-restore';
            restoreBtn.disabled = isRestoring;
            restoreBtn.textContent = 'Restore';
            const restoreSr = document.createElement('span');
            restoreSr.className = 'visually-hidden';
            restoreSr.textContent = ' ' + item.filename;
            restoreBtn.append(restoreSr);
            restoreBtn.addEventListener('click', () => {
              if (isRestoring) return;
              void openRestoreDialog(item.filename);
            });
            actionsWrap.append(restoreBtn);
          } else if (scope === 'user') {
            const note = document.createElement('span');
            note.className = 'row-note';
            note.textContent = 'User export';
            actionsWrap.append(note);
          }

          tdActions.append(actionsWrap);
          tr.append(th, tdScope, tdSize, tdModified, tdActions);
          snapshotsTbody.append(tr);
        }
      }

      function renderRequests(pending, recent) {
        pendingRequestsBadge.textContent = pending.length + ' pending';
        pendingRequestsBadge.className = 'scope-status tabular ' + (pending.length > 0 ? 'scope-warning' : 'scope-user');
        if (apiKey) {
          document.title = pending.length > 0
            ? '(' + pending.length + ') Backup Storage Console | wa-sister'
            : 'Backup Storage Console | wa-sister';
        }

        const signature = JSON.stringify({ pending, recent });
        if (signature === lastRequestsSignature) {
          syncRequestButtons();
          return;
        }
        lastRequestsSignature = signature;

        pendingRequestsTbody.textContent = '';
        if (pending.length === 0) {
          requestsEmpty.hidden = false;
          pendingRequestsTableRegion.hidden = true;
        } else {
          requestsEmpty.hidden = true;
          pendingRequestsTableRegion.hidden = false;

          for (const req of pending) {
            const tr = document.createElement('tr');
            const label = '#' + req.id + ' ' + (req.username || 'user') + ' (User #' + req.userId + ')';

            const th = document.createElement('th');
            th.scope = 'row';
            th.className = 'tabular';
            th.textContent = label;

            const tdRequested = document.createElement('td');
            tdRequested.className = 'tabular';
            tdRequested.textContent = formatTimestamp(req.createdAt);

            const tdActions = document.createElement('td');
            const actionsWrap = document.createElement('div');
            actionsWrap.className = 'row-actions';

            const approveBtn = document.createElement('button');
            approveBtn.type = 'button';
            approveBtn.className = 'btn-primary';
            approveBtn.dataset.requestId = String(req.id);
            approveBtn.disabled = decidingRequestIds.has(req.id);
            approveBtn.textContent = 'Approve';
            const approveSr = document.createElement('span');
            approveSr.className = 'visually-hidden';
            approveSr.textContent = ' request ' + label;
            approveBtn.append(approveSr);
            approveBtn.addEventListener('click', () => {
              void handleApproveRequest(req);
            });

            const rejectBtn = document.createElement('button');
            rejectBtn.type = 'button';
            rejectBtn.className = 'btn-danger';
            rejectBtn.dataset.requestId = String(req.id);
            rejectBtn.disabled = decidingRequestIds.has(req.id);
            rejectBtn.textContent = 'Reject';
            const rejectSr = document.createElement('span');
            rejectSr.className = 'visually-hidden';
            rejectSr.textContent = ' request ' + label;
            rejectBtn.append(rejectSr);
            rejectBtn.addEventListener('click', () => {
              openRejectDialog(req);
            });

            actionsWrap.append(approveBtn, rejectBtn);
            tdActions.append(actionsWrap);
            tr.append(th, tdRequested, tdActions);
            pendingRequestsTbody.append(tr);
          }
        }

        recentDecisionsList.textContent = '';
        if (recent.length === 0) {
          recentDecisionsBlock.hidden = true;
        } else {
          recentDecisionsBlock.hidden = false;
          for (const item of recent) {
            const li = document.createElement('li');
            const left = document.createElement('div');
            left.className = 'recent-main';

            const idSpan = document.createElement('strong');
            idSpan.className = 'tabular';
            idSpan.textContent = '#' + item.id + ' ' + (item.username || ('User #' + item.userId));

            const badge = document.createElement('span');
            badge.className = 'scope-status ' + (item.status === 'approved' ? 'scope-full' : 'scope-error');
            badge.textContent = item.status === 'approved' ? 'Approved' : 'Rejected';

            const detail = document.createElement('span');
            detail.className = 'recent-detail tabular';
            if (item.status === 'approved') {
              detail.textContent = item.snapshot ? item.snapshot.filename : 'Snapshot written';
            } else {
              detail.textContent = item.decisionReason || 'No reason provided';
            }

            left.append(idSpan, badge, detail);

            const ts = document.createElement('span');
            ts.className = 'row-note tabular';
            ts.textContent = formatTimestamp(item.decidedAt || item.createdAt);

            li.append(left, ts);
            recentDecisionsList.append(li);
          }
        }
      }

      async function handleApproveRequest(req) {
        if (!apiKey || decidingRequestIds.has(req.id)) return;
        const epoch = sessionEpoch;
        decidingRequestIds.add(req.id);
        syncRequestButtons();
        showBanner(
          'warning',
          'Approving backup request #' + req.id + '...',
          'Exporting isolated user snapshot for ' + (req.username || ('User #' + req.userId)) + ' to local disk.'
        );
        try {
          const res = await apiRequest('POST', '/backup/requests/' + encodeURIComponent(String(req.id)) + '/approve', {});
          if (epoch !== sessionEpoch) return;
          if (res.status === 401 || res.status === 403) {
            lockConsole('Backup API key was rejected by the server.');
            return;
          }
          if (!res.ok) {
            showBanner(
              'error',
              'Approve failed (' + res.status + ')',
              (res.data && res.data.error) || 'Could not approve backup request.'
            );
            await refreshAll();
            return;
          }
          const approved = res.data.request;
          const snap = approved && approved.snapshot;
          const detail = snap
            ? snap.filename + ' (' + snap.counts.users + ' user, ' + snap.counts.messages + ' messages, ' + formatBytes(snap.bytes) + ')'
            : 'Snapshot saved to local disk.';
          showBanner('success', 'Approved backup request #' + req.id + ' (' + (req.username || ('User #' + req.userId)) + ')', detail);
          await refreshAll();
        } catch (err) {
          if (epoch !== sessionEpoch) return;
          showBanner('error', 'Approve failed', err instanceof Error ? err.message : 'Network error');
        } finally {
          if (epoch === sessionEpoch) {
            decidingRequestIds.delete(req.id);
            syncRequestButtons();
          }
        }
      }

      function openRejectDialog(req) {
        if (!apiKey || decidingRequestIds.has(req.id)) return;
        pendingRejectRequest = req;
        rejectDialogTarget.textContent =
          'Reject backup request #' + req.id + ' from ' + (req.username || 'user') + ' (User #' + req.userId + '). No snapshot file will be written.';
        rejectReasonInput.value = '';
        rejectDialog.returnValue = '';
        rejectDialog.showModal();
      }

      async function executeRejectRequest(req, reason) {
        if (!apiKey || decidingRequestIds.has(req.id)) return;
        const epoch = sessionEpoch;
        decidingRequestIds.add(req.id);
        syncRequestButtons();
        try {
          const payload = reason ? { reason } : {};
          const res = await apiRequest('POST', '/backup/requests/' + encodeURIComponent(String(req.id)) + '/reject', payload);
          if (epoch !== sessionEpoch) return;
          if (res.status === 401 || res.status === 403) {
            lockConsole('Backup API key was rejected by the server.');
            return;
          }
          if (!res.ok) {
            showBanner(
              'error',
              'Reject failed (' + res.status + ')',
              (res.data && res.data.error) || 'Could not reject backup request.'
            );
            await refreshAll();
            return;
          }
          showBanner(
            'success',
            'Rejected backup request #' + req.id + ' (' + (req.username || ('User #' + req.userId)) + ')',
            reason ? ('Reason: ' + reason) : 'No reason provided. No snapshot file was created.'
          );
          await refreshAll();
        } catch (err) {
          if (epoch !== sessionEpoch) return;
          showBanner('error', 'Reject failed', err instanceof Error ? err.message : 'Network error');
        } finally {
          if (epoch === sessionEpoch) {
            decidingRequestIds.delete(req.id);
            syncRequestButtons();
          }
        }
      }

      async function refreshAll() {
        if (!apiKey) return;
        if (isRefreshing) {
          pendingRefresh = true;
          return;
        }
        const epoch = sessionEpoch;
        isRefreshing = true;
        refreshBtn.disabled = true;
        refreshBtn.textContent = 'Refreshing...';
        try {
          const [healthRes, listRes, requestsRes] = await Promise.all([
            apiRequest('GET', '/health'),
            apiRequest('GET', '/backups'),
            apiRequest('GET', '/backup/requests'),
          ]);
          if (epoch !== sessionEpoch) return;

          if (
            healthRes.status === 401 || healthRes.status === 403 ||
            listRes.status === 401 || listRes.status === 403 ||
            requestsRes.status === 401 || requestsRes.status === 403
          ) {
            lockConsole('Backup API key was rejected by the server.');
            return;
          }

          let syncError = null;
          if (healthRes.data && typeof healthRes.data.backupDirWritable === 'boolean') {
            renderHealth(healthRes.data);
          } else {
            syncError = 'Unexpected health response (' + healthRes.status + ').';
          }

          if (listRes.ok && Array.isArray(listRes.data.backups)) {
            renderSnapshots(listRes.data.backups);
          } else {
            syncError = (listRes.data && listRes.data.error) || ('Failed to load snapshots (' + listRes.status + ').');
          }

          if (requestsRes.ok && Array.isArray(requestsRes.data.pending) && Array.isArray(requestsRes.data.recent)) {
            requestsError.hidden = true;
            renderRequests(requestsRes.data.pending, requestsRes.data.recent);
          } else {
            requestsErrorText.textContent =
              (requestsRes.data && requestsRes.data.error) ||
              ('Could not load backup requests (' + requestsRes.status + '). Local snapshots remain available below.');
            requestsError.hidden = false;
          }

          const checkedAt = new Date().toLocaleTimeString([], { hour12: false });
          if (syncError) {
            lastSyncedText.textContent = 'Sync failed at ' + checkedAt;
            showBanner('error', 'Sync incomplete', syncError);
          } else {
            lastSyncedText.textContent = 'Last checked: ' + checkedAt;
          }
        } catch (err) {
          if (epoch !== sessionEpoch) return;
          lastSyncedText.textContent = 'Sync failed at ' + new Date().toLocaleTimeString([], { hour12: false });
          showBanner('error', 'Connection error', err instanceof Error ? err.message : 'Unable to reach Backup Storage Server.');
        } finally {
          if (epoch === sessionEpoch) {
            isRefreshing = false;
            refreshBtn.disabled = false;
            refreshBtn.textContent = 'Refresh';
            if (pendingRefresh && apiKey) {
              pendingRefresh = false;
              void refreshAll();
            }
          }
        }
      }

      async function handleCreateFullBackup() {
        if (!apiKey) return;
        const epoch = sessionEpoch;
        createFullBtn.disabled = true;
        const originalText = createFullBtn.textContent;
        createFullBtn.textContent = 'Creating backup...';
        try {
          const res = await apiRequest('POST', '/backup/full', {});
          if (epoch !== sessionEpoch) return;
          if (res.status === 401 || res.status === 403) {
            lockConsole('Backup API key was rejected by the server.');
            return;
          }
          if (!res.ok) {
            showBanner('error', 'Full backup failed (' + res.status + ')', res.data.error || 'Unknown error');
            return;
          }
          const b = res.data;
          showBanner(
            'success',
            'Full system snapshot saved to local disk',
            b.filename + ' (' + b.counts.users + ' users, ' + b.counts.messages + ' messages, ' + formatBytes(b.bytes) + ', SHA-256: ' + String(b.checksumSha256).slice(0, 16) + '...)'
          );
          await refreshAll();
        } catch (err) {
          if (epoch !== sessionEpoch) return;
          showBanner('error', 'Full backup failed', err instanceof Error ? err.message : 'Network error');
        } finally {
          if (epoch === sessionEpoch) {
            createFullBtn.disabled = false;
            createFullBtn.textContent = originalText;
          }
        }
      }

      async function executeRestore(filename) {
        if (isRestoring || !apiKey) return;
        const epoch = sessionEpoch;
        isRestoring = true;
        syncRestoreButtons();
        showBanner('warning', 'Restoring snapshot...', 'Verifying SHA-256 checksum and running transactional restore for ' + filename);
        try {
          const res = await apiRequest('POST', '/restore/full', { filename });
          if (epoch !== sessionEpoch) return;
          if (res.status === 401 || res.status === 403) {
            lockConsole('Backup API key was rejected by the server.');
            return;
          }
          if (!res.ok) {
            showBanner('error', 'Restore rejected (' + res.status + ')', res.data.error || 'Restore failed');
            return;
          }
          const r = res.data;
          const isIdempotent = r.restoredUsers === 0 && r.restoredMessages === 0;
          const title = isIdempotent
            ? 'Idempotent restore verified (0 duplicate rows inserted)'
            : 'Cloud database restored successfully';
          const detail = 'File: ' + filename
            + ' | Inserted: ' + r.restoredUsers + ' users, ' + r.restoredMessages + ' messages'
            + ' | Current DB totals: ' + r.currentUsersCount + ' users, ' + r.currentMessagesCount + ' messages.';
          showBanner('success', title, detail);
          await refreshAll();
        } catch (err) {
          if (epoch !== sessionEpoch) return;
          showBanner('error', 'Restore failed', err instanceof Error ? err.message : 'Network error');
        } finally {
          if (epoch === sessionEpoch) {
            isRestoring = false;
            syncRestoreButtons();
          }
        }
      }

      function addMetaItem(grid, label, value, statusClass) {
        const box = document.createElement('div');
        const pLabel = document.createElement('p');
        pLabel.className = 'meta-item-label';
        pLabel.textContent = label;
        const pVal = document.createElement('p');
        pVal.className = 'meta-item-val tabular';
        if (statusClass) {
          const pill = document.createElement('span');
          pill.className = 'scope-status ' + statusClass;
          pill.textContent = value;
          pVal.append(pill);
        } else {
          pVal.textContent = value;
        }
        box.append(pLabel, pVal);
        grid.append(box);
      }

      function formatIntegrityStatus(info) {
        if (!info.validJson) {
          return { text: 'Malformed JSON', statusClass: 'scope-error' };
        }
        if (!info.validEnvelope) {
          return { text: 'Invalid Envelope', statusClass: 'scope-error' };
        }
        if (info.checksumValid) {
          return { text: 'SHA-256 Verified', statusClass: 'scope-full' };
        }
        return { text: 'Checksum Mismatch', statusClass: 'scope-error' };
      }

      async function openRestoreDialog(filename) {
        const epoch = sessionEpoch;
        const seq = ++restoreInspectSeq;
        pendingRestoreFilename = filename;
        restoreFilenameEl.textContent = filename;
        restoreConfirmBtn.disabled = true;
        restoreConfirmBtn.textContent = 'Checking...';
        restoreSummaryEl.textContent = '';
        const checking = document.createElement('p');
        checking.className = 'meta-item-val';
        checking.textContent = 'Checking snapshot integrity and record counts...';
        restoreSummaryEl.append(checking);
        restoreDialog.returnValue = '';
        restoreDialog.showModal();

        try {
          const res = await apiRequest('GET', '/backups/' + encodeURIComponent(filename));
          if (epoch !== sessionEpoch || seq !== restoreInspectSeq) return;
          if (res.status === 401 || res.status === 403) {
            restoreDialog.close();
            lockConsole('Backup API key was rejected by the server.');
            return;
          }
          restoreSummaryEl.textContent = '';
          if (!res.ok) {
            addMetaItem(restoreSummaryEl, 'Status', (res.data && res.data.error) || ('Error (' + res.status + ')'), 'scope-error');
            restoreConfirmBtn.textContent = 'Unavailable';
            return;
          }

          const info = res.data;
          const integrity = formatIntegrityStatus(info);
          addMetaItem(restoreSummaryEl, 'Integrity check', integrity.text, integrity.statusClass);
          addMetaItem(restoreSummaryEl, 'Cloud timestamp', info.cloudTimestamp ? formatTimestamp(info.cloudTimestamp) : 'Unavailable');
          addMetaItem(
            restoreSummaryEl,
            'Records',
            info.counts ? (info.counts.users + ' users, ' + info.counts.messages + ' messages') : 'Unavailable'
          );

          const canRestore = Boolean(info.validJson && info.validEnvelope && info.checksumValid && info.scope === 'full');
          restoreConfirmBtn.disabled = !canRestore;
          restoreConfirmBtn.textContent = canRestore ? 'Restore snapshot' : 'Snapshot invalid';
        } catch (err) {
          if (epoch !== sessionEpoch || seq !== restoreInspectSeq) return;
          restoreSummaryEl.textContent = '';
          addMetaItem(
            restoreSummaryEl,
            'Status',
            err instanceof Error ? err.message : 'Failed to inspect snapshot.',
            'scope-error'
          );
          restoreConfirmBtn.disabled = true;
          restoreConfirmBtn.textContent = 'Unavailable';
        }
      }

      function appendMessageItems(msgList, items) {
        for (const m of items) {
          const li = document.createElement('li');
          const meta = document.createElement('span');
          meta.className = 'tabular';
          meta.textContent = 'Msg #' + m.id + ' (User #' + m.senderId + ' -> User #' + m.recipientId + ')';
          const ts = document.createElement('span');
          ts.className = 'tabular';
          ts.textContent = formatTimestamp(m.createdAt);
          const body = document.createElement('div');
          body.className = 'msg-body';
          body.textContent = m.body;
          li.append(meta, ts, body);
          msgList.append(li);
        }
      }

      async function openInspector(filename) {
        const epoch = sessionEpoch;
        const seq = ++inspectSeq;
        inspectDialogTitle.textContent = 'Snapshot: ' + filename;
        inspectDialogBody.textContent = '';
        const loading = document.createElement('p');
        loading.textContent = 'Reading local snapshot file and verifying SHA-256 checksum...';
        inspectDialogBody.append(loading);
        inspectDialog.returnValue = '';
        inspectDialog.showModal();

        try {
          const res = await apiRequest('GET', '/backups/' + encodeURIComponent(filename));
          if (epoch !== sessionEpoch || seq !== inspectSeq) return;
          if (res.status === 401 || res.status === 403) {
            inspectDialog.close();
            lockConsole('Backup API key was rejected by the server.');
            return;
          }
          inspectDialogBody.textContent = '';
          if (!res.ok) {
            const errP = document.createElement('p');
            errP.textContent = 'Error (' + res.status + '): ' + (res.data.error || 'Could not inspect file');
            inspectDialogBody.append(errP);
            return;
          }

          const info = res.data;
          const grid = document.createElement('div');
          grid.className = 'meta-grid';

          const integrity = formatIntegrityStatus(info);
          addMetaItem(grid, 'Integrity check', integrity.text, integrity.statusClass);
          addMetaItem(grid, 'Scope', info.scope ? (info.scope === 'full' ? 'Full system' : 'User scoped (#' + info.userId + ')') : 'Invalid', info.scope === 'full' ? 'scope-full' : 'scope-user');
          addMetaItem(grid, 'Cloud timestamp', info.cloudTimestamp ? formatTimestamp(info.cloudTimestamp) : 'Unavailable');
          addMetaItem(grid, 'File size', formatBytes(info.bytes));
          addMetaItem(grid, 'SHA-256 digest', info.checksumSha256 || 'Unavailable');
          addMetaItem(
            grid,
            'Record counts',
            info.counts ? (info.counts.users + ' users, ' + info.counts.messages + ' messages') : 'Unavailable'
          );
          inspectDialogBody.append(grid);

          if (info.error) {
            const warn = document.createElement('div');
            warn.className = 'banner banner-error';
            const wb = document.createElement('div');
            wb.className = 'banner-body';
            const wt = document.createElement('p');
            wt.className = 'banner-title';
            wt.textContent = 'Validation issue';
            const wd = document.createElement('p');
            wd.className = 'banner-detail';
            wd.textContent = info.error;
            wb.append(wt, wd);
            warn.append(wb);
            inspectDialogBody.append(warn);
          }

          const usersHeading = document.createElement('h2');
          usersHeading.className = 'inspect-heading';
          usersHeading.textContent = 'Users (' + info.users.length + ')';
          inspectDialogBody.append(usersHeading);

          if (info.users.length === 0) {
            const emptyUsers = document.createElement('p');
            emptyUsers.textContent = 'No user records in this snapshot.';
            inspectDialogBody.append(emptyUsers);
          } else {
            const userList = document.createElement('ul');
            userList.className = 'inspect-list';
            for (const u of info.users) {
              const li = document.createElement('li');
              const left = document.createElement('span');
              left.className = 'tabular';
              left.textContent = '#' + u.id + ' ' + u.username + ' (' + u.email + ')';
              const hashPill = document.createElement('span');
              hashPill.className = 'scope-status ' + (u.hasPasswordHash ? 'scope-full' : 'scope-user');
              hashPill.textContent = u.hasPasswordHash ? 'Login credentials: included' : 'Omitted (user export)';
              li.append(left, hashPill);
              userList.append(li);
            }
            inspectDialogBody.append(userList);
          }

          const msgsHeading = document.createElement('h2');
          msgsHeading.className = 'inspect-heading';
          msgsHeading.textContent = 'Messages (' + info.messages.length + ')';
          inspectDialogBody.append(msgsHeading);

          if (info.messages.length === 0) {
            const emptyMsgs = document.createElement('p');
            emptyMsgs.textContent = 'No messages in this snapshot.';
            inspectDialogBody.append(emptyMsgs);
          } else {
            const MAX_PREVIEW = 50;
            const msgList = document.createElement('ul');
            msgList.className = 'inspect-list';
            const initialMessages = info.messages.length > MAX_PREVIEW
              ? info.messages.slice(-MAX_PREVIEW)
              : info.messages;
            appendMessageItems(msgList, initialMessages);
            inspectDialogBody.append(msgList);

            if (info.messages.length > MAX_PREVIEW) {
              const showAllBtn = document.createElement('button');
              showAllBtn.type = 'button';
              showAllBtn.className = 'btn-secondary inspect-more';
              showAllBtn.textContent = 'Show all ' + info.messages.length + ' messages';
              showAllBtn.addEventListener('click', () => {
                msgList.textContent = '';
                appendMessageItems(msgList, info.messages);
                showAllBtn.remove();
              });
              inspectDialogBody.append(showAllBtn);
            }
          }
        } catch (err) {
          if (epoch !== sessionEpoch || seq !== inspectSeq) return;
          inspectDialogBody.textContent = '';
          const errP = document.createElement('p');
          errP.textContent = err instanceof Error ? err.message : 'Failed to inspect snapshot.';
          inspectDialogBody.append(errP);
        }
      }

      // Event Wiring
      toggleKeyBtn.addEventListener('click', () => {
        const showing = keyInput.type === 'text';
        keyInput.type = showing ? 'password' : 'text';
        toggleKeyBtn.textContent = showing ? 'Show' : 'Hide';
        toggleKeyBtn.setAttribute('aria-pressed', String(!showing));
      });

      unlockForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const candidate = keyInput.value.trim();
        if (!candidate) {
          unlockErrorText.textContent = 'Please enter BACKUP_API_KEY.';
          unlockError.hidden = false;
          keyInput.focus();
          return;
        }
        const epoch = sessionEpoch;
        unlockSubmitBtn.disabled = true;
        unlockSubmitBtn.textContent = 'Verifying key...';
        try {
          const res = await apiRequest('GET', '/health', undefined, candidate);
          if (epoch !== sessionEpoch) return;
          if (res.status === 401 || res.status === 403) {
            unlockErrorText.textContent = (res.data && res.data.error) || 'Invalid Backup API key.';
            unlockError.hidden = false;
            return;
          }
          if (!isValidHealthUnlock(res)) {
            unlockErrorText.textContent = (res.data && res.data.error) || ('Unexpected health response (' + res.status + ').');
            unlockError.hidden = false;
            return;
          }
          // Both 200 (healthy) and 503 (Neon unreachable, valid key) unlock the console
          enterWorkspace(candidate, res.data);
        } catch (err) {
          if (epoch !== sessionEpoch) return;
          unlockErrorText.textContent = err instanceof Error ? err.message : 'Could not reach server.';
          unlockError.hidden = false;
        } finally {
          if (epoch === sessionEpoch) {
            unlockSubmitBtn.disabled = false;
            unlockSubmitBtn.textContent = 'Unlock console';
          }
        }
      });

      autoRefreshCheckbox.addEventListener('change', () => {
        if (autoRefreshCheckbox.checked) {
          startPolling();
        } else {
          stopPolling();
        }
      });

      refreshBtn.addEventListener('click', () => {
        void refreshAll();
      });

      lockBtn.addEventListener('click', () => {
        lockConsole();
      });

      createFullBtn.addEventListener('click', () => {
        void handleCreateFullBackup();
      });

      opBannerDismiss.addEventListener('click', () => {
        hideBanner();
      });

      rejectReasonInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          rejectForm.requestSubmit(rejectConfirmBtn);
        }
      });

      rejectDialog.addEventListener('close', () => {
        const choice = rejectDialog.returnValue;
        const req = pendingRejectRequest;
        const reason = rejectReasonInput.value.trim();
        rejectDialog.returnValue = '';
        pendingRejectRequest = null;
        if (choice === 'confirm' && req) {
          void executeRejectRequest(req, reason);
        }
      });

      restoreDialog.addEventListener('close', () => {
        restoreInspectSeq += 1;
        const choice = restoreDialog.returnValue;
        const filename = pendingRestoreFilename;
        restoreDialog.returnValue = '';
        pendingRestoreFilename = null;
        if (choice === 'confirm' && filename && !restoreConfirmBtn.disabled) {
          void executeRestore(filename);
        }
      });

      inspectDialog.addEventListener('close', () => {
        inspectSeq += 1;
        inspectDialog.returnValue = '';
      });

      // Restore session if already unlocked in this tab
      const savedKey = sessionStorage.getItem(STORAGE_KEY);
      if (savedKey) {
        const epoch = sessionEpoch;
        void (async () => {
          try {
            const res = await apiRequest('GET', '/health', undefined, savedKey);
            if (epoch !== sessionEpoch) return;
            if (res.status === 401 || res.status === 403) {
              lockConsole('Saved session key is no longer valid.');
              return;
            }
            if (!isValidHealthUnlock(res)) {
              lockConsole((res.data && res.data.error) || ('Unexpected health response (' + res.status + ').'));
              return;
            }
            enterWorkspace(savedKey, res.data);
          } catch {
            if (epoch !== sessionEpoch) return;
            lockConsole('Unable to reconnect to Backup Storage Server.');
          }
        })();
      }
    })();
  </script>
</body>
</html>`;
}
