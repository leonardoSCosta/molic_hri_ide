import * as dagre from '@dagrejs/dagre';
import * as d3 from 'd3';
import type { Diagram } from 'mermaid/dist/Diagram.js';
import type { DiagramRenderer } from 'mermaid/dist/diagram-api/types.js';
import { db as defaultDb, MolicDB } from './db';
import {
  appendMathForeignObject,
  estimateVisualLength,
  hasMath,
  hasTallMath,
  renderMathHtml,
  tokenizePreservingMath,
} from './math';
import { styles } from './styles';
import { MolicEdge, MolicNode, SceneDialogItem } from './types';

interface Point {
  x: number;
  y: number;
}

interface MeasuredLine {
  text: string;
  priority?: string;
  isSubdialogItem?: boolean;
}

interface NodeLayoutMeta {
  node: MolicNode;
  width: number;
  height: number;
  headerHeight: number;
  bodyHeight: number;
  footerHeight: number;
  titleLines: string[];
  bodyLines: MeasuredLine[];
  feedbackSquareWidth: number;
}

interface EdgeLayoutMeta {
  edge: MolicEdge;
  labelLines: string[];
  labelWidth: number;
  labelHeight: number;
}

const CHAR_WIDTH_REGULAR = 5.0;
const CHAR_WIDTH_BOLD = 6.55;

function estimateTextWidth(text: string, bold = false): number {
  const len = hasMath(text) ? estimateVisualLength(text) : text.length;
  return len * (bold ? CHAR_WIDTH_BOLD : CHAR_WIDTH_REGULAR);
}

function getLineHeight(text: string, base: number): number {
  return hasTallMath(text) ? base + 8 : base;
}

function wrapText(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [''];
  if (estimateVisualLength(trimmed) <= maxChars) return [trimmed];

  const words = tokenizePreservingMath(trimmed);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const wordLen = estimateVisualLength(word);
    const currentLen = estimateVisualLength(current);
    if (!current) {
      if (!hasMath(word) && word.length > maxChars) {
        // Hard split overly long plain token
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
        current = '';
      } else {
        current = word;
      }
    } else if (currentLen + 1 + wordLen <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (!hasMath(word) && word.length > maxChars) {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
        current = '';
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function buildBodyLines(
  dialogs: SceneDialogItem[],
  maxChars: number
): MeasuredLine[] {
  const out: MeasuredLine[] = [];
  for (const item of dialogs) {
    if (item.kind === 'utterance') {
      const full = `${item.prefix}: ${item.text}`;
      const wrapped = wrapText(full, maxChars);
      wrapped.forEach((line, idx) => {
        out.push({
          text: line,
          priority: idx === wrapped.length - 1 ? item.priority : undefined,
        });
      });
    } else if (item.kind === 'subdialog') {
      const full = `${item.title} { ${item.items.join('; ')} }`;
      const wrapped = wrapText(full, maxChars);
      for (const line of wrapped) {
        out.push({ text: line, isSubdialogItem: true });
      }
    } else {
      const wrapped = wrapText(item.text, maxChars);
      for (const line of wrapped) {
        out.push({ text: line });
      }
    }
  }
  return out;
}

function measureNode(node: MolicNode, outgoingCount: number): NodeLayoutMeta {
  switch (node.type) {
    case 'opening':
      return {
        node,
        width: 22,
        height: 22,
        headerHeight: 0,
        bodyHeight: 0,
        footerHeight: 0,
        titleLines: [],
        bodyLines: [],
        feedbackSquareWidth: 0,
      };
    case 'closing':
      return {
        node,
        width: 26,
        height: 26,
        headerHeight: 0,
        bodyHeight: 0,
        footerHeight: 0,
        titleLines: [],
        bodyLines: [],
        feedbackSquareWidth: 0,
      };
    case 'process':
      return {
        node,
        width: 22,
        height: 22,
        headerHeight: 0,
        bodyHeight: 0,
        footerHeight: 0,
        titleLines: [],
        bodyLines: [],
        feedbackSquareWidth: 0,
      };
    case 'fork': {
      const width = Math.max(94, outgoingCount * 38);
      return {
        node,
        width,
        height: 8,
        headerHeight: 0,
        bodyHeight: 0,
        footerHeight: 0,
        titleLines: [],
        bodyLines: [],
        feedbackSquareWidth: 0,
      };
    }
    case 'ubiquitous': {
      const label = node.label?.trim() ?? '';
      const titleLines = label ? wrapText(label, 22) : [];
      const maxW = titleLines.reduce(
        (acc, l) => Math.max(acc, estimateTextWidth(l, false)),
        0
      );
      const totalLinesH = titleLines.reduce(
        (acc, l) => acc + getLineHeight(l, 15),
        0
      );
      const width = Math.max(105, Math.min(200, Math.ceil(maxW + 24)));
      const height = Math.max(40, totalLinesH + 20);
      return {
        node,
        width,
        height,
        headerHeight: 0,
        bodyHeight: 0,
        footerHeight: 0,
        titleLines,
        bodyLines: [],
        feedbackSquareWidth: 0,
      };
    }
    case 'feedback_process': {
      const label = node.label?.trim() ?? '';
      const titleLines = wrapText(label, 24);
      const maxTextW = titleLines.reduce(
        (acc, l) => Math.max(acc, estimateTextWidth(l, false)),
        0
      );
      const totalLinesH = titleLines.reduce(
        (acc, l) => acc + getLineHeight(l, 15),
        0
      );
      const labelBoxW = Math.max(115, Math.min(220, Math.ceil(maxTextW + 20)));
      const height = Math.max(32, totalLinesH + 12);
      const squareW = height;
      return {
        node,
        width: squareW + labelBoxW,
        height,
        headerHeight: 0,
        bodyHeight: 0,
        footerHeight: 0,
        titleLines,
        bodyLines: [],
        feedbackSquareWidth: squareW,
      };
    }
    case 'scene':
    case 'alert_scene': {
      const title = node.label?.trim() || node.id;
      const titleLines = wrapText(title, 24);
      const bodyLines = buildBodyLines(node.dialogs, 27);

      const maxTitleW = titleLines.reduce(
        (acc, l) => Math.max(acc, estimateTextWidth(l, true)),
        0
      );
      const maxBodyW = bodyLines.reduce((acc, l) => {
        const extra = l.priority ? 26 : 0;
        return Math.max(acc, estimateTextWidth(l.text, false) + extra);
      }, 0);

      const width = Math.max(
        168,
        Math.min(280, Math.ceil(Math.max(maxTitleW + 26, maxBodyW + 24)))
      );
      const totalTitleH = titleLines.reduce(
        (acc, l) => acc + getLineHeight(l, 15),
        0
      );
      const headerHeight = Math.max(24, totalTitleH + 10);
      const structExtra = node.struct ? 20 : 0;
      const totalBodyH = bodyLines.reduce(
        (acc, l) => acc + getLineHeight(l.text, 15),
        0
      );
      const bodyHeight = Math.max(28, totalBodyH + 16 + structExtra);
      const footerHeight = 14;
      const height = headerHeight + bodyHeight + footerHeight;

      return {
        node,
        width,
        height,
        headerHeight,
        bodyHeight,
        footerHeight,
        titleLines,
        bodyLines,
        feedbackSquareWidth: 0,
      };
    }
  }
}

function buildEdgeLabelLines(edge: MolicEdge): string[] {
  const lines: string[] = [];
  if (edge.precond) {
    lines.push(`precond: {${edge.precond}}`);
  }
  if (edge.presup) {
    lines.push(`presup: {${edge.presup}}`);
  }
  if (edge.utterance) {
    lines.push(edge.utterance.raw);
  }
  if (edge.perloc) {
    lines.push(`perloc: {${edge.perloc}}`);
  }
  return lines;
}

function measureEdge(edge: MolicEdge): EdgeLayoutMeta {
  const labelLines = buildEdgeLabelLines(edge);
  const maxW = labelLines.reduce(
    (acc, line) => Math.max(acc, estimateTextWidth(line, false)),
    0
  );
  const totalH = labelLines.reduce(
    (acc, line) => acc + getLineHeight(line, 14),
    0
  );
  const labelWidth = labelLines.length > 0 ? Math.ceil(maxW + 18) : 0;
  const labelHeight = labelLines.length > 0 ? totalH + 8 : 0;
  return {
    edge,
    labelLines,
    labelWidth,
    labelHeight,
  };
}

function buildOrthogonalPath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  const clean: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = clean[clean.length - 1];
    const curr = points[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > 0.5) {
      clean.push(curr);
    }
  }

  if (clean.length === 1) return `M ${clean[0].x} ${clean[0].y}`;

  const start = clean[0];
  const end = clean[clean.length - 1];

  // If almost vertical, keep a clean straight vertical or 3-segment step
  if (clean.length === 2) {
    if (Math.abs(start.x - end.x) < 1.5) {
      return `M ${start.x} ${start.y} L ${start.x} ${end.y}`;
    }
    const midY = (start.y + end.y) / 2;
    return `M ${start.x} ${start.y} L ${start.x} ${midY} L ${end.x} ${midY} L ${end.x} ${end.y}`;
  }

  // Convert polyline waypoints into orthogonal segments
  const ortho: Point[] = [start];
  for (let i = 1; i < clean.length; i++) {
    const prev = ortho[ortho.length - 1];
    const next = clean[i];
    if (Math.abs(prev.x - next.x) < 1.5 || Math.abs(prev.y - next.y) < 1.5) {
      ortho.push(next);
    } else if (i === clean.length - 1) {
      // Approach target vertically
      const midY = (prev.y + next.y) / 2;
      ortho.push({ x: prev.x, y: midY });
      ortho.push({ x: next.x, y: midY });
      ortho.push(next);
    } else {
      ortho.push({ x: prev.x, y: next.y });
      ortho.push(next);
    }
  }

  // Simplify collinear consecutive points
  const simplified: Point[] = [];
  for (const pt of ortho) {
    if (simplified.length < 2) {
      simplified.push(pt);
      continue;
    }
    const a = simplified[simplified.length - 2];
    const b = simplified[simplified.length - 1];
    const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - pt.x) < 0.5;
    const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - pt.y) < 0.5;
    if (sameX || sameY) {
      simplified[simplified.length - 1] = pt;
    } else {
      simplified.push(pt);
    }
  }

  return simplified
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
}

function getLabelAnchor(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  if (points.length >= 3) {
    return points[Math.floor(points.length / 2)];
  }
  return {
    x: (points[0].x + points[1].x) / 2,
    y: (points[0].y + points[1].y) / 2,
  };
}

function getFeedbackSquareX(pos: Point, meta: NodeLayoutMeta): number {
  return pos.x - meta.width / 2 + meta.feedbackSquareWidth / 2;
}

interface BackEdgeInfo {
  isBackEdge: boolean;
  detourX?: number;
}

function getBackEdgeInfo(
  sourcePos: Point,
  targetPos: Point,
  sourceMeta: NodeLayoutMeta,
  targetMeta: NodeLayoutMeta,
  isBreakdownBadge: boolean
): BackEdgeInfo {
  const sourceBottomY = sourcePos.y + sourceMeta.height / 2;
  const targetTopY =
    targetPos.y - targetMeta.height / 2 - (isBreakdownBadge ? 16 : 0);
  const isBackEdge = targetTopY <= sourceBottomY + 10;
  if (!isBackEdge) {
    return { isBackEdge: false };
  }

  const goRight = sourcePos.x >= targetPos.x;
  const detourX = goRight
    ? Math.max(
        sourcePos.x + sourceMeta.width / 2,
        targetPos.x + targetMeta.width / 2
      ) + 46
    : Math.max(
        24,
        Math.min(
          sourcePos.x - sourceMeta.width / 2,
          targetPos.x - targetMeta.width / 2
        ) - 46
      );
  return { isBackEdge: true, detourX };
}

function buildTopBottomEdgePoints(
  startPt: Point,
  endPt: Point,
  backEdgeInfo: BackEdgeInfo,
  dagrePoints?: Point[],
  useDagreMid?: boolean
): { points: Point[]; isBackEdge: boolean; detourX?: number } {
  if (backEdgeInfo.isBackEdge && backEdgeInfo.detourX !== undefined) {
    const detourX = backEdgeInfo.detourX;
    const exitY = startPt.y + 22;
    const entryY = endPt.y - 22;
    return {
      isBackEdge: true,
      detourX,
      points: [
        startPt,
        { x: startPt.x, y: exitY },
        { x: detourX, y: exitY },
        { x: detourX, y: entryY },
        { x: endPt.x, y: entryY },
        endPt,
      ],
    };
  }

  // Forward edge: exit downward from bottom, enter downward into top
  if (useDagreMid && dagrePoints && dagrePoints.length > 2) {
    const interior = dagrePoints
      .slice(1, -1)
      .filter((p) => p.y > startPt.y + 8 && p.y < endPt.y - 8);
    if (interior.length > 0) {
      const firstMidY = Math.min(
        interior[0].y,
        (startPt.y + interior[0].y) / 2 + 8
      );
      const lastMid = interior[interior.length - 1];
      const lastMidY = Math.max(
        lastMid.y,
        (lastMid.y + endPt.y) / 2 - 8
      );
      const pts: Point[] = [
        startPt,
        { x: startPt.x, y: firstMidY },
        ...interior,
        { x: endPt.x, y: lastMidY },
        endPt,
      ];
      return { isBackEdge: false, points: pts };
    }
  }

  const midY = (startPt.y + endPt.y) / 2;
  return {
    isBackEdge: false,
    points: [
      startPt,
      { x: startPt.x, y: midY },
      { x: endPt.x, y: midY },
      endPt,
    ],
  };
}

export const renderer: DiagramRenderer = {
  draw(
    _text: string,
    id: string,
    _version: string,
    diagramObject: Diagram
  ): void {
    const activeDb =
      (diagramObject?.db as unknown as MolicDB | undefined) ?? defaultDb;
    const nodes = activeDb.getNodes();
    const edges = activeDb.getEdges();

    const svgEl =
      document.getElementById(id) ?? document.querySelector(`[id="${id}"]`);
    if (!svgEl) return;

    const svg = d3.select(svgEl as unknown as SVGSVGElement);
    svg.selectAll('*').remove();
    svg.attr('class', 'molic-diagram');

    // Inject embedded CSS and arrowhead markers
    const defs = svg.append('defs');
    defs.append('style').text(styles());

    const arrowMarkerId = `molic-arrow-${id}`;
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

    const rootGroup = svg.append('g').attr('class', 'molic-root');

    if (nodes.length === 0) {
      svg
        .attr('viewBox', '0 0 320 120')
        .attr('width', '320')
        .attr('height', '120');
      rootGroup
        .append('text')
        .attr('x', 160)
        .attr('y', 60)
        .attr('text-anchor', 'middle')
        .attr('class', 'molic-scene-dialog')
        .text('Empty MoLIC-HRI diagram');
      return;
    }

    // Count outgoing edges for fork sizing
    const outgoingByNode = new Map<string, MolicEdge[]>();
    for (const edge of edges) {
      const list = outgoingByNode.get(edge.source) ?? [];
      list.push(edge);
      outgoingByNode.set(edge.source, list);
    }

    // Measure nodes & edges
    const nodeMetaMap = new Map<string, NodeLayoutMeta>();
    for (const node of nodes) {
      const outList = outgoingByNode.get(node.id) ?? [];
      nodeMetaMap.set(node.id, measureNode(node, outList.length));
    }

    const edgeMetaMap = new Map<string, EdgeLayoutMeta>();
    for (const edge of edges) {
      edgeMetaMap.set(edge.id, measureEdge(edge));
    }

    // Build Dagre graph
    const g = new dagre.graphlib.Graph({ multigraph: true });
    g.setGraph({
      rankdir: 'TB',
      nodesep: 64,
      ranksep: 68,
      edgesep: 32,
      marginx: 40,
      marginy: 40,
    });
    g.setDefaultEdgeLabel(() => ({}));

    for (const [nodeId, meta] of nodeMetaMap.entries()) {
      g.setNode(nodeId, {
        width: meta.width,
        height: meta.height,
      });
    }

    for (const edge of edges) {
      const meta = edgeMetaMap.get(edge.id)!;
      g.setEdge(
        edge.source,
        edge.target,
        {
          width: meta.labelWidth,
          height: meta.labelHeight,
          labelpos: 'c',
        },
        edge.id
      );
    }

    dagre.layout(g);

    // Resolve final node positions (Dagre layout overridden by manual %% @pos coordinates)
    const nodePosMap = new Map<string, Point>();
    for (const node of nodes) {
      const custom = activeDb.getNodePosition(node.id);
      const dagrePos = g.node(node.id);
      if (custom) {
        nodePosMap.set(node.id, { x: custom.x, y: custom.y });
      } else if (dagrePos) {
        nodePosMap.set(node.id, { x: dagrePos.x, y: dagrePos.y });
      }
    }

    // Precompute breakdown badge slots per target scene so multiple [S]/[P] dock cleanly side-by-side
    const breakdownTargets = new Map<string, MolicEdge[]>();
    for (const edge of edges) {
      if (
        edge.arrowType === 'social_breakdown' ||
        edge.arrowType === 'perception_breakdown'
      ) {
        const list = breakdownTargets.get(edge.target) ?? [];
        list.push(edge);
        breakdownTargets.set(edge.target, list);
      }
    }
    // Sort breakdown edges by source node X so badges don't cross unnecessarily
    for (const [targetId, list] of breakdownTargets.entries()) {
      list.sort((a, b) => {
        const ax = nodePosMap.get(a.source)?.x ?? 0;
        const bx = nodePosMap.get(b.source)?.x ?? 0;
        return ax - bx;
      });
      breakdownTargets.set(targetId, list);
    }

    // Precompute outgoing port slots along bottom edge for every node
    const outgoingSlots = new Map<string, Map<string, number>>();
    for (const node of nodes) {
      const outEdges = [...(outgoingByNode.get(node.id) ?? [])];
      if (outEdges.length === 0) continue;
      const pos = nodePosMap.get(node.id)!;
      const meta = nodeMetaMap.get(node.id)!;

      const getEffectiveExitX = (e: MolicEdge): number => {
        const targetPos = nodePosMap.get(e.target);
        const targetMeta = nodeMetaMap.get(e.target);
        if (!targetPos || !targetMeta) return 0;
        const isBadge =
          e.arrowType === 'social_breakdown' ||
          e.arrowType === 'perception_breakdown';
        const info = getBackEdgeInfo(pos, targetPos, meta, targetMeta, isBadge);
        if (info.isBackEdge && info.detourX !== undefined) {
          return info.detourX;
        }
        return targetMeta.node.type === 'feedback_process'
          ? getFeedbackSquareX(targetPos, targetMeta)
          : targetPos.x;
      };

      outEdges.sort((a, b) => getEffectiveExitX(a) - getEffectiveExitX(b));
      const slotMap = new Map<string, number>();
      const count = outEdges.length;

      if (node.type === 'fork') {
        const usableSpan = Math.max(20, meta.width - 24);
        outEdges.forEach((e, idx) => {
          const offset =
            count <= 1 ? 0 : -usableSpan / 2 + (idx * usableSpan) / (count - 1);
          slotMap.set(e.id, pos.x + offset);
        });
      } else if (node.type === 'feedback_process') {
        const sqCenterX = getFeedbackSquareX(pos, meta);
        const usableSpan = Math.min(18, Math.max(8, meta.feedbackSquareWidth - 14));
        outEdges.forEach((e, idx) => {
          const offset =
            count <= 1 ? 0 : -usableSpan / 2 + (idx * usableSpan) / (count - 1);
          slotMap.set(e.id, sqCenterX + offset);
        });
      } else {
        const usableSpan =
          node.type === 'scene' || node.type === 'alert_scene'
            ? Math.min(60, Math.max(16, (count - 1) * 20))
            : 0;
        outEdges.forEach((e, idx) => {
          const offset =
            count <= 1 ? 0 : -usableSpan / 2 + (idx * usableSpan) / (count - 1);
          slotMap.set(e.id, pos.x + offset);
        });
      }
      outgoingSlots.set(node.id, slotMap);
    }

    // Precompute incoming port slots along top edge for non-badge edges
    const incomingByNode = new Map<string, MolicEdge[]>();
    for (const edge of edges) {
      if (
        edge.arrowType === 'social_breakdown' ||
        edge.arrowType === 'perception_breakdown'
      ) {
        continue;
      }
      const list = incomingByNode.get(edge.target) ?? [];
      list.push(edge);
      incomingByNode.set(edge.target, list);
    }

    const incomingSlots = new Map<string, Map<string, number>>();
    for (const node of nodes) {
      const inEdges = [...(incomingByNode.get(node.id) ?? [])];
      if (inEdges.length === 0) continue;
      const pos = nodePosMap.get(node.id)!;
      const meta = nodeMetaMap.get(node.id)!;

      interface ArrivalSortKey {
        group: number;
        primary: number;
        secondary: number;
      }

      const getArrivalSortKey = (e: MolicEdge): ArrivalSortKey => {
        const sourcePos = nodePosMap.get(e.source);
        const sourceMeta = nodeMetaMap.get(e.source);
        if (!sourcePos || !sourceMeta) {
          return { group: 2, primary: 0, secondary: 0 };
        }
        const info = getBackEdgeInfo(sourcePos, pos, sourceMeta, meta, false);
        if (info.isBackEdge && info.detourX !== undefined) {
          return {
            group: info.detourX < pos.x ? 0 : 4,
            primary: info.detourX,
            secondary: 0,
          };
        }

        const isCustom = Boolean(
          activeDb.getNodePosition(e.source) ||
            activeDb.getNodePosition(e.target)
        );
        const startX =
          outgoingSlots.get(e.source)?.get(e.id) ??
          (sourceMeta.node.type === 'feedback_process'
            ? getFeedbackSquareX(sourcePos, sourceMeta)
            : sourcePos.x);
        const startY = sourcePos.y + sourceMeta.height / 2;
        const endY = pos.y - meta.height / 2;

        let approachX = startX;
        let bendY = (startY + endY) / 2;
        let usedDagreLane = false;

        if (!isCustom) {
          const edgeLayout = g.edge(e.source, e.target, e.id);
          const dagrePts = edgeLayout?.points?.map((p) => ({ x: p.x, y: p.y }));
          if (dagrePts && dagrePts.length > 2) {
            const interior = dagrePts
              .slice(1, -1)
              .filter((p) => p.y > startY + 8 && p.y < endY - 8);
            if (interior.length > 0) {
              const lastInterior = interior[interior.length - 1];
              approachX = lastInterior.x;
              bendY = Math.max(
                lastInterior.y,
                (lastInterior.y + endY) / 2 - 8
              );
              usedDagreLane = true;
            }
          }
        }

        // Left group: order lanes left-to-right (or lowest bendY first on custom routes)
        if (approachX < pos.x - 10) {
          return usedDagreLane
            ? { group: 1, primary: approachX, secondary: -bendY }
            : { group: 1, primary: -bendY, secondary: approachX };
        }
        // Center group: straight down ordered by approachX
        if (Math.abs(approachX - pos.x) <= 10) {
          return { group: 2, primary: approachX, secondary: bendY };
        }
        // Right group: highest horizontal bar (smallest bendY) gets leftmost port
        // so upper bypass lines (e.g. ForkCruzamento -> RetomarNavegacao) never cross lower ones
        return { group: 3, primary: bendY, secondary: approachX };
      };

      const sortKeys = new Map<string, ArrivalSortKey>();
      for (const e of inEdges) {
        sortKeys.set(e.id, getArrivalSortKey(e));
      }

      inEdges.sort((a, b) => {
        const ka = sortKeys.get(a.id)!;
        const kb = sortKeys.get(b.id)!;
        if (ka.group !== kb.group) return ka.group - kb.group;
        if (ka.primary !== kb.primary) return ka.primary - kb.primary;
        return ka.secondary - kb.secondary;
      });
      const slotMap = new Map<string, number>();
      const count = inEdges.length;

      if (node.type === 'feedback_process') {
        const sqCenterX = getFeedbackSquareX(pos, meta);
        const usableSpan = Math.min(22, Math.max(10, meta.feedbackSquareWidth - 14));
        inEdges.forEach((e, idx) => {
          const offset =
            count <= 1 ? 0 : -usableSpan / 2 + (idx * usableSpan) / (count - 1);
          slotMap.set(e.id, sqCenterX + offset);
        });
      } else if (node.type === 'scene' || node.type === 'alert_scene') {
        const badgeCount = breakdownTargets.get(node.id)?.length ?? 0;
        const baseShift = badgeCount > 0 ? -Math.min(28, badgeCount * 14) : 0;
        const usableSpan = Math.min(60, Math.max(16, (count - 1) * 20));
        inEdges.forEach((e, idx) => {
          const offset =
            count <= 1 ? 0 : -usableSpan / 2 + (idx * usableSpan) / (count - 1);
          slotMap.set(e.id, pos.x + baseShift + offset);
        });
      } else {
        inEdges.forEach((e) => slotMap.set(e.id, pos.x));
      }
      incomingSlots.set(node.id, slotMap);
    }

    // Layer ordering: edges behind nodes, badges & edge labels above
    const edgesGroup = rootGroup.append('g').attr('class', 'molic-edges');
    const nodesGroup = rootGroup.append('g').attr('class', 'molic-nodes');
    const badgesGroup = rootGroup.append('g').attr('class', 'molic-badges');
    const labelsGroup = rootGroup.append('g').attr('class', 'molic-edge-labels');

    const graphMeta = g.graph();
    let maxBoundX = Math.max(300, (graphMeta.width ?? 600) + 40);
    let maxBoundY = Math.max(200, (graphMeta.height ?? 400) + 40);

    // Render edges (always exiting from bottom and entering from top)
    for (const edge of edges) {
      const edgeLayout = g.edge(edge.source, edge.target, edge.id);
      const sourceLayout = nodePosMap.get(edge.source);
      const targetLayout = nodePosMap.get(edge.target);
      if (!sourceLayout || !targetLayout) continue;

      const sourceMeta = nodeMetaMap.get(edge.source)!;
      const targetMeta = nodeMetaMap.get(edge.target)!;

      const isCustomRouted = Boolean(
        activeDb.getNodePosition(edge.source) ||
        activeDb.getNodePosition(edge.target)
      );

      const startX =
        outgoingSlots.get(edge.source)?.get(edge.id) ??
        (sourceMeta.node.type === 'feedback_process'
          ? getFeedbackSquareX(sourceLayout, sourceMeta)
          : sourceLayout.x);
      const startPt: Point = {
        x: startX,
        y: sourceLayout.y + sourceMeta.height / 2,
      };

      // Handle [S] / [P] breakdown badge docking on target scene top border
      const isBreakdownBadge =
        edge.arrowType === 'social_breakdown' ||
        edge.arrowType === 'perception_breakdown';

      let badgeCenter: Point | null = null;
      let endPt: Point;
      if (isBreakdownBadge) {
        const targetList = breakdownTargets.get(edge.target) ?? [edge];
        const idx = targetList.findIndex((e) => e.id === edge.id);
        const count = targetList.length;
        const spacing = 28;
        const startOffset = -((count - 1) * spacing) / 2;
        const dockX = targetLayout.x + startOffset + idx * spacing;
        const targetTopY = targetLayout.y - targetMeta.height / 2;
        badgeCenter = { x: dockX, y: targetTopY - 8 };
        endPt = { x: dockX, y: badgeCenter.y - 8 };
      } else {
        const endX =
          incomingSlots.get(edge.target)?.get(edge.id) ??
          (targetMeta.node.type === 'feedback_process'
            ? getFeedbackSquareX(targetLayout, targetMeta)
            : targetLayout.x);
        endPt = {
          x: endX,
          y: targetLayout.y - targetMeta.height / 2,
        };
      }

      const dagrePts = edgeLayout?.points?.map((p) => ({ x: p.x, y: p.y }));
      const backEdgeInfo = getBackEdgeInfo(
        sourceLayout,
        targetLayout,
        sourceMeta,
        targetMeta,
        isBreakdownBadge
      );
      const routed = buildTopBottomEdgePoints(
        startPt,
        endPt,
        backEdgeInfo,
        dagrePts,
        !isCustomRouted
      );
      const points = routed.points;

      for (const pt of points) {
        maxBoundX = Math.max(maxBoundX, pt.x + 48);
        maxBoundY = Math.max(maxBoundY, pt.y + 48);
      }

      const pathData = buildOrthogonalPath(points);
      const isDashed = edge.arrowType !== 'standard';

      edgesGroup
        .append('path')
        .attr('class', isDashed ? 'molic-edge-dashed' : 'molic-edge-path')
        .attr('data-edge-id', edge.id)
        .attr('d', pathData)
        .attr('marker-end', `url(#${arrowMarkerId})`);

      // Render [S] or [P] badge docked on target scene border
      if (badgeCenter) {
        const badgeLetter =
          edge.arrowType === 'social_breakdown' ? 'S' : 'P';
        const bg = badgesGroup
          .append('g')
          .attr('class', 'molic-breakdown-badge-group')
          .attr('data-badge', badgeLetter);

        bg.append('rect')
          .attr('class', 'molic-breakdown-badge')
          .attr('x', badgeCenter.x - 8)
          .attr('y', badgeCenter.y - 8)
          .attr('width', 16)
          .attr('height', 16);

        bg.append('text')
          .attr('class', 'molic-breakdown-badge-text')
          .attr('x', badgeCenter.x)
          .attr('y', badgeCenter.y + 4)
          .attr('text-anchor', 'middle')
          .text(badgeLetter);
      }

      // Render stacked edge label with clean white background rect
      const edgeMeta = edgeMetaMap.get(edge.id)!;
      if (edgeMeta.labelLines.length > 0) {
        const customLabelPos = activeDb.getEdgeLabelPosition(edge.id);
        const anchor = customLabelPos
          ? customLabelPos
          : routed.isBackEdge && routed.detourX !== undefined
            ? {
              x: routed.detourX,
              y: (startPt.y + endPt.y) / 2,
            }
            : !isCustomRouted &&
              edgeLayout?.x !== undefined &&
              edgeLayout?.y !== undefined &&
              edgeLayout.y > startPt.y &&
              edgeLayout.y < endPt.y
              ? { x: edgeLayout.x, y: edgeLayout.y }
              : getLabelAnchor(points);

        const boxW = edgeMeta.labelWidth;
        const boxH = edgeMeta.labelHeight;
        maxBoundX = Math.max(maxBoundX, anchor.x + boxW / 2 + 40);
        maxBoundY = Math.max(maxBoundY, anchor.y + boxH / 2 + 40);

        const labelG = labelsGroup
          .append('g')
          .attr('class', 'molic-edge-label-group')
          .attr('data-edge-id', edge.id)
          .attr('data-x', anchor.x.toFixed(1))
          .attr('data-y', anchor.y.toFixed(1))
          .attr(
            'transform',
            `translate(${anchor.x.toFixed(1)}, ${anchor.y.toFixed(1)})`
          );

        labelG
          .append('rect')
          .attr('class', 'molic-edge-label-bg')
          .attr('x', -boxW / 2)
          .attr('y', -boxH / 2)
          .attr('width', boxW)
          .attr('height', boxH)
          .attr('rx', 3)
          .attr('ry', 3);

        let cursorY = -boxH / 2 + 4;
        edgeMeta.labelLines.forEach((lineText) => {
          const lh = getLineHeight(lineText, 14);
          if (hasMath(lineText)) {
            appendMathForeignObject(labelG, {
              x: -boxW / 2,
              y: cursorY,
              width: boxW,
              height: lh,
              html: renderMathHtml(lineText),
              align: 'center',
              fontSize: 11,
            });
          } else {
            labelG
              .append('text')
              .attr('class', 'molic-edge-label-text')
              .attr('x', 0)
              .attr('y', cursorY + lh / 2 + 3.5)
              .attr('text-anchor', 'middle')
              .text(lineText);
          }
          cursorY += lh;
        });
      }
    }

    // Render nodes
    for (const meta of nodeMetaMap.values()) {
      const pos = nodePosMap.get(meta.node.id);
      if (!pos) continue;

      maxBoundX = Math.max(maxBoundX, pos.x + meta.width / 2 + 48);
      maxBoundY = Math.max(maxBoundY, pos.y + meta.height / 2 + 48);

      const left = pos.x - meta.width / 2;
      const top = pos.y - meta.height / 2;
      const ng = nodesGroup
        .append('g')
        .attr('class', `molic-node molic-node-${meta.node.type}`)
        .attr('data-node-id', meta.node.id)
        .attr('data-x', pos.x.toFixed(1))
        .attr('data-y', pos.y.toFixed(1));

      switch (meta.node.type) {
        case 'opening': {
          ng.append('circle')
            .attr('cx', pos.x)
            .attr('cy', pos.y)
            .attr('r', 10)
            .attr('fill', '#000000');
          break;
        }
        case 'closing': {
          ng.append('circle')
            .attr('cx', pos.x)
            .attr('cy', pos.y)
            .attr('r', 12)
            .attr('fill', '#ffffff')
            .attr('stroke', '#000000')
            .attr('stroke-width', 1.6);
          ng.append('circle')
            .attr('cx', pos.x)
            .attr('cy', pos.y)
            .attr('r', 7)
            .attr('fill', '#000000');
          break;
        }
        case 'process': {
          ng.append('rect')
            .attr('x', pos.x - 10)
            .attr('y', pos.y - 10)
            .attr('width', 20)
            .attr('height', 20)
            .attr('fill', '#000000');
          break;
        }
        case 'fork': {
          ng.append('rect')
            .attr('x', left)
            .attr('y', pos.y - 3)
            .attr('width', meta.width)
            .attr('height', 6)
            .attr('fill', '#000000');
          break;
        }
        case 'ubiquitous': {
          ng.append('rect')
            .attr('class', 'molic-ubiquitous-rect')
            .attr('x', left)
            .attr('y', top)
            .attr('width', meta.width)
            .attr('height', meta.height)
            .attr('rx', 8)
            .attr('ry', 8);

          if (meta.titleLines.length > 0) {
            const totalLinesH = meta.titleLines.reduce(
              (acc, l) => acc + getLineHeight(l, 15),
              0
            );
            let cursorY = pos.y - totalLinesH / 2;
            meta.titleLines.forEach((line) => {
              const lh = getLineHeight(line, 15);
              if (hasMath(line)) {
                appendMathForeignObject(ng, {
                  x: left + 6,
                  y: cursorY,
                  width: meta.width - 12,
                  height: lh,
                  html: renderMathHtml(line),
                  align: 'center',
                  fontSize: 11.5,
                });
              } else {
                ng.append('text')
                  .attr('class', 'molic-ubiquitous-label')
                  .attr('x', pos.x)
                  .attr('y', cursorY + lh / 2 + 4)
                  .attr('text-anchor', 'middle')
                  .text(line);
              }
              cursorY += lh;
            });
          }
          break;
        }
        case 'feedback_process': {
          const sqW = meta.feedbackSquareWidth;
          const labelW = meta.width - sqW;

          ng.append('rect')
            .attr('class', 'molic-feedback-box')
            .attr('x', left + sqW)
            .attr('y', top)
            .attr('width', labelW)
            .attr('height', meta.height);

          ng.append('rect')
            .attr('class', 'molic-feedback-square')
            .attr('x', left)
            .attr('y', top)
            .attr('width', sqW)
            .attr('height', meta.height)
            .attr('fill', '#000000');

          const labelCenterX = left + sqW + labelW / 2;
          const totalLinesH = meta.titleLines.reduce(
            (acc, l) => acc + getLineHeight(l, 15),
            0
          );
          let cursorY = pos.y - totalLinesH / 2;
          meta.titleLines.forEach((line) => {
            const lh = getLineHeight(line, 15);
            if (hasMath(line)) {
              appendMathForeignObject(ng, {
                x: left + sqW + 4,
                y: cursorY,
                width: labelW - 8,
                height: lh,
                html: renderMathHtml(line),
                align: 'center',
                fontSize: 11.5,
              });
            } else {
              ng.append('text')
                .attr('class', 'molic-feedback-label')
                .attr('x', labelCenterX)
                .attr('y', cursorY + lh / 2 + 4)
                .attr('text-anchor', 'middle')
                .text(line);
            }
            cursorY += lh;
          });
          break;
        }
        case 'scene':
        case 'alert_scene': {
          const isAlert = meta.node.type === 'alert_scene';
          const clipId = `molic-clip-${id}-${meta.node.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

          defs
            .append('clipPath')
            .attr('id', clipId)
            .append('rect')
            .attr('x', left)
            .attr('y', top)
            .attr('width', meta.width)
            .attr('height', meta.height)
            .attr('rx', 12)
            .attr('ry', 12);

          // Clipped inner compartments (header fill + white body/footer)
          const inner = ng.append('g').attr('clip-path', `url(#${clipId})`);

          // White background
          inner
            .append('rect')
            .attr('x', left)
            .attr('y', top)
            .attr('width', meta.width)
            .attr('height', meta.height)
            .attr('fill', '#ffffff');

          // Top header gray band
          inner
            .append('rect')
            .attr('class', 'molic-scene-header')
            .attr('x', left)
            .attr('y', top)
            .attr('width', meta.width)
            .attr('height', meta.headerHeight)

          // Outer border (solid for scene, dashed for alert_scene)
          ng.append('rect')
            .attr(
              'class',
              isAlert ? 'molic-alert-scene-outer' : 'molic-scene-outer'
            )
            .attr('x', left)
            .attr('y', top)
            .attr('width', meta.width)
            .attr('height', meta.height)
            .attr('rx', 12)
            .attr('ry', 12);

          // Divider below header
          const headerBottomY = top + meta.headerHeight;
          ng.append('line')
            .attr(
              'class',
              isAlert ? 'molic-alert-scene-divider' : 'molic-scene-divider'
            )
            .attr('x1', left)
            .attr('y1', headerBottomY)
            .attr('x2', left + meta.width)
            .attr('y2', headerBottomY);

          // Divider above bottom footer compartment
          // const footerTopY = top + meta.headerHeight + meta.bodyHeight;
          //ng.append('line')
          //  .attr(
          //    'class',
          //    isAlert ? 'molic-alert-scene-divider' : 'molic-scene-divider'
          //  )
          //  .attr('x1', left)
          //  .attr('y1', footerTopY)
          //  .attr('x2', left + meta.width)
          //  .attr('y2', footerTopY);

          // Header title lines
          const totalTitleH = meta.titleLines.reduce(
            (acc, l) => acc + getLineHeight(l, 15),
            0
          );
          let titleCursorY = top + (meta.headerHeight - totalTitleH) / 2;
          meta.titleLines.forEach((line) => {
            const lh = getLineHeight(line, 15);
            if (hasMath(line)) {
              appendMathForeignObject(ng, {
                x: left + 6,
                y: titleCursorY,
                width: meta.width - 12,
                height: lh,
                html: renderMathHtml(line),
                align: 'center',
                fontSize: 12,
                fontWeight: 700,
              });
            } else {
              ng.append('text')
                .attr('class', 'molic-scene-title')
                .attr('x', pos.x)
                .attr('y', titleCursorY + lh / 2 + 4)
                .attr('text-anchor', 'middle')
                .text(line);
            }
            titleCursorY += lh;
          });

          // Optional struct badge (SEQ / XOR / AND) in top-right of body
          if (meta.node.struct) {
            const badgeW = 34;
            const badgeH = 15;
            const badgeX = left + meta.width - badgeW - 8;
            const badgeY = headerBottomY + 6;
            ng.append('rect')
              .attr('class', 'molic-struct-badge-rect')
              .attr('x', badgeX)
              .attr('y', badgeY)
              .attr('width', badgeW)
              .attr('height', badgeH)
              .attr('rx', 3)
              .attr('ry', 3);
            ng.append('text')
              .attr('class', 'molic-struct-badge-text')
              .attr('x', badgeX + badgeW / 2)
              .attr('y', badgeY + 11)
              .attr('text-anchor', 'middle')
              .text(meta.node.struct);
          }

          // Dialog lines
          let bodyCursorY = headerBottomY + 8 + (meta.node.struct ? 16 : 0);
          meta.bodyLines.forEach((line) => {
            const lh = getLineHeight(line.text, 15);
            const lineMidY = bodyCursorY + lh / 2;
            const availW = meta.width - 20 - (line.priority ? 26 : 0);
            if (hasMath(line.text)) {
              appendMathForeignObject(ng, {
                x: left + 10,
                y: bodyCursorY,
                width: availW,
                height: lh,
                html: renderMathHtml(line.text),
                align: 'left',
                fontSize: 11.5,
                fontWeight: line.isSubdialogItem ? 500 : 400,
              });
            } else {
              ng.append('text')
                .attr(
                  'class',
                  line.isSubdialogItem
                    ? 'molic-scene-subdialog-title'
                    : 'molic-scene-dialog'
                )
                .attr('x', left + 10)
                .attr('y', lineMidY + 4)
                .attr('text-anchor', 'start')
                .text(line.text);
            }

            if (line.priority) {
              const pW = 22;
              const pH = 13;
              const pX = left + meta.width - pW - 8;
              const pY = lineMidY - 6.5;
              ng.append('rect')
                .attr('class', 'molic-priority-badge-rect')
                .attr('x', pX)
                .attr('y', pY)
                .attr('width', pW)
                .attr('height', pH)
                .attr('rx', 3)
                .attr('ry', 3);
              ng.append('text')
                .attr('class', 'molic-priority-badge-text')
                .attr('x', pX + pW / 2)
                .attr('y', pY + 10)
                .attr('text-anchor', 'middle')
                .text(line.priority);
            }
            bodyCursorY += lh;
          });
          break;
        }
      }
    }

    // Compute final tight bounding box expanding for any manually positioned elements
    const totalW = Math.ceil(maxBoundX);
    const totalH = Math.ceil(maxBoundY);

    svg
      .attr('viewBox', `0 0 ${totalW} ${totalH}`)
      .attr('width', String(totalW))
      .attr('height', String(totalH))
      .attr('style', 'max-width: 100%; height: auto;');
  },
};
