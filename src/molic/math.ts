import type * as d3 from 'd3';
import katex from 'katex';

const MATH_BLOCK_RE = /\$\$([\s\S]+?)\$\$/g;
const TALL_MATH_RE = /\\(frac|dfrac|tfrac|sum|int|prod|lim|binom|sqrt)\b/;

export function hasMath(text: string): boolean {
  return /\$\$[\s\S]+?\$\$/.test(text);
}

export function hasTallMath(text: string): boolean {
  const matches = text.matchAll(MATH_BLOCK_RE);
  for (const m of matches) {
    if (TALL_MATH_RE.test(m[1])) {
      return true;
    }
  }
  return false;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Splits text on whitespace outside `$$...$$` so math formulas remain atomic
 * tokens during word wrapping.
 */
export function tokenizePreservingMath(text: string): string[] {
  const tokens: string[] = [];
  let buf = '';
  let i = 0;
  let inMath = false;

  while (i < text.length) {
    if (text[i] === '$' && text[i + 1] === '$') {
      inMath = !inMath;
      buf += '$$';
      i += 2;
      continue;
    }
    if (!inMath && /\s/.test(text[i])) {
      if (buf.length > 0) {
        tokens.push(buf);
        buf = '';
      }
      i += 1;
      continue;
    }
    buf += text[i];
    i += 1;
  }

  if (buf.length > 0) {
    tokens.push(buf);
  }
  return tokens;
}

/**
 * Estimates visible character length for layout sizing, replacing `$$...$$`
 * LaTeX blocks with an approximate rendered width.
 */
export function estimateVisualLength(text: string): number {
  if (!hasMath(text)) {
    return text.length;
  }
  const approx = text.replace(MATH_BLOCK_RE, (_full, expr: string) => {
    const cleaned = expr
      .replace(/\\(text|mathrm|mathbf|mathit|operatorname|left|right)\b/g, '')
      .replace(/\\(frac|dfrac|tfrac)\{([^}]*)\}\{([^}]*)\}/g, (_f, _c, a: string, b: string) =>
        a.length >= b.length ? a : b
      )
      .replace(/\\(langle|rangle|le|leq|ge|geq|ne|neq|approx|times|cdot|to|rightarrow|leftarrow|infty)\b/g, 'x')
      .replace(/\\[a-zA-Z]+/g, 'xx')
      .replace(/[{}^_\s]/g, '');
    return 'x'.repeat(Math.max(2, cleaned.length));
  });
  return approx.length;
}

/**
 * Renders mixed plain text + `$$...$$` LaTeX into safe XHTML using KaTeX MathML.
 */
export function renderMathHtml(text: string): string {
  let out = '';
  let lastIdx = 0;

  for (const match of text.matchAll(MATH_BLOCK_RE)) {
    const start = match.index ?? 0;
    if (start > lastIdx) {
      out += escapeHtml(text.slice(lastIdx, start));
    }
    const expr = match[1].trim();
    const rendered = katex.renderToString(expr, {
      throwOnError: false,
      output: 'mathml',
      displayMode: false,
    });
    out += `<span class="molic-math">${rendered}</span>`;
    lastIdx = start + match[0].length;
  }

  if (lastIdx < text.length) {
    out += escapeHtml(text.slice(lastIdx));
  }

  return out;
}

export interface MathForeignObjectOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  html: string;
  align?: 'left' | 'center' | 'right';
  fontSize?: number;
  fontWeight?: number;
  className?: string;
  color?: string;
}

export function appendMathForeignObject(
  parent: d3.Selection<SVGGElement, unknown, null, undefined>,
  opts: MathForeignObjectOptions
): void {
  const justify =
    opts.align === 'center'
      ? 'center'
      : opts.align === 'right'
      ? 'flex-end'
      : 'flex-start';

  const fo = parent
    .append('foreignObject')
    .attr('class', 'molic-math-container')
    .attr('x', opts.x.toFixed(1))
    .attr('y', opts.y.toFixed(1))
    .attr('width', Math.max(10, opts.width).toFixed(1))
    .attr('height', Math.max(14, opts.height).toFixed(1));

  fo.append('xhtml:div')
    .attr('xmlns', 'http://www.w3.org/1999/xhtml')
    .attr('class', `molic-math-fo${opts.className ? ` ${opts.className}` : ''}`)
    .attr(
      'style',
      `display:flex;align-items:center;justify-content:${justify};width:100%;height:100%;font-size:${opts.fontSize ?? 11.5}px;font-weight:${opts.fontWeight ?? 400};color:${opts.color ?? '#111827'};line-height:1.15;white-space:nowrap;overflow:visible;pointer-events:none;`
    )
    .html(opts.html);
}

