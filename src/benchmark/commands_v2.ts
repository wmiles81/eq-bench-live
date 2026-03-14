import * as vscode from 'vscode';
import { runBenchmark, RunConfig } from './runner_v2';
import { loadPrompts } from '../data/prompts';

/**
 * Registers benchmark-related commands.
 */
export function registerBenchmarkCommands(context: vscode.ExtensionContext): void {
  // Run Full Benchmark
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.runBenchmark', async () => {
      const config = await buildRunConfig(context);
      if (!config) { return; }
      await runBenchmark(config);
    })
  );

  // Run Single Prompt
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.runSinglePrompt', async () => {
      const config = await buildRunConfig(context);
      if (!config) { return; }

      // Let user pick a prompt
      const prompts = loadPrompts();
      const items = Object.entries(prompts).map(([id, p]) => ({
        label: p.title,
        description: `#${id} — ${p.category}`,
        id,
      }));

      const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select a creative writing prompt',
      });

      if (!selected) { return; }

      await runBenchmark({ ...config, promptIds: [selected.id], iterations: 1 });
    })
  );
}

/**
 * Build a RunConfig from settings and secrets.
 */
async function buildRunConfig(
  context: vscode.ExtensionContext
): Promise<RunConfig | undefined> {
  const apiKey = await context.secrets.get('eq-bench-live.apiKey');
  if (!apiKey) {
    vscode.window.showErrorMessage(
      'No API key set. Use "Eq Bench Live: Set API Key" first.'
    );
    return undefined;
  }

  // Get the selected model from globalState (set by the AI Models panel)
  const testModel = context.globalState.get<string>('eq-bench-live.selectedModelId');
  if (!testModel) {
    vscode.window.showErrorMessage(
      'No model selected. Select a model from the AI Models panel first.'
    );
    return undefined;
  }

  const cfg = vscode.workspace.getConfiguration('eq-bench-live');

  return {
    apiKey,
    apiUrl: cfg.get<string>('apiUrl'),
    testModel,
    judgeModel: cfg.get<string>('judgeModel') || 'anthropic/claude-sonnet-4',
    iterations: cfg.get<number>('iterations') || 3,
    concurrency: cfg.get<number>('concurrency') || 4,
  };
}
