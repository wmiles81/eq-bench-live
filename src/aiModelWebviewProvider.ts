import * as vscode from 'vscode';
import {
  OpenRouterModel,
  fetchModels,
  formatPrice,
  supportsTools,
} from './openRouterClient';

const SELECTED_MODEL_KEY = 'eq-bench-live.selectedModelId';

export class AiModelWebviewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'eq-bench-live.aiModels';

  private _view?: vscode.WebviewView;
  private _models: OpenRouterModel[] = [];
  private _hasApiKey = false;
  private _selectedModelId: string | undefined;
  private _isLoading = false;
  private _error: string | undefined;

  constructor(
    private readonly _extensionUri: vscode.Uri,
    private readonly _secrets: vscode.SecretStorage,
    private readonly _globalState: vscode.Memento
  ) {
    this._selectedModelId = this._globalState.get<string>(SELECTED_MODEL_KEY);
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      switch (msg.type) {
        case 'setApiKey':
          await vscode.commands.executeCommand('eq-bench-live.setApiKey');
          break;
        case 'selectModel':
          this._selectedModelId = msg.modelId;
          await this._globalState.update(SELECTED_MODEL_KEY, msg.modelId);
          this._updateView();
          break;
        case 'refresh':
          await this.refreshModels();
          break;
      }
    });

    // Check key and auto-fetch
    this._checkKeyAndFetch();
  }

  /** Called after setting or clearing the API key. */
  public async onApiKeyChanged(): Promise<void> {
    await this._checkKeyAndFetch();
  }

  /** Re-fetch models from OpenRouter. */
  public async refreshModels(): Promise<void> {
    this._isLoading = true;
    this._error = undefined;
    this._updateView();

    try {
      this._models = await fetchModels();
    } catch (err: any) {
      this._error = err?.message || 'Failed to fetch models';
      this._models = [];
    }

    this._isLoading = false;
    this._updateView();
  }

  public getSelectedModelId(): string | undefined {
    return this._selectedModelId;
  }

  // ── Private ────────────────────────────────────────────

  private async _checkKeyAndFetch(): Promise<void> {
    const key = await this._secrets.get('eq-bench-live.apiKey');
    this._hasApiKey = !!key;
    this._updateView();

    if (this._hasApiKey && this._models.length === 0) {
      await this.refreshModels();
    }
  }

  private _updateView(): void {
    if (!this._view) { return; }
    this._view.webview.html = this._getHtml();
  }

  private _getHtml(): string {
    const toolColor = '#4ec9b0';

    // API key row
    const keyRow = this._hasApiKey
      ? `<div class="key-row key-set" onclick="postMsg('setApiKey')">
           <span class="key-icon">🔑</span>
           <span>API Key: ●●●●●●●●</span>
         </div>`
      : `<div class="key-row key-missing" onclick="postMsg('setApiKey')">
           <span class="warn-icon">⚠️</span>
           <span>Set API Key</span>
         </div>`;

    // Model list
    let listHtml: string;
    if (this._isLoading) {
      listHtml = '<div class="status">Loading models…</div>';
    } else if (this._error) {
      listHtml = `<div class="status error">${this._escapeHtml(this._error)}</div>`;
    } else if (this._models.length === 0) {
      listHtml = '<div class="status">No models loaded. Set an API key to begin.</div>';
    } else {
      const rows = this._models.map((m) => {
        const isSelected = m.id === this._selectedModelId;
        const hasTool = supportsTools(m);
        const nameColor = hasTool ? toolColor : 'var(--vscode-foreground)';
        const prefix = isSelected ? '✓ ' : '';
        const selectedClass = isSelected ? 'selected' : '';
        const inputPrice = formatPrice(m.pricing.prompt);
        const outputPrice = formatPrice(m.pricing.completion);
        const priceStr = `${inputPrice} / ${outputPrice}`;

        const tooltip = this._escapeHtml(
          `ID: ${m.id}\n` +
          `Context: ${m.context_length?.toLocaleString() || 'N/A'} tokens\n` +
          `Tools: ${hasTool ? 'Yes' : 'No'}\n` +
          `Input: ${inputPrice}/M tokens\n` +
          `Output: ${outputPrice}/M tokens`
        );

        return `<div class="model-row ${selectedClass}"
                     title="${tooltip}"
                     onclick="postMsg('selectModel', '${this._escapeHtml(m.id)}')">
                  <span class="model-name" style="color: ${nameColor}">
                    ${prefix}${this._escapeHtml(m.name || m.id)}
                  </span>
                  <span class="model-price">${priceStr}</span>
                </div>`;
      });
      listHtml = rows.join('\n');
    }

    return /* html */ `<!DOCTYPE html>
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
      background: var(--vscode-sideBar-background);
      padding: 0;
    }

    /* API Key Row */
    .key-row {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      cursor: pointer;
      border-bottom: 1px solid var(--vscode-panel-border);
      user-select: none;
    }
    .key-row:hover {
      background: var(--vscode-list-hoverBackground);
    }
    .key-missing { color: var(--vscode-editorWarning-foreground); }
    .key-set { color: var(--vscode-foreground); }
    .key-icon, .warn-icon { font-size: 14px; }

    /* Status messages */
    .status {
      padding: 16px 12px;
      color: var(--vscode-descriptionForeground);
      font-style: italic;
    }
    .status.error { color: var(--vscode-errorForeground); }

    /* Model List */
    .model-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 5px 12px;
      cursor: pointer;
      user-select: none;
      gap: 8px;
    }
    .model-row:hover {
      background: var(--vscode-list-hoverBackground);
    }
    .model-row.selected {
      background: var(--vscode-list-activeSelectionBackground);
      color: var(--vscode-list-activeSelectionForeground);
    }
    .model-name {
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .model-price {
      flex-shrink: 0;
      font-size: 0.85em;
      color: var(--vscode-descriptionForeground);
      white-space: nowrap;
    }
    .model-row.selected .model-price {
      color: var(--vscode-list-activeSelectionForeground);
    }
  </style>
</head>
<body>
  ${keyRow}
  <div class="model-list">
    ${listHtml}
  </div>
  <script>
    const vscode = acquireVsCodeApi();
    function postMsg(type, modelId) {
      vscode.postMessage({ type, modelId });
    }
  </script>
</body>
</html>`;
  }

  private _escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
