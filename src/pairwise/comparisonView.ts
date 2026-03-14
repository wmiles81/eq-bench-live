import * as vscode from 'vscode';
import { ComparisonResult } from './comparisonRunner';
import { PAIRWISE_CRITERIA } from '../data/judgingPrompts';

/**
 * Show a side-by-side comparison in a WebviewPanel.
 */
export function showComparisonView(result: ComparisonResult): void {
  const panel = vscode.window.createWebviewPanel(
    'eq-bench-live.comparison',
    `Compare: ${shortName(result.modelA)} vs ${shortName(result.modelB)}`,
    vscode.ViewColumn.One,
    { enableScripts: false }
  );

  panel.webview.html = buildComparisonHtml(result);
}

function buildComparisonHtml(r: ComparisonResult): string {
  const winnerLabel =
    r.overallWinner === 'A' ? shortName(r.modelA) :
    r.overallWinner === 'B' ? shortName(r.modelB) : 'Tie';

  const winnerColor =
    r.overallWinner === 'A' ? '#4ec9b0' :
    r.overallWinner === 'B' ? '#569cd6' : 'var(--vscode-foreground)';

  // Criteria comparison table
  const criteriaRows = r.criteria.map(c => {
    const label = c.criterion.replace(/_/g, ' ');
    const aWin = c.winner === 'A';
    const bars = '+'.repeat(c.disparity);
    return `<tr>
      <td class="crit-label">${esc(label)}</td>
      <td class="crit-a ${aWin ? 'winner' : ''}">${aWin ? bars : ''}</td>
      <td class="crit-b ${!aWin ? 'winner' : ''}">${!aWin ? bars : ''}</td>
    </tr>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
      padding: 20px 24px; line-height: 1.5;
    }
    h1 { font-size: 1.4em; margin-bottom: 4px; }
    h2 { font-size: 1.1em; margin: 18px 0 8px; }
    .verdict {
      font-size: 1.3em; font-weight: bold; margin: 8px 0 16px;
      color: ${winnerColor};
    }
    .score-line {
      color: var(--vscode-descriptionForeground); font-size: 0.9em; margin-bottom: 12px;
    }

    /* Criteria table */
    .criteria-table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    .criteria-table th, .criteria-table td {
      padding: 5px 10px; border-bottom: 1px solid var(--vscode-panel-border);
    }
    .criteria-table th { font-size: 0.85em; color: var(--vscode-descriptionForeground); }
    .crit-label { font-size: 0.9em; text-transform: capitalize; }
    .crit-a { text-align: right; color: #4ec9b0; font-weight: bold; font-family: monospace; }
    .crit-b { text-align: left; color: #569cd6; font-weight: bold; font-family: monospace; }
    .winner { font-size: 1.1em; }

    /* Side-by-side outputs */
    .outputs { display: flex; gap: 16px; flex-wrap: wrap; }
    .output-col { flex: 1; min-width: 300px; }
    .output-col h3 {
      font-size: 0.95em; margin-bottom: 6px;
      padding: 4px 8px; border-radius: 3px;
    }
    .output-col.a h3 { background: rgba(78, 201, 176, 0.15); color: #4ec9b0; }
    .output-col.b h3 { background: rgba(86, 156, 214, 0.15); color: #569cd6; }
    .output-text {
      background: var(--vscode-textBlockQuote-background);
      border-left: 3px solid var(--vscode-textBlockQuote-border);
      padding: 10px 14px; white-space: pre-wrap; font-size: 0.85em;
      max-height: 500px; overflow-y: auto;
    }

    .reasoning {
      background: var(--vscode-textBlockQuote-background);
      padding: 10px 14px; font-size: 0.85em;
      border-left: 3px solid var(--vscode-textBlockQuote-border);
      white-space: pre-wrap; max-height: 300px; overflow-y: auto;
    }
  </style>
</head>
<body>
  <h1>Pairwise Comparison</h1>
  <div class="verdict">Winner: ${esc(winnerLabel)} (${r.winsA}–${r.winsB})</div>
  <div class="score-line">
    <span style="color:#4ec9b0">■</span> ${esc(shortName(r.modelA))} &nbsp;vs&nbsp;
    <span style="color:#569cd6">■</span> ${esc(shortName(r.modelB))}
  </div>

  <table class="criteria-table">
    <thead>
      <tr>
        <th>Criterion</th>
        <th style="text-align:right">${esc(shortName(r.modelA))}</th>
        <th style="text-align:left">${esc(shortName(r.modelB))}</th>
      </tr>
    </thead>
    <tbody>${criteriaRows}</tbody>
  </table>

  ${r.reasoning ? `<h2>Judge Reasoning</h2><div class="reasoning">${esc(r.reasoning)}</div>` : ''}

  <h2>Model Outputs</h2>
  <div class="outputs">
    <div class="output-col a">
      <h3>${esc(shortName(r.modelA))}</h3>
      <div class="output-text">${esc(r.outputA)}</div>
    </div>
    <div class="output-col b">
      <h3>${esc(shortName(r.modelB))}</h3>
      <div class="output-text">${esc(r.outputB)}</div>
    </div>
  </div>
</body>
</html>`;
}

function shortName(modelId: string): string {
  const parts = modelId.split('/');
  return parts[parts.length - 1];
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
