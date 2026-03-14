import * as vscode from 'vscode';
import { generate } from '../benchmark/generator';
import { listRuns, loadRun, StoredRun } from '../benchmark/storage';
import { buildSystemPrompt } from './contextBuilder';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export class AssistantPanelProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'eq-bench-live.assistant';

  private _view?: vscode.WebviewView;
  private _messages: ChatMessage[] = [];
  private _currentRun?: StoredRun;
  private _isThinking = false;

  constructor(
    private readonly _extensionUri: vscode.Uri,
    private readonly _secrets: vscode.SecretStorage,
    private readonly _globalState: vscode.Memento
  ) {}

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
        case 'send':
          await this._handleUserMessage(msg.text);
          break;
        case 'clear':
          this._messages = [];
          this._updateView();
          break;
        case 'loadRun':
          await this._loadLatestRun();
          break;
      }
    });

    this._updateView();
    this._loadLatestRun();
  }

  private async _loadLatestRun(): Promise<void> {
    const ids = await listRuns();
    if (ids.length > 0) {
      this._currentRun = await loadRun(ids[ids.length - 1]);
    }
  }

  private async _handleUserMessage(text: string): Promise<void> {
    if (!text.trim() || this._isThinking) { return; }

    this._messages.push({ role: 'user', content: text });
    this._isThinking = true;
    this._updateView();

    try {
      const apiKey = await this._secrets.get('eq-bench-live.apiKey');
      if (!apiKey) {
        this._messages.push({ role: 'assistant', content: '⚠️ No API key set. Use "Eq Bench Live: Set API Key" first.' });
        this._isThinking = false;
        this._updateView();
        return;
      }

      const cfg = vscode.workspace.getConfiguration('eq-bench-live');
      const systemPrompt = buildSystemPrompt(this._currentRun);

      // Build conversation for the API (last 10 messages for context window)
      const recentMessages = this._messages.slice(-10);
      const conversationPrompt = recentMessages
        .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
        .join('\n\n');

      const response = await generate({
        apiKey,
        apiUrl: cfg.get<string>('apiUrl'),
        model: cfg.get<string>('judgeModel') || 'anthropic/claude-sonnet-4',
        prompt: conversationPrompt,
        systemPrompt,
        temperature: 0.5,
        maxTokens: 2048,
      });

      this._messages.push({ role: 'assistant', content: response });
    } catch (err: any) {
      this._messages.push({
        role: 'assistant',
        content: `❌ Error: ${err?.message || 'Unknown error'}`,
      });
    }

    this._isThinking = false;
    this._updateView();
  }

  private _updateView(): void {
    if (!this._view) { return; }
    this._view.webview.html = this._getHtml();
  }

  private _getHtml(): string {
    const messagesHtml = this._messages.map(m => {
      const cls = m.role === 'user' ? 'user-msg' : 'assistant-msg';
      return `<div class="msg ${cls}">${esc(m.content)}</div>`;
    }).join('\n');

    const thinkingHtml = this._isThinking
      ? '<div class="msg assistant-msg thinking">Thinking…</div>' : '';

    const runInfo = this._currentRun
      ? `<div class="run-info">📊 ${esc(this._currentRun.model)} — ${this._currentRun.scores?.eqbenchCreativeScore.toFixed(1) || '?'}/100</div>`
      : '<div class="run-info">No benchmark data loaded</div>';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
      color: var(--vscode-foreground); background: var(--vscode-sideBar-background);
      display: flex; flex-direction: column; height: 100vh;
    }

    .run-info {
      padding: 6px 10px; font-size: 0.8em;
      color: var(--vscode-descriptionForeground);
      border-bottom: 1px solid var(--vscode-panel-border);
    }

    .messages {
      flex: 1; overflow-y: auto; padding: 8px 10px;
    }
    .msg {
      margin-bottom: 8px; padding: 6px 10px; border-radius: 6px;
      white-space: pre-wrap; font-size: 0.9em; line-height: 1.4;
    }
    .user-msg {
      background: var(--vscode-input-background);
      margin-left: 20px; text-align: right;
    }
    .assistant-msg {
      background: var(--vscode-textBlockQuote-background);
      border-left: 3px solid #4ec9b0;
      margin-right: 20px;
    }
    .thinking { opacity: 0.6; font-style: italic; }

    .input-row {
      display: flex; gap: 4px; padding: 8px 10px;
      border-top: 1px solid var(--vscode-panel-border);
    }
    .input-row input {
      flex: 1; background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      padding: 6px 8px; border-radius: 4px;
      font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
    }
    .input-row button {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer;
    }
    .input-row button:hover { background: var(--vscode-button-hoverBackground); }
    .clear-btn {
      background: transparent !important; color: var(--vscode-descriptionForeground) !important;
      font-size: 0.8em; padding: 4px 8px !important;
    }
  </style>
</head>
<body>
  ${runInfo}
  <div class="messages" id="msgs">
    ${messagesHtml || '<div class="msg assistant-msg">Hi! I can help you understand benchmark results, interpret scores, and improve your writing. Ask me anything!</div>'}
    ${thinkingHtml}
  </div>
  <div class="input-row">
    <input type="text" id="input" placeholder="Ask about results…"
           onkeydown="if(event.key==='Enter')send()" ${this._isThinking ? 'disabled' : ''} />
    <button onclick="send()">Send</button>
    <button class="clear-btn" onclick="vscode.postMessage({type:'clear'})">Clear</button>
  </div>
  <script>
    const vscode = acquireVsCodeApi();
    function send() {
      const input = document.getElementById('input');
      const text = input.value.trim();
      if (text) {
        vscode.postMessage({ type: 'send', text });
        input.value = '';
      }
    }
    // Auto-scroll to bottom
    const msgs = document.getElementById('msgs');
    if (msgs) { msgs.scrollTop = msgs.scrollHeight; }
  </script>
</body>
</html>`;
  }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
