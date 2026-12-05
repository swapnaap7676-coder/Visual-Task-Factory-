import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  FlaskConical,
  X,
  XCircle,
} from 'lucide-react';
import {
  EvaluationRun,
  FailedEvaluationAttempt,
  SKILL_LABELS,
  VISUAL_TYPE_LABELS,
  VisualTask,
} from '../types/benchmark';
import { SpecTable } from './SpecTable';

interface TaskDetailModalProps {
  task: VisualTask | null;
  runs: EvaluationRun[];
  failedAttempts: Record<string, FailedEvaluationAttempt>;
  onClose: () => void;
  onEvaluateTask: (taskId: string, questionId?: string) => void;
}

export function TaskDetailModal({
  task,
  runs,
  failedAttempts,
  onClose,
  onEvaluateTask,
}: TaskDetailModalProps) {
  if (!task) return null;

  const taskRuns = runs.filter((r) => r.taskId === task.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2 id="task-modal-title" className="text-lg font-semibold text-slate-900 truncate">
              {task.title}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              {task.id} · {VISUAL_TYPE_LABELS[task.type]} ·{' '}
              {task.difficulty === 'hard' ? 'Hard Mode' : 'Standard Mode'} · Seed {task.seed}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEvaluateTask(task.id);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>Test in Evaluation Lab</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Close detail dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <img
                src={task.imageDataUrl}
                alt={`${task.title} synthetic visual benchmark`}
                className="w-full h-auto rounded-lg border border-slate-200 bg-white"
              />
            </div>
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Linked Underlying Image Data
                </h3>
                <span className="text-xs text-slate-500">Deterministic source spec</span>
              </div>
              <div className="border-t border-slate-200 pt-2">
                <SpecTable spec={task.spec} />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Connected Questions & Verified Ground Truth ({task.questions.length})
              </h3>
              <span className="text-xs text-slate-500">
                Calculated deterministically via JavaScript
              </span>
            </div>

            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {task.questions.map((q, idx) => {
                const qRuns = taskRuns.filter((r) => r.questionId === q.id);
                const latestRun = qRuns[0];
                const failedAttempt = failedAttempts[q.id];

                return (
                  <div key={q.id} className="py-4 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1 flex-1 min-w-[240px]">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-medium text-slate-700">Q{idx + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span>{SKILL_LABELS[q.skill]}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {q.tolerance > 0 ? `Tolerance ±${q.tolerance}` : 'Exact verification'}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-900">{q.prompt}</p>
                      </div>

                      <div className="flex items-center gap-5 shrink-0">
                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">Reference Answer</p>
                          <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                            {q.expectedAnswer}
                          </p>
                        </div>

                        <div className="text-right min-w-[140px]">
                          <p className="text-[11px] text-slate-500">Verification Status</p>
                          {latestRun ? (
                            <div
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                latestRun.isCorrect ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {latestRun.isCorrect ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {latestRun.isCorrect ? 'Verified Correct' : 'Verified Incorrect'} (
                                {qRuns.length})
                              </span>
                            </div>
                          ) : failedAttempt ? (
                            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>RETRYABLE UNAVAILABLE</span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                              <CircleDashed className="w-3.5 h-3.5" />
                              <span>Untested</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 bg-slate-50 px-3.5 py-2.5 rounded-lg space-y-1">
                      <p className="font-medium text-slate-700">Deterministic Calculation Proof:</p>
                      <ol className="list-decimal list-inside space-y-0.5 font-mono text-[11px] text-slate-600">
                        {q.derivationSteps.map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
