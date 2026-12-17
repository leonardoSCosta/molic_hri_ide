# MoLIC-HRI Mermaid Plugin & Web IDE

[![Live Web IDE](https://img.shields.io/badge/Live%20Web%20IDE-GitHub%20Pages-2563eb?style=for-the-badge&logo=githubpages&logoColor=white)](https://leonardoscosta.github.io/molic_hri_ide/)

External diagram plugin for **Mermaid v11+** (`mermaid.registerExternalDiagrams`) and an interactive Vite-based Web IDE for creating and editing **MoLIC-HRI** (*Modeling Language for Interaction as Conversation in Human-Robot Interaction*) diagrams, ready for GitHub Pages deployment.

## Features

- **Mermaid v11 External Plugin**: Modular TypeScript implementation (`src/molic/`) using `@dagrejs/dagre` and `d3`, also buildable as a standalone ESM library (`dist-lib/`).
- **Interactive Web IDE**: Split-screen DSL editor with line numbers, diagnostics console, built-in reference examples, toggleable **Strict Mode**, zoom/pan canvas, `.molic` import/export, and **SVG / PNG** export.
- **Drag-and-Drop Manual Layout**: Drag nodes or edge labels directly in the SVG preview; positions are saved as `%% @pos` and `%% @label` comments in the source code and can be reset anytime via **Resetar layout**.
- **GitHub Pages Ready**: Automated CI/CD workflow in [deploy.yml](file:///home/leonardo/Repositorios/molic_hri_ide/.github/workflows/deploy.yml).

## Repository Structure

```text
├── src/
│   ├── molic/
│   │   ├── types.ts      # AST interfaces & validation error types
│   │   ├── db.ts         # State store, position map & semantic validator
│   │   ├── parser.ts     # Line-by-line MoLIC-HRI parser
│   │   ├── renderer.ts   # Dagre layout & D3 orthogonal SVG renderer
│   │   ├── styles.ts     # Embedded SVG CSS styles
│   │   └── index.ts      # ExternalDiagramDefinition & library exports
│   ├── examples.ts       # Built-in reference diagrams
│   ├── main.ts           # Web IDE logic, drag-and-drop & SVG/PNG export
│   └── style.css         # IDE styling
├── tests/
│   └── molic.test.ts     # Vitest unit tests (parser, validator & renderer)
├── index.html            # Web IDE entry page
└── .github/workflows/deploy.yml
```

## MoLIC-HRI DSL Reference

Every diagram starts with `molic`. Comments start with `%%`.

### Nodes

| Element | Syntax | Visual |
| :--- | :--- | :--- |
| **Opening Point** | `opening <id>` | Solid black circle |
| **Closing Point** | `closing <id>` | Bullseye circle (black center inside white ring) |
| **Scene** | `scene <id> "<Title>"` or `scene <id> "<Title>" { ... }` | Rounded box with gray title header, body, and empty footer band |
| **Alert Scene** | `alert_scene <id> "<Title>" { ... }` | Dashed-border scene for high-risk / negative-consequence actions |
| **System Process** | `process <id>` | Solid black square |
| **Process w/ Feedback** | `feedback_process <id> "<Label>"` | Left black square + attached white label box |
| **Fork** | `fork <id>` | Thick horizontal black bar |
| **Ubiquitous Access** | `ubiquitous <id>` or `ubiquitous <id> "<Label>"` | Gray rounded rectangle |

#### Scene Body Internals

Inside a `scene` or `alert_scene` block:

```text
scene Negotiate "Negotiate Passage" {
  struct: XOR                     %% Optional: SEQ | XOR | AND
  u: request passage              %% User utterance
  d: confirm on screen            %% Designer/System utterance
  r: {flash yellow LEDs | P1}     %% Robot sign with optional priority (P0–P3)
  es: path blocked                %% Social Entity trigger
  u+d: joint confirmation         %% Joint utterance
  adjust { r: slow speed }        %% Sub-dialog block
}
```

### Transitions & Breakdowns

| Arrow | Meaning | Visual |
| :--- | :--- | :--- |
| `-->` | Standard transition | Solid line with closed black arrowhead |
| `-.->` | Generic breakdown | Dashed line with closed black arrowhead |
| `-.S->` | Social breakdown | Dashed line ending at `[S]` badge on target scene's top border |
| `-.P->` | Perception breakdown | Dashed line ending at `[P]` badge on target scene's top border |

Edges support bare connections, single-line shorthand, and multi-line attribute blocks (`precond:`, `presup:`, utterance, `perloc:` rendered top-to-bottom):

```text
Start --> Negotiate : es: {pedestrian detected}

Negotiate --> WaitProcess {
  precond: {corridor < 1.5m}
  presup: {pedestrian visible}
  es: {utterance finished}
  perloc: {preference=human}
}

WaitProcess --> ForkPath
ForkPath -.S-> AlertScene : es: {timeout exceeded}
```

### Validation Rules

- **Always blocking (with line number)**: Missing `molic` header, syntax errors, duplicate node IDs, or undeclared node IDs.
- **Semantic rules** (warnings by default; blocking errors when **Strict Mode** is enabled):
  - Direct `scene` → `scene` transitions require an utterance (`u:`, `d:`, `r:`, `es:`, or `u+d:`).
  - `fork` requires at least 1 incoming and 2 outgoing edges.
  - `-.S->` and `-.P->` must target a `scene` or `alert_scene`.
  - `opening` cannot have incoming edges; `closing` cannot have outgoing edges.
  - `process` / `feedback_process` cannot connect directly to another `process` / `feedback_process`.

### Manual Layout Comments

Dragging nodes or edge labels in the IDE automatically appends/updates layout comments:

```text
%% @pos Negotiate 240,180
%% @label edge_1 320,120
```

## Using as a Mermaid Plugin

```ts
import mermaid from 'mermaid';
import { molicDiagram } from './src/molic';

await mermaid.registerExternalDiagrams([molicDiagram]);
mermaid.initialize({ startOnLoad: false });
```

## Local Development, Testing & Build

Requires Node.js `>= 18`.

```bash
# Install dependencies
npm install

# Start the local Web IDE dev server
npm run dev

# Run unit tests (Vitest)
npm test

# Type-check and build the Web IDE for production (outputs to dist/)
npm run build

# Build the standalone ESM plugin & TypeScript declarations (outputs to dist-lib/)
npm run build:lib

# Preview the production Web IDE build locally
npm run preview
```

