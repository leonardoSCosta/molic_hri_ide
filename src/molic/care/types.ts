export type CareProperty = 'C' | 'A' | 'R' | 'E' | 'T';

export type CareRelationSymbol = 'par' | 'seq' | '1' | 'TR' | 'none';

export interface CareModality {
  kind: 'modality';
  modality: string;
  description?: string;
  line: number;
}

export interface CareBlock {
  kind: 'block';
  property: CareProperty;
  relation: CareRelationSymbol;
  window: string;
  children: CareChild[];
  line: number;
}

export type CareChild = CareModality | CareBlock;

export interface CareTopItem {
  id: string;
  kind: 'sign' | 'block';
  actionLabel?: string;
  fromState?: string;
  toState?: string;
  block: CareBlock;
  line: number;
}

