import type { ExternalDiagramDefinition } from 'mermaid';
import type { DiagramDB, ParserDefinition } from 'mermaid/dist/diagram-api/types.js';
import {
  careDb,
  CareDB,
  careDiagram,
  careParser,
  CareParser,
  careRenderer,
  careStyles,
} from './care';
import { db, MolicDB } from './db';
import { MolicParser, parser } from './parser';
import { renderer } from './renderer';
import { styles } from './styles';

export const molicDiagram: ExternalDiagramDefinition = {
  id: 'molic',
  detector: (txt: string) => /^\s*molic\b/.test(txt),
  loader: async () => ({
    id: 'molic',
    diagram: {
      parser: parser as unknown as ParserDefinition,
      db: db as unknown as DiagramDB,
      renderer,
      styles,
    },
  }),
};

export const molicHriDiagrams: ExternalDiagramDefinition[] = [
  molicDiagram,
  careDiagram,
];

export {
  careDb,
  CareDB,
  careDiagram,
  careParser,
  CareParser,
  careRenderer,
  careStyles,
  db,
  MolicDB,
  MolicParser,
  parser,
  renderer,
  styles,
};
export * from './care/types';
export * from './types';
