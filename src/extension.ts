import * as vscode from 'vscode';
import { registerAiPanel } from './aiPanel';

export function activate(context: vscode.ExtensionContext): void {
  console.log('Eq Bench Live is now active');
  registerAiPanel(context);
}

export function deactivate(): void {
  // Cleanup if needed
}
