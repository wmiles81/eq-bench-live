import * as vscode from 'vscode';
import { registerAiPanel } from './aiPanel';
import { registerBenchmarkCommands } from './benchmark/commands';
import { openDashboard } from './dashboard/dashboardProvider';

export function activate(context: vscode.ExtensionContext): void {
  console.log('Eq Bench Live is now active');
  registerAiPanel(context);
  registerBenchmarkCommands(context);

  // Dashboard command
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.openDashboard', () => {
      openDashboard(context);
    })
  );
}

export function deactivate(): void {
  // Cleanup if needed
}
