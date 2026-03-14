import * as vscode from 'vscode';
import * as path from 'path';

const DRAFTS_DIR = '.eq-bench/drafts';

export interface DraftScore {
  timestamp: string;
  averageScore: number;
  perCriterion: Record<string, number>;
  wordCount: number;
}

export interface DraftHistory {
  filePath: string;
  scores: DraftScore[];
}

/**
 * Get the workspace URI for draft tracking.
 */
function getDraftsUri(): vscode.Uri | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) { return undefined; }
  return vscode.Uri.joinPath(folders[0].uri, DRAFTS_DIR);
}

/**
 * Generate a safe filename key from a file path.
 */
function fileKey(filePath: string): string {
  return path.basename(filePath).replace(/[^a-zA-Z0-9._-]/g, '_');
}

/**
 * Save a draft score entry.
 */
export async function saveDraftScore(
  filePath: string,
  score: DraftScore
): Promise<void> {
  const draftsUri = getDraftsUri();
  if (!draftsUri) { return; }

  try {
    await vscode.workspace.fs.createDirectory(draftsUri);
  } catch { /* exists */ }

  const key = fileKey(filePath);
  const fileUri = vscode.Uri.joinPath(draftsUri, `${key}.json`);

  let history: DraftHistory;
  try {
    const data = await vscode.workspace.fs.readFile(fileUri);
    history = JSON.parse(Buffer.from(data).toString('utf-8'));
  } catch {
    history = { filePath, scores: [] };
  }

  history.scores.push(score);
  const data = Buffer.from(JSON.stringify(history, null, 2), 'utf-8');
  await vscode.workspace.fs.writeFile(fileUri, data);
}

/**
 * Load draft history for a file.
 */
export async function loadDraftHistory(
  filePath: string
): Promise<DraftHistory | undefined> {
  const draftsUri = getDraftsUri();
  if (!draftsUri) { return undefined; }

  const key = fileKey(filePath);
  const fileUri = vscode.Uri.joinPath(draftsUri, `${key}.json`);

  try {
    const data = await vscode.workspace.fs.readFile(fileUri);
    return JSON.parse(Buffer.from(data).toString('utf-8'));
  } catch {
    return undefined;
  }
}
