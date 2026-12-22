# MoLIC-HRI Mermaid Plugin & Web IDE

[![Live Web IDE](https://img.shields.io/badge/Live%20Web%20IDE-GitHub%20Pages-2563eb?style=for-the-badge&logo=githubpages&logoColor=white)](https://leonardoscosta.github.io/molic_hri_ide/)

External diagram plugin for **Mermaid v11+** (`mermaid.registerExternalDiagrams`) and an interactive Vite-based Web IDE for creating and editing **MoLIC-HRI** (*Modeling Language for Interaction as Conversation in Human-Robot Interaction*) interaction diagrams and recursive **CARE** (*Complementarity, Assignment, Redundancy, Equivalence*) multimodal sign specifications, ready for GitHub Pages deployment.

## Features

- **Two Mermaid v11 External Diagrams**:
  - `molic`: MoLIC-HRI conversational interaction diagrams (`@dagrejs/dagre` + `d3`).
  - `care`: Recursive CARE multimodal sign diagrams with state transitions `s → s'`.
- **Interactive Web IDE**: Split-screen editor with synchronized **MoLIC Diagram** and **CARE Signs** tabs, line numbers, diagnostics console, built-in reference examples, toggleable **Strict Mode**, zoom/pan canvas, `.molic` / `.care` import/export, and **SVG / PNG** export.
- **Drag-and-Drop Manual Layout**: Drag MoLIC nodes, edge labels, or CARE sign blocks directly in the SVG preview; positions are saved as `%% @pos` and `%% @label` comments and can be cleared anytime via **Resetar layout**.
- **Standalone Library & GitHub Pages Ready**: Builds as both a web app (`dist/`) and an ESM plugin package (`dist-lib/`), with automated deployment in [deploy.yml](file:///home/leonardo/Repositorios/molic_hri_ide/.github/workflows/deploy.yml).

## Repository Structure

```text
├── src/
│   ├── molic/
│   │   ├── types.ts, db.ts, parser.ts, renderer.ts, styles.ts   # MoLIC-HRI diagram
│   │   ├── care/
│   │   │   └── types.ts, db.ts, parser.ts, renderer.ts, styles.ts, index.ts   # CARE diagram
│   │   └── index.ts      # Exports molicDiagram, careDiagram & molicHriDiagrams
│   ├── examples.ts       # Built-in MoLIC + CARE reference examples
│   ├── main.ts           # Tabbed Web IDE, drag-and-drop & SVG/PNG export
│   └── style.css         # IDE styling
├── tests/
│   ├── molic.test.ts     # MoLIC-HRI unit tests
│   └── care.test.ts      # CARE unit tests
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

### MoLIC Validation Rules

- **Always blocking (with line number)**: Missing `molic` header, syntax errors, duplicate node IDs, or undeclared node IDs.
- **Semantic rules** (warnings by default; blocking errors when **Strict Mode** is enabled):
  - Direct `scene` → `scene` transitions require an utterance (`u:`, `d:`, `r:`, `es:`, or `u+d:`).
  - `fork` requires at least 1 incoming and 2 outgoing edges.
  - `-.S->` and `-.P->` must target a `scene` or `alert_scene`.
  - `opening` cannot have incoming edges; `closing` cannot have outgoing edges.
  - `process` / `feedback_process` cannot connect directly to another `process` / `feedback_process`.

## CARE Multimodal Sign DSL Reference

Every diagram starts with `care`. Multiple signs are arranged in an automatic grid (1 column for a single sign, 2 columns for 2+, overridable with `columns <N>`). Comments start with `%%`.

### Properties & Temporal Relations

- **Blocks**: `C` (`Complementarity`), `A` (`Assignment`), `R` (`Redundancy`), `E` (`Equivalence`), or generic `T`. Blocks can be **nested recursively** to arbitrary depth.
- **Options `[relation, window]`** (defaults to `[par, tw]` when omitted, matching the LaTeX `care-notation` package):
  - Relations are normalized to: `par` (`parallel`, `||`), `seq` (`sequential`, `;`, `->`), `1` (`choice`, `selection`), `TR` (`notation`), or `none`.
  - Key-value syntax is also accepted: `[relation=parallel, window=tw']`.
  - Pass `-`, `""`, or `none` as the window (e.g. `E [1, -]`) to hide the bottom-right temporal window label.
- **Modalities**: `<MOD> "<description>"` (or bare `<MOD>` without description).
- **Signs / Transitions**: `sign [Id] "<action>" [(from -> to)] { <root CARE block> }` (alias: `transition`). States default to `(s -> s')`. A bare root CARE block at top level omits the `s → s'` arrow.

### Example (Recursive Output & Input Signs)

```text
care
  columns 1

  sign NotificarErroGrave "notificar erro grave" {
    C [par, tw] {
      C [seq, tw'] {
        Mov "Parada brusca"
        AI "Som de erro grave"
      }
      LE "LEDs piscando em vermelho indicando erro"
    }
  }

  sign PassagemLiberada "passagem liberada" {
    E [1, -] {
      C [par, tw] {
        Cam "Pedestre não detectado"
        L "Nenhum obstáculo na região do activity space"
      }
      C [par, tw] {
        Cam "Pedestre detectado"
        Map "Local da detecção fora do activity space"
        L "Nenhum obstáculo na região do activity space"
      }
    }
  }
```

### CARE Validation Rules

- **Semantic rules** (warnings by default; blocking errors when **Strict Mode** is enabled):
  - Every CARE block must contain at least 1 modality or nested block.
  - `A` (*Assignment*) expects a single mandatory item (warns if `> 1`).
  - `C`, `R`, and `E` expect at least 2 items (warns if `=== 1`).

### Math Notation (`$$...$$`)

Both `molic` and `care` diagrams support inline **KaTeX / LaTeX math** wrapped in double dollar signs (`$$...$$`), matching [Mermaid's math syntax](https://mermaid.ai/open-source/config/math.html). Formulas are rendered as MathML inside `<foreignObject>` so they work seamlessly in the browser and in SVG exports without external font stylesheets.

```text
%% Inside MoLIC-HRI
scene Nav "Limit $$v_{max}$$" {
  r: speed $$v \le 0.4\text{ m/s}$$
}

%% Inside CARE
sign "reach $$\langle x_d, y_d \rangle$$" {
  C [par, $$t_w$$] {
    Map "Goal is $$\langle x_d, y_d \rangle$$"
    Loc "Distance $$\sqrt{(x - x_d)^2} < 0.05$$"
  }
}
```

### Manual Layout Comments

Dragging MoLIC nodes, MoLIC edge labels, or CARE sign blocks in the IDE automatically saves positions as comments:

```text
%% @pos Negotiate 240,180
%% @label edge_1 320,120
```

## Using as a Mermaid Plugin

```ts
import mermaid from 'mermaid';
import { molicHriDiagrams } from './src/molic';
// Or individually: import { molicDiagram, careDiagram } from './src/molic';

await mermaid.registerExternalDiagrams(molicHriDiagrams);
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
