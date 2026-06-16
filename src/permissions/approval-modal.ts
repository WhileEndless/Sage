import { Modal, App } from 'obsidian';
import type { PendingOperation } from '../types';
import { t } from '../i18n';

// ── Minimal Myers diff ───────────────────────────────────────────────────────
type DiffOp = { type: 'eq' | 'del' | 'ins'; line: string; oldLine?: number; newLine?: number };

function diffLines(oldText: string, newText: string): DiffOp[] {
  const a = oldText === '' ? [] : oldText.split('\n');
  const b = newText === '' ? [] : newText.split('\n');
  const n = a.length, m = b.length;
  const max = n + m;
  if (max === 0) return [];

  // Myers diff — forward path
  const v: number[] = new Array(2 * max + 1).fill(0);
  const trace: number[][] = [];

  outer:
  for (let d = 0; d <= max; d++) {
    trace.push([...v]);
    for (let k = -d; k <= d; k += 2) {
      const ki = k + max;
      let x: number;
      if (k === -d || (k !== d && v[ki - 1] < v[ki + 1])) {
        x = v[ki + 1];
      } else {
        x = v[ki - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[ki] = x;
      if (x >= n && y >= m) { trace.push([...v]); break outer; }
    }
  }

  // Backtrack
  const ops: DiffOp[] = [];
  let x = n, y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const vv = trace[d];
    const ki = (x - y) + max;
    let prevK: number;
    if (d === 0) { prevK = ki; }
    else if ((x - y) === -d || ((x - y) !== d && vv[ki - 1] < vv[ki + 1])) {
      prevK = ki + 1;
    } else {
      prevK = ki - 1;
    }
    const prevX = d > 0 ? trace[d - 1][prevK] : 0;
    const prevY = prevX - (prevK - max);

    while (x > prevX && y > prevY) { x--; y--; ops.unshift({ type: 'eq', line: a[x], oldLine: x + 1, newLine: y + 1 }); }
    if (d > 0) {
      if (x > prevX) { x--; ops.unshift({ type: 'del', line: a[x], oldLine: x + 1 }); }
      else if (y > prevY) { y--; ops.unshift({ type: 'ins', line: b[y], newLine: y + 1 }); }
    }
  }
  return ops;
}

// Group ops into hunks with N context lines
interface Hunk { ops: DiffOp[]; oldStart: number; newStart: number }

function buildHunks(ops: DiffOp[], ctx = 3): Hunk[] {
  const hunks: Hunk[] = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].type === 'eq') { i++; continue; }
    // found a change — collect surrounding context
    const start = Math.max(0, i - ctx);
    let end = i;
    while (end < ops.length && (ops[end].type !== 'eq' || end < i + ctx + 1)) end++;
    end = Math.min(ops.length, end + ctx);

    const slice = ops.slice(start, end);
    const oldStart = slice.find(o => o.oldLine !== undefined)?.oldLine ?? 1;
    const newStart = slice.find(o => o.newLine !== undefined)?.newLine ?? 1;
    hunks.push({ ops: slice, oldStart, newStart });
    i = end;
  }
  return hunks;
}

// ── Modal ───────────────────────────────────────────────────────────────────
export class ApprovalModal extends Modal {
  private onResolve: (result: { approved: boolean; editedContent?: string }) => void;
  private op: PendingOperation;
  private editMode = false;
  private editedContent: string;

  constructor(
    app: App,
    op: PendingOperation,
    onResolve: (result: { approved: boolean; editedContent?: string }) => void,
  ) {
    super(app);
    this.op = op;
    this.onResolve = onResolve;
    this.editedContent = op.newContent ?? '';
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('llm-approval-modal');

    // ── Header ──
    const header = contentEl.createEl('div', { cls: 'llm-approval-header' });
    if (this.op.isDangerous) header.addClass('llm-approval-danger');

    const titleRow = header.createEl('div', { cls: 'llm-approval-title-row' });
    titleRow.createEl('span', { text: this.op.isDangerous ? '⚠ ' : '📝 ', cls: 'llm-approval-title-icon' });
    titleRow.createEl('span', { text: this.op.description, cls: 'llm-approval-title-text' });

    const pathRow = header.createEl('div', { cls: 'llm-approval-path' });
    pathRow.createEl('code', { text: this.op.targetPath });

    if (this.op.isDangerous) {
      const warn = header.createEl('div', { cls: 'llm-approval-warning' });
      warn.textContent = t('deleteWarning');
      if (this.op.itemCount !== undefined) {
        warn.textContent += ` (${this.op.itemCount} öğe)`;
      }
    }

    // ── Diff view ──
    if (this.op.oldContent !== undefined && this.op.newContent !== undefined) {
      this.renderGitDiff(contentEl, this.op.oldContent, this.op.newContent);
    } else if (this.op.newContent !== undefined) {
      // New file — show all as added
      this.renderGitDiff(contentEl, '', this.op.newContent);
    }

    // ── Edit area ──
    const editArea = contentEl.createEl('div', { cls: 'llm-edit-area' });
    editArea.style.display = 'none';
    const textarea = editArea.createEl('textarea', { cls: 'llm-edit-textarea' });
    textarea.value = this.editedContent;
    textarea.rows = 12;
    textarea.addEventListener('input', () => { this.editedContent = textarea.value; });

    // ── Permanent permission checkbox ──
    const permRow = contentEl.createEl('div', { cls: 'llm-perm-row' });
    const permCheck = permRow.createEl('input', { attr: { type: 'checkbox' } });
    permRow.createEl('label', { text: t('permanentPermission') });

    // ── Buttons ──
    const btnRow = contentEl.createEl('div', { cls: 'llm-approval-buttons' });

    const editBtn = btnRow.createEl('button', { text: t('edit'), cls: 'llm-btn-secondary' });
    editBtn.addEventListener('click', () => {
      this.editMode = !this.editMode;
      editArea.style.display = this.editMode ? 'block' : 'none';
      editBtn.textContent = this.editMode ? t('close') : t('edit');
      if (this.editMode) textarea.focus();
    });

    const approveBtn = btnRow.createEl('button', { text: t('approve'), cls: 'llm-btn-primary' });
    approveBtn.addEventListener('click', () => {
      if (permCheck.checked) {
        document.dispatchEvent(new CustomEvent('llm-permanent-grant', { detail: { path: this.op.targetPath } }));
      }
      this.close();
      this.onResolve(this.editMode ? { approved: true, editedContent: this.editedContent } : { approved: true });
    });

    const approveAllBtn = btnRow.createEl('button', { text: t('approveAll'), cls: 'llm-btn-secondary' });
    approveAllBtn.addEventListener('click', () => {
      document.dispatchEvent(new CustomEvent('llm-approve-all'));
      this.close();
      this.onResolve({ approved: true });
    });

    const rejectBtn = btnRow.createEl('button', { text: t('reject'), cls: 'llm-btn-danger' });
    rejectBtn.addEventListener('click', () => { this.close(); this.onResolve({ approved: false }); });

    const rejectAllBtn = btnRow.createEl('button', { text: t('rejectAll'), cls: 'llm-btn-danger' });
    rejectAllBtn.addEventListener('click', () => {
      document.dispatchEvent(new CustomEvent('llm-reject-all'));
      this.close();
      this.onResolve({ approved: false });
    });
  }

  private renderGitDiff(container: HTMLElement, oldText: string, newText: string): void {
    const ops = diffLines(oldText, newText);
    const hunks = buildHunks(ops, 3);

    const diffEl = container.createEl('div', { cls: 'llm-git-diff' });

    if (hunks.length === 0) {
      diffEl.createEl('div', { text: 'Değişiklik yok.', cls: 'llm-diff-empty' });
      return;
    }

    // Stats bar
    const added = ops.filter(o => o.type === 'ins').length;
    const removed = ops.filter(o => o.type === 'del').length;
    const statsBar = diffEl.createEl('div', { cls: 'llm-diff-stats' });
    if (added) statsBar.createEl('span', { text: `+${added}`, cls: 'llm-diff-stat-add' });
    if (removed) statsBar.createEl('span', { text: `-${removed}`, cls: 'llm-diff-stat-del' });
    statsBar.createEl('span', { text: this.op.targetPath, cls: 'llm-diff-stat-file' });

    const table = diffEl.createEl('table', { cls: 'llm-diff-table' });
    const tbody = table.createEl('tbody');

    for (const hunk of hunks) {
      // Hunk header: @@ -old +new @@
      const oldCount = hunk.ops.filter(o => o.type !== 'ins').length;
      const newCount = hunk.ops.filter(o => o.type !== 'del').length;
      const hunkHeader = tbody.createEl('tr', { cls: 'llm-diff-hunk-header' });
      hunkHeader.createEl('td', { attr: { colspan: '4' } })
        .createEl('span', { text: `@@ -${hunk.oldStart},${oldCount} +${hunk.newStart},${newCount} @@` });

      for (const op of hunk.ops) {
        const tr = tbody.createEl('tr', { cls: `llm-diff-row llm-diff-row-${op.type}` });

        // Old line number
        tr.createEl('td', {
          text: op.type !== 'ins' && op.oldLine !== undefined ? String(op.oldLine) : '',
          cls: 'llm-diff-ln',
        });
        // New line number
        tr.createEl('td', {
          text: op.type !== 'del' && op.newLine !== undefined ? String(op.newLine) : '',
          cls: 'llm-diff-ln',
        });
        // Sign
        tr.createEl('td', {
          text: op.type === 'ins' ? '+' : op.type === 'del' ? '-' : ' ',
          cls: 'llm-diff-sign',
        });
        // Content
        tr.createEl('td', { text: op.line, cls: 'llm-diff-content' });
      }
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
