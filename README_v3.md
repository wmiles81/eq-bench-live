# Eq Bench Live

> **Based on the [EQ-Bench Creative Writing Benchmark v3](https://github.com/EQ-bench/creative-writing-bench) by [Samuel J Paech](https://eqbench.com/).**
> Evaluation methodology, scoring rubric, writing prompts, and slop detection data are derived from the original benchmark.
> If you use this tool in published work, please cite the original — see [Citation](#citation) below.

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

### 🚀 Full ELO Pipeline

**Command:** `Eq Bench Live: Run Full ELO Pipeline`

Automates the complete ELO rating workflow matching the upstream benchmark:

1. Loads your most recent rubric benchmark for the selected model
2. Picks the **best iteration** per prompt (highest rubric score)
3. Infers an initial ELO from rubric score and inserts into the ladder
4. Runs a **5-stage matchup schedule** with convergence detection:
   - Stage 1: Sparse anchors across the whole ladder
   - Stages 2–4: Progressive zoom-in (±1–3 ranks, 4→8→16→48 samples)
   - Stage 5: Comprehensive pass with close neighbors
5. **Normalizes** to the official ELO scale using anchor models (deepseek-r1 → 1500, llama-3.2-1b → 200)

Shows real-time progress: `Stage 2/5: comparing vs gemini-2.5-pro [3/16]`

### 📥 Import Leaderboard Data

**Command:** `Eq Bench Live: Import Leaderboard Data`

Seeds your ELO ladder with **89 reference models** from the official EQ-Bench leaderboard. After importing, your pairwise comparisons rank against models like GPT-5, Claude Opus, Gemini Pro, Llama, and more — making your scores comparable to eqbench.com.

### 📤 Export Results

**Command:** `Eq Bench Live: Export Results`

Export benchmark runs and ladder data:

- **JSON** — Machine-readable format compatible with the upstream pipeline
- **Markdown** — Publication-quality report with score tables, per-criterion breakdown, and ladder rankings

### 📈 Text Metrics

**Command:** `Eq Bench Live: Analyze Text Metrics` (full file)
**Command:** `Eq Bench Live: Analyze Selection Metrics` (selected text)

Instant, offline analysis with no API calls:

| Metric | Description |
|--------|-------------|
| **Slop Index** | **Probability-weighted** AI-cliché detection per 1,000 words. Uses the full EQ-Bench dataset: 1,000 single-word indicators (weighted by 600 probability adjustments) + 200 bigrams + 200 trigrams + 50 curated multi-word phrases |
| **Complexity Index** | Combined readability score (0–100) |
| **Grade Level** | Flesch-Kincaid grade level |
| **Reading Ease** | Flesch reading ease (0–100, higher = easier). Syllable counting uses the **CMU Pronouncing Dictionary** (30,000 words) with heuristic fallback |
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
| `src/data/` | 32 prompts, 22 criteria, judging templates, 1,400 slop entries, 600 probability weights, 30K-word CMU dict, 89 historical model scores |
| `src/benchmark/` | Generate → judge → score pipeline, best-iteration selection, results export |
| `src/dashboard/` | SVG chart generation and results WebView |
| `src/pairwise/` | A/B comparison with position bias mitigation |
| `src/elo/` | TrueSkill, 5-stage matchup scheduler, convergence detection, anchor normalization |
| `src/metrics/` | Probability-weighted slop detection, CMU-dict Flesch-Kincaid, repetition analysis |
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
| `Run Full ELO Pipeline` | Automated 5-stage matchup scheduling with convergence |
| `Import Leaderboard Data` | Seed ladder with 89 reference models from eqbench.com |
| `Export Results` | Export runs as JSON or Markdown report |

---

## Methodology & Bias

### Scoring System

The extension uses two complementary scoring approaches:

- **Rubric Score** — Each generated piece is judged in isolation against a 22-criteria rubric. Provides detailed per-criterion insight but can saturate at high performance levels.
- **ELO Score** — A relative rating from pairwise comparisons using TrueSkill. More discriminative at the top, but depends on which models have been compared.

These measure different aspects and may not always align.

### Bias Mitigation

The benchmark includes strategies to reduce known LLM judge biases:

| Bias | Mitigation |
|------|------------|
| **Position bias** | Pairwise comparisons run in both A/B and B/A orderings, results averaged |
| **Length bias** | Outputs truncated to 4,000 characters for judging |
| **Verbosity/Poetic incoherence** | Specific judging criteria penalize excessive or incoherent stylistic choices |

**Not controlled for:** Judge self-bias, positivity/negativity bias, NSFW content aversion, stylistic preferences, and "slop" bias (favoring overused tropes).

### Limitations

- **Subjectivity** — Creative quality is inherently subjective; the judge's assessment may differ from human preferences
- **Judge limitations** — Even strong judge models miss nuances that humans perceive
- **Not a roleplay eval** — The benchmark doesn't assess conversational RP skills
- **English only** — Currently evaluates English language writing only
- **API costs** — Running a full benchmark involves API costs (varies by model; often under $1 with OpenRouter free-tier models)

**Always view benchmark scores as a guide, not absolute truth. Read the sample outputs!**

---

## Citation

This extension is built on the EQ-Bench Creative Writing Benchmark. If you use it in published work, please cite:

```bibtex
@misc{creative-writing-bench-v3,
  author = {Samuel J Paech},
  title = {EQ-Bench Creative Writing Benchmark v3},
  year = {2025},
  publisher = {GitHub},
  journal = {GitHub repository},
  howpublished = {\url{https://github.com/EQ-bench/creative-writing-bench}}
}
```

---

## License

MIT
