import * as vscode from 'vscode';
import { loadLadder, getRankedLadder, LadderData } from './ladder';

/**
 * Show the ELO ladder as a WebviewPanel.
 */
export async function showLadderView(): Promise<void> {
  const ladder = await loadLadder();
  const ranked = getRankedLadder(ladder);

  if (ranked.length === 0) {
    vscode.window.showInformationMessage(
      'No ladder data yet. Run pairwise comparisons to build the ladder.'
    );
    return;
  }

  const panel = vscode.window.createWebviewPanel(
    'eq-bench-live.ladder',
    'ELO Ladder',
    vscode.ViewColumn.One,
    { enableScripts: false }
  );

  // Build rows
  const rows = ranked.map(e => {
    const name = shortName(e.modelId);
    const barWidth = Math.max(0, Math.min(100, (e.score / 50) * 100));
    const medal = e.rank === 1 ? '🥇' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : `#${e.rank}`;
    const color = e.score > 20 ? '#4ec9b0' : e.score > 10 ? '#cca700' : '#f44747';

    return `<tr>
      <td class="rank">${medal}</td>
      <td class="model">${esc(name)}</td>
      <td class="bar-cell">
        <div class="bar-bg"><div class="bar" style="width:${barWidth}%;background:${color}"></div></div>
      </td>
      <td class="num" style="color:${color};font-weight:bold">${e.score.toFixed(1)}</td>
      <td class="num">${e.mu.toFixed(1)} ± ${e.sigma.toFixed(1)}</td>
      <td class="num">${e.matches}</td>
    </tr>`;
  }).join('\n');

  // Recent matches
  const recentMatches = ladder.matches.slice(-10).reverse().map(m => {
    const date = new Date(m.timestamp).toLocaleDateString();
    return `<tr>
      <td>${date}</td>
      <td style="color:#4ec9b0">${esc(shortName(m.winner))}</td>
      <td>${'+'.repeat(m.disparity)}</td>
      <td style="color:var(--vscode-descriptionForeground)">${esc(shortName(m.loser))}</td>
    </tr>`;
  }).join('\n');

  panel.webview.html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
      color: var(--vscode-foreground); background: var(--vscode-editor-background);
      padding: 20px 24px; line-height: 1.5;
    }
    h1 { font-size: 1.4em; margin-bottom: 4px; }
    h2 { font-size: 1.1em; margin: 18px 0 8px; }
    .meta { color: var(--vscode-descriptionForeground); font-size: 0.85em; margin-bottom: 16px; }

    table { width: 100%; border-collapse: collapse; font-size: 0.9em; }
    th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--vscode-panel-border); }
    th { color: var(--vscode-descriptionForeground); font-weight: 600; }
    .rank { width: 40px; text-align: center; }
    .model { font-weight: 500; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .bar-cell { width: 150px; }
    .bar-bg { background: var(--vscode-textBlockQuote-background); border-radius: 3px; height: 14px; width: 100%; }
    .bar { height: 100%; border-radius: 3px; }
  </style>
</head>
<body>
  <h1>🏆 ELO Rating Ladder</h1>
  <div class="meta">${ranked.length} models · ${ladder.matches.length} matches · TrueSkill ranking</div>

  <table>
    <thead>
      <tr>
        <th class="rank">#</th>
        <th>Model</th>
        <th class="bar-cell">Skill</th>
        <th class="num">Score</th>
        <th class="num">μ ± σ</th>
        <th class="num">Games</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <h2>Recent Matches</h2>
  <table>
    <thead><tr><th>Date</th><th>Winner</th><th>Gap</th><th>Loser</th></tr></thead>
    <tbody>${recentMatches}</tbody>
  </table>
</body>
</html>`;
}

function shortName(id: string): string {
  return id.split('/').pop() || id;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
