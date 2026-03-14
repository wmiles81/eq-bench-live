import * as vscode from 'vscode';
import { StoredRun, listRuns, loadRun } from '../benchmark/storage';
import { CRITERIA } from '../data/criteria';
import { horizontalBarChart, scoreGauge, radarChart, BarChartData } from './chartUtils';

const PANEL_ID = 'eq-bench-live.dashboard';

/**
 * Open the results dashboard in a WebviewPanel.
 * If a runId is provided, show that run. Otherwise let user pick.
 */
export async function openDashboard(
  context: vscode.ExtensionContext,
  runId?: string
): Promise<void> {
  let run: StoredRun | undefined;

  if (runId) {
    run = await loadRun(runId);
  } else {
    // Let user pick from available runs
    const ids = await listRuns();
    if (ids.length === 0) {
      vscode.window.showInformationMessage(
        'No benchmark runs found. Run a benchmark first.'
      );
      return;
    }

    const items = ids.map(id => ({ label: id }));
    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Select a benchmark run to view',
    });
    if (!selected) { return; }

    run = await loadRun(selected.label);
  }

  if (!run) {
    vscode.window.showErrorMessage('Could not load benchmark run.');
    return;
  }

  const panel = vscode.window.createWebviewPanel(
    PANEL_ID,
    `Results: ${run.model}`,
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true }
  );

  panel.webview.html = buildDashboardHtml(run);

  // Handle drill-down clicks
  panel.webview.onDidReceiveMessage((msg) => {
    if (msg.type === 'showTask') {
      showTaskDetail(panel, run!, msg.index);
    } else if (msg.type === 'backToOverview') {
      panel.webview.html = buildDashboardHtml(run!);
    }
  });
}

function buildDashboardHtml(run: StoredRun): string {
  const scores = run.scores;
  if (!scores) {
    return wrapHtml('<h2>No scores available for this run.</h2>');
  }

  // Score gauge
  const gauge = scoreGauge(scores.eqbenchCreativeScore, {
    ci: scores.ci95,
  });

  // Per-criterion bar chart
  const barData: BarChartData[] = CRITERIA.map(c => {
    const val = scores.perCriterion[c.name] ?? 0;
    return {
      label: c.name,
      value: val,
      maxValue: 20,
      color: c.isNegative ? '#f44747' : '#4ec9b0',
      isNegative: c.isNegative,
    };
  });
  const barChart = horizontalBarChart(barData);

  // Radar chart (positive criteria only, max 13)
  const radarData = CRITERIA
    .filter(c => !c.isNegative)
    .map(c => ({
      label: c.name,
      value: scores.perCriterion[c.name] ?? 0,
      maxValue: 20,
    }));
  const radar = radarChart(radarData);

  // Task list for drill-down
  const taskRows = run.tasks.map((t, i) => {
    return `<tr class="task-row" onclick="postMsg('showTask', ${i})">
      <td>${esc(t.promptId)}</td>
      <td>Iter ${t.iteration + 1}</td>
      <td>${t.averageScore.toFixed(1)}</td>
      <td class="score-scaled">${(t.averageScore * 5).toFixed(1)}</td>
    </tr>`;
  }).join('\n');

  return wrapHtml(`
    <div class="header">
      <h1>${esc(run.model)}</h1>
      <div class="meta">
        Judge: ${esc(run.judgeModel)} · ${run.tasks.length} tasks · ${run.iterations} iterations
        <br/>Completed: ${run.completedAt ? new Date(run.completedAt).toLocaleString() : 'N/A'}
      </div>
    </div>

    <div class="charts-row">
      <div class="gauge-container">
        ${gauge}
      </div>
      <div class="radar-container">
        ${radar}
      </div>
    </div>

    <h2>Per-Criterion Scores</h2>
    <div class="bar-container">
      ${barChart}
    </div>

    <h2>Individual Tasks</h2>
    <p class="hint">Click a row to see the model output and judge analysis.</p>
    <table class="tasks-table">
      <thead>
        <tr>
          <th>Prompt</th>
          <th>Iteration</th>
          <th>Avg (0–20)</th>
          <th>Score (0–100)</th>
        </tr>
      </thead>
      <tbody>
        ${taskRows}
      </tbody>
    </table>
  `);
}

function showTaskDetail(
  panel: vscode.WebviewPanel,
  run: StoredRun,
  index: number
): void {
  const task = run.tasks[index];
  if (!task) { return; }

  const scoreRows = CRITERIA.map(c => {
    const raw = task.rawScores[c.name];
    const adj = task.adjustedScores[c.name];
    if (raw === undefined) { return ''; }
    return `<tr>
      <td>${esc(c.name)}</td>
      <td>${raw?.toFixed(1) ?? '—'}</td>
      <td>${adj?.toFixed(1) ?? '—'}</td>
      <td>${c.isNegative ? '↓ inverted' : ''}</td>
    </tr>`;
  }).join('\n');

  panel.webview.html = wrapHtml(`
    <button class="back-btn" onclick="postMsg('backToOverview')">← Back to Overview</button>

    <h1>Prompt #${esc(task.promptId)} — Iteration ${task.iteration + 1}</h1>
    <div class="score-badge">Score: ${task.averageScore.toFixed(1)} / 20
      (${(task.averageScore * 5).toFixed(1)} / 100)</div>

    <h2>Judge Analysis</h2>
    <div class="analysis-box">${esc(task.analysis)}</div>

    <h2>Scores</h2>
    <table class="scores-table">
      <thead>
        <tr><th>Criterion</th><th>Raw</th><th>Adjusted</th><th>Note</th></tr>
      </thead>
      <tbody>${scoreRows}</tbody>
    </table>

    <h2>Model Output</h2>
    <div class="output-box">${esc(task.modelOutput)}</div>
  `);
}

function wrapHtml(body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
      padding: 20px 24px;
      line-height: 1.5;
    }
    h1 { font-size: 1.6em; margin-bottom: 6px; }
    h2 { font-size: 1.15em; margin: 20px 0 8px; color: var(--vscode-foreground); }
    .meta { color: var(--vscode-descriptionForeground); font-size: 0.9em; margin-bottom: 16px; }
    .hint { color: var(--vscode-descriptionForeground); font-size: 0.85em; margin-bottom: 8px; }

    .charts-row {
      display: flex; gap: 24px; align-items: flex-start;
      flex-wrap: wrap; margin-bottom: 16px;
    }
    .gauge-container { flex-shrink: 0; }
    .radar-container { flex-shrink: 0; }
    .bar-container { overflow-x: auto; margin-bottom: 16px; }

    table { width: 100%; border-collapse: collapse; font-size: 0.9em; }
    th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--vscode-panel-border); }
    th { color: var(--vscode-descriptionForeground); font-weight: 600; }
    .task-row { cursor: pointer; }
    .task-row:hover { background: var(--vscode-list-hoverBackground); }
    .score-scaled { font-weight: bold; color: #4ec9b0; }

    .score-badge {
      display: inline-block; padding: 6px 16px; border-radius: 6px;
      background: var(--vscode-badge-background); color: var(--vscode-badge-foreground);
      font-weight: bold; font-size: 1.1em; margin: 8px 0 16px;
    }
    .analysis-box, .output-box {
      background: var(--vscode-textBlockQuote-background);
      border-left: 3px solid var(--vscode-textBlockQuote-border);
      padding: 12px 16px; margin-bottom: 16px;
      white-space: pre-wrap; font-size: 0.88em;
      max-height: 400px; overflow-y: auto;
    }
    .back-btn {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none; padding: 6px 14px; border-radius: 4px;
      cursor: pointer; font-size: 0.9em; margin-bottom: 16px;
    }
    .back-btn:hover { background: var(--vscode-button-hoverBackground); }
  </style>
</head>
<body>
  ${body}
  <script>
    const vscode = acquireVsCodeApi();
    function postMsg(type, index) {
      vscode.postMessage({ type, index });
    }
  </script>
</body>
</html>`;
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
