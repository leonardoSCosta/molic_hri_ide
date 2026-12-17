export type MolicNodeType =
  | 'opening'
  | 'closing'
  | 'scene'
  | 'alert_scene'
  | 'process'
  | 'feedback_process'
  | 'fork'
  | 'ubiquitous';

export type UtterancePrefix = 'u' | 'd' | 'r' | 'es' | 'u+d';

export type SceneStructType = 'SEQ' | 'XOR' | 'AND';

export type ArrowType =
  | 'standard'
  | 'breakdown'
  | 'social_breakdown'
  | 'perception_breakdown';

export type SceneDialogItem =
  | {
      kind: 'utterance';
      prefix: UtterancePrefix;
      text: string;
      priority?: string;
      raw: string;
    }
  | {
      kind: 'subdialog';
      title: string;
      items: string[];
      raw: string;
    }
  | {
      kind: 'text';
      text: string;
    };

export interface MolicNode {
  id: string;
  type: MolicNodeType;
  label?: string;
  dialogs: SceneDialogItem[];
  struct?: SceneStructType;
  line: number;
}

export interface EdgeUtterance {
  prefix: UtterancePrefix;
  text: string;
  raw: string;
}

export interface MolicEdge {
  id: string;
  source: string;
  target: string;
  arrowType: ArrowType;
  precond?: string;
  presup?: string;
  utterance?: EdgeUtterance;
  perloc?: string;
  line: number;
}

export interface MolicPosition {
  x: number;
  y: number;
}

export interface MolicDiagnostic {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  line: number;
}

export class MolicValidationError extends Error {
  readonly line: number;
  readonly code: string;
  readonly diagnostics: MolicDiagnostic[];

  constructor(
    message: string,
    line: number,
    code = 'MOLIC_ERROR',
    diagnostics: MolicDiagnostic[] = []
  ) {
    super(`Line ${line}: ${message}`);
    this.name = 'MolicValidationError';
    this.line = line;
    this.code = code;
    this.diagnostics =
      diagnostics.length > 0
        ? diagnostics
        : [{ severity: 'error', code, message, line }];
  }
}

