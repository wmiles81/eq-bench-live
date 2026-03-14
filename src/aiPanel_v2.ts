import * as vscode from 'vscode';
import { AiModelWebviewProvider } from './aiModelWebviewProvider_v2';

/**
 * Registers the AI Models WebviewView provider and all related commands.
 */
export function registerAiPanel(context: vscode.ExtensionContext): void {
  const provider = new AiModelWebviewProvider(
    context.extensionUri,
    context.secrets,
    context.globalState
  );

  // Register the WebviewView provider
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      AiModelWebviewProvider.viewType,
      provider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  // Command: Set API Key
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.setApiKey', async () => {
      const key = await vscode.window.showInputBox({
        prompt: 'Enter your OpenRouter API Key',
        placeHolder: 'sk-or-v1-...',
        password: true,
        ignoreFocusOut: true,
      });

      if (key !== undefined) {
        if (key.trim() === '') {
          // Treat empty input as clearing the key
          await context.secrets.delete('eq-bench-live.apiKey');
          vscode.window.showInformationMessage('Eq Bench Live: API key cleared.');
        } else {
          await context.secrets.store('eq-bench-live.apiKey', key.trim());
          vscode.window.showInformationMessage('Eq Bench Live: API key saved.');
        }
        await provider.onApiKeyChanged();
      }
    })
  );

  // Command: Clear API Key
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.clearApiKey', async () => {
      await context.secrets.delete('eq-bench-live.apiKey');
      vscode.window.showInformationMessage('Eq Bench Live: API key cleared.');
      await provider.onApiKeyChanged();
    })
  );

  // Command: Refresh Models
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.refreshModels', async () => {
      await provider.refreshModels();
    })
  );
}
