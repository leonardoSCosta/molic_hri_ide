import type { ExternalDiagramDefinition } from 'mermaid';
import type { DiagramDB, ParserDefinition } from 'mermaid/dist/diagram-api/types.js';
import { careDb, CareDB } from './db';
import { careParser, CareParser } from './parser';
import { careRenderer } from './renderer';
import { careStyles } from './styles';

export const careDiagram: ExternalDiagramDefinition = {
  id: 'care',
  detector: (txt: string) => /^\s*care\b/.test(txt),
  loader: async () => ({
    id: 'care',
    diagram: {
      parser: careParser as unknown as ParserDefinition,
      db: careDb as unknown as DiagramDB,
      renderer: careRenderer,
      styles: careStyles,
    },
  }),
};

export { careDb, CareDB, careParser, CareParser, careRenderer, careStyles };
export * from './types';

