import * as vscode from 'vscode';
import { generate } from '../benchmark/generator';
import { judgeWithRubric, invertNegativeScores } from '../benchmark/judge';
import { CRITERIA } from '../data/criteria';
import { saveDraftScore, loadDraftHistory, DraftScore } from './draftTracker';

/**
 * Register writing coach commands.
 */
export function registerCoachCommands(context: vscode.ExtensionContext): void {
  // Analyze current file
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.analyzeWriting', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('Open a text file to analyze.');
        return;
      }

      const text = editor.document.getText();
      if (text.trim().length < 100) {
        vscode.window.showWarningMessage('Text too short for meaningful analysis (min 100 chars).');
        return;
      }

      const apiKey = await context.secrets.get('eq-bench-live.apiKey');
      if (!apiKey) {
        vscode.window.showErrorMessage('No API key set. Use "Eq Bench Live: Set API Key" first.');
        return;
      }

      const cfg = vscode.workspace.getConfiguration('eq-bench-live');
      const judgeModel = cfg.get<string>('judgeModel') || 'anthropic/claude-sonnet-4';
      const apiUrl = cfg.get<string>('apiUrl');
      const filePath = editor.document.fileName;

      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Analyzing your writing…', cancellable: false },
        async () => {
          try {
            const result = await judgeWithRubric(
              'Analyze this creative writing piece on its merits.',
              text,
              { apiKey, apiUrl, model: judgeModel }
            );

            const adjusted = invertNegativeScores(result.scores);

            // Compute average
            let total = 0, count = 0;
            for (const score of adjusted.values()) {
              total += score; count++;
            }
            const avg = count > 0 ? total / count : 0;

            // Save to draft history
            const perCriterion: Record<string, number> = {};
            for (const [name, val] of adjusted) { perCriterion[name] = val; }
            const draftScore: DraftScore = {
              timestamp: new Date().toISOString(),
              averageScore: avg,
              perCriterion,
              wordCount: text.split(/\s+/).length,
            };
            await saveDraftScore(filePath, draftScore);

            // Load history for trend display
            const history = await loadDraftHistory(filePath);

            // Show results
            showCoachPanel(result.analysis, adjusted, avg, history?.scores || [draftScore], filePath);
          } catch (err: any) {
            vscode.window.showErrorMessage(`Analysis failed: ${err?.message || err}`);
          }
        }
      );
    })
  );

  // Show draft history
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.showDraftHistory', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('Open a file to view its draft history.');
        return;
      }

      const history = await loadDraftHistory(editor.document.fileName);
      if (!history || history.scores.length === 0) {
        vscode.window.showInformationMessage('No scoring history for this file. Use "Analyze Writing" first.');
        return;
      }

      showCoachPanel('', new Map(), 0, history.scores, editor.document.fileName);
    })
  );
}

function showCoachPanel(
  analysis: string,
  scores: Map<string, number>,
  avgScore: number,
  history: DraftScore[],
  filePath: string
): void {
  const panel = vscode.window.createWebviewPanel(
    'eq-bench-live.coach',
    `Writing Coach: ${shortName(filePath)}`,
    vscode.ViewColumn.Beside,
    { enableScripts: false }
  );

  // Score rows
  const scoreRows = CRITERIA.map(c => {
    const val = scores.get(c.name);
    if (val === undefined) { return ''; }
    const barWidth = (val / 20) * 100;
    const color = c.isNegative ? '#f44747' : '#4ec9b0';
    return `<tr>
      <td>${esc(c.name)}</td>
      <td><div class="bar-bg"><div class="bar" style="width:${barWidth}%;background:${color}"></div></div></td>
      <td class="num">${val.toFixed(1)}</td>
    </tr>`;
  }).filter(r => r).join('\n');

  // History trend
  const historyRows = history.map((s, i) => {
    const date = new Date(s.timestamp).toLocaleDateString();
    const time = new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const scaled = (s.averageScore * 5).toFixed(1);
    return `<tr>
      <td>#${i + 1}</td>
      <td>${date} ${time}</td>
      <td class="num">${s.wordCount}</td>
      <td class="num" style="font-weight:bold;color:#4ec9b0">${scaled}</td>
    </tr>`;
  }).join('\n');

  // Score improvement indicator
  let trendHtml = '';
  if (history.length >= 2) {
    const prev = history[history.length - 2].averageScore * 5;
    const curr = history[history.length - 1].averageScore * 5;
    const diff = curr - prev;
    const arrow = diff > 0 ? '↑' : diff < 0 ? '↓' : '→';
    const color = diff > 0 ? '#4ec9b0' : diff < 0 ? '#f44747' : 'var(--vscode-foreground)';
    trendHtml = `<div class="trend" style="color:${color}">${arrow} ${Math.abs(diff).toFixed(1)} since last analysis</div>`;
  }

  panel.webview.html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
      color: var(--vscode-foreground); background: var(--vscode-editor-background);
      padding: 16px 20px; line-height: 1.5;
    }
    h1 { font-size: 1.3em; margin-bottom: 4px; }
    h2 { font-size: 1.05em; margin: 16px 0 6px; }
    .score-big { font-size: 2.2em; font-weight: bold; color: #4ec9b0; }
    .trend { font-size: 1em; margin: 4px 0 12px; }

    table { width: 100%; border-collapse: collapse; font-size: 0.88em; }
    th, td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--vscode-panel-border); }
    th { color: var(--vscode-descriptionForeground); }
    .num { text-align: right; font-variant-numeric: tabular-nums; }

    .bar-bg { background: var(--vscode-textBlockQuote-background); border-radius: 3px; height: 14px; width: 100%; }
    .bar { height: 100%; border-radius: 3px; transition: width 0.3s; }

    .analysis {
      background: var(--vscode-textBlockQuote-background);
      border-left: 3px solid var(--vscode-textBlockQuote-border);
      padding: 10px 14px; white-space: pre-wrap; font-size: 0.85em;
      max-height: 300px; overflow-y: auto; margin-bottom: 12px;
    }
  </style>
</head>
<body>
  <h1>✍️ Writing Coach</h1>
  ${avgScore > 0 ? `<div class="score-big">${(avgScore * 5).toFixed(1)} / 100</div>` : ''}
  ${trendHtml}

  ${analysis ? `<h2>Analysis</h2><div class="analysis">${esc(analysis)}</div>` : ''}

  ${scoreRows ? `<h2>Per-Criterion Scores</h2>
    <table><thead><tr><th>Criterion</th><th>Bar</th><th class="num">Score</th></tr></thead>
    <tbody>${scoreRows}</tbody></table>` : ''}

  <h2>📈 Draft History</h2>
  <table>
    <thead><tr><th>#</th><th>Date</th><th class="num">Words</th><th class="num">Score</th></tr></thead>
    <tbody>${historyRows}</tbody>
  </table>
</body>
</html>`;
}

function shortName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
