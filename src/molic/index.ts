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

/**
 * Converts `%% @pos` and `%% @label` comments into bare `@pos`/`@label`
 * directives before passing text to `mermaid.render()`, so Mermaid's internal
 * `cleanupComments()` step does not strip manual layout metadata.
 * Preserves 1-to-1 line numbering.
 */
export function preserveLayoutComments(source: string): string {
  return source.replace(/^(\s*)%%\s*(@(?:pos|label)\s+.+)$/gm, '$1$2');
}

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
