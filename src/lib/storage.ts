import { EvaluationRun, FailedEvaluationAttempt, VisualTask } from '../types/benchmark';
import { isValidCompletedRun } from './analytics';

const TASKS_STORAGE_KEY = 'vtf_tasks_v1';
const RUNS_STORAGE_KEY = 'vtf_runs_v1';
const FAILED_ATTEMPTS_STORAGE_KEY = 'vtf_failed_attempts_v1';

export function loadStoredTasks(): VisualTask[] | null {
  try {
    const raw = localStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed as VisualTask[];
  } catch {
    return null;
  }
}

export function saveStoredTasks(tasks: VisualTask[]): void {
  try {
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

export function loadStoredRuns(): EvaluationRun[] {
  try {
    const raw = localStorage.getItem(RUNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as EvaluationRun[]).filter(isValidCompletedRun);
  } catch {
    return [];
  }
}

export function saveStoredRuns(runs: EvaluationRun[]): void {
  try {
    localStorage.setItem(RUNS_STORAGE_KEY, JSON.stringify(runs.filter(isValidCompletedRun)));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

export function loadStoredFailedAttempts(): Record<string, FailedEvaluationAttempt> {
  try {
    const raw = localStorage.getItem(FAILED_ATTEMPTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const normalized: Record<string, FailedEvaluationAttempt> = {};
    for (const [k, val] of Object.entries(parsed as Record<string, Partial<FailedEvaluationAttempt>>)) {
      if (val && typeof val.questionId === 'string' && typeof val.taskId === 'string') {
        const httpStatus = typeof val.httpStatus === 'number' ? val.httpStatus : 503;
        const code = val.code ?? 'MODEL_UNAVAILABLE';
        const inferredCategory =
          val.causeCategory ??
          (code === 'RATE_LIMITED' || httpStatus === 429
            ? 'rate_limit'
            : code === 'EMPTY_RESPONSE'
              ? 'response_parsing'
              : code === 'TIMEOUT' || httpStatus === 504
                ? 'timeout'
                : code === 'AUTH_ERROR'
                  ? 'auth_error'
                  : 'model_availability');
        const inferredLabel =
          val.causeLabel ??
          (inferredCategory === 'rate_limit'
            ? 'Rate Limit (HTTP 429)'
            : inferredCategory === 'response_parsing'
              ? 'Empty / Unparsed Model Response'
              : inferredCategory === 'timeout'
                ? 'Request Timeout (HTTP 504)'
                : inferredCategory === 'auth_error'
                  ? `Authentication Error (HTTP ${httpStatus})`
                  : `Model Availability (HTTP ${httpStatus})`);

        normalized[k] = {
          questionId: val.questionId,
          taskId: val.taskId,
          modelKey: val.modelKey ?? 'unknown',
          modelLabel: val.modelLabel ?? 'Model',
          modelId: val.modelId,
          httpStatus,
          code,
          causeCategory: inferredCategory,
          causeLabel: inferredLabel,
          upstreamStatus: val.upstreamStatus,
          rawError: val.rawError,
          attemptsMade: val.attemptsMade,
          retryAfterMs: val.retryAfterMs,
          latencyMs: val.latencyMs ?? null,
          classification: 'RETRYABLE UNAVAILABLE',
          retryable: true,
          message:
            val.message ??
            'Model attempt failed or returned unavailable. Classified as RETRYABLE UNAVAILABLE.',
          attemptedAt: val.attemptedAt ?? new Date().toISOString(),
          attemptCount: typeof val.attemptCount === 'number' ? val.attemptCount : 1,
        };
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

export function saveStoredFailedAttempts(
  attempts: Record<string, FailedEvaluationAttempt>
): void {
  try {
    localStorage.setItem(FAILED_ATTEMPTS_STORAGE_KEY, JSON.stringify(attempts));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadRunsAsCsv(runs: EvaluationRun[], tasks: VisualTask[]): void {
  const questionMap = new Map<string, string>();
  tasks.forEach((t) => t.questions.forEach((q) => questionMap.set(q.id, q.prompt)));

  const headers = [
    'Run ID',
    'Evaluated At',
    'Task ID',
    'Visual Type',
    'Question ID',
    'Question',
    'Model',
    'Source',
    'Expected Ground Truth',
    'Extracted Answer',
    'Verified Status',
    'Error Category',
    'Numeric Error Delta',
    'Latency (ms)',
    'Verification Rule',
  ];

  const rows = runs.map((r) => [
    r.id,
    r.evaluatedAt,
    r.taskId,
    r.visualType,
    r.questionId,
    questionMap.get(r.questionId) ?? '',
    r.modelLabel,
    r.source,
    r.expectedAnswer,
    r.extractedAnswer,
    r.isCorrect ? 'Correct' : 'Incorrect',
    r.errorCategory,
    r.errorDelta ?? '',
    r.latencyMs ?? '',
    r.verificationRule,
  ]);

  const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `visual-task-factory-results-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
