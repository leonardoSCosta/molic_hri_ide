import type { DiagramDB } from 'mermaid/dist/diagram-api/types.js';
import { MolicValidationError } from '../types';
import { careDb as defaultCareDb, CareDB } from './db';
import {
  CareBlock,
  CareChild,
  CareModality,
  CareProperty,
  CareRelationSymbol,
} from './types';

const PROPERTY_MAP: Record<string, CareProperty> = {
  C: 'C',
  A: 'A',
  R: 'R',
  E: 'E',
  T: 'T',
  Complementarity: 'C',
  Assignment: 'A',
  Redundancy: 'R',
  Equivalence: 'E',
};

const RELATION_MAP: Record<string, CareRelationSymbol> = {
  par: 'par',
  parallel: 'par',
  '||': 'par',
  seq: 'seq',
  sequential: 'seq',
  ';': 'seq',
  '->': 'seq',
  '1': '1',
  choice: '1',
  selection: '1',
  TR: 'TR',
  notation: 'TR',
  none: 'none',
};

const BLOCK_HEADER_RE =
  /^(Complementarity|Assignment|Redundancy|Equivalence|[CARET])(?:\s*\[([^\]]*)\])?\s*\{(.*)$/;

const SIGN_HEADER_RE =
  /^(?:sign|transition)(?:\s+([A-Za-z_][A-Za-z0-9_-]*))?\s+"([^"]*)"(?:\s*\(\s*([^)]*?)\s*->\s*([^)]*?)\s*\))?\s*\{\s*$/;

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function normalizeWindowToken(raw: string): string {
  const clean = unquote(raw).trim();
  if (clean === '' || clean === '-' || clean.toLowerCase() === 'none') {
    return '';
  }
  return clean;
}

function parseRelationToken(
  raw: string,
  lineNum: number
): CareRelationSymbol {
  const clean = unquote(raw).trim();
  const direct = RELATION_MAP[clean];
  if (direct) return direct;
  const lower = RELATION_MAP[clean.toLowerCase()];
  if (lower) return lower;
  throw new MolicValidationError(
    `Unknown CARE temporal relation "${clean}". Supported values: par, parallel, ||, seq, sequential, ;, ->, 1, choice, selection, TR, notation, none.`,
    lineNum,
    'SYNTAX_ERROR'
  );
}

function parseBlockOptions(
  rawOptions: string | undefined,
  lineNum: number
): { relation: CareRelationSymbol; window: string } {
  if (rawOptions === undefined || rawOptions.trim() === '') {
    return { relation: 'par', window: 'tw' };
  }

  // Split ONLY by comma because ";" is a valid alias for "seq".
  const parts = rawOptions
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    return { relation: 'par', window: 'tw' };
  }

  let relation: CareRelationSymbol | undefined;
  let windowStr: string | undefined;
  let positionalIdx = 0;

  for (const part of parts) {
    const kvMatch = part.match(/^([A-Za-z_][A-Za-z0-9_-]*)\s*=\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1].toLowerCase();
      const val = kvMatch[2].trim();
      if (key === 'relation' || key === 'rel') {
        relation = parseRelationToken(val, lineNum);
      } else if (key === 'window' || key === 'tw' || key === 'win') {
        windowStr = normalizeWindowToken(val);
      } else {
        throw new MolicValidationError(
          `Unknown CARE block option "${kvMatch[1]}". Use relation= or window=.`,
          lineNum,
          'SYNTAX_ERROR'
        );
      }
      continue;
    }

    // Positional options: [relation] or [relation, window]
    if (positionalIdx === 0) {
      relation = parseRelationToken(part, lineNum);
      positionalIdx += 1;
    } else if (positionalIdx === 1) {
      windowStr = normalizeWindowToken(part);
      positionalIdx += 1;
    } else {
      throw new MolicValidationError(
        `Too many positional options in CARE block "[${rawOptions}]". Expected at most [relation, window].`,
        lineNum,
        'SYNTAX_ERROR'
      );
    }
  }

  const finalRelation = relation ?? 'par';
  if (finalRelation === 'none') {
    return { relation: 'none', window: '' };
  }
  const finalWindow =
    windowStr !== undefined
      ? windowStr
      : finalRelation === 'TR'
      ? 'TW'
      : 'tw';
  return { relation: finalRelation, window: finalWindow };
}

function parseModality(trimmed: string, lineNum: number): CareModality {
  const withDesc = trimmed.match(/^([^\s:"]+)\s*:?\s+"([^"]*)"\s*$/);
  if (withDesc) {
    return {
      kind: 'modality',
      modality: withDesc[1].trim(),
      description: withDesc[2],
      line: lineNum,
    };
  }

  const bare = trimmed.match(/^([A-Za-zÀ-ÖØ-öø-ÿ_][A-Za-zÀ-ÖØ-öø-ÿ0-9_/-]*)\s*:?\s*$/);
  if (bare) {
    return {
      kind: 'modality',
      modality: bare[1].trim(),
      line: lineNum,
    };
  }

  throw new MolicValidationError(
    `Invalid CARE modality statement "${trimmed}". Expected: MOD "description" or MOD.`,
    lineNum,
    'SYNTAX_ERROR'
  );
}

function maybeConsumePosComment(trimmed: string, targetDb: CareDB): boolean {
  if (!trimmed.startsWith('%%')) return false;
  const posMatch = trimmed.match(
    /^%%\s*@pos\s+([A-Za-z_][A-Za-z0-9_-]*)\s+(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/
  );
  if (posMatch) {
    targetDb.setNodePosition(
      posMatch[1],
      Number(posMatch[2]),
      Number(posMatch[3])
    );
  }
  return true;
}

function parseInlineBlockChildren(
  inner: string,
  lineNum: number
): CareChild[] {
  const children: CareChild[] = [];
  const trimmedInner = inner.trim();
  if (!trimmedInner) return children;
  // Split inline items on ';' outside quotes
  const segments: string[] = [];
  let buf = '';
  let inQuotes = false;
  for (let i = 0; i < trimmedInner.length; i++) {
    const ch = trimmedInner[i];
    if (ch === '"') inQuotes = !inQuotes;
    if (ch === ';' && !inQuotes) {
      if (buf.trim()) segments.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) segments.push(buf.trim());

  for (const seg of segments) {
    children.push(parseModality(seg, lineNum));
  }
  return children;
}

function parseCareBlock(
  headerMatch: RegExpMatchArray,
  startLineNum: number,
  lines: string[],
  cursor: { index: number },
  targetDb: CareDB
): CareBlock {
  const propertyToken = headerMatch[1];
  const property = PROPERTY_MAP[propertyToken];
  const { relation, window } = parseBlockOptions(headerMatch[2], startLineNum);
  const restAfterBrace = headerMatch[3].trim();

  // Single-line inline block: C [seq, tw'] { Mov "A"; AI "B" }
  if (restAfterBrace.length > 0) {
    if (!restAfterBrace.endsWith('}')) {
      throw new MolicValidationError(
        `Malformed inline CARE block "${propertyToken} { ${restAfterBrace}". Expected closing "}".`,
        startLineNum,
        'SYNTAX_ERROR'
      );
    }
    const inner = restAfterBrace.slice(0, -1);
    return {
      kind: 'block',
      property,
      relation,
      window,
      children: parseInlineBlockChildren(inner, startLineNum),
      line: startLineNum,
    };
  }

  const children: CareChild[] = [];
  let closed = false;

  while (cursor.index + 1 < lines.length) {
    cursor.index += 1;
    const lineNum = cursor.index + 1;
    const trimmed = lines[cursor.index].trim();

    if (!trimmed) continue;
    if (maybeConsumePosComment(trimmed, targetDb)) continue;
    if (trimmed === '}') {
      closed = true;
      break;
    }

    const nestedMatch = trimmed.match(BLOCK_HEADER_RE);
    if (nestedMatch) {
      const nested = parseCareBlock(
        nestedMatch,
        lineNum,
        lines,
        cursor,
        targetDb
      );
      children.push(nested);
      continue;
    }

    children.push(parseModality(trimmed, lineNum));
  }

  if (!closed) {
    throw new MolicValidationError(
      `Unclosed CARE block "${propertyToken}". Expected "}".`,
      startLineNum,
      'SYNTAX_ERROR'
    );
  }

  return {
    kind: 'block',
    property,
    relation,
    window,
    children,
    line: startLineNum,
  };
}

export class CareParser {
  yy: CareDB = defaultCareDb;
  parser: { yy: DiagramDB };

  constructor() {
    const self = this;
    this.parser = {
      get yy(): DiagramDB {
        return self.yy as unknown as DiagramDB;
      },
      set yy(value: DiagramDB) {
        self.yy = (value as unknown as CareDB) ?? defaultCareDb;
      },
    };
  }

  parse(text: string): void {
    const targetDb = this.yy ?? defaultCareDb;
    const normalized = text.replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');

    let foundHeader = false;
    const cursor = { index: 0 };

    while (cursor.index < lines.length) {
      const lineNum = cursor.index + 1;
      const trimmed = lines[cursor.index].trim();

      if (!trimmed) {
        cursor.index += 1;
        continue;
      }

      if (maybeConsumePosComment(trimmed, targetDb)) {
        cursor.index += 1;
        continue;
      }

      if (!foundHeader) {
        if (/^care\b/.test(trimmed)) {
          foundHeader = true;
          cursor.index += 1;
          continue;
        }
        throw new MolicValidationError(
          `Expected diagram header "care", found "${trimmed}".`,
          lineNum,
          'MISSING_HEADER'
        );
      }

      // Optional columns directive
      const colsMatch = trimmed.match(/^columns\s+(\d+)\s*$/);
      if (colsMatch) {
        const count = Number(colsMatch[1]);
        if (count < 1) {
          throw new MolicValidationError(
            `columns directive must be at least 1, found ${count}.`,
            lineNum,
            'SYNTAX_ERROR'
          );
        }
        targetDb.setColumns(count);
        cursor.index += 1;
        continue;
      }

      // Top-level sign / transition block
      const signMatch = trimmed.match(SIGN_HEADER_RE);
      if (signMatch) {
        const explicitId = signMatch[1];
        const actionLabel = signMatch[2];
        const fromState = signMatch[3]?.trim() || 's';
        const toState = signMatch[4]?.trim() || "s'";

        let rootBlock: CareBlock | null = null;
        let closed = false;

        while (cursor.index + 1 < lines.length) {
          cursor.index += 1;
          const innerNum = cursor.index + 1;
          const innerTrim = lines[cursor.index].trim();

          if (!innerTrim) continue;
          if (maybeConsumePosComment(innerTrim, targetDb)) continue;
          if (innerTrim === '}') {
            closed = true;
            break;
          }

          const blockMatch = innerTrim.match(BLOCK_HEADER_RE);
          if (!blockMatch) {
            throw new MolicValidationError(
              `Expected a root CARE block (C, A, R, E, or T) inside sign "${actionLabel}", found "${innerTrim}".`,
              innerNum,
              'SYNTAX_ERROR'
            );
          }

          if (rootBlock) {
            throw new MolicValidationError(
              `Sign "${actionLabel}" can contain only one root CARE block. Wrap multiple blocks inside a parent CARE block.`,
              innerNum,
              'SYNTAX_ERROR'
            );
          }

          rootBlock = parseCareBlock(
            blockMatch,
            innerNum,
            lines,
            cursor,
            targetDb
          );
        }

        if (!closed) {
          throw new MolicValidationError(
            `Unclosed sign block "${actionLabel}". Expected "}".`,
            lineNum,
            'SYNTAX_ERROR'
          );
        }

        if (!rootBlock) {
          throw new MolicValidationError(
            `Sign "${actionLabel}" must contain a root CARE block.`,
            lineNum,
            'SYNTAX_ERROR'
          );
        }

        targetDb.addItem({
          explicitId,
          kind: 'sign',
          actionLabel,
          fromState,
          toState,
          block: rootBlock,
          line: lineNum,
        });
        cursor.index += 1;
        continue;
      }

      // Bare root CARE block (without state transition arrow)
      const rootBlockMatch = trimmed.match(BLOCK_HEADER_RE);
      if (rootBlockMatch) {
        const block = parseCareBlock(
          rootBlockMatch,
          lineNum,
          lines,
          cursor,
          targetDb
        );
        targetDb.addItem({
          kind: 'block',
          block,
          line: lineNum,
        });
        cursor.index += 1;
        continue;
      }

      throw new MolicValidationError(
        `Unrecognized CARE statement: "${trimmed}".`,
        lineNum,
        'SYNTAX_ERROR'
      );
    }

    if (!foundHeader) {
      throw new MolicValidationError(
        'Empty diagram. Diagram must start with "care".',
        1,
        'MISSING_HEADER'
      );
    }

    targetDb.validate();
  }
}

export const careParser = new CareParser();

