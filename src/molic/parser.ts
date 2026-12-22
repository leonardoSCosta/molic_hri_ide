import type { DiagramDB } from 'mermaid/dist/diagram-api/types.js';
import { db as defaultDb, MolicDB } from './db';
import {
  ArrowType,
  EdgeUtterance,
  MolicNodeType,
  MolicValidationError,
  SceneDialogItem,
  SceneStructType,
  UtterancePrefix,
} from './types';

const ARROW_MAP: Record<string, ArrowType> = {
  '-->': 'standard',
  '-.->': 'breakdown',
  '-.S->': 'social_breakdown',
  '-.P->': 'perception_breakdown',
};

const UTTERANCE_PREFIXES = new Set<UtterancePrefix>([
  'u',
  'd',
  'r',
  'es',
  'u+d',
]);

function stripWrappingBraces(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseUtteranceLine(
  prefixRaw: string,
  restRaw: string
): Extract<SceneDialogItem, { kind: 'utterance' }> {
  const prefix = prefixRaw as UtterancePrefix;
  const trimmed = restRaw.trim();
  const priorityMatch = trimmed.match(/^\{([^|]+)\|\s*(P[0-3])\s*\}$/);
  if (priorityMatch) {
    const text = priorityMatch[1].trim();
    const priority = priorityMatch[2].trim();
    return {
      kind: 'utterance',
      prefix,
      text,
      priority,
      raw: `${prefix}: ${text}`,
    };
  }
  const cleanText = stripWrappingBraces(trimmed);
  return {
    kind: 'utterance',
    prefix,
    text: cleanText,
    raw: `${prefix}: ${cleanText}`,
  };
}

function parseSceneBodyLine(
  lineText: string,
  lineNum: number,
  allLines: string[],
  cursorRef: { index: number }
): { struct?: SceneStructType; dialog?: SceneDialogItem } {
  const trimmed = lineText.trim();

  // struct: SEQ | XOR | AND
  const structMatch = trimmed.match(/^struct:\s*(SEQ|XOR|AND)\s*$/i);
  if (structMatch) {
    return { struct: structMatch[1].toUpperCase() as SceneStructType };
  }

  // Utterance line: u:, d:, r:, es:, u+d:
  const uttMatch = trimmed.match(/^(u\+d|es|u|d|r):\s*(.+)$/);
  if (uttMatch) {
    return { dialog: parseUtteranceLine(uttMatch[1], uttMatch[2]) };
  }

  // Inline sub-dialog: title { item1; item2 } or title { r: foo }
  const inlineSubMatch = trimmed.match(/^([^{]+?)\s*\{(.*)\}\s*$/);
  if (inlineSubMatch) {
    const title = inlineSubMatch[1].trim();
    const inner = inlineSubMatch[2].trim();
    const items = inner
      ? inner
          .split(/[;\n]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    return {
      dialog: {
        kind: 'subdialog',
        title,
        items,
        raw: `${title} { ${items.join('; ')} }`,
      },
    };
  }

  // Multi-line sub-dialog: title {
  const openSubMatch = trimmed.match(/^([^{]+?)\s*\{\s*$/);
  if (openSubMatch) {
    const title = openSubMatch[1].trim();
    const items: string[] = [];
    const startLine = lineNum;
    let closed = false;
    while (cursorRef.index + 1 < allLines.length) {
      cursorRef.index += 1;
      const innerRaw = allLines[cursorRef.index];
      const innerTrim = innerRaw.trim();
      if (!innerTrim || innerTrim.startsWith('%%')) {
        continue;
      }
      if (innerTrim === '}') {
        closed = true;
        break;
      }
      items.push(innerTrim);
    }
    if (!closed) {
      throw new MolicValidationError(
        `Unclosed sub-dialog block "${title}" inside scene.`,
        startLine,
        'SYNTAX_ERROR'
      );
    }
    return {
      dialog: {
        kind: 'subdialog',
        title,
        items,
        raw: `${title} { ${items.join('; ')} }`,
      },
    };
  }

  // Fallback raw text line inside scene
  return {
    dialog: {
      kind: 'text',
      text: trimmed,
    },
  };
}

function parseEdgeAttribute(
  attrLine: string,
  lineNum: number,
  target: {
    precond?: string;
    presup?: string;
    utterance?: EdgeUtterance;
    perloc?: string;
  }
): void {
  const trimmed = attrLine.trim();
  const match = trimmed.match(/^([a-zA-Z+]+):\s*(.+)$/);
  if (!match) {
    throw new MolicValidationError(
      `Invalid edge attribute "${trimmed}". Expected precond:, presup:, perloc:, or an utterance prefix (u:, d:, r:, es:, u+d:).`,
      lineNum,
      'SYNTAX_ERROR'
    );
  }

  const key = match[1].trim();
  const rawVal = match[2].trim();
  const unwrapped = stripWrappingBraces(rawVal);

  if (key === 'precond') {
    target.precond = unwrapped;
    return;
  }
  if (key === 'presup') {
    target.presup = unwrapped;
    return;
  }
  if (key === 'perloc') {
    target.perloc = unwrapped;
    return;
  }
  if (UTTERANCE_PREFIXES.has(key as UtterancePrefix)) {
    const prefix = key as UtterancePrefix;
    const formatted =
      rawVal.startsWith('{') && rawVal.endsWith('}')
        ? `${prefix}: {${unwrapped}}`
        : `${prefix}: ${unwrapped}`;
    target.utterance = {
      prefix,
      text: unwrapped,
      raw: formatted,
    };
    return;
  }

  throw new MolicValidationError(
    `Unknown edge attribute "${key}:". Supported attributes are precond:, presup:, perloc:, u:, d:, r:, es:, u+d:.`,
    lineNum,
    'SYNTAX_ERROR'
  );
}

export class MolicParser {
  yy: MolicDB = defaultDb;
  parser: { yy: DiagramDB };

  constructor() {
    const self = this;
    this.parser = {
      get yy(): DiagramDB {
        return self.yy as unknown as DiagramDB;
      },
      set yy(value: DiagramDB) {
        self.yy = (value as unknown as MolicDB) ?? defaultDb;
      },
    };
  }

  parse(text: string): void {
    const targetDb = this.yy ?? defaultDb;
    const normalized = text.replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');

    let foundHeader = false;
    const cursor = { index: 0 };

    while (cursor.index < lines.length) {
      const lineNum = cursor.index + 1;
      const rawLine = lines[cursor.index];
      const trimmed = rawLine.trim();

      // Parse layout metadata directives (%% @pos/@label or bare @pos/@label)
      const layoutPosMatch = trimmed.match(
        /^(?:%%\s*)?@pos\s+([A-Za-z_][A-Za-z0-9_-]*)\s+(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/
      );
      if (layoutPosMatch) {
        targetDb.setNodePosition(
          layoutPosMatch[1],
          Number(layoutPosMatch[2]),
          Number(layoutPosMatch[3])
        );
        cursor.index += 1;
        continue;
      }
      const layoutLabelMatch = trimmed.match(
        /^(?:%%\s*)?@label\s+([A-Za-z_][A-Za-z0-9_-]*)\s+(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/
      );
      if (layoutLabelMatch) {
        targetDb.setEdgeLabelPosition(
          layoutLabelMatch[1],
          Number(layoutLabelMatch[2]),
          Number(layoutLabelMatch[3])
        );
        cursor.index += 1;
        continue;
      }

      // Skip generic comments
      if (trimmed.startsWith('%%')) {
        cursor.index += 1;
        continue;
      }

      // Skip blank lines
      if (!trimmed) {
        cursor.index += 1;
        continue;
      }

      if (!foundHeader) {
        if (/^molic\b/.test(trimmed)) {
          foundHeader = true;
          cursor.index += 1;
          continue;
        }
        throw new MolicValidationError(
          `Expected diagram header "molic", found "${trimmed}".`,
          lineNum,
          'MISSING_HEADER'
        );
      }

      // 1. Simple single-token nodes: opening, closing, process, fork
      const simpleNodeMatch = trimmed.match(
        /^(opening|closing|process|fork)\s+([A-Za-z_][A-Za-z0-9_-]*)\s*$/
      );
      if (simpleNodeMatch) {
        targetDb.addNode({
          id: simpleNodeMatch[2],
          type: simpleNodeMatch[1] as MolicNodeType,
          dialogs: [],
          line: lineNum,
        });
        cursor.index += 1;
        continue;
      }

      // 2. Ubiquitous node (optional label): ubiquitous <id> ["<Label>"]
      const ubiqMatch = trimmed.match(
        /^ubiquitous\s+([A-Za-z_][A-Za-z0-9_-]*)(?:\s+"([^"]*)")?\s*$/
      );
      if (ubiqMatch) {
        targetDb.addNode({
          id: ubiqMatch[1],
          type: 'ubiquitous',
          label: ubiqMatch[2] ?? '',
          dialogs: [],
          line: lineNum,
        });
        cursor.index += 1;
        continue;
      }

      // 3. Feedback process: feedback_process <id> "<Label>"
      const feedbackMatch = trimmed.match(
        /^feedback_process\s+([A-Za-z_][A-Za-z0-9_-]*)\s+"([^"]*)"\s*$/
      );
      if (feedbackMatch) {
        targetDb.addNode({
          id: feedbackMatch[1],
          type: 'feedback_process',
          label: feedbackMatch[2],
          dialogs: [],
          line: lineNum,
        });
        cursor.index += 1;
        continue;
      }

      // 4. Scene / Alert Scene: scene|alert_scene <id> "<Title>" [{ ... }]
      const sceneMatch = trimmed.match(
        /^(scene|alert_scene)\s+([A-Za-z_][A-Za-z0-9_-]*)\s+"([^"]*)"(?:\s*(\{.*))?$/
      );
      if (sceneMatch) {
        const nodeType = sceneMatch[1] as 'scene' | 'alert_scene';
        const id = sceneMatch[2];
        const title = sceneMatch[3];
        const bracePart = sceneMatch[4]?.trim();
        const dialogs: SceneDialogItem[] = [];
        let struct: SceneStructType | undefined;

        if (bracePart) {
          if (bracePart.startsWith('{') && bracePart.endsWith('}') && bracePart.length > 1) {
            // Single-line scene block
            const inner = bracePart.slice(1, -1).trim();
            if (inner) {
              const parts = inner.split(';').map((p) => p.trim()).filter(Boolean);
              for (const part of parts) {
                const parsed = parseSceneBodyLine(part, lineNum, lines, cursor);
                if (parsed.struct) struct = parsed.struct;
                if (parsed.dialog) dialogs.push(parsed.dialog);
              }
            }
          } else if (bracePart === '{') {
            // Multi-line scene block
            let closed = false;
            while (cursor.index + 1 < lines.length) {
              cursor.index += 1;
              const innerNum = cursor.index + 1;
              const innerTrim = lines[cursor.index].trim();
              if (!innerTrim || innerTrim.startsWith('%%')) {
                continue;
              }
              if (innerTrim === '}') {
                closed = true;
                break;
              }
              const parsed = parseSceneBodyLine(
                innerTrim,
                innerNum,
                lines,
                cursor
              );
              if (parsed.struct) struct = parsed.struct;
              if (parsed.dialog) dialogs.push(parsed.dialog);
            }
            if (!closed) {
              throw new MolicValidationError(
                `Unclosed block for ${nodeType} "${id}". Expected "}".`,
                lineNum,
                'SYNTAX_ERROR'
              );
            }
          } else {
            throw new MolicValidationError(
              `Unexpected trailing tokens in ${nodeType} "${id}": "${bracePart}".`,
              lineNum,
              'SYNTAX_ERROR'
            );
          }
        }

        targetDb.addNode({
          id,
          type: nodeType,
          label: title,
          dialogs,
          struct,
          line: lineNum,
        });
        cursor.index += 1;
        continue;
      }

      // 5. Edge declaration: <src> <arrow> <dst> [ : <utt> | { ... } ]
      const edgeMatch = trimmed.match(
        /^([A-Za-z_][A-Za-z0-9_-]*)\s+(-->|-\.->|-\.S->|-\.P->)\s+([A-Za-z_][A-Za-z0-9_-]*)(?:\s+(.*))?$/
      );
      if (edgeMatch) {
        const source = edgeMatch[1];
        const arrowToken = edgeMatch[2];
        const target = edgeMatch[3];
        const tail = edgeMatch[4]?.trim() ?? '';
        const arrowType = ARROW_MAP[arrowToken];

        const edgeAttrs: {
          precond?: string;
          presup?: string;
          utterance?: EdgeUtterance;
          perloc?: string;
        } = {};

        if (tail.startsWith(':')) {
          const attrStr = tail.slice(1).trim();
          if (!attrStr) {
            throw new MolicValidationError(
              `Expected label after ":" on edge "${source} ${arrowToken} ${target}".`,
              lineNum,
              'SYNTAX_ERROR'
            );
          }
          parseEdgeAttribute(attrStr, lineNum, edgeAttrs);
        } else if (tail.startsWith('{')) {
          if (tail.endsWith('}') && tail.length > 1) {
            // Inline block on single line
            const inner = tail.slice(1, -1).trim();
            if (inner) {
              const parts = inner.split(';').map((p) => p.trim()).filter(Boolean);
              for (const part of parts) {
                parseEdgeAttribute(part, lineNum, edgeAttrs);
              }
            }
          } else if (tail === '{') {
            let closed = false;
            while (cursor.index + 1 < lines.length) {
              cursor.index += 1;
              const innerNum = cursor.index + 1;
              const innerTrim = lines[cursor.index].trim();
              if (!innerTrim || innerTrim.startsWith('%%')) {
                continue;
              }
              if (innerTrim === '}') {
                closed = true;
                break;
              }
              parseEdgeAttribute(innerTrim, innerNum, edgeAttrs);
            }
            if (!closed) {
              throw new MolicValidationError(
                `Unclosed block for edge "${source} ${arrowToken} ${target}". Expected "}".`,
                lineNum,
                'SYNTAX_ERROR'
              );
            }
          } else {
            throw new MolicValidationError(
              `Malformed edge block "${tail}" on edge "${source} ${arrowToken} ${target}".`,
              lineNum,
              'SYNTAX_ERROR'
            );
          }
        } else if (tail.length > 0) {
          throw new MolicValidationError(
            `Unexpected token "${tail}" after edge target "${target}". Use ": <prefix>: <text>" or "{ ... }".`,
            lineNum,
            'SYNTAX_ERROR'
          );
        }

        targetDb.addEdge({
          source,
          target,
          arrowType,
          precond: edgeAttrs.precond,
          presup: edgeAttrs.presup,
          utterance: edgeAttrs.utterance,
          perloc: edgeAttrs.perloc,
          line: lineNum,
        });
        cursor.index += 1;
        continue;
      }

      throw new MolicValidationError(
        `Unrecognized MoLIC statement: "${trimmed}".`,
        lineNum,
        'SYNTAX_ERROR'
      );
    }

    if (!foundHeader) {
      throw new MolicValidationError(
        'Empty diagram. Diagram must start with "molic".',
        1,
        'MISSING_HEADER'
      );
    }

    targetDb.validate();
  }
}

export const parser = new MolicParser();
