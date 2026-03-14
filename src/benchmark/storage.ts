import * as vscode from 'vscode';
import * as path from 'path';

const RUN_DIR = '.eq-bench/runs';

export interface StoredRun {
  id: string;
  model: string;
  judgeModel: string;
  startedAt: string;
  completedAt?: string;
  iterations: number;
  tasks: StoredTask[];
  scores?: {
    rubricScoreRaw: number;
    eqbenchCreativeScore: number;
    perCriterion: Record<string, number>;
    ci95?: { low: number; high: number };
  };
}

export interface StoredTask {
  promptId: string;
  iteration: number;
  seedIndex: number;
  modelOutput: string;
  rawScores: Record<string, number>;
  adjustedScores: Record<string, number>;
  averageScore: number;
  analysis: string;
}

/**
 * Get the workspace URI for storing run data.
 */
function getRunsUri(): vscode.Uri | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) { return undefined; }
  return vscode.Uri.joinPath(folders[0].uri, RUN_DIR);
}

/**
 * Save a benchmark run to the workspace.
 */
export async function saveRun(run: StoredRun): Promise<void> {
  const runsUri = getRunsUri();
  if (!runsUri) {
    throw new Error('No workspace folder open. Cannot save benchmark run.');
  }

  // Ensure directory exists
  try {
    await vscode.workspace.fs.createDirectory(runsUri);
  } catch {
    // Directory may already exist
  }

  const filename = `${run.id}.json`;
  const fileUri = vscode.Uri.joinPath(runsUri, filename);
  const data = Buffer.from(JSON.stringify(run, null, 2), 'utf-8');
  await vscode.workspace.fs.writeFile(fileUri, data);
}

/**
 * Load a benchmark run by ID.
 */
export async function loadRun(id: string): Promise<StoredRun | undefined> {
  const runsUri = getRunsUri();
  if (!runsUri) { return undefined; }

  const fileUri = vscode.Uri.joinPath(runsUri, `${id}.json`);
  try {
    const data = await vscode.workspace.fs.readFile(fileUri);
    return JSON.parse(Buffer.from(data).toString('utf-8')) as StoredRun;
  } catch {
    return undefined;
  }
}

/**
 * List all saved run IDs.
 */
export async function listRuns(): Promise<string[]> {
  const runsUri = getRunsUri();
  if (!runsUri) { return []; }

  try {
    const entries = await vscode.workspace.fs.readDirectory(runsUri);
    return entries
      .filter(([name, type]) => type === vscode.FileType.File && name.endsWith('.json'))
      .map(([name]) => path.basename(name, '.json'));
  } catch {
    return [];
  }
}

/**
 * Load all saved runs.
 */
export async function loadAllRuns(): Promise<StoredRun[]> {
  const ids = await listRuns();
  const runs: StoredRun[] = [];
  for (const id of ids) {
    const run = await loadRun(id);
    if (run) { runs.push(run); }
  }
  return runs;
}

/**
 * Generate a unique run ID based on model name and timestamp.
 */
export function generateRunId(model: string): string {
  const sanitized = model.replace(/[^a-zA-Z0-9]/g, '-').replace(/-+/g, '-');
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `${sanitized}_${ts}`;
}
