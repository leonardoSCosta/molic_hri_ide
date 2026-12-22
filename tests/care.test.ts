// @vitest-environment jsdom
import type { Diagram } from 'mermaid/dist/Diagram.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import {
  careDb,
  careParser,
  careRenderer,
  MolicValidationError,
  preserveLayoutComments,
} from '../src/molic';

function parseCare(source: string, strict = false) {
  careDb.setStrictMode(strict);
  careDb.clear();
  careParser.yy = careDb;
  careParser.parse(source);
}

describe('CARE Parser & Validator', () => {
  beforeEach(() => {
    careDb.setStrictMode(false);
    careDb.clear();
  });

  it('parses recursive CARE blocks (Figura 32 & Figura 33) and modalities with/without description', () => {
    const dsl = `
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

  sign ModalidadeSimples "aviso" {
    A [none] {
      LED
    }
  }
`;
    parseCare(dsl, true);
    const items = careDb.getItems();
    expect(items).toHaveLength(3);
    expect(careDb.getColumns()).toBe(1);

    const fig32 = items[0];
    expect(fig32.id).toBe('NotificarErroGrave');
    expect(fig32.fromState).toBe('s');
    expect(fig32.toState).toBe("s'");
    expect(fig32.block.property).toBe('C');
    expect(fig32.block.relation).toBe('par');
    expect(fig32.block.window).toBe('tw');
    expect(fig32.block.children[0].kind).toBe('block');

    const fig33 = items[1];
    expect(fig33.block.property).toBe('E');
    expect(fig33.block.relation).toBe('1');
    expect(fig33.block.window).toBe('');

    const simple = items[2];
    expect(simple.block.property).toBe('A');
    expect(simple.block.relation).toBe('none');
    expect(simple.block.children[0]).toMatchObject({
      kind: 'modality',
      modality: 'LED',
    });
    expect(careDb.getDiagnostics()).toHaveLength(0);
  });

  it('normalizes temporal relation aliases and applies default [par, tw]', () => {
    const dsl = `
care
  sign "defaults" {
    C {
      Mov "A"
      AI "B"
    }
  }

  sign "aliases" {
    Complementarity [parallel, tw] {
      Redundancy [||, tw1] {
        F "a"
        D "b"
      }
      Equivalence [choice, window=""] {
        G "c"
        T "d"
      }
      C [;] {
        Mov "e"
        LE "f"
      }
      C [notation] {
        Audio "g"
        Light "h"
      }
      Assignment [none] {
        Btn "i"
      }
    }
  }
`;
    parseCare(dsl, true);
    const items = careDb.getItems();
    expect(items[0].block.relation).toBe('par');
    expect(items[0].block.window).toBe('tw');

    const children = items[1].block.children;
    expect(children[0]).toMatchObject({ kind: 'block', property: 'R', relation: 'par', window: 'tw1' });
    expect(children[1]).toMatchObject({ kind: 'block', property: 'E', relation: '1', window: '' });
    expect(children[2]).toMatchObject({ kind: 'block', property: 'C', relation: 'seq', window: 'tw' });
    expect(children[3]).toMatchObject({ kind: 'block', property: 'C', relation: 'TR', window: 'TW' });
    expect(children[4]).toMatchObject({ kind: 'block', property: 'A', relation: 'none', window: '' });
  });

  it('supports custom transition states and bare top-level CARE blocks', () => {
    const dsl = `
care
  transition "pedir passagem" (s0 -> s1) {
    R [par, tw] {
      F "Com licença"
      LE "Amarelo"
    }
  }

  C [seq, tw'] {
    Mov "Parar"
    AI "Alerta"
  }
`;
    parseCare(dsl, true);
    const items = careDb.getItems();
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      kind: 'sign',
      fromState: 's0',
      toState: 's1',
      actionLabel: 'pedir passagem',
    });
    expect(items[1]).toMatchObject({
      kind: 'block',
      id: 'care_1',
    });
  });

  it('reports semantic warnings in default mode and throws in strict mode', () => {
    const dsl = `
care
  sign "bad_assignment" {
    A [none] {
      F "One"
      D "Two"
    }
  }

  sign "single_c" {
    C [par, tw] {
      LE "Only one"
    }
  }

  sign "empty_r" {
    R [par, tw] {
    }
  }
`;
    parseCare(dsl, false);
    const codes = careDb.getDiagnostics().map((d) => d.code);
    expect(codes).toContain('CARE_ASSIGNMENT_MULTIPLE');
    expect(codes).toContain('CARE_MULTI_SINGLE');
    expect(codes).toContain('CARE_EMPTY_BLOCK');

    expect(() => parseCare(dsl, true)).toThrowError(MolicValidationError);
  });

  it.each(EXAMPLES)('parses and validates CARE example "$id" with 0 diagnostics', (ex) => {
    parseCare(ex.careCode, true);
    expect(careDb.getDiagnostics()).toHaveLength(0);
    expect(careDb.getItems().length).toBeGreaterThanOrEqual(2);
  });
});

describe('CARE SVG Renderer', () => {
  it('renders nested CARE blocks, transitions, relations, and respects %% @pos overrides', () => {
    const ref = EXAMPLES.find((e) => e.id === 'referencia')!;
    const withPos = `${ref.careCode}\n\n%% @pos NotificarErroGrave 410,220\n%% @pos StaleSign 999,999\n`;
    parseCare(withPos, true);

    document.body.innerHTML = '<svg id="test-care-svg"></svg>';
    careRenderer.draw(withPos, 'test-care-svg', '11.4.0', {
      db: careDb,
    } as unknown as Diagram);

    const svg = document.getElementById('test-care-svg')!;
    const signNodes = svg.querySelectorAll('.care-sign-node');
    expect(signNodes.length).toBe(2);

    // Nested blocks inside Figura 32 (outer C + inner C) and Figura 33 (outer E + 2 inner C)
    expect(svg.querySelectorAll('.care-block').length).toBe(5);
    expect(svg.querySelectorAll('.care-state-circle').length).toBe(4);
    expect(svg.querySelectorAll('.care-transition-line').length).toBe(2);

    const fig32Node = svg.querySelector('[data-node-id="NotificarErroGrave"]')!;
    expect(fig32Node.getAttribute('data-x')).toBe('410.0');
    expect(fig32Node.getAttribute('data-y')).toBe('220.0');

    const relationTexts = Array.from(
      svg.querySelectorAll('.care-relation-text')
    ).map((el) => el.textContent);
    expect(relationTexts).toContain('par');
    expect(relationTexts).toContain('seq');
    expect(relationTexts).toContain('1');

    const viewBox = svg.getAttribute('viewBox')!.split(' ').map(Number);
    expect(viewBox[0]).toBe(0);
    expect(viewBox[1]).toBe(0);
    expect(viewBox[2]).toBeGreaterThan(410);
    expect(viewBox[3]).toBeGreaterThan(220);
  });

  it('renders KaTeX math expressions ($$...$$) inside CARE modalities, states, window, and action label', () => {
    const dsl = `
care
  sign GoalSign "atingir $$\\langle x_d, y_d \\rangle$$" ($$s_0$$ -> $$s_1$$) {
    C [par, $$t_w$$] {
      Map "Destino é $$\\langle x_d, y_d \\rangle$$"
      Loc "Distância $$\\sqrt{(x - x_d)^2} < 0.05$$"
    }
  }
`;
    parseCare(dsl, true);
    document.body.innerHTML = '<svg id="test-care-math"></svg>';
    careRenderer.draw(dsl, 'test-care-math', '11.4.0', {
      db: careDb,
    } as unknown as Diagram);

    const svg = document.getElementById('test-care-math')!;
    // 2 modalities + 1 window + 2 states + 1 action label
    expect(svg.querySelectorAll('foreignObject.molic-math-container').length).toBe(6);
    expect(svg.querySelectorAll('math').length).toBe(6);
  });

  it('preserves %% @pos comments through Mermaid comment stripping for CARE diagrams', () => {
    const ref = EXAMPLES.find((e) => e.id === 'referencia')!;
    const source = `${ref.careCode}\n\n  %% @pos NotificarErroGrave 333,190`;
    const preprocessed = preserveLayoutComments(source);
    const afterCleanup = preprocessed
      .replace(/^\s*%%(?!{)[^\n]+\n?/gm, '')
      .trimStart();

    parseCare(afterCleanup, true);
    expect(careDb.getNodePosition('NotificarErroGrave')).toEqual({
      x: 333,
      y: 190,
    });
  });
});

