import mermaid from 'mermaid';
import type { Diagram } from 'mermaid/dist/Diagram.js';
import { EXAMPLES } from './examples';
import {
  careDb,
  careDiagram,
  careRenderer,
  db,
  MolicDiagnostic,
  molicDiagram,
  MolicValidationError,
  preserveLayoutComments,
  renderer,
} from './molic';
import './style.css';

type EditorTab = 'molic' | 'care';

const STORAGE_CODE_KEY = 'molic_hri_ide_code_v1';
const STORAGE_CARE_CODE_KEY = 'molic_hri_ide_care_code_v1';
const STORAGE_MOLIC_FILENAME_KEY = 'molic_hri_ide_molic_filename_v1';
const STORAGE_CARE_FILENAME_KEY = 'molic_hri_ide_care_filename_v1';
const STORAGE_MOLIC_EXAMPLE_KEY = 'molic_hri_ide_molic_example_v1';
const STORAGE_CARE_EXAMPLE_KEY = 'molic_hri_ide_care_example_v1';
const STORAGE_TAB_KEY = 'molic_hri_ide_tab_v1';
const STORAGE_EXAMPLE_KEY = 'molic_hri_ide_example_v1';
const STORAGE_STRICT_KEY = 'molic_hri_ide_strict_v1';

const codeEditor = document.getElementById('code-editor') as HTMLTextAreaElement;
const lineGutter = document.getElementById('line-gutter') as HTMLDivElement;
const exampleSelect = document.getElementById('example-select') as HTMLSelectElement;
const currentFileNameInput = document.getElementById('current-file-name') as HTMLInputElement;
const strictToggle = document.getElementById('strict-mode-toggle') as HTMLInputElement;
const diagnosticsList = document.getElementById('diagnostics-list') as HTMLUListElement;
const diagnosticsCount = document.getElementById('diagnostics-count') as HTMLSpanElement;
const statusPill = document.getElementById('status-pill') as HTMLSpanElement;

const tabMolic = document.getElementById('tab-molic') as HTMLButtonElement;
const tabCare = document.getElementById('tab-care') as HTMLButtonElement;

const previewViewport = document.getElementById('preview-viewport') as HTMLDivElement;
const previewStage = document.getElementById('preview-stage') as HTMLDivElement;
const zoomIndicator = document.getElementById('zoom-indicator') as HTMLSpanElement;

const btnResetLayout = document.getElementById('btn-reset-layout') as HTMLButtonElement;
const btnImport = document.getElementById('btn-import') as HTMLButtonElement;
const importFileInput = document.getElementById('import-file-input') as HTMLInputElement;
const btnDownloadMolic = document.getElementById('btn-download-molic') as HTMLButtonElement;
const btnCopyMermaid = document.getElementById('btn-copy-mermaid') as HTMLButtonElement;
const btnExportSvg = document.getElementById('btn-export-svg') as HTMLButtonElement;
const btnExportPng = document.getElementById('btn-export-png') as HTMLButtonElement;

const btnZoomIn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
const btnZoomOut = document.getElementById('btn-zoom-out') as HTMLButtonElement;
const btnZoomReset = document.getElementById('btn-zoom-reset') as HTMLButtonElement;
const btnZoomFit = document.getElementById('btn-zoom-fit') as HTMLButtonElement;

let activeTab: EditorTab = 'molic';
let molicBuffer = '';
let careBuffer = '';
let molicFileName = '';
let careFileName = '';
let molicExampleId = '';
let careExampleId = '';

let renderSeq = 0;
let renderTimer: number | undefined;

// Pan & Zoom state
let scale = 1;
let panX = 0;
let panY = 0;
let isPanning = false;
let panStartX = 0;
let panStartY = 0;

// Drag-and-drop item state
interface DragItemState {
  kind: 'pos' | 'label';
  diagramKind: EditorTab;
  id: string;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
}
let dragItem: DragItemState | null = null;
let dragRafId: number | null = null;

function detectDiagramKind(source: string): EditorTab {
  return /^\s*care\b/.test(source) ? 'care' : 'molic';
}

function getExportBaseName(rawName: string, fallback: string): string {
  const withoutExt = rawName.trim().replace(/\.(molic|care|txt|mmd)$/i, '');
  const safe = withoutExt.replace(/[\\/:*?"<>|]+/g, '_').trim();
  return safe || fallback;
}

function getActiveExportName(kind: 'source' | 'svg' | 'png'): string {
  const isCare = activeTab === 'care';
  const activeExId = isCare ? careExampleId : molicExampleId;
  const activeFileName = (isCare ? careFileName : molicFileName).trim();
  const matchedExample = activeExId
    ? EXAMPLES.find((e) => e.id === activeExId)
    : undefined;

  const isBuiltInUnrenamed = Boolean(
    matchedExample && activeFileName === matchedExample.label
  );

  const fallback = isCare ? 'care-diagram' : 'molic-diagram';
  const baseName = isBuiltInUnrenamed
    ? matchedExample!.id
    : getExportBaseName(activeFileName, fallback);

  if (kind === 'source') {
    const ext = isCare ? 'care' : 'molic';
    return `${baseName}.${ext}`;
  }
  const suffix = isBuiltInUnrenamed && isCare ? '-care' : '';
  return `${baseName}${suffix}.${kind}`;
}

function syncFileMetaUI(): void {
  const isCareTab = activeTab === 'care';
  const activeFile = isCareTab ? careFileName : molicFileName;
  const activeExId = isCareTab ? careExampleId : molicExampleId;
  currentFileNameInput.value = activeFile;
  exampleSelect.value =
    activeExId && EXAMPLES.some((e) => e.id === activeExId) ? activeExId : '';
}

function saveActiveBuffer(): void {
  if (activeTab === 'care') {
    careBuffer = codeEditor.value;
    localStorage.setItem(STORAGE_CARE_CODE_KEY, careBuffer);
  } else {
    molicBuffer = codeEditor.value;
    localStorage.setItem(STORAGE_CODE_KEY, molicBuffer);
  }
}

function updateTabUI(): void {
  const isCareTab = activeTab === 'care';
  tabMolic.classList.toggle('active', !isCareTab);
  tabMolic.setAttribute('aria-selected', String(!isCareTab));
  tabCare.classList.toggle('active', isCareTab);
  tabCare.setAttribute('aria-selected', String(isCareTab));
  btnDownloadMolic.textContent = isCareTab ? 'Baixar .care' : 'Baixar .molic';
  syncFileMetaUI();
}

function upsertLayoutComment(
  source: string,
  kind: 'pos' | 'label',
  id: string,
  x: number,
  y: number
): string {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const commentLine = `  %% @${kind} ${id} ${rx},${ry}`;
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lineRegex = new RegExp(`^\\s*(?:%%\\s*)?@${kind}\\s+${escapedId}\\b.*$`, 'm');

  if (lineRegex.test(source)) {
    return source.replace(lineRegex, commentLine);
  }

  const trimmedEnd = source.replace(/\s+$/, '');
  const headerComment = '  %% Layout (posições manuais)';
  if (trimmedEnd.includes(headerComment)) {
    return `${trimmedEnd}\n${commentLine}`;
  }
  return `${trimmedEnd}\n\n${headerComment}\n${commentLine}`;
}

function stripLayoutComments(source: string): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const kept = lines.filter((line) => {
    const t = line.trim();
    if (/^(?:%%\s*)?@(pos|label)\s+/.test(t)) return false;
    if (t === '%% Layout (posições manuais)') return false;
    return true;
  });
  return kept.join('\n').replace(/\s+$/, '');
}

function applyTransform(): void {
  previewStage.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  zoomIndicator.textContent = `${Math.round(scale * 100)}%`;
}

function fitToViewport(): void {
  const svg = previewStage.querySelector('svg');
  if (!svg) return;
  const vb = svg.viewBox.baseVal;
  const svgW = vb?.width || svg.clientWidth || 600;
  const svgH = vb?.height || svg.clientHeight || 400;
  const vpW = previewViewport.clientWidth;
  const vpH = previewViewport.clientHeight;
  if (vpW <= 0 || vpH <= 0) return;

  const pad = 48;
  const nextScale = Math.min(
    1.5,
    Math.max(0.2, Math.min((vpW - pad) / svgW, (vpH - pad) / svgH))
  );
  scale = nextScale;
  panX = Math.max(12, (vpW - svgW * scale) / 2 - 24 * scale);
  panY = Math.max(12, (vpH - svgH * scale) / 2 - 24 * scale);
  applyTransform();
}

function updateGutter(): void {
  const lineCount = codeEditor.value.split('\n').length;
  const nums: string[] = [];
  for (let i = 1; i <= lineCount; i++) {
    nums.push(String(i));
  }
  lineGutter.textContent = nums.join('\n');
  lineGutter.scrollTop = codeEditor.scrollTop;
}

function jumpToLine(line: number): void {
  const lines = codeEditor.value.split('\n');
  const clamped = Math.max(1, Math.min(line, lines.length));
  let charIdx = 0;
  for (let i = 0; i < clamped - 1; i++) {
    charIdx += lines[i].length + 1;
  }
  codeEditor.focus();
  codeEditor.setSelectionRange(charIdx, charIdx + lines[clamped - 1].length);
  const lineHeight = 20.15;
  codeEditor.scrollTop = Math.max(0, (clamped - 4) * lineHeight);
  lineGutter.scrollTop = codeEditor.scrollTop;
}

function renderDiagnostics(
  diagnostics: MolicDiagnostic[],
  blockingError?: MolicDiagnostic
): void {
  const items: MolicDiagnostic[] = [];
  if (blockingError) {
    items.push(blockingError);
  }
  for (const d of diagnostics) {
    if (
      !blockingError ||
      d.line !== blockingError.line ||
      d.message !== blockingError.message
    ) {
      items.push(d);
    }
  }

  diagnosticsList.innerHTML = '';

  const errorCount = items.filter((d) => d.severity === 'error').length;
  const warnCount = items.filter((d) => d.severity === 'warning').length;

  if (errorCount > 0) {
    statusPill.className = 'status-pill status-error';
    statusPill.textContent = `${errorCount} erro(s)`;
  } else if (warnCount > 0) {
    statusPill.className = 'status-pill status-warn';
    statusPill.textContent = `${warnCount} aviso(s)`;
  } else {
    statusPill.className = 'status-pill status-ok';
    statusPill.textContent = 'Válido';
  }

  diagnosticsCount.textContent =
    items.length === 0
      ? '0 problemas'
      : `${items.length} ${items.length === 1 ? 'problema' : 'problemas'}`;

  if (items.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'diag-empty';
    emptyLi.textContent = 'Nenhum erro ou aviso encontrado.';
    diagnosticsList.appendChild(emptyLi);
    return;
  }

  for (const diag of items) {
    const li = document.createElement('li');
    li.className = `diag-item ${
      diag.severity === 'error' ? 'diag-error' : 'diag-warning'
    }`;
    li.title = 'Clique para ir até a linha';

    const lineSpan = document.createElement('span');
    lineSpan.className = 'diag-line';
    lineSpan.textContent = `[L${diag.line}]`;

    const msgSpan = document.createElement('span');
    msgSpan.textContent = diag.message;

    li.appendChild(lineSpan);
    li.appendChild(msgSpan);
    li.addEventListener('click', () => jumpToLine(diag.line));
    diagnosticsList.appendChild(li);
  }
}

async function renderDiagram(autoFit = false): Promise<void> {
  const source = codeEditor.value;
  saveActiveBuffer();

  const diagramKind = detectDiagramKind(source);
  const currentDb = diagramKind === 'care' ? careDb : db;
  const currentSeq = ++renderSeq;
  const svgId = `${diagramKind}-svg-${currentSeq}`;

  try {
    const result = await mermaid.render(svgId, preserveLayoutComments(source));
    if (currentSeq !== renderSeq) return;
    previewStage.innerHTML = result.svg;
    renderDiagnostics(currentDb.getDiagnostics());
    if (autoFit) {
      fitToViewport();
    }
  } catch (err) {
    if (currentSeq !== renderSeq) return;
    if (err instanceof MolicValidationError) {
      const diagList =
        err.diagnostics.length > 0
          ? err.diagnostics
          : [
              {
                severity: 'error' as const,
                code: err.code,
                message: err.message.replace(/^Line \d+:\s*/, ''),
                line: err.line,
              },
            ];
      renderDiagnostics(diagList);
    } else {
      const rawMessage = err instanceof Error ? err.message : String(err);
      const lineMatch = rawMessage.match(/Line\s+(\d+):\s*(.+)/i);
      const parsedLine = lineMatch ? Number(lineMatch[1]) : 1;
      const cleanMsg = lineMatch ? lineMatch[2] : rawMessage;
      renderDiagnostics(currentDb.getDiagnostics(), {
        severity: 'error',
        code: 'PARSE_ERROR',
        message: cleanMsg,
        line: parsedLine,
      });
    }
  }
}

function scheduleRender(): void {
  window.clearTimeout(renderTimer);
  renderTimer = window.setTimeout(() => {
    void renderDiagram(false);
  }, 200);
}

function switchTab(nextTab: EditorTab): void {
  if (activeTab === nextTab) return;
  saveActiveBuffer();
  activeTab = nextTab;
  localStorage.setItem(STORAGE_TAB_KEY, activeTab);
  codeEditor.value = activeTab === 'care' ? careBuffer : molicBuffer;
  updateTabUI();
  updateGutter();
  void renderDiagram(true);
}

function getRenderedSvgElement(): SVGSVGElement | null {
  return previewStage.querySelector('svg');
}

function serializeSvg(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  return new XMLSerializer().serializeToString(clone);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function init(): Promise<void> {
  // Populate examples dropdown with a custom/imported placeholder option
  const customOpt = document.createElement('option');
  customOpt.value = '';
  customOpt.textContent = '— Arquivo importado —';
  exampleSelect.appendChild(customOpt);

  for (const ex of EXAMPLES) {
    const opt = document.createElement('option');
    opt.value = ex.id;
    opt.textContent = ex.label;
    exampleSelect.appendChild(opt);
  }

  // Restore saved state
  const savedStrict = localStorage.getItem(STORAGE_STRICT_KEY) === 'true';
  strictToggle.checked = savedStrict;
  db.setStrictMode(savedStrict);
  careDb.setStrictMode(savedStrict);

  const savedExample = localStorage.getItem(STORAGE_EXAMPLE_KEY) || EXAMPLES[0].id;
  const initialExample =
    EXAMPLES.find((e) => e.id === savedExample) ?? EXAMPLES[0];

  const savedMolic = localStorage.getItem(STORAGE_CODE_KEY);
  const savedCare = localStorage.getItem(STORAGE_CARE_CODE_KEY);

  molicBuffer =
    savedMolic && savedMolic.trim().length > 0
      ? savedMolic
      : initialExample.code;
  careBuffer =
    savedCare && savedCare.trim().length > 0
      ? savedCare
      : initialExample.careCode;

  const savedMolicEx = localStorage.getItem(STORAGE_MOLIC_EXAMPLE_KEY);
  const savedCareEx = localStorage.getItem(STORAGE_CARE_EXAMPLE_KEY);
  molicExampleId =
    savedMolicEx !== null ? savedMolicEx : initialExample.id;
  careExampleId =
    savedCareEx !== null ? savedCareEx : initialExample.id;

  const savedMolicFile = localStorage.getItem(STORAGE_MOLIC_FILENAME_KEY);
  const savedCareFile = localStorage.getItem(STORAGE_CARE_FILENAME_KEY);
  const molicMatchedEx = EXAMPLES.find((e) => e.id === molicExampleId);
  const careMatchedEx = EXAMPLES.find((e) => e.id === careExampleId);
  molicFileName =
    savedMolicFile && savedMolicFile.trim().length > 0
      ? savedMolicFile
      : molicMatchedEx?.label ?? initialExample.label;
  careFileName =
    savedCareFile && savedCareFile.trim().length > 0
      ? savedCareFile
      : careMatchedEx?.label ?? initialExample.label;

  const savedTab = localStorage.getItem(STORAGE_TAB_KEY);
  activeTab = savedTab === 'care' ? 'care' : 'molic';

  codeEditor.value = activeTab === 'care' ? careBuffer : molicBuffer;
  updateTabUI();
  updateGutter();

  await mermaid.registerExternalDiagrams([molicDiagram, careDiagram]);
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
  });

  await renderDiagram(true);

  // Tab switch events
  tabMolic.addEventListener('click', () => switchTab('molic'));
  tabCare.addEventListener('click', () => switchTab('care'));

  // Editor events
  codeEditor.addEventListener('input', () => {
    updateGutter();
    scheduleRender();
  });

  codeEditor.addEventListener('scroll', () => {
    lineGutter.scrollTop = codeEditor.scrollTop;
  });

  codeEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = codeEditor.selectionStart;
      const end = codeEditor.selectionEnd;
      const val = codeEditor.value;
      codeEditor.value = `${val.slice(0, start)}  ${val.slice(end)}`;
      codeEditor.selectionStart = codeEditor.selectionEnd = start + 2;
      updateGutter();
      scheduleRender();
    }
  });

  // Example selector updates both synchronized tabs
  exampleSelect.addEventListener('change', () => {
    const chosen = EXAMPLES.find((e) => e.id === exampleSelect.value);
    if (!chosen) return;
    localStorage.setItem(STORAGE_EXAMPLE_KEY, chosen.id);
    molicBuffer = chosen.code;
    careBuffer = chosen.careCode;
    molicExampleId = chosen.id;
    careExampleId = chosen.id;
    molicFileName = chosen.label;
    careFileName = chosen.label;
    localStorage.setItem(STORAGE_CODE_KEY, molicBuffer);
    localStorage.setItem(STORAGE_CARE_CODE_KEY, careBuffer);
    localStorage.setItem(STORAGE_MOLIC_EXAMPLE_KEY, molicExampleId);
    localStorage.setItem(STORAGE_CARE_EXAMPLE_KEY, careExampleId);
    localStorage.setItem(STORAGE_MOLIC_FILENAME_KEY, molicFileName);
    localStorage.setItem(STORAGE_CARE_FILENAME_KEY, careFileName);
    codeEditor.value = activeTab === 'care' ? careBuffer : molicBuffer;
    syncFileMetaUI();
    updateGutter();
    void renderDiagram(true);
  });

  // Editable active file name field
  currentFileNameInput.addEventListener('input', () => {
    const nextName = currentFileNameInput.value;
    if (activeTab === 'care') {
      careFileName = nextName;
      localStorage.setItem(STORAGE_CARE_FILENAME_KEY, careFileName);
    } else {
      molicFileName = nextName;
      localStorage.setItem(STORAGE_MOLIC_FILENAME_KEY, molicFileName);
    }
  });

  // Strict mode toggle applies to both MoLIC and CARE validators
  strictToggle.addEventListener('change', () => {
    const strict = strictToggle.checked;
    db.setStrictMode(strict);
    careDb.setStrictMode(strict);
    localStorage.setItem(STORAGE_STRICT_KEY, String(strict));
    void renderDiagram(false);
  });

  // Reset manual layout
  btnResetLayout.addEventListener('click', () => {
    const cleaned = stripLayoutComments(codeEditor.value);
    if (cleaned !== codeEditor.value.replace(/\s+$/, '')) {
      codeEditor.value = cleaned;
      updateGutter();
      void renderDiagram(true);
    } else {
      const kind = detectDiagramKind(codeEditor.value);
      if (kind === 'care') {
        careDb.clear();
      } else {
        db.clear();
      }
      void renderDiagram(true);
    }
  });

  // Import / Export & Copy Mermaid
  btnImport.addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', async () => {
    const file = importFileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    const detected = detectDiagramKind(text);
    if (detected === 'care') {
      careBuffer = text;
      careFileName = file.name;
      careExampleId = '';
      localStorage.setItem(STORAGE_CARE_CODE_KEY, careBuffer);
      localStorage.setItem(STORAGE_CARE_FILENAME_KEY, careFileName);
      localStorage.setItem(STORAGE_CARE_EXAMPLE_KEY, careExampleId);
    } else {
      molicBuffer = text;
      molicFileName = file.name;
      molicExampleId = '';
      localStorage.setItem(STORAGE_CODE_KEY, molicBuffer);
      localStorage.setItem(STORAGE_MOLIC_FILENAME_KEY, molicFileName);
      localStorage.setItem(STORAGE_MOLIC_EXAMPLE_KEY, molicExampleId);
    }
    activeTab = detected;
    localStorage.setItem(STORAGE_TAB_KEY, activeTab);
    codeEditor.value = text;
    updateTabUI();
    updateGutter();
    void renderDiagram(true);
    importFileInput.value = '';
  });

  btnDownloadMolic.addEventListener('click', () => {
    const blob = new Blob([codeEditor.value], {
      type: 'text/plain;charset=utf-8',
    });
    triggerDownload(blob, getActiveExportName('source'));
  });

  btnCopyMermaid.addEventListener('click', async () => {
    const wrapped = `\`\`\`mermaid\n${codeEditor.value.trim()}\n\`\`\`\n`;
    await navigator.clipboard.writeText(wrapped);
    const prev = btnCopyMermaid.textContent;
    btnCopyMermaid.textContent = 'Copiado!';
    window.setTimeout(() => {
      btnCopyMermaid.textContent = prev;
    }, 1400);
  });

  // Export SVG
  btnExportSvg.addEventListener('click', () => {
    const svg = getRenderedSvgElement();
    if (!svg) return;
    const svgText = serializeSvg(svg);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, getActiveExportName('svg'));
  });

  // Export PNG (2x resolution on white background)
  btnExportPng.addEventListener('click', () => {
    const svg = getRenderedSvgElement();
    if (!svg) return;
    const vb = svg.viewBox.baseVal;
    const width = vb?.width || Number(svg.getAttribute('width')) || 800;
    const height = vb?.height || Number(svg.getAttribute('height')) || 600;
    const svgText = serializeSvg(svg);
    const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;

    const img = new Image();
    img.onload = () => {
      const exportScale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width * exportScale);
      canvas.height = Math.ceil(height * exportScale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) {
          triggerDownload(blob, getActiveExportName('png'));
        }
      }, 'image/png');
    };
    img.src = svgUrl;
  });

  // Drag-and-drop for MoLIC nodes, MoLIC edge labels, and CARE signs
  previewStage.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const target = e.target as Element | null;
    if (!target) return;

    const diagramKind = detectDiagramKind(codeEditor.value);
    const nodeEl = target.closest('.molic-node') as SVGGElement | null;
    const labelEl = !nodeEl
      ? (target.closest('.molic-edge-label-group') as SVGGElement | null)
      : null;

    if (nodeEl) {
      const id = nodeEl.getAttribute('data-node-id');
      const sx = Number(nodeEl.getAttribute('data-x'));
      const sy = Number(nodeEl.getAttribute('data-y'));
      if (!id || Number.isNaN(sx) || Number.isNaN(sy)) return;
      e.stopPropagation();
      e.preventDefault();
      dragItem = {
        kind: 'pos',
        diagramKind,
        id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: sx,
        startY: sy,
        lastX: sx,
        lastY: sy,
        moved: false,
      };
      previewViewport.classList.add('is-dragging-item');
      return;
    }

    if (labelEl && diagramKind === 'molic') {
      const id = labelEl.getAttribute('data-edge-id');
      const sx = Number(labelEl.getAttribute('data-x'));
      const sy = Number(labelEl.getAttribute('data-y'));
      if (!id || Number.isNaN(sx) || Number.isNaN(sy)) return;
      e.stopPropagation();
      e.preventDefault();
      dragItem = {
        kind: 'label',
        diagramKind: 'molic',
        id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: sx,
        startY: sy,
        lastX: sx,
        lastY: sy,
        moved: false,
      };
      previewViewport.classList.add('is-dragging-item');
    }
  });

  // Pan & Zoom handlers
  previewViewport.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || dragItem) return;
    isPanning = true;
    panStartX = e.clientX - panX;
    panStartY = e.clientY - panY;
    previewViewport.classList.add('is-panning');
  });

  const redrawDuringDrag = (kind: EditorTab, svg: SVGSVGElement): void => {
    if (kind === 'care') {
      careRenderer.draw('', svg.id, '', { db: careDb } as unknown as Diagram);
    } else {
      renderer.draw('', svg.id, '', { db } as unknown as Diagram);
    }
  };

  window.addEventListener('mousemove', (e) => {
    if (dragItem) {
      const dxPx = e.clientX - dragItem.startClientX;
      const dyPx = e.clientY - dragItem.startClientY;
      if (Math.hypot(dxPx, dyPx) > 2) {
        dragItem.moved = true;
      }
      const nextX = Math.max(24, dragItem.startX + dxPx / scale);
      const nextY = Math.max(24, dragItem.startY + dyPx / scale);
      dragItem.lastX = nextX;
      dragItem.lastY = nextY;

      if (dragItem.diagramKind === 'care') {
        careDb.setNodePosition(dragItem.id, nextX, nextY);
      } else if (dragItem.kind === 'pos') {
        db.setNodePosition(dragItem.id, nextX, nextY);
      } else {
        db.setEdgeLabelPosition(dragItem.id, nextX, nextY);
      }

      if (dragRafId === null) {
        const activeKind = dragItem.diagramKind;
        dragRafId = window.requestAnimationFrame(() => {
          dragRafId = null;
          const svg = getRenderedSvgElement();
          if (svg) {
            redrawDuringDrag(activeKind, svg);
          }
        });
      }
      return;
    }

    if (!isPanning) return;
    panX = e.clientX - panStartX;
    panY = e.clientY - panStartY;
    applyTransform();
  });

  window.addEventListener('mouseup', () => {
    if (dragItem) {
      const finished = dragItem;
      dragItem = null;
      previewViewport.classList.remove('is-dragging-item');

      if (finished.moved) {
        if (finished.diagramKind === 'care') {
          careDb.setNodePosition(finished.id, finished.lastX, finished.lastY);
        } else if (finished.kind === 'pos') {
          db.setNodePosition(finished.id, finished.lastX, finished.lastY);
        } else {
          db.setEdgeLabelPosition(finished.id, finished.lastX, finished.lastY);
        }
        const svg = getRenderedSvgElement();
        if (svg) {
          redrawDuringDrag(finished.diagramKind, svg);
        }
        codeEditor.value = upsertLayoutComment(
          codeEditor.value,
          finished.kind,
          finished.id,
          finished.lastX,
          finished.lastY
        );
        updateGutter();
        saveActiveBuffer();
      }
      return;
    }

    if (!isPanning) return;
    isPanning = false;
    previewViewport.classList.remove('is-panning');
  });

  previewViewport.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const rect = previewViewport.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextScale = Math.min(3.0, Math.max(0.2, scale * factor));
      const ratio = nextScale / scale;

      panX = mouseX - (mouseX - panX) * ratio;
      panY = mouseY - (mouseY - panY) * ratio;
      scale = nextScale;
      applyTransform();
    },
    { passive: false }
  );

  btnZoomIn.addEventListener('click', () => {
    scale = Math.min(3.0, scale * 1.15);
    applyTransform();
  });

  btnZoomOut.addEventListener('click', () => {
    scale = Math.max(0.2, scale * 0.85);
    applyTransform();
  });

  btnZoomReset.addEventListener('click', () => {
    scale = 1;
    panX = 0;
    panY = 0;
    applyTransform();
  });

  btnZoomFit.addEventListener('click', () => {
    fitToViewport();
  });
}

void init();
