import * as vscode from 'vscode';
import { detectSlop } from './slopDetector_v2';
import { analyzeComplexity } from './complexity_v2';
import { analyzeRepetition } from './repetition';

/**
 * Register all text metrics commands.
 */
export function registerMetricsCommands(context: vscode.ExtensionContext): void {
  // Analyze current file
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.analyzeText', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('Open a text file to analyze.');
        return;
      }

      const text = editor.document.getText();
      if (text.trim().length === 0) {
        vscode.window.showWarningMessage('File is empty.');
        return;
      }

      showMetricsPanel(text, editor.document.fileName);
    })
  );

  // Analyze selection
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.analyzeSelection', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.selection.isEmpty) {
        vscode.window.showWarningMessage('Select text to analyze.');
        return;
      }

      const text = editor.document.getText(editor.selection);
      showMetricsPanel(text, 'Selection');
    })
  );
}

function showMetricsPanel(text: string, source: string): void {
  const slop = detectSlop(text);
  const complexity = analyzeComplexity(text);
  const repetition = analyzeRepetition(text);

  const panel = vscode.window.createWebviewPanel(
    'eq-bench-live.metrics',
    `Metrics: ${shortName(source)}`,
    vscode.ViewColumn.Beside,
    { enableScripts: false }
  );

  // Slop hits table
  const slopRows = slop.hits.slice(0, 20).map(h =>
    `<tr><td>${esc(h.phrase)}</td><td class="num">${h.count}</td></tr>`
  ).join('\n');

  // Repetition table
  const repRows = repetition.overRepresented.slice(0, 15).map(w =>
    `<tr><td>${esc(w.word)}</td><td class="num">${w.count}</td>
         <td class="num">${w.frequency}</td><td class="num">${w.overRepresentationFactor}×</td></tr>`
  ).join('\n');

  const slopColor = slop.combinedIndex < 5 ? '#4ec9b0' : slop.combinedIndex < 15 ? '#cca700' : '#f44747';
  const compColor = complexity.complexityIndex > 60 ? '#4ec9b0' : complexity.complexityIndex > 30 ? '#cca700' : '#f44747';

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
    h1 { font-size: 1.3em; margin-bottom: 12px; }
    h2 { font-size: 1.05em; margin: 16px 0 6px; }

    .metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-bottom: 16px; }
    .metric-card {
      background: var(--vscode-textBlockQuote-background);
      border-radius: 6px; padding: 10px 14px; text-align: center;
    }
    .metric-value { font-size: 1.8em; font-weight: bold; }
    .metric-label { font-size: 0.8em; color: var(--vscode-descriptionForeground); }
    .metric-sub { font-size: 0.7em; color: var(--vscode-descriptionForeground); margin-top: 2px; }

    table { width: 100%; border-collapse: collapse; font-size: 0.88em; }
    th, td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--vscode-panel-border); }
    th { color: var(--vscode-descriptionForeground); font-weight: 600; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }

    .attribution {
      margin-top: 20px; padding-top: 12px;
      border-top: 1px solid var(--vscode-panel-border);
      font-size: 0.75em; color: var(--vscode-descriptionForeground);
    }
    .attribution a { color: var(--vscode-textLink-foreground); }
  </style>
</head>
<body>
  <h1>📊 Text Metrics — ${esc(shortName(source))}</h1>

  <div class="metrics-grid">
    <div class="metric-card">
      <div class="metric-value">${complexity.stats.words}</div>
      <div class="metric-label">Words</div>
    </div>
    <div class="metric-card">
      <div class="metric-value" style="color:${slopColor}">${slop.combinedIndex}</div>
      <div class="metric-label">Slop Index</div>
      <div class="metric-sub">phrases: ${slop.slopIndex} · words: ${slop.slopWordIndex}</div>
    </div>
    <div class="metric-card">
      <div class="metric-value" style="color:${compColor}">${complexity.complexityIndex}</div>
      <div class="metric-label">Complexity</div>
    </div>
    <div class="metric-card">
      <div class="metric-value">${complexity.gradeLevel}</div>
      <div class="metric-label">Grade Level</div>
    </div>
    <div class="metric-card">
      <div class="metric-value">${complexity.readingEase}</div>
      <div class="metric-label">Reading Ease</div>
    </div>
    <div class="metric-card">
      <div class="metric-value">${repetition.typeTokenRatio}</div>
      <div class="metric-label">Lexical Diversity</div>
    </div>
  </div>

  <h2>🔍 Slop Phrases (${slop.totalHits} hits from ${slop.totalHits + slop.slopWordHits} total)</h2>
  ${slopRows ? `<table><thead><tr><th>Phrase</th><th class="num">Count</th></tr></thead>
    <tbody>${slopRows}</tbody></table>` : '<p style="color:var(--vscode-descriptionForeground)">No slop detected. Clean writing!</p>'}

  <h2>🔁 Over-Represented Words</h2>
  ${repRows ? `<table><thead><tr><th>Word</th><th class="num">Count</th><th class="num">Per 1K</th><th class="num">Factor</th></tr></thead>
    <tbody>${repRows}</tbody></table>` : '<p style="color:var(--vscode-descriptionForeground)">No significant over-representation detected.</p>'}

  <h2>📐 Detailed Stats</h2>
  <table>
    <tr><td>Sentences</td><td class="num">${complexity.stats.sentences}</td></tr>
    <tr><td>Avg Words/Sentence</td><td class="num">${complexity.stats.avgWordsPerSentence}</td></tr>
    <tr><td>Avg Syllables/Word</td><td class="num">${complexity.stats.avgSyllablesPerWord}</td></tr>
    <tr><td>Complex Words (≥3 syllables)</td><td class="num">${complexity.complexWordPct}%</td></tr>
    <tr><td>Unique Words</td><td class="num">${repetition.uniqueWords}</td></tr>
    <tr><td>Hapax Ratio (used once)</td><td class="num">${repetition.hapaxRatio}</td></tr>
    <tr><td>Slop Words Detected</td><td class="num">${slop.slopWordHits} (from 1,000 word list)</td></tr>
    <tr><td>Slop Phrases Detected</td><td class="num">${slop.totalHits} (from 400+ phrase list)</td></tr>
  </table>

  <div class="attribution">
    Slop detection powered by <strong>EQ-Bench Creative Writing Benchmark v3</strong> by Samuel J Paech.
    1,000 unigrams + 200 bigrams + 200 trigrams.
  </div>
</body>
</html>`;
}

function shortName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1];
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
