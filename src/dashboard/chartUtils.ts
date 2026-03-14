/**
 * Lightweight SVG chart generation for the results dashboard.
 * No external dependencies — pure string-based SVG builders.
 */

export interface BarChartData {
  label: string;
  value: number;
  maxValue: number;
  color: string;
  isNegative?: boolean;
}

/**
 * Generate a horizontal bar chart as an SVG string.
 */
export function horizontalBarChart(
  data: BarChartData[],
  opts: {
    width?: number;
    barHeight?: number;
    labelWidth?: number;
    gap?: number;
    fontSize?: number;
    bgColor?: string;
    textColor?: string;
    mutedColor?: string;
  } = {}
): string {
  const {
    width = 600,
    barHeight = 22,
    labelWidth = 220,
    gap = 4,
    fontSize = 12,
    bgColor = 'transparent',
    textColor = 'var(--vscode-foreground)',
    mutedColor = 'var(--vscode-descriptionForeground)',
  } = opts;

  const chartWidth = width - labelWidth - 50; // Leave room for value text
  const totalHeight = data.length * (barHeight + gap) + 10;

  const bars = data.map((d, i) => {
    const y = i * (barHeight + gap) + 5;
    const barW = Math.max(0, (d.value / d.maxValue) * chartWidth);
    const suffix = d.isNegative ? ' (inv)' : '';

    return `
      <g>
        <text x="${labelWidth - 8}" y="${y + barHeight / 2 + 4}"
              text-anchor="end" fill="${textColor}" font-size="${fontSize}"
              font-family="var(--vscode-font-family)">${esc(d.label)}${suffix}</text>
        <rect x="${labelWidth}" y="${y}" width="${barW}" height="${barHeight}"
              rx="3" fill="${d.color}" opacity="0.85"/>
        <rect x="${labelWidth}" y="${y}" width="${chartWidth}" height="${barHeight}"
              rx="3" fill="${textColor}" opacity="0.06"/>
        <text x="${labelWidth + chartWidth + 6}" y="${y + barHeight / 2 + 4}"
              fill="${mutedColor}" font-size="${fontSize}"
              font-family="var(--vscode-font-family)">${d.value.toFixed(1)}</text>
      </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}"
              viewBox="0 0 ${width} ${totalHeight}" style="background:${bgColor}">
    ${bars}
  </svg>`;
}

/**
 * Generate a score gauge arc as an SVG string (0–100 scale).
 */
export function scoreGauge(
  score: number,
  opts: {
    size?: number;
    label?: string;
    ci?: { low: number; high: number };
    textColor?: string;
    trackColor?: string;
  } = {}
): string {
  const {
    size = 160,
    label = 'EQ-Bench Creative',
    ci,
    textColor = 'var(--vscode-foreground)',
    trackColor = 'var(--vscode-editorWidget-border)',
  } = opts;

  const cx = size / 2;
  const cy = size / 2 + 10;
  const r = size / 2 - 20;
  const startAngle = 135;
  const endAngle = 405;
  const totalArc = endAngle - startAngle;
  const scoreAngle = startAngle + (score / 100) * totalArc;

  const trackPath = describeArc(cx, cy, r, startAngle, endAngle);
  const scorePath = describeArc(cx, cy, r, startAngle, Math.min(scoreAngle, endAngle));

  const scoreColor = score >= 70 ? '#4ec9b0' : score >= 40 ? '#cca700' : '#f44747';

  let ciText = '';
  if (ci) {
    ciText = `<text x="${cx}" y="${cy + 28}" text-anchor="middle"
                    fill="var(--vscode-descriptionForeground)" font-size="11"
                    font-family="var(--vscode-font-family)">CI: ${ci.low.toFixed(1)}–${ci.high.toFixed(1)}</text>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size + 20}"
              viewBox="0 0 ${size} ${size + 20}">
    <path d="${trackPath}" stroke="${trackColor}" stroke-width="10"
          fill="none" stroke-linecap="round"/>
    <path d="${scorePath}" stroke="${scoreColor}" stroke-width="10"
          fill="none" stroke-linecap="round"/>
    <text x="${cx}" y="${cy}" text-anchor="middle" fill="${textColor}"
          font-size="28" font-weight="bold"
          font-family="var(--vscode-font-family)">${score.toFixed(1)}</text>
    <text x="${cx}" y="${cy + 16}" text-anchor="middle"
          fill="var(--vscode-descriptionForeground)" font-size="11"
          font-family="var(--vscode-font-family)">${esc(label)}</text>
    ${ciText}
  </svg>`;
}

/**
 * Generate a radar/spider chart for multi-criteria comparison.
 */
export function radarChart(
  data: { label: string; value: number; maxValue: number }[],
  opts: {
    size?: number;
    fillColor?: string;
    strokeColor?: string;
    textColor?: string;
  } = {}
): string {
  const {
    size = 300,
    fillColor = 'rgba(78, 201, 176, 0.2)',
    strokeColor = '#4ec9b0',
    textColor = 'var(--vscode-descriptionForeground)',
  } = opts;

  const cx = size / 2;
  const cy = size / 2;
  const maxR = size / 2 - 40;
  const n = data.length;

  // Background grid (3 concentric rings)
  const grid = [0.33, 0.66, 1.0].map(frac => {
    const pts = data.map((_, i) => {
      const angle = (2 * Math.PI * i) / n - Math.PI / 2;
      return `${cx + Math.cos(angle) * maxR * frac},${cy + Math.sin(angle) * maxR * frac}`;
    });
    return `<polygon points="${pts.join(' ')}" fill="none"
              stroke="var(--vscode-editorWidget-border)" stroke-width="0.5"/>`;
  }).join('\n');

  // Data polygon
  const dataPoints = data.map((d, i) => {
    const frac = d.value / d.maxValue;
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    return `${cx + Math.cos(angle) * maxR * frac},${cy + Math.sin(angle) * maxR * frac}`;
  });

  // Labels
  const labels = data.map((d, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    const lx = cx + Math.cos(angle) * (maxR + 18);
    const ly = cy + Math.sin(angle) * (maxR + 18);
    const anchor = lx < cx - 5 ? 'end' : lx > cx + 5 ? 'start' : 'middle';
    // Truncate long labels
    const shortLabel = d.label.length > 18 ? d.label.slice(0, 16) + '…' : d.label;
    return `<text x="${lx}" y="${ly + 4}" text-anchor="${anchor}" fill="${textColor}"
                  font-size="9" font-family="var(--vscode-font-family)">${esc(shortLabel)}</text>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"
              viewBox="0 0 ${size} ${size}">
    ${grid}
    <polygon points="${dataPoints.join(' ')}" fill="${fillColor}"
             stroke="${strokeColor}" stroke-width="2"/>
    ${labels}
  </svg>`;
}

// ── Helpers ──────────────────────────────────────────

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
