export const careStyles = (): string => `
  .care-diagram {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    color: #111827;
  }

  .care-prop-box {
    fill: #ffffff;
    stroke: #000000;
    stroke-width: 1.25px;
  }

  .care-prop-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 12px;
    font-weight: 700;
    fill: #000000;
  }

  .care-bracket {
    fill: none;
    stroke: #000000;
    stroke-width: 1.2px;
    stroke-linecap: butt;
    stroke-linejoin: miter;
  }

  .care-modality-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 12px;
    fill: #111827;
  }

  .care-modality-name {
    font-weight: 700;
  }

  .care-modality-desc {
    font-weight: 400;
  }

  .care-relation-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 11.5px;
    font-weight: 400;
    fill: #111827;
  }

  .care-relation-tr {
    font-weight: 700;
  }

  .care-window-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 10px;
    font-weight: 400;
    fill: #111827;
  }

  .care-state-circle {
    fill: #ffffff;
    stroke: #000000;
    stroke-width: 1.25px;
  }

  .care-state-text {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 12px;
    fill: #111827;
  }

  .care-transition-line {
    fill: none;
    stroke: #000000;
    stroke-width: 1.2px;
  }

  .care-action-label {
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    font-size: 12px;
    fill: #111827;
  }

  .care-sign-node {
    cursor: grab;
  }

  .care-sign-node:hover {
    filter: drop-shadow(0 2px 5px rgba(37, 99, 235, 0.25));
  }

  .molic-math-fo,
  .care-math-fo {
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

