# Eq Bench Live

**Fiction manuscript analysis powered by EQ-Bench creative writing evaluation.**

A VS Code extension that brings the full [EQ-Bench Creative Writing Benchmark](https://github.com/EQ-bench/creative-writing-bench) into your editor — benchmark AI models, analyze your own writing, and compare models head-to-head, all without leaving VS Code.

---

## Installation

### From Source

**Prerequisites:** Node.js ≥ 18, npm, VS Code ≥ 1.107.0

```bash
# Clone the repository
git clone <repo-url> eq-bench-live
cd eq-bench-live

# Install dependencies
npm install

# Build the extension
npm run build

# Package as VSIX (optional)
npx -y @vscode/vsce package --no-dependencies
```

**To install the built extension:**

1. Open VS Code
2. `Ctrl+Shift+P` → **Extensions: Install from VSIX…**
3. Select the generated `.vsix` file

### For Development

```bash
npm run watch   # Auto-rebuild on changes
```

Then press `F5` in VS Code to launch the Extension Development Host.

---

## Setup

### 1. Set Your API Key

The extension uses [OpenRouter](https://openrouter.ai/) for AI model access.

1. Get a free API key at [openrouter.ai/keys](https://openrouter.ai/keys)
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`)
3. Run **Eq Bench Live: Set API Key**
4. Paste your key (stored securely in VS Code's encrypted SecretStorage)

### 2. Select a Model

1. Click the **Eq Bench Live** icon in the Activity Bar (left sidebar — book + magnifying glass)
2. Expand the **AI Models** panel
3. The **Model** section lists all available OpenRouter models
4. Models with **tool support** are shown in green
5. **Pricing** is displayed per million tokens on the right
6. Click a model to select it — the list collapses to show your selection
7. Click the **Model** header again to change your selection

### 3. Configure Settings

Open VS Code Settings (`Ctrl+,`) and search for "Eq Bench Live":

| Setting | Default | Description |
|---------|---------|-------------|
| `eq-bench-live.iterations` | `3` | Iterations per prompt (more = higher statistical confidence) |
| `eq-bench-live.judgeModel` | `anthropic/claude-sonnet-4` | Model used to judge/score outputs |
| `eq-bench-live.apiUrl` | `https://openrouter.ai/api/v1/chat/completions` | API endpoint (any OpenAI-compatible URL) |
| `eq-bench-live.concurrency` | `4` | Parallel requests during benchmarks (1–16). Higher = faster but may hit rate limits |

---

## Features & Usage

All commands are available in two ways:

- **⚡ Quick Actions** — expand the **AI Models** panel in the sidebar for a grouped command menu
- **Command Palette** — `Ctrl+Shift+P` / `Cmd+Shift+P`, type "Eq Bench Live"

### 🎯 Benchmark a Model

**Command:** `Eq Bench Live: Run Full Benchmark`

Runs all 32 creative writing prompts against the selected model, judges each output on 22 criteria, and computes a final 0–100 score with 95% confidence interval.

- **Parallel execution** — runs multiple prompts concurrently (default: 4x) for ~3–4x faster benchmarks
- Progress shows real-time status with ⚡ indicator: `⚡4x parallel — generating "Title"…`
- Cancellable at any time
- Results are saved to `.eq-bench/runs/` in your workspace
- Adjust speed via `eq-bench-live.concurrency` setting (1–16)

**Command:** `Eq Bench Live: Run Single Prompt`

Same pipeline but for one prompt (with a QuickPick selector). Useful for quick spot-checks.

### 📊 Results Dashboard

**Command:** `Eq Bench Live: Open Results Dashboard`

Opens an interactive WebView panel showing:

- **Score gauge** — overall 0–100 score with confidence interval
- **Radar chart** — visual profile across positive criteria
- **Per-criterion bar chart** — all 22 criteria with color coding (green = positive, red = negative/inverted)
- **Task table** — click any row to drill down into the judge's analysis and full model output

### ⚔️ Compare Two Models

**Command:** `Eq Bench Live: Compare Two Models`

Head-to-head pairwise comparison:

1. Enter two model IDs (e.g. `openai/gpt-4.1` vs `google/gemini-2.5-flash`)
2. Pick a creative writing prompt
3. Both models generate, then a judge scores them on 9 criteria
4. **Position bias mitigation** — runs both forward and reverse orderings
5. Results show a side-by-side view with disparity bars and the judge's reasoning
6. Winners are **automatically recorded** to the ELO ladder

### 🏆 ELO Ladder

**Command:** `Eq Bench Live: Show ELO Ladder`

Displays a TrueSkill-based ranking of all models you've compared:

- **Medal icons** for top 3
- **Skill bars** with conservative rating (μ − 3σ)
- **μ ± σ** for full Bayesian confidence
- **Match count** per model
- **Recent matches** history

The ladder is stored in `.eq-bench/ladder.json` and updates automatically after each pairwise comparison.

### 📈 Text Metrics

**Command:** `Eq Bench Live: Analyze Text Metrics` (full file)
**Command:** `Eq Bench Live: Analyze Selection Metrics` (selected text)

Instant, offline analysis with no API calls:

| Metric | Description |
|--------|-------------|
| **Slop Index** | AI-cliché phrases per 1,000 words (50+ detected phrases) |
| **Complexity Index** | Combined readability score (0–100) |
| **Grade Level** | Flesch-Kincaid grade level |
| **Reading Ease** | Flesch reading ease (0–100, higher = easier) |
| **Lexical Diversity** | Type-token ratio (closer to 1 = more varied vocabulary) |
| **Over-represented words** | Words used far more than typical English baselines |

### ✍️ Writing Coach

**Command:** `Eq Bench Live: Analyze Writing (Coach)`

Sends your open file to the judge model for rubric analysis against the same 22 criteria used in benchmarking:

- Per-criterion score bars
- Detailed analysis from the judge
- **Draft history tracking** — scores are saved per-file so you can see improvement across revisions

**Command:** `Eq Bench Live: Show Draft History`

View the scoring timeline for the current file.

### 🤖 AI Assistant

Located in the **Eq Bench Live** sidebar under the AI Models panel.

A chat interface that:

- Automatically loads your latest benchmark run as context
- Answers questions about scores, criteria, and model performance
- Suggests ways to improve writing or adjust prompts
- Maintains conversation history within the session

---

## Data Storage

All data is stored in your workspace under `.eq-bench/`:

```
.eq-bench/
├── runs/           # Benchmark run results (JSON)
├── drafts/         # Writing coach history per file (JSON)
└── ladder.json     # ELO ratings and match history
```

Add `.eq-bench/` to your `.gitignore` if you don't want to track results in version control.

---

## Architecture

Pure TypeScript, zero runtime dependencies beyond Node.js and the VS Code API.

| Module | Purpose |
|--------|---------|
| `src/data/` | 32 prompts, 22 criteria, judging prompt templates |
| `src/benchmark/` | Generate → judge → score pipeline with progress/cancel |
| `src/dashboard/` | SVG chart generation and results WebView |
| `src/pairwise/` | A/B comparison with position bias mitigation |
| `src/elo/` | Pure TypeScript TrueSkill + ladder persistence |
| `src/metrics/` | Slop detection, Flesch-Kincaid, repetition analysis |
| `src/coach/` | Rubric analysis of user prose + draft tracking |
| `src/assistant/` | Chat panel with benchmark context |

---

## Command Reference

| Command | Description |
|---------|-------------|
| `Set API Key` | Store OpenRouter API key securely |
| `Clear API Key` | Remove stored key |
| `Refresh Models` | Refetch available models |
| `Run Full Benchmark` | All 32 prompts × N iterations |
| `Run Single Prompt` | One prompt, one iteration |
| `Open Results Dashboard` | Interactive results viewer |
| `Compare Two Models` | Head-to-head pairwise comparison |
| `Analyze Text Metrics` | Slop + complexity + repetition (full file) |
| `Analyze Selection Metrics` | Same, on selected text |
| `Analyze Writing (Coach)` | AI rubric analysis with history |
| `Show Draft History` | Score trend for current file |
| `Show ELO Ladder` | TrueSkill model rankings |

---

## License

MIT
