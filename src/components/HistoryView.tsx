import { Fragment, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { getErrorCategoryLabel, isValidCompletedRun } from '../lib/analytics';
import { downloadRunsAsCsv } from '../lib/storage';
import {
  EvaluationRun,
  VISUAL_TYPE_LABELS,
  VisualTask,
  VisualType,
} from '../types/benchmark';

interface HistoryViewProps {
  runs: EvaluationRun[];
  tasks: VisualTask[];
  onDeleteRun: (runId: string) => void;
  onClearHistory: () => void;
  onInspectTask: (taskId: string) => void;
}

export function HistoryView({
  runs,
  tasks,
  onDeleteRun,
  onClearHistory,
  onInspectTask,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'correct' | 'incorrect'>('all');
  const [modelFilter, setModelFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<VisualType | 'all'>('all');
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const modelLabels = useMemo(() => {
    const set = new Set<string>();
    runs.forEach((r) => set.add(r.modelLabel));
    return [...set].sort();
  }, [runs]);

  const filteredRuns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return runs.filter((run) => {
      if (!isValidCompletedRun(run)) return false;
      if (outcomeFilter === 'correct' && !run.isCorrect) return false;
      if (outcomeFilter === 'incorrect' && run.isCorrect) return false;
      if (modelFilter !== 'all' && run.modelLabel !== modelFilter) return false;
      if (typeFilter !== 'all' && run.visualType !== typeFilter) return false;
      if (q) {
        const task = taskMap.get(run.taskId);
        const question = task?.questions.find((item) => item.id === run.questionId);
        const hay = `${run.id} ${run.taskId} ${run.modelLabel} ${run.extractedAnswer} ${run.expectedAnswer} ${question?.prompt ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [runs, outcomeFilter, modelFilter, typeFilter, searchQuery, taskMap]);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Evaluation Test History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable audit log of every verified model response compared against deterministic
              ground truth.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={runs.length === 0}
              onClick={() => downloadRunsAsCsv(runs, tasks)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={runs.length === 0}
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search question, answer, or model..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter history by model"
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Models</option>
              {modelLabels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter history by visual type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as VisualType | 'all')}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Types</option>
              <option value="bar_chart">Bar Charts</option>
              <option value="pie_chart">Pie Charts</option>
              <option value="line_chart">Line Charts</option>
              <option value="geometric_shapes">Shapes</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'correct', 'incorrect'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOutcomeFilter(st)}
                  className={`px-2 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                    outcomeFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredRuns.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              {runs.length === 0
                ? 'No evaluation runs recorded yet'
                : 'No test runs match your filters'}
            </p>
            <p className="text-xs text-slate-500">
              {runs.length === 0
                ? 'Run a multimodal model evaluation or submit a manual test answer in the Evaluation Lab.'
                : 'Try resetting your search or outcome filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-3 pl-5 pr-2 w-8" />
                  <th className="py-3 px-3 font-medium">Timestamp</th>
                  <th className="py-3 px-3 font-medium">Model</th>
                  <th className="py-3 px-3 font-medium">Visual Task</th>
                  <th className="py-3 px-3 font-medium">Actual Model Output</th>
                  <th className="py-3 px-3 font-medium">Ground Truth</th>
                  <th className="py-3 px-3 font-medium">Verification Status</th>
                  <th className="py-3 px-3 font-medium text-right">Latency</th>
                  <th className="py-3 pl-2 pr-5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRuns.map((run) => {
                  const isExpanded = expandedRunId === run.id;
                  const task = taskMap.get(run.taskId);
                  const question = task?.questions.find((q) => q.id === run.questionId);

                  return (
                    <Fragment key={run.id}>
                      <tr
                        onClick={() => setExpandedRunId(isExpanded ? null : run.id)}
                        className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                      >
                        <td className="py-3 pl-5 pr-2 text-slate-400">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {new Date(run.evaluatedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-medium text-slate-900 whitespace-nowrap">
                            {run.modelLabel}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {run.source === 'live_api' ? 'Live API' : 'Manual'}
                          </p>
                        </td>
                        <td className="py-3 px-3 max-w-[220px]">
                          <p className="font-medium text-slate-800 truncate">
                            {VISUAL_TYPE_LABELS[run.visualType]} · {run.taskId}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {question?.prompt ?? run.questionId}
                          </p>
                        </td>
                        <td
                          className={`py-3 px-3 font-mono tabular-nums font-semibold ${
                            run.isCorrect ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {run.extractedAnswer}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums font-semibold text-slate-900">
                          {run.expectedAnswer}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              run.isCorrect ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {run.isCorrect ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {run.isCorrect ? 'Verified Correct' : 'Verified Incorrect'}
                            </span>
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {run.latencyMs !== null ? `${run.latencyMs}ms` : '—'}
                        </td>
                        <td
                          className="py-3 pl-2 pr-5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onDeleteRun(run.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                            aria-label={`Delete run ${run.id}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={9} className="px-6 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                              {task && (
                                <div className="lg:col-span-4 space-y-2">
                                  <img
                                    src={task.imageDataUrl}
                                    alt={`${task.title} thumbnail`}
                                    className="w-full h-auto rounded-md border border-slate-200 bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => onInspectTask(task.id)}
                                    className="text-xs font-medium text-blue-600 hover:text-blue-700"
                                  >
                                    Open Full Task & Proof Spec
                                  </button>
                                </div>
                              )}
                              <div
                                className={
                                  task ? 'lg:col-span-8 space-y-3' : 'lg:col-span-12 space-y-3'
                                }
                              >
                                <div>
                                  <p className="font-semibold text-slate-800">Question</p>
                                  <p className="text-slate-700 mt-0.5">
                                    {question?.prompt ?? run.questionId}
                                  </p>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                                    <p className="font-semibold text-slate-800">Raw Model Output</p>
                                    <p className="font-mono text-[11px] text-slate-600 whitespace-pre-wrap break-words">
                                      {run.rawResponse || '(empty)'}
                                    </p>
                                  </div>
                                  <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                                    <p className="font-semibold text-slate-800">
                                      Independent Verification Audit
                                    </p>
                                    <p className="text-[11px] text-slate-600">
                                      Category: {getErrorCategoryLabel(run.errorCategory)}
                                    </p>
                                    <p className="font-mono text-[11px] text-slate-700">
                                      {run.verificationRule}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
