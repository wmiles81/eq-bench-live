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
        case 'runCommand':
          if (msg.commandId) {
            await vscode.commands.executeCommand(msg.commandId);
          }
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

    // Selected model display name
    const selectedModel = this._models.find(m => m.id === this._selectedModelId);
    const selectedName = selectedModel
      ? this._escapeHtml(selectedModel.name || selectedModel.id)
      : this._selectedModelId
        ? this._escapeHtml(this._selectedModelId.split('/').pop() || this._selectedModelId)
        : 'None selected';

    // Start expanded if no model selected, collapsed if one is
    const modelsStartOpen = !this._selectedModelId;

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
                     onclick="selectModel('${this._escapeHtml(m.id)}')">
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

    /* Quick Actions */
    .actions-section {
      border-bottom: 1px solid var(--vscode-panel-border);
      padding: 6px 0;
    }
    .actions-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 12px;
      cursor: pointer;
      user-select: none;
      font-size: 0.85em;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--vscode-descriptionForeground);
    }
    .actions-header:hover {
      color: var(--vscode-foreground);
    }
    .actions-chevron {
      font-size: 10px;
      transition: transform 0.15s;
    }
    .actions-chevron.open {
      transform: rotate(90deg);
    }
    .actions-list {
      display: none;
    }
    .actions-list.open {
      display: block;
    }
    .actions-group-label {
      padding: 6px 12px 2px;
      font-size: 0.75em;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--vscode-descriptionForeground);
      opacity: 0.7;
    }
    .action-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 12px 4px 20px;
      cursor: pointer;
      user-select: none;
      font-size: 0.9em;
    }
    .action-item:hover {
      background: var(--vscode-list-hoverBackground);
    }
    .action-icon {
      width: 16px;
      text-align: center;
      flex-shrink: 0;
    }

    /* Status messages */
    .status {
      padding: 16px 12px;
      color: var(--vscode-descriptionForeground);
      font-style: italic;
    }
    .status.error { color: var(--vscode-errorForeground); }

    /* Model section (collapsible) */
    .models-section {
      border-bottom: 1px solid var(--vscode-panel-border);
    }
    .models-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 12px;
      cursor: pointer;
      user-select: none;
    }
    .models-header:hover {
      background: var(--vscode-list-hoverBackground);
    }
    .models-header-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .models-label {
      font-size: 0.85em;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--vscode-descriptionForeground);
      flex-shrink: 0;
    }
    .models-selected {
      font-size: 0.9em;
      color: #4ec9b0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .models-chevron {
      font-size: 10px;
      color: var(--vscode-descriptionForeground);
      transition: transform 0.15s;
      flex-shrink: 0;
    }
    .models-chevron.open {
      transform: rotate(90deg);
    }
    .model-list {
      display: none;
      max-height: 400px;
      overflow-y: auto;
    }
    .model-list.open {
      display: block;
    }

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

  <div class="actions-section">
    <div class="actions-header" onclick="toggleActions()">
      <span>⚡ Quick Actions</span>
      <span class="actions-chevron" id="chevron">▶</span>
    </div>
    <div class="actions-list" id="actionsList">
      <div class="actions-group-label">Benchmark</div>
      <div class="action-item" onclick="runCmd('eq-bench-live.runBenchmark')">
        <span class="action-icon">▶</span> Run Full Benchmark
      </div>
      <div class="action-item" onclick="runCmd('eq-bench-live.runSinglePrompt')">
        <span class="action-icon">⏵</span> Run Single Prompt
      </div>
      <div class="action-item" onclick="runCmd('eq-bench-live.compareModels')">
        <span class="action-icon">⚔</span> Compare Two Models
      </div>
      <div class="action-item" onclick="runCmd('eq-bench-live.runEloPipeline')">
        <span class="action-icon">🚀</span> Run Full ELO Pipeline
      </div>

      <div class="actions-group-label">Analysis</div>
      <div class="action-item" onclick="runCmd('eq-bench-live.analyzeText')">
        <span class="action-icon">📊</span> Analyze Text Metrics
      </div>
      <div class="action-item" onclick="runCmd('eq-bench-live.analyzeSelection')">
        <span class="action-icon">📐</span> Analyze Selection
      </div>
      <div class="action-item" onclick="runCmd('eq-bench-live.analyzeWriting')">
        <span class="action-icon">✍️</span> Writing Coach
      </div>

      <div class="actions-group-label">Results</div>
      <div class="action-item" onclick="runCmd('eq-bench-live.openDashboard')">
        <span class="action-icon">📈</span> Results Dashboard
      </div>
      <div class="action-item" onclick="runCmd('eq-bench-live.showLadder')">
        <span class="action-icon">🏆</span> ELO Ladder
      </div>
      <div class="action-item" onclick="runCmd('eq-bench-live.showDraftHistory')">
        <span class="action-icon">📜</span> Draft History
      </div>
      <div class="action-item" onclick="runCmd('eq-bench-live.exportResults')">
        <span class="action-icon">📤</span> Export Results
      </div>

      <div class="actions-group-label">Data</div>
      <div class="action-item" onclick="runCmd('eq-bench-live.importLeaderboard')">
        <span class="action-icon">📥</span> Import Leaderboard Data
      </div>
    </div>
  </div>

  <div class="models-section">
    <div class="models-header" onclick="toggleModels()">
      <div class="models-header-left">
        <span class="models-label">Model:</span>
        <span class="models-selected">${selectedName}</span>
      </div>
      <span class="models-chevron ${modelsStartOpen ? 'open' : ''}" id="modelsChevron">▶</span>
    </div>
    <div class="model-list ${modelsStartOpen ? 'open' : ''}" id="modelList">
      ${listHtml}
    </div>
  </div>
  <script>
    const vscode = acquireVsCodeApi();
    function postMsg(type, modelId) {
      vscode.postMessage({ type, modelId });
    }
    function runCmd(commandId) {
      vscode.postMessage({ type: 'runCommand', commandId });
    }
    function selectModel(modelId) {
      vscode.postMessage({ type: 'selectModel', modelId });
    }
    function toggleActions() {
      const list = document.getElementById('actionsList');
      const chevron = document.getElementById('chevron');
      const isOpen = list.classList.toggle('open');
      chevron.classList.toggle('open', isOpen);
    }
    function toggleModels() {
      const list = document.getElementById('modelList');
      const chevron = document.getElementById('modelsChevron');
      const isOpen = list.classList.toggle('open');
      chevron.classList.toggle('open', isOpen);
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
