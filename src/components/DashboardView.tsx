import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  FlaskConical,
  PlusSquare,
  XCircle,
} from 'lucide-react';
import { BenchmarkAnalytics, getErrorCategoryLabel } from '../lib/analytics';
import { EvaluationRun, VISUAL_TYPE_LABELS, VisualTask } from '../types/benchmark';

interface DashboardViewProps {
  analytics: BenchmarkAnalytics;
  tasks: VisualTask[];
  runs: EvaluationRun[];
  retryableAttemptsCount: number;
  onNavigateEvaluate: (taskId?: string, questionId?: string) => void;
  onNavigateGenerator: () => void;
  onInspectTask: (taskId: string) => void;
}

export function DashboardView({
  analytics,
  tasks,
  runs,
  retryableAttemptsCount,
  onNavigateEvaluate,
  onNavigateGenerator,
  onInspectTask,
}: DashboardViewProps) {
  const recentErrors = runs.filter((r) => !r.isCorrect).slice(0, 6);
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const coveragePct =
    analytics.totalQuestions > 0
      ? Math.round((analytics.testedQuestions / analytics.totalQuestions) * 100)
      : 0;

  return (
    <div className="space-y-8">
      {/* Top KPI Summary Strip — Single-elevation clean container with hairline vertical dividers */}
      <section aria-label="Benchmark performance overview">
        <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-6 space-y-1.5">
            <p className="text-xs font-medium text-slate-500">
              Verified Accuracy (Valid Completed Only)
            </p>
            <p className="text-3xl font-bold tracking-tight font-mono tabular-nums text-slate-900">
              {analytics.overallAccuracyPct !== null
                ? `${analytics.overallAccuracyPct.toFixed(1)}%`
                : '—'}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {analytics.totalRuns > 0
                ? `${analytics.correctRuns} correct of ${analytics.totalRuns} valid completed runs`
                : 'No valid completed evaluations yet'}
            </p>
          </div>

          <div className="p-6 space-y-1.5">
            <p className="text-xs font-medium text-slate-500">Question Coverage</p>
            <p className="text-3xl font-bold tracking-tight font-mono tabular-nums text-slate-900">
              {analytics.testedQuestions}
              <span className="text-lg font-medium text-slate-400">
                /{analytics.totalQuestions}
              </span>
            </p>
            <p className="text-xs text-slate-600 tabular-nums">
              <span className="text-emerald-700 font-medium">{coveragePct}% tested</span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-amber-700 font-medium">
                {analytics.untestedQuestions} untested
              </span>
            </p>
          </div>

          <div className="p-6 space-y-1.5">
            <p className="text-xs font-medium text-slate-500">Verified Incorrect</p>
            <p className="text-3xl font-bold tracking-tight font-mono tabular-nums text-slate-900">
              {analytics.totalRuns > 0 ? analytics.incorrectRuns : '—'}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {analytics.totalRuns > 0
                ? `${((analytics.incorrectRuns / analytics.totalRuns) * 100).toFixed(1)}% error rate (excludes unavailable)`
                : '0 mismatches recorded'}
            </p>
          </div>

          <div className="p-6 space-y-1.5">
            <p className="text-xs font-medium text-slate-500">Avg Model Latency</p>
            <p className="text-3xl font-bold tracking-tight font-mono tabular-nums text-slate-900">
              {analytics.avgLatencyMs !== null
                ? `${Math.round(analytics.avgLatencyMs)} ms`
                : '—'}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {analytics.testedTasks} tested tasks · {analytics.untestedTasks} untested tasks
            </p>
          </div>
        </div>
      </section>

      {retryableAttemptsCount > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {retryableAttemptsCount}{' '}
                {retryableAttemptsCount === 1 ? 'attempt' : 'attempts'} classified as RETRYABLE
                UNAVAILABLE
              </p>
              <p className="text-amber-900/90">
                HTTP 503, empty responses, and API failures are strictly excluded from dashboard
                accuracy and are never counted as Verified Incorrect. All prior completed
                evaluations remain preserved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateEvaluate()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Retry Unavailable Only</span>
          </button>
        </section>
      )}

      {/* Honest Untested State Callout when no model runs have been executed yet */}
      {analytics.totalRuns === 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-amber-700 text-xs font-semibold">
              <CircleDashed className="w-4 h-4 shrink-0" />
              <span>Benchmark Dataset Ready — All {analytics.totalQuestions} Questions Currently Untested</span>
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              No synthetic or placeholder model scores are shown before testing
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your workspace currently holds {analytics.totalTasks} deterministically generated
              visual tasks with {analytics.totalQuestions} mathematically verified ground-truth
              answers. Run a live multimodal Gemini evaluation or verify an external model response
              in the Evaluation Lab to populate real accuracy and error metrics.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateEvaluate()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <FlaskConical className="w-4 h-4" />
              <span>Open Evaluation Lab</span>
            </button>
            <button
              type="button"
              onClick={onNavigateGenerator}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <PlusSquare className="w-4 h-4" />
              <span>Generate Tasks</span>
            </button>
          </div>
        </section>
      )}

      {/* Breakdown by Visual Type + Model Comparison Leaderboard */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Visual Task Type Performance & Coverage */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Performance & Coverage by Visual Task Type
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tested accuracy is strictly separated from untested dataset coverage
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-6 font-medium">Visual Category</th>
                  <th className="py-3 px-4 font-medium text-right">Tested Tasks</th>
                  <th className="py-3 px-4 font-medium text-right">Untested Tasks</th>
                  <th className="py-3 px-4 font-medium text-right">Verified Runs</th>
                  <th className="py-3 px-6 font-medium text-right">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.byType.map((row) => (
                  <tr key={row.type} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-6">
                      <p className="font-medium text-slate-900">{row.label}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {row.testedQuestions}/{row.totalQuestions} questions tested
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">
                      {row.testedTasks}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-amber-700">
                      {row.untestedTasks}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.totalRuns}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      {row.accuracyPct !== null ? (
                        <div className="inline-flex flex-col items-end gap-1 min-w-[96px]">
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {row.accuracyPct.toFixed(1)}%
                          </span>
                          <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.accuracyPct >= 80
                                  ? 'bg-emerald-600'
                                  : row.accuracyPct >= 50
                                    ? 'bg-amber-500'
                                    : 'bg-red-600'
                              }`}
                              style={{ width: `${Math.min(100, row.accuracyPct)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                          <CircleDashed className="w-3.5 h-3.5" />
                          <span>Untested</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Model Comparison Leaderboard */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Model Performance Comparison</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ranked by independent ground-truth accuracy across tested runs
            </p>
          </div>

          {analytics.leaderboard.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No models evaluated yet</p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Run Gemini 4 Hydrogen, Gemini 3.1 Flash Lite, or submit external model outputs in
                the Evaluation Lab to compare model accuracy here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {analytics.leaderboard.map((model, idx) => (
                <div
                  key={`${model.modelKey}-${model.source}`}
                  className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-slate-400 tabular-nums">
                        #{idx + 1}
                      </span>
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {model.modelLabel}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {model.source === 'live_api' ? 'Live API' : 'Manual Entry'} ·{' '}
                      {model.correctRuns}/{model.totalRuns} passed
                      {model.avgLatencyMs !== null
                        ? ` · ${Math.round(model.avgLatencyMs)}ms avg`
                        : ''}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`text-base font-bold font-mono tabular-nums ${
                        model.accuracyPct >= 80
                          ? 'text-emerald-700'
                          : model.accuracyPct >= 50
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {model.accuracyPct.toFixed(1)}%
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {model.incorrectRuns} {model.incorrectRuns === 1 ? 'error' : 'errors'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Error Taxonomy & Recent Discrepancies */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Error Taxonomy Breakdown</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Deterministic failure classification across incorrect responses
            </p>
          </div>

          {analytics.errorBreakdown.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                {analytics.totalRuns > 0 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Zero errors detected across {analytics.totalRuns} runs</span>
                  </>
                ) : (
                  <>
                    <CircleDashed className="w-4 h-4 text-slate-400" />
                    <span>No verified failures recorded yet</span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Any numerical drift, counting error, or wrong label detected by the verifier appears
                here.
              </p>
            </div>
          ) : (
            <div className="p-6 space-y-4">
              {analytics.errorBreakdown.map((err) => (
                <div key={err.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{err.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {err.count} ({err.sharePct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-red-600 rounded-full"
                      style={{ width: `${Math.max(4, err.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Ground-Truth Mismatches</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect failed visual reasoning predictions alongside verified answers
              </p>
            </div>
          </div>

          {recentErrors.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-700">No mismatches to audit</p>
              <p className="text-xs text-slate-500">
                Discrepancies between AI predictions and deterministic ground truth will be listed
                here for rapid failure analysis.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentErrors.map((run) => {
                const task = taskMap.get(run.taskId);
                const question = task?.questions.find((q) => q.id === run.questionId);
                return (
                  <div
                    key={run.id}
                    className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        <span className="font-medium text-slate-800">{run.modelLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{VISUAL_TYPE_LABELS[run.visualType]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-red-700">
                          {getErrorCategoryLabel(run.errorCategory)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 truncate">
                        {question?.prompt ?? run.questionId}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-600">
                        Predicted:{' '}
                        <span className="text-red-700 font-semibold">{run.extractedAnswer}</span>
                        <span className="mx-2 text-slate-300">|</span>
                        Verified Ground Truth:{' '}
                        <span className="text-emerald-700 font-semibold">
                          {run.expectedAnswer}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectTask(run.taskId)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                    >
                      <span>Inspect</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Quick Verification Note */}
      {analytics.untestedTasks > 0 && analytics.totalRuns > 0 && (
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {analytics.untestedQuestions} benchmark questions across {analytics.untestedTasks}{' '}
              tasks remain untested and are excluded from accuracy percentages.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateEvaluate()}
            className="font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
          >
            Test remaining
          </button>
        </div>
      )}
    </div>
  );
}
