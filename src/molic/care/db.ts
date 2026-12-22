import { MolicDiagnostic, MolicPosition, MolicValidationError } from '../types';
import { CareBlock, CareTopItem } from './types';

function slugify(value: string): string {
  const clean = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!clean) return 'care_item';
  return /^[a-z_]/.test(clean) ? clean : `s_${clean}`;
}

export class CareDB {
  private items: CareTopItem[] = [];
  private usedIds = new Set<string>();
  private nodePositions = new Map<string, MolicPosition>();
  private diagnostics: MolicDiagnostic[] = [];
  private diagramTitle = '';
  private strictMode = false;
  private columns: number | undefined;
  private autoSeq = 0;

  clear(): void {
    this.items = [];
    this.usedIds.clear();
    this.nodePositions.clear();
    this.diagnostics = [];
    this.diagramTitle = '';
    this.columns = undefined;
    this.autoSeq = 0;
  }

  setDiagramTitle(title: string): void {
    this.diagramTitle = title;
  }

  getDiagramTitle(): string {
    return this.diagramTitle;
  }

  setStrictMode(strict: boolean): void {
    this.strictMode = strict;
  }

  getStrictMode(): boolean {
    return this.strictMode;
  }

  setColumns(cols: number): void {
    this.columns = cols;
  }

  getColumns(): number | undefined {
    return this.columns;
  }

  setNodePosition(id: string, x: number, y: number): void {
    this.nodePositions.set(id, { x, y });
  }

  getNodePosition(id: string): MolicPosition | undefined {
    return this.nodePositions.get(id);
  }

  getNodePositions(): Map<string, MolicPosition> {
    return new Map(this.nodePositions);
  }

  addItem(
    input: Omit<CareTopItem, 'id'> & { explicitId?: string }
  ): CareTopItem {
    let id: string;
    if (input.explicitId) {
      if (this.usedIds.has(input.explicitId)) {
        throw new MolicValidationError(
          `Duplicate CARE sign id "${input.explicitId}".`,
          input.line,
          'DUPLICATE_SIGN'
        );
      }
      id = input.explicitId;
    } else {
      const base =
        input.kind === 'sign' && input.actionLabel
          ? slugify(input.actionLabel)
          : `care_${++this.autoSeq}`;
      id = base;
      let suffix = 2;
      while (this.usedIds.has(id)) {
        id = `${base}_${suffix++}`;
      }
    }

    this.usedIds.add(id);
    const item: CareTopItem = {
      id,
      kind: input.kind,
      actionLabel: input.actionLabel,
      fromState: input.fromState,
      toState: input.toState,
      block: input.block,
      line: input.line,
    };
    this.items.push(item);
    return item;
  }

  getItems(): CareTopItem[] {
    return [...this.items];
  }

  getDiagnostics(): MolicDiagnostic[] {
    return [...this.diagnostics];
  }

  validate(): MolicDiagnostic[] {
    this.diagnostics = [];

    const report = (code: string, message: string, line: number): void => {
      this.diagnostics.push({
        severity: this.strictMode ? 'error' : 'warning',
        code,
        message,
        line,
      });
    };

    const validateBlock = (block: CareBlock): void => {
      if (block.children.length === 0) {
        report(
          'CARE_EMPTY_BLOCK',
          `CARE block (${block.property}) must contain at least 1 modality or nested block.`,
          block.line
        );
        return;
      }

      if (block.property === 'A' && block.children.length > 1) {
        report(
          'CARE_ASSIGNMENT_MULTIPLE',
          `Assignment (A) represents a single mandatory modality without choice, but has ${block.children.length} items.`,
          block.line
        );
      }

      if (
        (block.property === 'C' ||
          block.property === 'R' ||
          block.property === 'E') &&
        block.children.length === 1
      ) {
        report(
          'CARE_MULTI_SINGLE',
          `CARE property ${block.property} expects at least 2 modalities or nested blocks, but has only 1.`,
          block.line
        );
      }

      for (const child of block.children) {
        if (child.kind === 'block') {
          validateBlock(child);
        }
      }
    };

    for (const item of this.items) {
      validateBlock(item.block);
    }

    if (this.strictMode && this.diagnostics.length > 0) {
      const first = this.diagnostics[0];
      throw new MolicValidationError(
        first.message,
        first.line,
        first.code,
        this.diagnostics
      );
    }

    return [...this.diagnostics];
  }
}

export const careDb = new CareDB();

