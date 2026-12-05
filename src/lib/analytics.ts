import {
  ErrorCategory,
  EvaluationRun,
  VISUAL_TYPE_LABELS,
  VisualTask,
  VisualType,
} from '../types/benchmark';

export interface TypeBreakdownMetric {
  type: VisualType;
  label: string;
  totalTasks: number;
  testedTasks: number;
  untestedTasks: number;
  totalQuestions: number;
  testedQuestions: number;
  untestedQuestions: number;
  totalRuns: number;
  correctRuns: number;
  accuracyPct: number | null;
}

export interface ModelLeaderboardRow {
  modelKey: string;
  modelLabel: string;
  source: 'live_api' | 'manual_entry';
  totalRuns: number;
  correctRuns: number;
  incorrectRuns: number;
  accuracyPct: number;
  avgLatencyMs: number | null;
  meanAbsNumericError: number | null;
}

export interface ErrorBreakdownRow {
  category: ErrorCategory;
  label: string;
  count: number;
  sharePct: number;
}

export interface BenchmarkAnalytics {
  totalTasks: number;
  testedTasks: number;
  untestedTasks: number;
  totalQuestions: number;
  testedQuestions: number;
  untestedQuestions: number;
  totalRuns: number;
  correctRuns: number;
  incorrectRuns: number;
  overallAccuracyPct: number | null;
  avgLatencyMs: number | null;
  byType: TypeBreakdownMetric[];
  leaderboard: ModelLeaderboardRow[];
  errorBreakdown: ErrorBreakdownRow[];
}

const ERROR_LABELS: Record<ErrorCategory, string> = {
  exact_match: 'Exact Match',
  within_tolerance: 'Within Visual Tolerance',
  numeric_drift: 'Numeric Calculation Drift',
  count_mismatch: 'Object / Threshold Count Mismatch',
  wrong_category: 'Wrong Label or Category',
  unparseable: 'Unparseable Output',
};

export function getErrorCategoryLabel(category: ErrorCategory): string {
  return ERROR_LABELS[category];
}

/**
 * Ensures only genuine, non-empty completed evaluations are included in accuracy metrics.
 * Empty responses, 503s, and API errors are strictly excluded.
 */
export function isValidCompletedRun(run: EvaluationRun): boolean {
  if (!run || typeof run.rawResponse !== 'string') return false;
  const trimmedRaw = run.rawResponse.trim();
  if (trimmedRaw.length === 0) return false;
  if (!run.extractedAnswer || run.extractedAnswer.trim() === '' || run.extractedAnswer === '(empty)') {
    return false;
  }
  if (!run.expectedAnswer || run.expectedAnswer.trim() === '') return false;
  return true;
}

export function computeBenchmarkAnalytics(
  tasks: VisualTask[],
  runs: EvaluationRun[]
): BenchmarkAnalytics {
  const validTaskIds = new Set(tasks.map((t) => t.id));
  const activeRuns = runs.filter((r) => validTaskIds.has(r.taskId) && isValidCompletedRun(r));

  const testedTaskIds = new Set(activeRuns.map((r) => r.taskId));
  const testedQuestionIds = new Set(activeRuns.map((r) => r.questionId));

  const totalTasks = tasks.length;
  const testedTasks = tasks.filter((t) => testedTaskIds.has(t.id)).length;
  const untestedTasks = totalTasks - testedTasks;

  const allQuestions = tasks.flatMap((t) => t.questions);
  const totalQuestions = allQuestions.length;
  const testedQuestions = allQuestions.filter((q) => testedQuestionIds.has(q.id)).length;
  const untestedQuestions = totalQuestions - testedQuestions;

  const totalRuns = activeRuns.length;
  const correctRuns = activeRuns.filter((r) => r.isCorrect).length;
  const incorrectRuns = totalRuns - correctRuns;
  const overallAccuracyPct = totalRuns > 0 ? (correctRuns / totalRuns) * 100 : null;

  const latencyRuns = activeRuns.filter((r) => typeof r.latencyMs === 'number');
  const avgLatencyMs =
    latencyRuns.length > 0
      ? latencyRuns.reduce((acc, r) => acc + (r.latencyMs ?? 0), 0) / latencyRuns.length
      : null;

  const visualTypes: VisualType[] = ['bar_chart', 'pie_chart', 'line_chart', 'geometric_shapes'];
  const byType: TypeBreakdownMetric[] = visualTypes.map((type) => {
    const typeTasks = tasks.filter((t) => t.type === type);
    const typeQuestions = typeTasks.flatMap((t) => t.questions);
    const typeRuns = activeRuns.filter((r) => r.visualType === type);
    const typeCorrect = typeRuns.filter((r) => r.isCorrect).length;

    const tTasks = typeTasks.filter((t) => testedTaskIds.has(t.id)).length;
    const tQuestions = typeQuestions.filter((q) => testedQuestionIds.has(q.id)).length;

    return {
      type,
      label: VISUAL_TYPE_LABELS[type],
      totalTasks: typeTasks.length,
      testedTasks: tTasks,
      untestedTasks: typeTasks.length - tTasks,
      totalQuestions: typeQuestions.length,
      testedQuestions: tQuestions,
      untestedQuestions: typeQuestions.length - tQuestions,
      totalRuns: typeRuns.length,
      correctRuns: typeCorrect,
      accuracyPct: typeRuns.length > 0 ? (typeCorrect / typeRuns.length) * 100 : null,
    };
  });

  // Model leaderboard strictly over valid completed runs
  const modelMap = new Map<string, EvaluationRun[]>();
  activeRuns.forEach((run) => {
    const key = `${run.modelKey}::${run.modelLabel}::${run.source}`;
    const list = modelMap.get(key) ?? [];
    list.push(run);
    modelMap.set(key, list);
  });

  const leaderboard: ModelLeaderboardRow[] = [...modelMap.entries()]
    .map(([, modelRuns]) => {
      const sample = modelRuns[0];
      const correct = modelRuns.filter((r) => r.isCorrect).length;
      const latList = modelRuns.filter((r) => typeof r.latencyMs === 'number');
      const numErrs = modelRuns.filter(
        (r) => !r.isCorrect && typeof r.errorDelta === 'number'
      );

      return {
        modelKey: sample.modelKey,
        modelLabel: sample.modelLabel,
        source: sample.source,
        totalRuns: modelRuns.length,
        correctRuns: correct,
        incorrectRuns: modelRuns.length - correct,
        accuracyPct: (correct / modelRuns.length) * 100,
        avgLatencyMs:
          latList.length > 0
            ? latList.reduce((sum, r) => sum + (r.latencyMs ?? 0), 0) / latList.length
            : null,
        meanAbsNumericError:
          numErrs.length > 0
            ? numErrs.reduce((sum, r) => sum + Math.abs(r.errorDelta ?? 0), 0) / numErrs.length
            : null,
      };
    })
    .sort((a, b) => b.accuracyPct - a.accuracyPct || b.totalRuns - a.totalRuns);

  // Error breakdown strictly over valid completed incorrect runs
  const failedRuns = activeRuns.filter((r) => !r.isCorrect);
  const errCounts = new Map<ErrorCategory, number>();
  failedRuns.forEach((r) => {
    errCounts.set(r.errorCategory, (errCounts.get(r.errorCategory) ?? 0) + 1);
  });

  const errorCategories: ErrorCategory[] = [
    'numeric_drift',
    'count_mismatch',
    'wrong_category',
    'unparseable',
  ];

  const errorBreakdown: ErrorBreakdownRow[] = errorCategories
    .map((category) => {
      const count = errCounts.get(category) ?? 0;
      return {
        category,
        label: ERROR_LABELS[category],
        count,
        sharePct: failedRuns.length > 0 ? (count / failedRuns.length) * 100 : 0,
      };
    })
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    totalTasks,
    testedTasks,
    untestedTasks,
    totalQuestions,
    testedQuestions,
    untestedQuestions,
    totalRuns,
    correctRuns,
    incorrectRuns,
    overallAccuracyPct,
    avgLatencyMs,
    byType,
    leaderboard,
    errorBreakdown,
  };
}
