export const styles = (): string => `
  .molic-diagram {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    color: #111827;
  }

  .molic-node-title,
  .molic-scene-title {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 12px;
    font-weight: 700;
    fill: #111827;
  }

  .molic-scene-dialog,
  .molic-feedback-label,
  .molic-ubiquitous-label {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 11.5px;
    font-weight: 400;
    fill: #111827;
  }

  .molic-scene-subdialog-title {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 11.5px;
    font-weight: 500;
    fill: #111827;
  }

  .molic-scene-outer {
    fill: #ffffff00;
    stroke: #000000;
    stroke-width: 1.5px;
  }

  .molic-alert-scene-outer {
    fill: #ffffff00;
    stroke: #000000;
    stroke-width: 1.5px;
    stroke-dasharray: 5, 4;
  }

  .molic-scene-header {
    fill: #d1d5db;
  }

  .molic-scene-divider {
    stroke: #000000;
    stroke-width: 1.25px;
  }

  .molic-alert-scene-divider {
    stroke: #000000;
    stroke-width: 1.25px;
    stroke-dasharray: 5, 4;
  }

  .molic-struct-badge-rect {
    fill: #f3f4f6;
    stroke: #374151;
    stroke-width: 1px;
  }

  .molic-struct-badge-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 9.5px;
    font-weight: 700;
    fill: #1f2937;
  }

  .molic-priority-badge-rect {
    fill: #e5e7eb;
    stroke: #4b5563;
    stroke-width: 0.9px;
  }

  .molic-priority-badge-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 9px;
    font-weight: 700;
    fill: #111827;
  }

  .molic-ubiquitous-rect {
    fill: #c4c8ce;
    stroke: #374151;
    stroke-width: 1.4px;
  }

  .molic-feedback-box {
    fill: #ffffff;
    stroke: #000000;
    stroke-width: 1.5px;
  }

  .molic-edge-path {
    fill: none;
    stroke: #000000;
    stroke-width: 1.35px;
    stroke-linejoin: round;
  }

  .molic-edge-dashed {
    fill: none;
    stroke: #000000;
    stroke-width: 1.35px;
    stroke-dasharray: 5, 5;
    stroke-linejoin: round;
  }

  .molic-edge-label-bg {
    fill: #ffffff;
    fill-opacity: 0.95;
  }

  .molic-edge-label-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 11px;
    fill: #111827;
  }

  .molic-breakdown-badge {
    fill: #ffffff;
    stroke: #000000;
    stroke-width: 1.5px;
  }

  .molic-breakdown-badge-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 10.5px;
    font-weight: 700;
    fill: #000000;
  }

  .molic-node,
  .molic-edge-label-group {
    cursor: grab;
  }

  .molic-node:hover {
    filter: drop-shadow(0 2px 5px rgba(37, 99, 235, 0.28));
  }

  .molic-edge-label-group:hover .molic-edge-label-bg {
    stroke: #93c5fd;
    stroke-width: 1px;
  }

  .molic-math-fo {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    color: #111827;
    pointer-events: none;
    overflow: visible;
  }

  .molic-math math {
    font-size: 1em;
    font-family: "STIX Two Math", "Cambria Math", "Latin Modern Math", math, serif;
  }
`;

