// @vitest-environment jsdom
import type { Diagram } from 'mermaid/dist/Diagram.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import {
  db,
  MolicValidationError,
  parser,
  preserveLayoutComments,
  renderer,
} from '../src/molic';

function parseWithFreshDb(source: string, strict = false) {
  db.setStrictMode(strict);
  db.clear();
  parser.yy = db;
  parser.parse(source);
}

describe('MoLIC-HRI Parser & Validator', () => {
  beforeEach(() => {
    db.setStrictMode(false);
    db.clear();
  });

  it('parses all 8 node types and scene internals', () => {
    const dsl = `
molic
  opening Start
  scene S1 "Cena Principal" {
    struct: XOR
    u: selecionar opção
    d: confirmar escolha
    r: {acender LEDs | P1}
    es: sinal recebido
    u+d: acordo mútuo
    ajuste { r: passagem normal }
  }
  alert_scene S2 "Cena de Alerta" {
    r: passagem forçada
  }
  process P1
  feedback_process FP1 "Processando ação"
  fork F1
  ubiquitous U1
  ubiquitous U2 "Acesso Global"
  closing End

  Start --> S1 : es: {início}
  S1 --> P1 : u: {avançar}
  P1 --> F1
  F1 --> FP1 : d: {ok}
  F1 -.S-> S2 : es: {violação}
  FP1 -.P-> S1 : es: {falha}
  S2 --> End : es: _
  U1 --> S1 : es: {evento}
  U2 --> S2 : es: {evento2}
`;
    parseWithFreshDb(dsl, true);

    const nodes = db.getNodes();
    expect(nodes.map((n) => n.type)).toEqual([
      'opening',
      'scene',
      'alert_scene',
      'process',
      'feedback_process',
      'fork',
      'ubiquitous',
      'ubiquitous',
      'closing',
    ]);

    const s1 = db.getNode('S1')!;
    expect(s1.struct).toBe('XOR');
    expect(s1.dialogs).toHaveLength(6);
    expect(s1.dialogs[2]).toMatchObject({
      kind: 'utterance',
      prefix: 'r',
      text: 'acender LEDs',
      priority: 'P1',
    });
    expect(s1.dialogs[5]).toMatchObject({
      kind: 'subdialog',
      title: 'ajuste',
      items: ['r: passagem normal'],
    });
    expect(db.getDiagnostics()).toHaveLength(0);
  });

  it('parses all 4 arrow types and stacked edge labels including presup', () => {
    const dsl = `
molic
  opening A
  scene B "Cena B"
  fork F
  scene C "Cena C"
  alert_scene D "Alerta D"
  closing E

  A --> B : es: {início}
  B --> F
  F -.-> C {
    precond: {x == 1}
    presup: {usuário atento}
    u+d: {negociar}
    perloc: {estado=ok}
  }
  F -.S-> D : es: {social}
  C -.P-> D : es: {sensor}
  D --> E : es: _
`;
    parseWithFreshDb(dsl, true);
    const edges = db.getEdges();
    expect(edges).toHaveLength(6);
    expect(edges[2]).toMatchObject({
      arrowType: 'breakdown',
      precond: 'x == 1',
      presup: 'usuário atento',
      perloc: 'estado=ok',
    });
    expect(edges[2].utterance).toMatchObject({
      prefix: 'u+d',
      text: 'negociar',
    });
    expect(edges[3].arrowType).toBe('social_breakdown');
    expect(edges[4].arrowType).toBe('perception_breakdown');
  });

  it('allows direct Scene -> Scene transitions with u:, d:, r:, es:, or u+d:', () => {
    const dsl = `
molic
  opening Start
  scene S1 "Cena 1"
  scene S2 "Cena 2"
  scene S3 "Cena 3"
  scene S4 "Cena 4"
  closing End

  Start --> S1 : es: {init}
  S1 --> S2 : u: {usuário pede}
  S2 --> S3 : d: {sistema responde}
  S3 --> S4 : r: {robô sinaliza}
  S4 --> End : es: _
`;
    parseWithFreshDb(dsl, true);
    expect(db.getDiagnostics()).toHaveLength(0);
  });

  it('warns in default mode and throws in strict mode on Scene -> Scene without utterance', () => {
    const dsl = `
molic
  scene S1 "Cena 1"
  scene S2 "Cena 2"
  S1 --> S2
`;
    parseWithFreshDb(dsl, false);
    const diags = db.getDiagnostics();
    expect(diags).toHaveLength(1);
    expect(diags[0].severity).toBe('warning');
    expect(diags[0].code).toBe('SCENE_TO_SCENE_NO_UTTERANCE');

    expect(() => parseWithFreshDb(dsl, true)).toThrowError(MolicValidationError);
  });

  it('always throws with line number for undeclared nodes or duplicate ids', () => {
    const undeclared = `
molic
  opening Start
  Start --> Missing : es: {go}
`;
    expect(() => parseWithFreshDb(undeclared, false)).toThrowError(/Line 4:/);

    const duplicate = `
molic
  opening Start
  scene Start "Oops"
`;
    expect(() => parseWithFreshDb(duplicate, false)).toThrowError(/Line 4:/);
  });

  it('detects semantic violations (opening incoming, closing outgoing, fork < 2 out, process chaining, breakdown target)', () => {
    const dsl = `
molic
  opening Start
  process P1
  process P2
  fork F1
  closing End

  P1 --> Start
  P1 --> P2
  P2 --> F1
  F1 -.S-> P2
  End --> P1
`;
    parseWithFreshDb(dsl, false);
    const codes = db.getDiagnostics().map((d) => d.code);
    expect(codes).toContain('OPENING_INCOMING');
    expect(codes).toContain('PROCESS_CHAINING');
    expect(codes).toContain('BREAKDOWN_NON_SCENE_TARGET');
    expect(codes).toContain('CLOSING_OUTGOING');
    expect(codes).toContain('FORK_INSUFFICIENT_OUTGOING');

    expect(() => parseWithFreshDb(dsl, true)).toThrowError(MolicValidationError);
  });

  it.each(EXAMPLES)('parses and validates example "$id" with 0 diagnostics', (ex) => {
    parseWithFreshDb(ex.code, true);
    expect(db.getDiagnostics()).toHaveLength(0);
    expect(db.getNodes().length).toBeGreaterThan(3);
  });
});

describe('MoLIC-HRI SVG Renderer', () => {
  it('renders scenes, alert_scene, feedback_process, breakdown badges, and stacked labels', () => {
    const recepcao = EXAMPLES.find((e) => e.id === 'recepcao')!;
    parseWithFreshDb(recepcao.code, true);

    document.body.innerHTML = '<svg id="test-svg-1"></svg>';
    renderer.draw(recepcao.code, 'test-svg-1', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svg = document.getElementById('test-svg-1')!;
    expect(svg.querySelectorAll('.molic-node-scene').length).toBe(4);
    expect(svg.querySelectorAll('.molic-node-alert_scene').length).toBe(1);
    expect(svg.querySelectorAll('.molic-node-feedback_process').length).toBe(1);
    expect(svg.querySelector('.molic-alert-scene-outer')).not.toBeNull();
    expect(svg.querySelector('.molic-feedback-square')).not.toBeNull();
    expect(svg.getAttribute('viewBox')).toBeTruthy();

    // Also render reference example to verify [S] and [P] breakdown badges + stacked edge labels
    const ref = EXAMPLES.find((e) => e.id === 'referencia')!;
    parseWithFreshDb(ref.code, true);
    document.body.innerHTML = '<svg id="test-svg-2"></svg>';
    renderer.draw(ref.code, 'test-svg-2', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svg2 = document.getElementById('test-svg-2')!;
    const badges = Array.from(
      svg2.querySelectorAll('.molic-breakdown-badge-group')
    ).map((el) => el.getAttribute('data-badge'));
    expect(badges).toContain('S');
    expect(badges).toContain('P');
    expect(svg2.querySelectorAll('.molic-edge-label-bg').length).toBeGreaterThan(
      0
    );
  });

  it('parses %% @pos and %% @label comments, ignores stale ids, and renders at custom coordinates', () => {
    const dsl = `
molic
  opening Start
  scene Main "Cena Principal" {
    r: saudar
  }
  closing End

  Start --> Main : es: {início}
  Main --> End : es: _

  %% @pos Main 520,310
  %% @pos StaleNode 999,999
  %% @label edge_1 640,215
`;
    parseWithFreshDb(dsl, true);
    expect(db.getNodePosition('Main')).toEqual({ x: 520, y: 310 });
    expect(db.getEdgeLabelPosition('edge_1')).toEqual({ x: 640, y: 215 });

    document.body.innerHTML = '<svg id="test-svg-custom"></svg>';
    renderer.draw(dsl, 'test-svg-custom', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svg = document.getElementById('test-svg-custom')!;
    const mainNode = svg.querySelector('[data-node-id="Main"]')!;
    expect(mainNode.getAttribute('data-x')).toBe('520.0');
    expect(mainNode.getAttribute('data-y')).toBe('310.0');

    const labelGroup = svg.querySelector('[data-edge-id="edge_1"].molic-edge-label-group')!;
    expect(labelGroup.getAttribute('data-x')).toBe('640.0');
    expect(labelGroup.getAttribute('data-y')).toBe('215.0');

    const viewBox = svg.getAttribute('viewBox')!.split(' ').map(Number);
    expect(viewBox[0]).toBe(0);
    expect(viewBox[1]).toBe(0);
    expect(viewBox[2]).toBeGreaterThan(640);
    expect(viewBox[3]).toBeGreaterThan(310);
  });

  it('renders feedback_process as a true square without box overlap and routes back-edges bottom-to-top', () => {
    const ref = EXAMPLES.find((e) => e.id === 'referencia')!;
    parseWithFreshDb(ref.code, true);

    document.body.innerHTML = '<svg id="test-svg-ports"></svg>';
    renderer.draw(ref.code, 'test-svg-ports', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svg = document.getElementById('test-svg-ports')!;
    const fpNode = svg.querySelector('[data-node-id="AguardandoLiberacao"]')!;
    const boxRect = fpNode.querySelector('.molic-feedback-box')!;
    const sqRect = fpNode.querySelector('.molic-feedback-square')!;

    const sqX = Number(sqRect.getAttribute('x'));
    const sqW = Number(sqRect.getAttribute('width'));
    const sqH = Number(sqRect.getAttribute('height'));
    const boxX = Number(boxRect.getAttribute('x'));

    expect(sqW).toBe(sqH);
    expect(boxX).toBe(sqX + sqW);

    // Ensure black square is appended after white box so border stroke never overlaps it
    const rects = Array.from(fpNode.querySelectorAll('rect'));
    expect(rects.indexOf(sqRect as SVGRectElement)).toBeGreaterThan(
      rects.indexOf(boxRect as SVGRectElement)
    );

    // Verify back-edge SolicitarPassagem -> AguardandoLiberacao exits bottom and enters top
    const backEdge = db
      .getEdges()
      .find(
        (e) =>
          e.source === 'SolicitarPassagem' &&
          e.target === 'AguardandoLiberacao'
      )!;
    const edgePath = svg.querySelector(
      `path[data-edge-id="${backEdge.id}"]`
    )!;
    const dAttr = edgePath.getAttribute('d')!;
    const coords = Array.from(
      dAttr.matchAll(/[ML]\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)
    ).map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));

    const sourceNode = svg.querySelector('[data-node-id="SolicitarPassagem"]')!;
    const sourceCenterY = Number(sourceNode.getAttribute('data-y'));
    const targetCenterY = Number(fpNode.getAttribute('data-y'));

    expect(coords[0].y).toBeGreaterThan(sourceCenterY);
    expect(coords[coords.length - 1].y).toBeLessThan(targetCenterY);
  });

  it('orders fork outgoing ports by effective route side so back-edges and forward edges do not cross', () => {
    const recepcao = EXAMPLES.find((e) => e.id === 'recepcao')!;
    parseWithFreshDb(recepcao.code, true);

    document.body.innerHTML = '<svg id="test-svg-fork-order"></svg>';
    renderer.draw(recepcao.code, 'test-svg-fork-order', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svg = document.getElementById('test-svg-fork-order')!;
    const forwardEdge = db
      .getEdges()
      .find(
        (e) =>
          e.source === 'ForkRecalculo' &&
          e.target === 'AproximarActivitySpace'
      )!;
    const backEdge = db
      .getEdges()
      .find(
        (e) =>
          e.source === 'ForkRecalculo' && e.target === 'UbiqActivitySpace'
      )!;

    const parsePathPoints = (edgeId: string) => {
      const d = svg
        .querySelector(`path[data-edge-id="${edgeId}"]`)!
        .getAttribute('d')!;
      return Array.from(
        d.matchAll(/[ML]\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)
      ).map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    };

    const fwdPts = parsePathPoints(forwardEdge.id);
    const backPts = parsePathPoints(backEdge.id);

    // Back-edge detours right, so it must exit from a larger X port than the forward edge
    expect(fwdPts[0].x).toBeLessThan(backPts[0].x);

    // Verify no orthogonal segment of fwdPts intersects any segment of backPts
    const toSegments = (pts: { x: number; y: number }[]) =>
      pts.slice(0, -1).map((a, idx) => ({ a, b: pts[idx + 1] }));
    const segmentsCross = (
      s1: { a: { x: number; y: number }; b: { x: number; y: number } },
      s2: { a: { x: number; y: number }; b: { x: number; y: number } }
    ) => {
      const s1Horiz = Math.abs(s1.a.y - s1.b.y) < 0.5;
      const s2Horiz = Math.abs(s2.a.y - s2.b.y) < 0.5;
      if (s1Horiz === s2Horiz) return false;
      const h = s1Horiz ? s1 : s2;
      const v = s1Horiz ? s2 : s1;
      const hMinX = Math.min(h.a.x, h.b.x);
      const hMaxX = Math.max(h.a.x, h.b.x);
      const vMinY = Math.min(v.a.y, v.b.y);
      const vMaxY = Math.max(v.a.y, v.b.y);
      return v.a.x >= hMinX && v.a.x <= hMaxX && h.a.y >= vMinY && h.a.y <= vMaxY;
    };

    for (const s1 of toSegments(fwdPts)) {
      for (const s2 of toSegments(backPts)) {
        expect(segmentsCross(s1, s2)).toBe(false);
      }
    }
  });

  it('renders KaTeX math expressions ($$...$$) via foreignObject MathML and escapes plain HTML chars', () => {
    const dsl = `
molic
  opening Start
  scene Vel "Limite $$v_{max}$$" {
    r: velocidade $$v \\le 0.4\\text{ m/s}$$
    d: modo normal
  }
  feedback_process Check "Distância $$\\sqrt{x^2 + y^2}$$"
  closing End

  Start --> Vel : es: {início}
  Vel --> Check {
    precond: {$$d < 1.0$$ e <timeout>}
    es: {aproximação}
  }
  Check --> End : es: _
`;
    parseWithFreshDb(dsl, true);
    document.body.innerHTML = '<svg id="test-svg-math"></svg>';
    renderer.draw(dsl, 'test-svg-math', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svg = document.getElementById('test-svg-math')!;
    const fos = svg.querySelectorAll('foreignObject.molic-math-container');
    // Scene title, scene dialog, feedback_process label, and edge precond
    expect(fos.length).toBe(4);
    expect(svg.querySelectorAll('math').length).toBe(4);

    // Plain dialog line without $$ remains standard SVG <text>
    const plainTexts = Array.from(svg.querySelectorAll('text.molic-scene-dialog')).map(
      (el) => el.textContent
    );
    expect(plainTexts).toContain('d: modo normal');

    // Placeholder <timeout> must be escaped safely inside foreignObject XHTML
    const serialized = svg.outerHTML;
    expect(serialized).toContain('&lt;timeout&gt;');
  });

  it('orders incoming edges to RetomarNavegacao so ForkCruzamento is leftmost without crossings', () => {
    const cruzamento = EXAMPLES.find((e) => e.id === 'cruzamento')!;

    const parsePathPoints = (svg: HTMLElement, edgeId: string) => {
      const d = svg
        .querySelector(`path[data-edge-id="${edgeId}"]`)!
        .getAttribute('d')!;
      return Array.from(
        d.matchAll(/[ML]\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)
      ).map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    };

    const assertNoCrossings = (svg: HTMLElement, edgeIds: string[]) => {
      const toSegments = (pts: { x: number; y: number }[]) =>
        pts.slice(0, -1).map((a, idx) => ({ a, b: pts[idx + 1] }));
      const segmentsCross = (
        s1: { a: { x: number; y: number }; b: { x: number; y: number } },
        s2: { a: { x: number; y: number }; b: { x: number; y: number } }
      ) => {
        const s1Horiz = Math.abs(s1.a.y - s1.b.y) < 0.5;
        const s2Horiz = Math.abs(s2.a.y - s2.b.y) < 0.5;
        if (s1Horiz === s2Horiz) return false;
        const h = s1Horiz ? s1 : s2;
        const v = s1Horiz ? s2 : s1;
        const hMinX = Math.min(h.a.x, h.b.x);
        const hMaxX = Math.max(h.a.x, h.b.x);
        const vMinY = Math.min(v.a.y, v.b.y);
        const vMaxY = Math.max(v.a.y, v.b.y);
        return v.a.x > hMinX && v.a.x < hMaxX && h.a.y > vMinY && h.a.y < vMaxY;
      };

      const paths = edgeIds.map((id) => parsePathPoints(svg, id));
      for (let i = 0; i < paths.length; i++) {
        for (let j = i + 1; j < paths.length; j++) {
          for (const s1 of toSegments(paths[i])) {
            for (const s2 of toSegments(paths[j])) {
              expect(segmentsCross(s1, s2)).toBe(false);
            }
          }
        }
      }
      return paths;
    };

    // 1. Default Dagre layout
    parseWithFreshDb(cruzamento.code, true);
    document.body.innerHTML = '<svg id="test-svg-cruz-default"></svg>';
    renderer.draw(cruzamento.code, 'test-svg-cruz-default', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svgDefault = document.getElementById('test-svg-cruz-default')!;
    const getEdgeId = (src: string, dst: string) =>
      db.getEdges().find((e) => e.source === src && e.target === dst)!.id;
    const eTop = getEdgeId('ForkCruzamento', 'RetomarNavegacao');
    const eMid = getEdgeId('ForkTrajeto', 'RetomarNavegacao');
    const eBot = getEdgeId('ForcarPassagem', 'RetomarNavegacao');

    const [pTop1, pMid1, pBot1] = assertNoCrossings(svgDefault, [
      eTop,
      eMid,
      eBot,
    ]);
    const endX = (pts: { x: number; y: number }[]) => pts[pts.length - 1].x;
    expect(endX(pTop1)).toBeLessThan(endX(pMid1));
    expect(endX(pMid1)).toBeLessThan(endX(pBot1));

    // 2. Manually repositioned layout (RetomarNavegacao shifted left, ForcarPassagem shifted right below ForkTrajeto)
    const getPos = (svg: HTMLElement, id: string) => {
      const el = svg.querySelector(`[data-node-id="${id}"]`)!;
      return {
        x: Number(el.getAttribute('data-x')),
        y: Number(el.getAttribute('data-y')),
      };
    };
    const retPos = getPos(svgDefault, 'RetomarNavegacao');
    const forcarPos = getPos(svgDefault, 'ForcarPassagem');
    const manualCode = `${cruzamento.code}\n\n  %% @pos RetomarNavegacao ${Math.max(90, Math.round(retPos.x - 90))},${Math.round(retPos.y)}\n  %% @pos ForcarPassagem ${Math.round(forcarPos.x + 80)},${Math.round(forcarPos.y)}\n`;
    parseWithFreshDb(manualCode, true);
    document.body.innerHTML = '<svg id="test-svg-cruz-manual"></svg>';
    renderer.draw(manualCode, 'test-svg-cruz-manual', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svgManual = document.getElementById('test-svg-cruz-manual')!;
    const eTop2 = getEdgeId('ForkCruzamento', 'RetomarNavegacao');
    const eMid2 = getEdgeId('ForkTrajeto', 'RetomarNavegacao');
    const eBot2 = getEdgeId('ForcarPassagem', 'RetomarNavegacao');

    const [pTop2, pMid2, pBot2] = assertNoCrossings(svgManual, [
      eTop2,
      eMid2,
      eBot2,
    ]);
    expect(endX(pTop2)).toBeLessThan(endX(pMid2));
    expect(endX(pMid2)).toBeLessThan(endX(pBot2));
  });

  it('preserves %% @pos and %% @label through Mermaid comment stripping', () => {
    const corredor = EXAMPLES.find((e) => e.id === 'corredor')!;
    const sourceWithLayout = `${corredor.code}

  %% Layout (posições manuais)
  %% @pos Start 589,61
  %% @pos IniciarCorredor 600,240
  %% @label edge_1 593,127
  %% @pos RetomarNavegacao 402,1196
  %% @pos End 402,1304`;

    const preprocessed = preserveLayoutComments(sourceWithLayout);
    // Line count must stay identical for accurate diagnostics
    expect(preprocessed.split('\n').length).toBe(
      sourceWithLayout.split('\n').length
    );

    // Simulate Mermaid's internal cleanupComments() regex
    const afterMermaidCleanup = preprocessed
      .replace(/^\s*%%(?!{)[^\n]+\n?/gm, '')
      .trimStart();

    parseWithFreshDb(afterMermaidCleanup, true);
    expect(db.getNodePosition('Start')).toEqual({ x: 589, y: 61 });
    expect(db.getNodePosition('IniciarCorredor')).toEqual({ x: 600, y: 240 });
    expect(db.getNodePosition('RetomarNavegacao')).toEqual({ x: 402, y: 1196 });
    expect(db.getNodePosition('End')).toEqual({ x: 402, y: 1304 });
    expect(db.getEdgeLabelPosition('edge_1')).toEqual({ x: 593, y: 127 });

    document.body.innerHTML = '<svg id="test-svg-corredor-pos"></svg>';
    renderer.draw(afterMermaidCleanup, 'test-svg-corredor-pos', '11.4.0', {
      db,
    } as unknown as Diagram);

    const svg = document.getElementById('test-svg-corredor-pos')!;
    const startNode = svg.querySelector('[data-node-id="Start"]')!;
    expect(startNode.getAttribute('data-x')).toBe('589.0');
    expect(startNode.getAttribute('data-y')).toBe('61.0');
    const lbl = svg.querySelector(
      '[data-edge-id="edge_1"].molic-edge-label-group'
    )!;
    expect(lbl.getAttribute('data-x')).toBe('593.0');
    expect(lbl.getAttribute('data-y')).toBe('127.0');
  });
});

