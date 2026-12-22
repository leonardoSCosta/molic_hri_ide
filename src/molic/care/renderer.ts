import * as d3 from 'd3';
import type { Diagram } from 'mermaid/dist/Diagram.js';
import type { DiagramRenderer } from 'mermaid/dist/diagram-api/types.js';
import {
  appendMathForeignObject,
  estimateVisualLength,
  hasMath,
  hasTallMath,
  renderMathHtml,
  tokenizePreservingMath,
} from '../math';
import { careDb as defaultCareDb, CareDB } from './db';
import { careStyles } from './styles';
import { CareBlock, CareChild, CareModality, CareTopItem } from './types';

const CHAR_WIDTH_REGULAR = 6.45;
const CHAR_WIDTH_BOLD = 7.15;
const LINE_HEIGHT = 16;
const PROP_BOX_SIZE = 22;
const PROP_TO_BRACKET_GAP = 12;
const BRACKET_ARM = 7;
const BRACKET_PAD_X = 10;
const BRACKET_PAD_Y = 4;
const RIGHT_LABEL_GAP = 6;
const STATE_RADIUS = 14;
const TRANSITION_LIFT = 16;
const ACTION_LABEL_OFFSET = 18;
const MODALITY_MAX_CHARS = 38;

type SvgGSelection = d3.Selection<SVGGElement, unknown, null, undefined>;

interface ModalityLayout {
  kind: 'modality';
  modality: CareModality;
  lines: string[];
  width: number;
  height: number;
}

interface BlockLayout {
  kind: 'block';
  block: CareBlock;
  children: ChildLayout[];
  childOffsetsY: number[];
  contentWidth: number;
  contentHeight: number;
  rightMetaWidth: number;
  bracketLeftX: number; // relative to block origin
  bracketRightX: number; // relative to block origin
  bracketTopY: number; // relative to block origin
  bracketBottomY: number; // relative to block origin
  contentLeftX: number; // relative to block origin
  contentTopY: number; // relative to block origin
  width: number;
  height: number;
}

type ChildLayout = ModalityLayout | BlockLayout;

interface TopItemLayout {
  item: CareTopItem;
  blockLayout: BlockLayout;
  blockOffsetX: number;
  blockOffsetY: number;
  stateSpan: number;
  stateCenterY: number;
  midX: number;
  width: number;
  height: number;
}

function estimateTextWidth(text: string, bold = false): number {
  const len = hasMath(text) ? estimateVisualLength(text) : text.length;
  return len * (bold ? CHAR_WIDTH_BOLD : CHAR_WIDTH_REGULAR);
}

function getCareLineHeight(text: string, base = LINE_HEIGHT): number {
  return hasTallMath(text) ? base + 8 : base;
}

function wrapDescriptionLines(
  modality: string,
  description: string
): string[] {
  const quoted = `“${description}”`;
  const firstBudget = Math.max(
    18,
    MODALITY_MAX_CHARS - modality.length - 1
  );
  const words = tokenizePreservingMath(quoted);
  if (words.length === 0) return ['“”'];

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const budget = lines.length === 0 ? firstBudget : MODALITY_MAX_CHARS;
    const wordLen = estimateVisualLength(word);
    const currentLen = estimateVisualLength(current);
    if (!current) {
      current = word;
    } else if (currentLen + 1 + wordLen <= budget) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function measureModality(modality: CareModality): ModalityLayout {
  if (modality.description === undefined) {
    return {
      kind: 'modality',
      modality,
      lines: [],
      width: Math.ceil(estimateTextWidth(modality.modality, true) + 4),
      height: LINE_HEIGHT,
    };
  }

  const lines = wrapDescriptionLines(modality.modality, modality.description);
  const firstLineW =
    estimateTextWidth(modality.modality, true) +
    6 +
    estimateTextWidth(lines[0], false);
  const otherMaxW = lines
    .slice(1)
    .reduce((acc, l) => Math.max(acc, estimateTextWidth(l, false)), 0);
  const totalH = lines.reduce((acc, l) => acc + getCareLineHeight(l), 0);

  return {
    kind: 'modality',
    modality,
    lines,
    width: Math.ceil(Math.max(firstLineW, otherMaxW) + 4),
    height: Math.max(LINE_HEIGHT, totalH),
  };
}

function measureChild(child: CareChild): ChildLayout {
  return child.kind === 'modality'
    ? measureModality(child)
    : measureBlock(child);
}

function measureBlock(block: CareBlock): BlockLayout {
  const children = block.children.map(measureChild);
  const childOffsetsY: number[] = [];

  let cursorY = 0;
  let maxChildW = 0;
  for (let i = 0; i < children.length; i++) {
    const ch = children[i];
    if (i > 0) {
      const prev = children[i - 1];
      const gap =
        prev.kind === 'block' || ch.kind === 'block' ? 12 : 8;
      cursorY += gap;
    }
    childOffsetsY.push(cursorY);
    cursorY += ch.height;
    maxChildW = Math.max(maxChildW, ch.width);
  }

  const contentWidth = Math.max(80, maxChildW);
  const contentHeight = Math.max(PROP_BOX_SIZE, cursorY);

  const hasMeta = block.relation !== 'none';
  const relW = hasMeta
    ? estimateTextWidth(block.relation, block.relation === 'TR')
    : 0;
  const winW =
    hasMeta && block.window ? estimateTextWidth(block.window, false) * 0.92 : 0;
  const rightMetaWidth = hasMeta ? RIGHT_LABEL_GAP + Math.max(relW, winW) + 4 : 0;

  const bracketLeftX = PROP_BOX_SIZE + PROP_TO_BRACKET_GAP;
  const contentLeftX = bracketLeftX + BRACKET_PAD_X;
  const contentTopY = BRACKET_PAD_Y;
  const bracketRightX = contentLeftX + contentWidth + BRACKET_PAD_X;
  const bracketTopY = 0;
  const bracketBottomY = contentTopY + contentHeight + BRACKET_PAD_Y;

  const width = Math.ceil(bracketRightX + rightMetaWidth);
  const height = Math.ceil(bracketBottomY);

  return {
    kind: 'block',
    block,
    children,
    childOffsetsY,
    contentWidth,
    contentHeight,
    rightMetaWidth,
    bracketLeftX,
    bracketRightX,
    bracketTopY,
    bracketBottomY,
    contentLeftX,
    contentTopY,
    width,
    height,
  };
}

function measureTopItem(item: CareTopItem): TopItemLayout {
  const blockLayout = measureBlock(item.block);

  if (item.kind === 'block') {
    return {
      item,
      blockLayout,
      blockOffsetX: 0,
      blockOffsetY: 0,
      stateSpan: 0,
      stateCenterY: 0,
      midX: blockLayout.width / 2,
      width: blockLayout.width,
      height: blockLayout.height,
    };
  }

  const actionLabel = item.actionLabel ?? '';
  const actionW = estimateTextWidth(actionLabel, false) + 24;
  const actionExtraH = hasTallMath(actionLabel) ? 8 : 0;
  const stateSpan = Math.max(
    180,
    Math.round(blockLayout.width * 0.82),
    Math.ceil(actionW + STATE_RADIUS * 2 + 24)
  );
  const transitionTotalW = stateSpan + STATE_RADIUS * 2;
  const width = Math.max(blockLayout.width, transitionTotalW);
  const blockOffsetX = (width - blockLayout.width) / 2;
  const blockOffsetY = 0;
  const stateCenterY = blockLayout.height + TRANSITION_LIFT + STATE_RADIUS;
  const height = stateCenterY + STATE_RADIUS + ACTION_LABEL_OFFSET + 8 + actionExtraH;

  return {
    item,
    blockLayout,
    blockOffsetX,
    blockOffsetY,
    stateSpan,
    stateCenterY,
    midX: width / 2,
    width,
    height,
  };
}

function renderModality(
  parent: SvgGSelection,
  layout: ModalityLayout,
  x: number,
  y: number
): void {
  const g = parent
    .append('g')
    .attr('class', 'care-modality')
    .attr('transform', `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);

  if (layout.lines.length === 0) {
    if (hasMath(layout.modality.modality)) {
      appendMathForeignObject(g, {
        x: 0,
        y: 0,
        width: layout.width + 6,
        height: getCareLineHeight(layout.modality.modality),
        html: renderMathHtml(layout.modality.modality),
        align: 'left',
        fontSize: 12,
        fontWeight: 700,
        className: 'care-math-fo',
      });
    } else {
      g.append('text')
        .attr('class', 'care-modality-text care-modality-name')
        .attr('x', 0)
        .attr('y', 12)
        .text(layout.modality.modality);
    }
    return;
  }

  let cursorY = 0;
  const firstLh = getCareLineHeight(layout.lines[0]);

  if (hasMath(layout.modality.modality) || hasMath(layout.lines[0])) {
    const html = `<span style="font-weight:700;margin-right:4px;">${renderMathHtml(
      layout.modality.modality
    )}</span><span>${renderMathHtml(layout.lines[0])}</span>`;
    appendMathForeignObject(g, {
      x: 0,
      y: cursorY,
      width: layout.width + 12,
      height: firstLh,
      html,
      align: 'left',
      fontSize: 12,
      className: 'care-math-fo',
    });
  } else {
    const firstText = g
      .append('text')
      .attr('class', 'care-modality-text')
      .attr('x', 0)
      .attr('y', cursorY + firstLh / 2 + 4);

    firstText
      .append('tspan')
      .attr('class', 'care-modality-name')
      .text(layout.modality.modality);

    firstText
      .append('tspan')
      .attr('class', 'care-modality-desc')
      .text(` ${layout.lines[0]}`);
  }
  cursorY += firstLh;

  for (let i = 1; i < layout.lines.length; i++) {
    const lh = getCareLineHeight(layout.lines[i]);
    if (hasMath(layout.lines[i])) {
      appendMathForeignObject(g, {
        x: 0,
        y: cursorY,
        width: layout.width + 12,
        height: lh,
        html: renderMathHtml(layout.lines[i]),
        align: 'left',
        fontSize: 12,
        className: 'care-math-fo',
      });
    } else {
      g.append('text')
        .attr('class', 'care-modality-text care-modality-desc')
        .attr('x', 0)
        .attr('y', cursorY + lh / 2 + 4)
        .text(layout.lines[i]);
    }
    cursorY += lh;
  }
}

function renderBlock(
  parent: SvgGSelection,
  layout: BlockLayout,
  x: number,
  y: number
): void {
  const g = parent
    .append('g')
    .attr('class', 'care-block')
    .attr('data-property', layout.block.property)
    .attr('data-relation', layout.block.relation)
    .attr('transform', `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);

  // Property marker box centered vertically on the left
  const propCenterY = layout.contentTopY + layout.contentHeight / 2;
  g.append('rect')
    .attr('class', 'care-prop-box')
    .attr('x', 0)
    .attr('y', propCenterY - PROP_BOX_SIZE / 2)
    .attr('width', PROP_BOX_SIZE)
    .attr('height', PROP_BOX_SIZE);

  g.append('text')
    .attr('class', 'care-prop-text')
    .attr('x', PROP_BOX_SIZE / 2)
    .attr('y', propCenterY + 4.2)
    .attr('text-anchor', 'middle')
    .text(layout.block.property);

  // Left square bracket [
  const lx = layout.bracketLeftX;
  const rx = layout.bracketRightX;
  const ty = layout.bracketTopY;
  const by = layout.bracketBottomY;

  g.append('path')
    .attr('class', 'care-bracket')
    .attr(
      'd',
      `M ${(lx + BRACKET_ARM).toFixed(1)} ${ty.toFixed(1)} L ${lx.toFixed(1)} ${ty.toFixed(1)} L ${lx.toFixed(1)} ${by.toFixed(1)} L ${(lx + BRACKET_ARM).toFixed(1)} ${by.toFixed(1)}`
    );

  // Right square bracket ]
  g.append('path')
    .attr('class', 'care-bracket')
    .attr(
      'd',
      `M ${(rx - BRACKET_ARM).toFixed(1)} ${ty.toFixed(1)} L ${rx.toFixed(1)} ${ty.toFixed(1)} L ${rx.toFixed(1)} ${by.toFixed(1)} L ${(rx - BRACKET_ARM).toFixed(1)} ${by.toFixed(1)}`
    );

  // Temporal relation (top-right) and window (bottom-right)
  if (layout.block.relation !== 'none') {
    const metaX = rx + RIGHT_LABEL_GAP;
    g.append('text')
      .attr(
        'class',
        layout.block.relation === 'TR'
          ? 'care-relation-text care-relation-tr'
          : 'care-relation-text'
      )
      .attr('x', metaX)
      .attr('y', ty + 10)
      .attr('text-anchor', 'start')
      .text(layout.block.relation);

    if (layout.block.window) {
      if (hasMath(layout.block.window)) {
        const winH = getCareLineHeight(layout.block.window, 14);
        appendMathForeignObject(g, {
          x: metaX,
          y: by - winH + 2,
          width: Math.max(24, layout.rightMetaWidth + 12),
          height: winH,
          html: renderMathHtml(layout.block.window),
          align: 'left',
          fontSize: 10,
          className: 'care-math-fo',
        });
      } else {
        g.append('text')
          .attr('class', 'care-window-text')
          .attr('x', metaX)
          .attr('y', by - 1)
          .attr('text-anchor', 'start')
          .text(layout.block.window);
      }
    }
  }

  // Recursively render children inside brackets
  const blockContentHeightSum =
    layout.children.length === 0
      ? 0
      : layout.childOffsetsY[layout.children.length - 1] +
        layout.children[layout.children.length - 1].height;
  const verticalPadOffset = Math.max(
    0,
    (layout.contentHeight - blockContentHeightSum) / 2
  );

  layout.children.forEach((child, idx) => {
    const cy = layout.contentTopY + verticalPadOffset + layout.childOffsetsY[idx];
    if (child.kind === 'modality') {
      renderModality(g, child, layout.contentLeftX, cy);
    } else {
      renderBlock(g, child, layout.contentLeftX, cy);
    }
  });
}

function renderTopItem(
  root: SvgGSelection,
  layout: TopItemLayout,
  centerX: number,
  centerY: number,
  arrowMarkerId: string
): void {
  const originX = centerX - layout.width / 2;
  const originY = centerY - layout.height / 2;

  const g = root
    .append('g')
    .attr('class', 'molic-node care-sign-node')
    .attr('data-node-id', layout.item.id)
    .attr('data-x', centerX.toFixed(1))
    .attr('data-y', centerY.toFixed(1))
    .attr('transform', `translate(${originX.toFixed(1)}, ${originY.toFixed(1)})`);

  renderBlock(g, layout.blockLayout, layout.blockOffsetX, layout.blockOffsetY);

  if (layout.item.kind === 'sign') {
    const fromX = layout.midX - layout.stateSpan / 2;
    const toX = layout.midX + layout.stateSpan / 2;
    const sy = layout.stateCenterY;

    // Source state s
    const fromLabel = layout.item.fromState || 's';
    g.append('circle')
      .attr('class', 'care-state-circle')
      .attr('cx', fromX)
      .attr('cy', sy)
      .attr('r', STATE_RADIUS);

    if (hasMath(fromLabel)) {
      appendMathForeignObject(g, {
        x: fromX - STATE_RADIUS,
        y: sy - STATE_RADIUS,
        width: STATE_RADIUS * 2,
        height: STATE_RADIUS * 2,
        html: renderMathHtml(fromLabel),
        align: 'center',
        fontSize: 11.5,
        className: 'care-math-fo',
      });
    } else {
      g.append('text')
        .attr('class', 'care-state-text')
        .attr('x', fromX)
        .attr('y', sy + 4.2)
        .attr('text-anchor', 'middle')
        .text(fromLabel);
    }

    // Target state s'
    const toLabel = layout.item.toState || "s'";
    g.append('circle')
      .attr('class', 'care-state-circle')
      .attr('cx', toX)
      .attr('cy', sy)
      .attr('r', STATE_RADIUS);

    if (hasMath(toLabel)) {
      appendMathForeignObject(g, {
        x: toX - STATE_RADIUS,
        y: sy - STATE_RADIUS,
        width: STATE_RADIUS * 2,
        height: STATE_RADIUS * 2,
        html: renderMathHtml(toLabel),
        align: 'center',
        fontSize: 11.5,
        className: 'care-math-fo',
      });
    } else {
      g.append('text')
        .attr('class', 'care-state-text')
        .attr('x', toX)
        .attr('y', sy + 4.2)
        .attr('text-anchor', 'middle')
        .text(toLabel);
    }

    // Transition arrow s -> s'
    g.append('line')
      .attr('class', 'care-transition-line')
      .attr('x1', fromX + STATE_RADIUS)
      .attr('y1', sy)
      .attr('x2', toX - STATE_RADIUS - 1)
      .attr('y2', sy)
      .attr('marker-end', `url(#${arrowMarkerId})`);

    // Action label below transition arrow
    if (layout.item.actionLabel) {
      if (hasMath(layout.item.actionLabel)) {
        const lh = getCareLineHeight(layout.item.actionLabel, 18);
        appendMathForeignObject(g, {
          x: 0,
          y: sy + 6,
          width: layout.width,
          height: lh,
          html: renderMathHtml(layout.item.actionLabel),
          align: 'center',
          fontSize: 12,
          className: 'care-math-fo',
        });
      } else {
        g.append('text')
          .attr('class', 'care-action-label')
          .attr('x', layout.midX)
          .attr('y', sy + ACTION_LABEL_OFFSET)
          .attr('text-anchor', 'middle')
          .text(layout.item.actionLabel);
      }
    }
  }
}

export const careRenderer: DiagramRenderer = {
  draw(
    _text: string,
    id: string,
    _version: string,
    diagramObject: Diagram
  ): void {
    const activeDb =
      (diagramObject?.db as unknown as CareDB | undefined) ?? defaultCareDb;
    const items = activeDb.getItems();

    const svgEl =
      document.getElementById(id) ?? document.querySelector(`[id="${id}"]`);
    if (!svgEl) return;

    const svg = d3.select(svgEl as unknown as SVGSVGElement);
    svg.selectAll('*').remove();
    svg.attr('class', 'care-diagram');

    const defs = svg.append('defs');
    defs.append('style').text(careStyles());

    const arrowMarkerId = `care-arrow-${id}`;
    defs
      .append('marker')
      .attr('id', arrowMarkerId)
      .attr('viewBox', '0 0 10 10')
      .attr('refX', 8.5)
      .attr('refY', 5)
      .attr('markerWidth', 7)
      .attr('markerHeight', 7)
      .attr('orient', 'auto-start-reverse')
      .append('path')
      .attr('d', 'M 0 1 L 9 5 L 0 9 z')
      .attr('fill', '#000000');

    const rootGroup = svg.append('g').attr('class', 'care-root');

    if (items.length === 0) {
      svg
        .attr('viewBox', '0 0 320 120')
        .attr('width', '320')
        .attr('height', '120');
      rootGroup
        .append('text')
        .attr('x', 160)
        .attr('y', 60)
        .attr('text-anchor', 'middle')
        .attr('class', 'care-modality-text')
        .text('Empty CARE diagram');
      return;
    }

    const layouts = items.map(measureTopItem);
    const cols = Math.max(
      1,
      activeDb.getColumns() ?? (layouts.length <= 1 ? 1 : 2)
    );
    const rows = Math.ceil(layouts.length / cols);

    const colWidths = new Array<number>(cols).fill(0);
    const rowHeights = new Array<number>(rows).fill(0);

    layouts.forEach((l, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      colWidths[c] = Math.max(colWidths[c], l.width);
      rowHeights[r] = Math.max(rowHeights[r], l.height);
    });

    const marginX = 36;
    const marginY = 36;
    const colGap = 56;
    const rowGap = 48;

    const colStarts: number[] = [];
    let accX = marginX;
    for (let c = 0; c < cols; c++) {
      colStarts.push(accX);
      accX += colWidths[c] + colGap;
    }

    const rowStarts: number[] = [];
    let accY = marginY;
    for (let r = 0; r < rows; r++) {
      rowStarts.push(accY);
      accY += rowHeights[r] + rowGap;
    }

    let maxBoundX = 300;
    let maxBoundY = 180;

    layouts.forEach((layout, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const defaultCenterX = colStarts[c] + colWidths[c] / 2;
      const defaultCenterY = rowStarts[r] + rowHeights[r] / 2;
      const manual = activeDb.getNodePosition(layout.item.id);
      const cx = manual ? manual.x : defaultCenterX;
      const cy = manual ? manual.y : defaultCenterY;

      renderTopItem(rootGroup, layout, cx, cy, arrowMarkerId);

      maxBoundX = Math.max(maxBoundX, cx + layout.width / 2 + marginX);
      maxBoundY = Math.max(maxBoundY, cy + layout.height / 2 + marginY);
    });

    const totalW = Math.ceil(maxBoundX);
    const totalH = Math.ceil(maxBoundY);

    svg
      .attr('viewBox', `0 0 ${totalW} ${totalH}`)
      .attr('width', String(totalW))
      .attr('height', String(totalH))
      .attr('style', 'max-width: 100%; height: auto;');
  },
};

