import * as vscode from 'vscode';
import { registerAiPanel } from './aiPanel_v2';
import { registerBenchmarkCommands } from './benchmark/commands_v2';
import { openDashboard } from './dashboard/dashboardProvider';
import { runComparison, ComparisonConfig } from './pairwise/comparisonRunner';
import { showComparisonView } from './pairwise/comparisonView';
import { loadPrompts } from './data/prompts';
import { registerMetricsCommands } from './metrics/metricsView_v2';
import { registerCoachCommands } from './coach/coachPanel';
import { AssistantPanelProvider } from './assistant/assistantPanel';
import { showLadderView } from './elo/ladderView';
import { recordMatch } from './elo/ladder';
import { runEloPipeline } from './elo/eloRunner';
import { registerExportCommands } from './benchmark/exportResults';
import { registerImportCommand } from './benchmark/importLeaderboard_v2';

export function activate(context: vscode.ExtensionContext): void {
  console.log('Eq Bench Live is now active');
  registerAiPanel(context);
  registerBenchmarkCommands(context);
  registerMetricsCommands(context);
  registerCoachCommands(context);
  registerExportCommands(context);
  registerImportCommand(context);

  // AI Assistant panel
  const assistantProvider = new AssistantPanelProvider(
    context.extensionUri,
    context.secrets,
    context.globalState
  );
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      AssistantPanelProvider.viewType,
      assistantProvider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  // Dashboard command
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.openDashboard', () => {
      openDashboard(context);
    })
  );

  // Compare Models command
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.compareModels', async () => {
      const apiKey = await context.secrets.get('eq-bench-live.apiKey');
      if (!apiKey) {
        vscode.window.showErrorMessage('No API key set. Use "Eq Bench Live: Set API Key" first.');
        return;
      }

      const modelA = await vscode.window.showInputBox({ prompt: 'Model A (e.g. openai/gpt-4.1)' });
      if (!modelA) { return; }
      const modelB = await vscode.window.showInputBox({ prompt: 'Model B (e.g. google/gemini-2.5-flash)' });
      if (!modelB) { return; }

      const prompts = loadPrompts();
      const items = Object.entries(prompts).map(([id, p]) => ({
        label: p.title, description: `#${id} — ${p.category}`, id
      }));
      const selected = await vscode.window.showQuickPick(items, { placeHolder: 'Select a prompt' });
      if (!selected) { return; }

      const cfg = vscode.workspace.getConfiguration('eq-bench-live');
      const config: ComparisonConfig = {
        apiKey,
        apiUrl: cfg.get<string>('apiUrl'),
        modelA, modelB,
        judgeModel: cfg.get<string>('judgeModel') || 'anthropic/claude-sonnet-4',
        prompt: prompts[selected.id].writing_prompt,
      };

      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Running pairwise comparison…', cancellable: false },
        async () => {
          const result = await runComparison(config);
          showComparisonView(result);

          // Auto-record to ELO ladder
          if (result.overallWinner !== 'tie') {
            const winner = result.overallWinner === 'A' ? result.modelA : result.modelB;
            const loser = result.overallWinner === 'A' ? result.modelB : result.modelA;
            const avgDisparity = result.criteria.reduce((s, c) => s + c.disparity, 0) / Math.max(result.criteria.length, 1);
            await recordMatch(winner, loser, Math.round(avgDisparity));
          }
        }
      );
    })
  );

  // Show ELO Ladder
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.showLadder', () => {
      showLadderView();
    })
  );

  // Run Full ELO Pipeline
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.runEloPipeline', async () => {
      const apiKey = await context.secrets.get('eq-bench-live.apiKey');
      if (!apiKey) {
        vscode.window.showErrorMessage('No API key set. Use "Eq Bench Live: Set API Key" first.');
        return;
      }
      const cfg = vscode.workspace.getConfiguration('eq-bench-live');
      const selectedModel = context.globalState.get<string>('eq-bench-live.selectedModel');
      if (!selectedModel) {
        vscode.window.showErrorMessage('No model selected. Select a model in the AI Models panel first.');
        return;
      }

      await runEloPipeline({
        apiKey,
        apiUrl: cfg.get<string>('apiUrl'),
        testModel: selectedModel,
        judgeModel: cfg.get<string>('judgeModel') || 'anthropic/claude-sonnet-4',
      });
    })
  );
}

export function deactivate(): void {
  // Cleanup if needed
}
