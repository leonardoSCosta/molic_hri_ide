import {
  MolicDiagnostic,
  MolicEdge,
  MolicNode,
  MolicNodeType,
  MolicPosition,
  MolicValidationError,
} from './types';

function isSceneType(type: MolicNodeType): boolean {
  return type === 'scene' || type === 'alert_scene';
}

function isProcessType(type: MolicNodeType): boolean {
  return type === 'process' || type === 'feedback_process';
}

export class MolicDB {
  private nodes = new Map<string, MolicNode>();
  private edges: MolicEdge[] = [];
  private nodePositions = new Map<string, MolicPosition>();
  private edgeLabelPositions = new Map<string, MolicPosition>();
  private diagnostics: MolicDiagnostic[] = [];
  private diagramTitle = '';
  private strictMode = false;
  private edgeSeq = 0;

  clear(): void {
    this.nodes.clear();
    this.edges = [];
    this.nodePositions.clear();
    this.edgeLabelPositions.clear();
    this.diagnostics = [];
    this.diagramTitle = '';
    this.edgeSeq = 0;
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

  setEdgeLabelPosition(edgeId: string, x: number, y: number): void {
    this.edgeLabelPositions.set(edgeId, { x, y });
  }

  getEdgeLabelPosition(edgeId: string): MolicPosition | undefined {
    return this.edgeLabelPositions.get(edgeId);
  }

  getEdgeLabelPositions(): Map<string, MolicPosition> {
    return new Map(this.edgeLabelPositions);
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

  addNode(node: MolicNode): void {
    if (this.nodes.has(node.id)) {
      const prev = this.nodes.get(node.id)!;
      throw new MolicValidationError(
        `Duplicate node id "${node.id}" (previously declared on line ${prev.line}).`,
        node.line,
        'DUPLICATE_NODE'
      );
    }
    this.nodes.set(node.id, node);
  }

  addEdge(edgeInput: Omit<MolicEdge, 'id'>): MolicEdge {
    if (!this.nodes.has(edgeInput.source)) {
      throw new MolicValidationError(
        `Undeclared source node "${edgeInput.source}".`,
        edgeInput.line,
        'UNDECLARED_NODE'
      );
    }
    if (!this.nodes.has(edgeInput.target)) {
      throw new MolicValidationError(
        `Undeclared target node "${edgeInput.target}".`,
        edgeInput.line,
        'UNDECLARED_NODE'
      );
    }

    const edge: MolicEdge = {
      ...edgeInput,
      id: `edge_${++this.edgeSeq}`,
    };
    this.edges.push(edge);
    return edge;
  }

  getNodes(): MolicNode[] {
    return Array.from(this.nodes.values());
  }

  getNode(id: string): MolicNode | undefined {
    return this.nodes.get(id);
  }

  getEdges(): MolicEdge[] {
    return [...this.edges];
  }

  getDiagnostics(): MolicDiagnostic[] {
    return [...this.diagnostics];
  }

  addDiagnostic(diag: MolicDiagnostic): void {
    this.diagnostics.push(diag);
  }

  validate(): MolicDiagnostic[] {
    this.diagnostics = [];
    const incomingCount = new Map<string, number>();
    const outgoingCount = new Map<string, number>();

    for (const node of this.nodes.values()) {
      incomingCount.set(node.id, 0);
      outgoingCount.set(node.id, 0);
    }

    const reportSemantic = (
      code: string,
      message: string,
      line: number
    ): void => {
      this.diagnostics.push({
        severity: this.strictMode ? 'error' : 'warning',
        code,
        message,
        line,
      });
    };

    for (const edge of this.edges) {
      const sourceNode = this.nodes.get(edge.source);
      const targetNode = this.nodes.get(edge.target);

      if (!sourceNode) {
        throw new MolicValidationError(
          `Undeclared source node "${edge.source}".`,
          edge.line,
          'UNDECLARED_NODE'
        );
      }
      if (!targetNode) {
        throw new MolicValidationError(
          `Undeclared target node "${edge.target}".`,
          edge.line,
          'UNDECLARED_NODE'
        );
      }

      outgoingCount.set(
        sourceNode.id,
        (outgoingCount.get(sourceNode.id) ?? 0) + 1
      );
      incomingCount.set(
        targetNode.id,
        (incomingCount.get(targetNode.id) ?? 0) + 1
      );

      // Rule 1: Opening cannot have incoming edges; Closing cannot have outgoing edges
      if (targetNode.type === 'opening') {
        reportSemantic(
          'OPENING_INCOMING',
          `Opening point "${targetNode.id}" cannot have incoming edges.`,
          edge.line
        );
      }
      if (sourceNode.type === 'closing') {
        reportSemantic(
          'CLOSING_OUTGOING',
          `Closing point "${sourceNode.id}" cannot have outgoing edges.`,
          edge.line
        );
      }

      // Rule 2: Scene -> Scene requires an utterance (u:, d:, r:, es:, or u+d:)
      if (isSceneType(sourceNode.type) && isSceneType(targetNode.type)) {
        if (!edge.utterance) {
          reportSemantic(
            'SCENE_TO_SCENE_NO_UTTERANCE',
            `Direct transition from scene "${sourceNode.id}" to scene "${targetNode.id}" requires an utterance (u:, d:, r:, es:, or u+d:), or must route through a process, fork, or closing node.`,
            edge.line
          );
        }
      }

      // Rule 3: Process chaining (process/feedback_process cannot connect directly to another process/feedback_process)
      if (isProcessType(sourceNode.type) && isProcessType(targetNode.type)) {
        reportSemantic(
          'PROCESS_CHAINING',
          `Process "${sourceNode.id}" cannot connect directly to process "${targetNode.id}". Route through a fork or scene.`,
          edge.line
        );
      }

      // Rule 4: Social (-.S->) and Perception (-.P->) breakdowns must target a scene or alert_scene
      if (
        (edge.arrowType === 'social_breakdown' ||
          edge.arrowType === 'perception_breakdown') &&
        !isSceneType(targetNode.type)
      ) {
        const label =
          edge.arrowType === 'social_breakdown' ? '-.S->' : '-.P->';
        reportSemantic(
          'BREAKDOWN_NON_SCENE_TARGET',
          `Breakdown transition (${label}) from "${sourceNode.id}" must target a scene or alert_scene, but "${targetNode.id}" is "${targetNode.type}".`,
          edge.line
        );
      }
    }

    // Rule 5: Fork must have >= 1 incoming edge and >= 2 outgoing edges
    for (const node of this.nodes.values()) {
      if (node.type === 'fork') {
        const inc = incomingCount.get(node.id) ?? 0;
        const out = outgoingCount.get(node.id) ?? 0;
        if (inc < 1) {
          reportSemantic(
            'FORK_NO_INCOMING',
            `Fork "${node.id}" must have at least 1 incoming edge (currently ${inc}).`,
            node.line
          );
        }
        if (out < 2) {
          reportSemantic(
            'FORK_INSUFFICIENT_OUTGOING',
            `Fork "${node.id}" must have at least 2 outgoing edges (currently ${out}).`,
            node.line
          );
        }
      }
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

export const db = new MolicDB();

