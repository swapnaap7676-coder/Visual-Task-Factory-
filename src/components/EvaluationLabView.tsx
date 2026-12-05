import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  XCircle,
} from 'lucide-react';
import { getErrorCategoryLabel, isValidCompletedRun } from '../lib/analytics';
import { verifyAnswerDeterministically } from '../lib/verifier';
import {
  BenchmarkQuestion,
  EvaluationRun,
  FailedAttemptCode,
  FailedEvaluationAttempt,
  FailureCauseCategory,
  LIVE_MODEL_OPTIONS,
  SKILL_LABELS,
  VISUAL_TYPE_LABELS,
  VisualTask,
  VisualType,
} from '../types/benchmark';

interface EvaluationLabViewProps {
  tasks: VisualTask[];
  runs: EvaluationRun[];
  failedAttempts: Record<string, FailedEvaluationAttempt>;
  initialTaskId?: string | null;
  initialQuestionId?: string | null;
  onRecordRun: (run: EvaluationRun) => void;
  onRecordFailedAttempt: (attempt: FailedEvaluationAttempt) => void;
  onClearFailedAttempt: (questionId: string) => void;
  onInspectTask: (taskId: string) => void;
}

type FilterStatus = 'all' | 'untested' | 'retryable' | 'tested';
type EvalMode = 'live_api' | 'manual_entry';

type SingleEvalOutcome =
  | { ok: true; run: EvaluationRun }
  | { ok: false; attempt: FailedEvaluationAttempt };

const CLIENT_REQUEST_TIMEOUT_MS = 45_000;
const BATCH_PACING_DELAY_MS = 1_500;

function sleepWithCancel(ms: number, cancelRef: { current: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      if (cancelRef.current) {
        resolve(false);
        return;
      }
      if (Date.now() - start >= ms) {
        resolve(true);
        return;
      }
      setTimeout(tick, 150);
    };
    tick();
  });
}

function inferCause(
  httpStatus: number,
  code: FailedAttemptCode,
  serverCategory?: unknown,
  serverLabel?: unknown
): { causeCategory: FailureCauseCategory; causeLabel: string } {
  const validCategories: FailureCauseCategory[] = [
    'rate_limit',
    'model_availability',
    'timeout',
    'response_parsing',
    'auth_error',
    'api_error',
  ];
  const causeCategory: FailureCauseCategory =
    typeof serverCategory === 'string' &&
    validCategories.includes(serverCategory as FailureCauseCategory)
      ? (serverCategory as FailureCauseCategory)
      : code === 'RATE_LIMITED' || httpStatus === 429
        ? 'rate_limit'
        : code === 'EMPTY_RESPONSE'
          ? 'response_parsing'
          : code === 'TIMEOUT' || httpStatus === 504
            ? 'timeout'
            : code === 'AUTH_ERROR'
              ? 'auth_error'
              : code === 'MODEL_UNAVAILABLE' || httpStatus === 503
                ? 'model_availability'
                : 'api_error';

  const causeLabel =
    typeof serverLabel === 'string' && serverLabel.trim().length > 0
      ? serverLabel
      : causeCategory === 'rate_limit'
        ? 'Rate Limit (HTTP 429)'
        : causeCategory === 'model_availability'
          ? `Model Availability (HTTP ${httpStatus})`
          : causeCategory === 'timeout'
            ? 'Request Timeout (HTTP 504)'
            : causeCategory === 'response_parsing'
              ? 'Empty / Unparsed Model Response'
              : causeCategory === 'auth_error'
                ? `Authentication Error (HTTP ${httpStatus})`
                : `API Error (HTTP ${httpStatus})`;

  return { causeCategory, causeLabel };
}

export function EvaluationLabView({
  tasks,
  runs,
  failedAttempts,
  initialTaskId,
  initialQuestionId,
  onRecordRun,
  onRecordFailedAttempt,
  onClearFailedAttempt,
  onInspectTask,
}: EvaluationLabViewProps) {
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [typeFilter, setTypeFilter] = useState<VisualType | 'all'>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    initialTaskId ?? tasks[0]?.id ?? ''
  );
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(
    initialQuestionId ?? tasks[0]?.questions[0]?.id ?? ''
  );

  const [evalMode, setEvalMode] = useState<EvalMode>('live_api');
  const [modelKey, setModelKey] = useState<string>(LIVE_MODEL_OPTIONS[0].key);
  const [manualModelName, setManualModelName] = useState<string>('External Multimodal Model');
  const [manualResponseText, setManualResponseText] = useState<string>('');
  const [showGroundTruth, setShowGroundTruth] = useState<boolean>(true);

  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [batchBanner, setBatchBanner] = useState<{
    tone: 'warning' | 'info' | 'error';
    title: string;
    detail: string;
  } | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    label: string;
    phase: 'evaluating' | 'pacing';
  } | null>(null);
  const cancelBatchRef = useRef<boolean>(false);

  // Cooldown countdown ticker (only runs while cooldown is active)
  useEffect(() => {
    if (cooldownUntilMs <= Date.now()) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= cooldownUntilMs) {
        clearInterval(id);
      }
    }, 250);
    return () => clearInterval(id);
  }, [cooldownUntilMs]);

  const cooldownRemainingSec = Math.max(0, Math.ceil((cooldownUntilMs - nowMs) / 1000));

  // Sync incoming deep-link selection
  useEffect(() => {
    if (initialTaskId) {
      const targetTask = tasks.find((t) => t.id === initialTaskId);
      if (targetTask) {
        setSelectedTaskId(targetTask.id);
        const targetQ =
          targetTask.questions.find((q) => q.id === initialQuestionId) ??
          targetTask.questions[0];
        if (targetQ) setSelectedQuestionId(targetQ.id);
      }
    }
  }, [initialTaskId, initialQuestionId, tasks]);

  // Only valid completed runs count as tested evaluations
  const validRuns = useMemo(() => runs.filter(isValidCompletedRun), [runs]);

  const runsByQuestion = useMemo(() => {
    const map = new Map<string, EvaluationRun[]>();
    validRuns.forEach((r) => {
      const list = map.get(r.questionId) ?? [];
      list.push(r);
      map.set(r.questionId, list);
    });
    return map;
  }, [validRuns]);

  const validQuestionIds = useMemo(() => {
    const set = new Set<string>();
    tasks.forEach((t) => t.questions.forEach((q) => set.add(q.id)));
    return set;
  }, [tasks]);

  const retryableItems = useMemo(() => {
    const items: Array<{
      task: VisualTask;
      question: BenchmarkQuestion;
      attempt: FailedEvaluationAttempt;
    }> = [];
    for (const t of tasks) {
      for (const q of t.questions) {
        const attempt = failedAttempts[q.id];
        if (attempt) {
          items.push({ task: t, question: q, attempt });
        }
      }
    }
    return items;
  }, [tasks, failedAttempts]);

  const untestedItems = useMemo(() => {
    const items: Array<{ task: VisualTask; question: BenchmarkQuestion }> = [];
    for (const t of tasks) {
      for (const q of t.questions) {
        if ((runsByQuestion.get(q.id)?.length ?? 0) === 0 && !failedAttempts[q.id]) {
          items.push({ task: t, question: q });
        }
      }
    }
    return items;
  }, [tasks, runsByQuestion, failedAttempts]);

  const activeFailedCount = useMemo(
    () => Object.values(failedAttempts).filter((a) => validQuestionIds.has(a.questionId)).length,
    [failedAttempts, validQuestionIds]
  );

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (typeFilter !== 'all' && task.type !== typeFilter) return false;
      const testedCount = task.questions.filter(
        (q) => (runsByQuestion.get(q.id)?.length ?? 0) > 0
      ).length;
      const hasRetryable = task.questions.some((q) => Boolean(failedAttempts[q.id]));

      if (statusFilter === 'untested') return testedCount < task.questions.length;
      if (statusFilter === 'retryable') return hasRetryable;
      if (statusFilter === 'tested') return testedCount > 0;
      return true;
    });
  }, [tasks, typeFilter, statusFilter, runsByQuestion, failedAttempts]);

  const activeTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? filteredTasks[0] ?? tasks[0] ?? null,
    [tasks, selectedTaskId, filteredTasks]
  );

  const activeQuestion: BenchmarkQuestion | null = useMemo(() => {
    if (!activeTask) return null;
    return (
      activeTask.questions.find((q) => q.id === selectedQuestionId) ??
      activeTask.questions[0] ??
      null
    );
  }, [activeTask, selectedQuestionId]);

  // Next available task so the user can always continue testing other tasks if one hits 429/503
  const nextAvailableTask = useMemo(() => {
    if (!activeTask || tasks.length <= 1) return null;
    const currentIdx = tasks.findIndex((t) => t.id === activeTask.id);
    // Prefer a different task that has untested questions
    for (let offset = 1; offset < tasks.length; offset++) {
      const candidate = tasks[(currentIdx + offset) % tasks.length];
      const hasUntested = candidate.questions.some(
        (q) => (runsByQuestion.get(q.id)?.length ?? 0) === 0 && !failedAttempts[q.id]
      );
      if (hasUntested) return candidate;
    }
    // Otherwise any other task
    return tasks[(currentIdx + 1) % tasks.length] ?? null;
  }, [activeTask, tasks, runsByQuestion, failedAttempts]);

  const handleContinueToOtherTask = () => {
    if (!nextAvailableTask) return;
    const firstUntested =
      nextAvailableTask.questions.find(
        (q) => (runsByQuestion.get(q.id)?.length ?? 0) === 0 && !failedAttempts[q.id]
      ) ?? nextAvailableTask.questions[0];
    setStatusFilter('all');
    setSelectedTaskId(nextAvailableTask.id);
    if (firstUntested) setSelectedQuestionId(firstUntested.id);
    setBatchBanner(null);
  };

  const activeQuestionRuns = useMemo(() => {
    if (!activeQuestion) return [];
    return runsByQuestion.get(activeQuestion.id) ?? [];
  }, [activeQuestion, runsByQuestion]);

  const activeFailedAttempt = activeQuestion ? failedAttempts[activeQuestion.id] ?? null : null;
  const latestRun = activeQuestionRuns[0] ?? null;

  const currentTaskUntestedOrRetryable = useMemo(() => {
    if (!activeTask) return [];
    return activeTask.questions.filter(
      (q) => (runsByQuestion.get(q.id)?.length ?? 0) === 0 || Boolean(failedAttempts[q.id])
    );
  }, [activeTask, runsByQuestion, failedAttempts]);

  const liveManualPreview = useMemo(() => {
    if (!activeQuestion || !manualResponseText.trim()) return null;
    return verifyAnswerDeterministically(activeQuestion, manualResponseText);
  }, [activeQuestion, manualResponseText]);

  /**
   * Executes a single live multimodal evaluation with strict error isolation & diagnostics:
   * 1. HTTP 503, 429, timeout, empty responses, and API failures are classified strictly as
   *    RETRYABLE UNAVAILABLE — NEVER as Verified Incorrect.
   * 2. Preserves actual upstream Gemini status, cause category, and error message for transparency.
   * 3. Preserves all previously completed evaluations untouched.
   * 4. Never fabricates model responses or accuracy scores.
   */
  const executeLiveModelSafe = async (
    task: VisualTask,
    question: BenchmarkQuestion,
    chosenModelKey: string
  ): Promise<SingleEvalOutcome> => {
    const modelLabel =
      LIVE_MODEL_OPTIONS.find((m) => m.key === chosenModelKey)?.label ?? chosenModelKey;
    const prevAttempts = failedAttempts[question.id]?.attemptCount ?? 0;
    const reqStart = Date.now();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), CLIENT_REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          imageDataUrl: task.imageDataUrl,
          question: question.prompt,
          answerFormatHint: question.answerFormatHint,
          modelKey: chosenModelKey,
        }),
      });

      const rawBody = await res.text();
      let parsed: Record<string, unknown> = {};
      if (rawBody) {
        try {
          const json = JSON.parse(rawBody);
          if (json && typeof json === 'object') {
            parsed = json as Record<string, unknown>;
          }
        } catch {
          // Non-JSON upstream gateway response (e.g., HTML 503/504 page)
        }
      }

      if (!res.ok) {
        const httpStatus = typeof parsed.httpStatus === 'number' ? parsed.httpStatus : res.status;
        const isEmpty = parsed.code === 'EMPTY_RESPONSE';
        const is429 = httpStatus === 429 || parsed.code === 'RATE_LIMITED';
        const isTimeout = httpStatus === 504 || parsed.code === 'TIMEOUT';
        const is503 =
          httpStatus === 503 || httpStatus === 502 || parsed.code === 'MODEL_UNAVAILABLE';

        const code: FailedAttemptCode = isEmpty
          ? 'EMPTY_RESPONSE'
          : is429
            ? 'RATE_LIMITED'
            : isTimeout
              ? 'TIMEOUT'
              : is503
                ? 'MODEL_UNAVAILABLE'
                : parsed.code === 'AUTH_ERROR' || httpStatus === 401 || httpStatus === 403
                  ? 'AUTH_ERROR'
                  : 'API_ERROR';

        const { causeCategory, causeLabel } = inferCause(
          httpStatus,
          code,
          parsed.causeCategory,
          parsed.causeLabel
        );

        const rawError =
          typeof parsed.rawError === 'string' && parsed.rawError.trim().length > 0
            ? parsed.rawError
            : rawBody.trim().slice(0, 300) || `HTTP ${httpStatus} returned by /api/evaluate`;

        const message =
          typeof parsed.error === 'string' && parsed.error.trim().length > 0
            ? parsed.error
            : `${causeLabel}. Classified as RETRYABLE UNAVAILABLE — not graded as Verified Incorrect.`;

        const retryAfterMs =
          typeof parsed.retryAfterMs === 'number' && parsed.retryAfterMs > 0
            ? parsed.retryAfterMs
            : is429
              ? 5000
              : 3000;

        if (is429 || is503) {
          setCooldownUntilMs(Date.now() + Math.min(retryAfterMs, 6000));
        }

        const attempt: FailedEvaluationAttempt = {
          questionId: question.id,
          taskId: task.id,
          modelKey: chosenModelKey,
          modelLabel,
          modelId: typeof parsed.modelId === 'string' ? parsed.modelId : undefined,
          httpStatus,
          code,
          causeCategory,
          causeLabel,
          upstreamStatus:
            typeof parsed.upstreamStatus === 'string' ? parsed.upstreamStatus : undefined,
          rawError,
          attemptsMade: typeof parsed.attemptsMade === 'number' ? parsed.attemptsMade : 1,
          retryAfterMs,
          latencyMs:
            typeof parsed.latencyMs === 'number' ? parsed.latencyMs : Date.now() - reqStart,
          classification: 'RETRYABLE UNAVAILABLE',
          retryable: true,
          message,
          attemptedAt: new Date().toISOString(),
          attemptCount: prevAttempts + 1,
        };

        onRecordFailedAttempt(attempt);
        return { ok: false, attempt };
      }

      // Guard against empty model responses even on HTTP 200
      const rawResponse = typeof parsed.rawResponse === 'string' ? parsed.rawResponse.trim() : '';
      if (rawResponse.length === 0) {
        const attempt: FailedEvaluationAttempt = {
          questionId: question.id,
          taskId: task.id,
          modelKey: chosenModelKey,
          modelLabel,
          modelId: typeof parsed.modelId === 'string' ? parsed.modelId : undefined,
          httpStatus: 503,
          code: 'EMPTY_RESPONSE',
          causeCategory: 'response_parsing',
          causeLabel: 'Empty / Unparsed Model Response',
          upstreamStatus: 'EMPTY_TEXT',
          rawError: 'Server returned HTTP 200 with an empty rawResponse string.',
          attemptsMade: typeof parsed.attemptsMade === 'number' ? parsed.attemptsMade : 1,
          retryAfterMs: 2500,
          latencyMs: Date.now() - reqStart,
          classification: 'RETRYABLE UNAVAILABLE',
          retryable: true,
          message:
            'Model returned an empty response. Classified as RETRYABLE UNAVAILABLE — no score was recorded and previous valid results are preserved.',
          attemptedAt: new Date().toISOString(),
          attemptCount: prevAttempts + 1,
        };
        onRecordFailedAttempt(attempt);
        return { ok: false, attempt };
      }

      const verification = verifyAnswerDeterministically(question, rawResponse);

      const run: EvaluationRun = {
        id: `RUN-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        taskId: task.id,
        questionId: question.id,
        visualType: task.type,
        modelKey: typeof parsed.modelKey === 'string' ? parsed.modelKey : chosenModelKey,
        modelLabel: typeof parsed.modelLabel === 'string' ? parsed.modelLabel : modelLabel,
        source: 'live_api',
        rawResponse,
        extractedAnswer: verification.extractedAnswer,
        expectedAnswer: verification.expectedAnswer,
        isCorrect: verification.isCorrect,
        errorDelta: verification.errorDelta,
        errorCategory: verification.errorCategory,
        verificationRule: verification.verificationRule,
        latencyMs: typeof parsed.latencyMs === 'number' ? parsed.latencyMs : Date.now() - reqStart,
        evaluatedAt: new Date().toISOString(),
      };

      onRecordRun(run);
      return { ok: true, run };
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      const detail = isAbort
        ? `Client request timed out after ${Math.round(CLIENT_REQUEST_TIMEOUT_MS / 1000)}s waiting for /api/evaluate.`
        : err instanceof Error && err.message
          ? err.message
          : 'Network interruption while contacting the evaluation server.';

      const attempt: FailedEvaluationAttempt = {
        questionId: question.id,
        taskId: task.id,
        modelKey: chosenModelKey,
        modelLabel,
        httpStatus: isAbort ? 504 : 503,
        code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        causeCategory: isAbort ? 'timeout' : 'model_availability',
        causeLabel: isAbort ? 'Request Timeout (HTTP 504)' : 'Network / Connection Failure',
        upstreamStatus: isAbort ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
        rawError: detail,
        attemptsMade: 1,
        retryAfterMs: 3000,
        latencyMs: Date.now() - reqStart,
        classification: 'RETRYABLE UNAVAILABLE',
        retryable: true,
        message: `${detail} Classified as RETRYABLE UNAVAILABLE — completed evaluations are preserved.`,
        attemptedAt: new Date().toISOString(),
        attemptCount: prevAttempts + 1,
      };

      onRecordFailedAttempt(attempt);
      return { ok: false, attempt };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const handleRunSingleLive = async (overrideModelKey?: string) => {
    if (!activeTask || !activeQuestion || isEvaluating) return;
    const targetModelKey = overrideModelKey ?? modelKey;
    if (overrideModelKey) {
      setModelKey(overrideModelKey);
    }
    setIsEvaluating(true);
    setBatchBanner(null);
    try {
      const outcome = await executeLiveModelSafe(activeTask, activeQuestion, targetModelKey);
      if (!outcome.ok) {
        setBatchBanner({
          tone: 'warning',
          title: `RETRYABLE UNAVAILABLE — ${outcome.attempt.causeLabel}`,
          detail:
            'No result was fabricated and this question was NOT marked Verified Incorrect. Previous completed evaluations remain preserved. You can retry after cooldown, switch models, or continue to another task.',
        });
      }
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleRunBatch = async (
    scope: 'retry_failed_only' | 'untested_in_task' | 'untested_batch'
  ) => {
    if (isEvaluating) return;
    setBatchBanner(null);
    cancelBatchRef.current = false;

    const queue: Array<{ task: VisualTask; question: BenchmarkQuestion }> = [];
    const seen = new Set<string>();
    const enqueue = (task: VisualTask, question: BenchmarkQuestion) => {
      if (!seen.has(question.id)) {
        seen.add(question.id);
        queue.push({ task, question });
      }
    };

    if (scope === 'retry_failed_only') {
      retryableItems.forEach(({ task, question }) => enqueue(task, question));
    } else if (scope === 'untested_in_task' && activeTask) {
      currentTaskUntestedOrRetryable.forEach((q) => enqueue(activeTask, q));
    } else if (scope === 'untested_batch') {
      for (const item of untestedItems) {
        enqueue(item.task, item.question);
        if (queue.length >= 4) break;
      }
    }

    if (queue.length === 0) {
      setBatchBanner({
        tone: 'info',
        title:
          scope === 'retry_failed_only'
            ? 'No Failed or Unavailable Attempts to Retry'
            : 'No Untested Questions in This Scope',
        detail: 'All valid completed evaluations remain preserved.',
      });
      return;
    }

    setIsEvaluating(true);
    let completedCount = 0;
    let unavailableCount = 0;
    let consecutiveUnavailable = 0;
    let pausedEarly = false;
    let authErrorOccurred = false;
    let lastCauseLabel = '';

    try {
      for (let i = 0; i < queue.length; i++) {
        if (cancelBatchRef.current) break;

        // Inter-request pacing delay between consecutive questions prevents burst HTTP 429 rate limits
        if (i > 0) {
          setBatchProgress({
            current: i + 1,
            total: queue.length,
            label: 'Pacing requests to respect API rate limits',
            phase: 'pacing',
          });
          const keepGoing = await sleepWithCancel(BATCH_PACING_DELAY_MS, cancelBatchRef);
          if (!keepGoing) break;
        }

        const item = queue[i];
        setSelectedTaskId(item.task.id);
        setSelectedQuestionId(item.question.id);
        setBatchProgress({
          current: i + 1,
          total: queue.length,
          label: `${item.task.id} · Q${item.task.questions.findIndex((q) => q.id === item.question.id) + 1}`,
          phase: 'evaluating',
        });

        const outcome = await executeLiveModelSafe(item.task, item.question, modelKey);

        if (outcome.ok) {
          completedCount++;
          consecutiveUnavailable = 0;
        } else {
          unavailableCount++;
          lastCauseLabel = outcome.attempt.causeLabel;
          if (outcome.attempt.code === 'AUTH_ERROR') {
            pausedEarly = true;
            authErrorOccurred = true;
            setBatchBanner({
              tone: 'error',
              title: 'RETRYABLE UNAVAILABLE — API Authentication Error',
              detail: outcome.attempt.message,
            });
            break;
          }
          consecutiveUnavailable++;
          if (consecutiveUnavailable >= 2 && i < queue.length - 1) {
            pausedEarly = true;
            break;
          }
        }
      }

      if (unavailableCount > 0 && !authErrorOccurred) {
        const remainingInQueue = Math.max(0, queue.length - completedCount - unavailableCount);
        setBatchBanner({
          tone: 'warning',
          title: pausedEarly
            ? `Batch Paused — RETRYABLE UNAVAILABLE (${lastCauseLabel || 'Service Unavailable'})`
            : `Batch Finished with RETRYABLE UNAVAILABLE (${lastCauseLabel || 'Service Unavailable'})`,
          detail: `${completedCount} valid completed evaluation${completedCount === 1 ? '' : 's'} preserved · ${unavailableCount} classified as RETRYABLE UNAVAILABLE (never marked Verified Incorrect)${remainingInQueue > 0 ? ` · ${remainingInQueue} left untested` : ''}. Wait briefly to retry, switch to Gemini 3.1 Flash Lite, or continue testing other tasks.`,
        });
      } else if (completedCount > 0 && unavailableCount === 0) {
        setBatchBanner({
          tone: 'info',
          title: 'Batch Evaluation Completed',
          detail: `Verified ${completedCount} valid completed evaluation${completedCount === 1 ? '' : 's'} against deterministic ground truth.`,
        });
      }
    } finally {
      setIsEvaluating(false);
      setBatchProgress(null);
      cancelBatchRef.current = false;
    }
  };

  const handleSubmitManual = () => {
    if (!activeTask || !activeQuestion) return;
    const trimmed = manualResponseText.trim();
    if (!trimmed) return;

    const verification = verifyAnswerDeterministically(activeQuestion, trimmed);
    const cleanedName = manualModelName.trim() || 'Manual / External Model';
    const keySlug = cleanedName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const run: EvaluationRun = {
      id: `RUN-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      taskId: activeTask.id,
      questionId: activeQuestion.id,
      visualType: activeTask.type,
      modelKey: `manual-${keySlug}`,
      modelLabel: cleanedName,
      source: 'manual_entry',
      rawResponse: trimmed,
      extractedAnswer: verification.extractedAnswer,
      expectedAnswer: verification.expectedAnswer,
      isCorrect: verification.isCorrect,
      errorDelta: verification.errorDelta,
      errorCategory: verification.errorCategory,
      verificationRule: verification.verificationRule,
      latencyMs: null,
      evaluatedAt: new Date().toISOString(),
    };

    onRecordRun(run);
    setManualResponseText('');
  };

  if (tasks.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
        <p className="text-sm font-semibold text-slate-900">No visual tasks available to test</p>
        <p className="text-xs text-slate-500">
          Generate synthetic charts or geometric scenes in the Task Generator first.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Batch Evaluation Control Strip */}
      <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="batch-model-select" className="text-xs font-semibold text-slate-700">
            Active Model:
          </label>
          <select
            id="batch-model-select"
            value={modelKey}
            onChange={(e) => setModelKey(e.target.value)}
            disabled={isEvaluating}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
          >
            {LIVE_MODEL_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {activeFailedCount > 0 ? (
              <span className="text-amber-700 font-semibold">
                {activeFailedCount} retryable unavailable ·{' '}
              </span>
            ) : null}
            {untestedItems.length} untested
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {batchProgress ? (
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-2 text-xs font-mono tabular-nums text-blue-700">
                {batchProgress.phase === 'pacing' ? (
                  <Clock className="w-3.5 h-3.5" />
                ) : (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>
                  {batchProgress.phase === 'pacing'
                    ? `${batchProgress.label} (${batchProgress.current}/${batchProgress.total})`
                    : `Running ${batchProgress.current}/${batchProgress.total} (${batchProgress.label})`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  cancelBatchRef.current = true;
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap"
              >
                <Square className="w-3 h-3" />
                <span>Stop</span>
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={isEvaluating || activeFailedCount === 0 || cooldownRemainingSec > 0}
                onClick={() => handleRunBatch('retry_failed_only')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-45 ${
                  activeFailedCount > 0
                    ? 'text-amber-950 bg-amber-100 border border-amber-300 hover:bg-amber-200'
                    : 'text-slate-500 bg-white border border-slate-200'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {cooldownRemainingSec > 0 && activeFailedCount > 0
                    ? `Cooldown ${cooldownRemainingSec}s · Retry (${activeFailedCount})`
                    : `Retry Failed / Unavailable Only (${activeFailedCount})`}
                </span>
              </button>
              <button
                type="button"
                disabled={isEvaluating || currentTaskUntestedOrRetryable.length === 0}
                onClick={() => handleRunBatch('untested_in_task')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {currentTaskUntestedOrRetryable.length > 0
                    ? `Run Unfinished in Task (${currentTaskUntestedOrRetryable.length})`
                    : 'Task Complete'}
                </span>
              </button>
              <button
                type="button"
                disabled={isEvaluating || untestedItems.length === 0}
                onClick={() => handleRunBatch('untested_batch')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {untestedItems.length > 0
                    ? `Evaluate Untested (${Math.min(4, untestedItems.length)})`
                    : 'No Untested Left'}
                </span>
              </button>
            </>
          )}
        </div>
      </section>

      {batchBanner && (
        <div
          className={`rounded-xl px-5 py-3.5 text-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 border ${
            batchBanner.tone === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : batchBanner.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {batchBanner.tone === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            ) : batchBanner.tone === 'error' ? (
              <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">{batchBanner.title}</p>
              <p className="opacity-90">{batchBanner.detail}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {batchBanner.tone === 'warning' && activeFailedCount > 0 && !isEvaluating && (
              <button
                type="button"
                disabled={cooldownRemainingSec > 0}
                onClick={() => handleRunBatch('retry_failed_only')}
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {cooldownRemainingSec > 0
                    ? `Retry in ${cooldownRemainingSec}s`
                    : `Retry Failed Only (${activeFailedCount})`}
                </span>
              </button>
            )}
            {batchBanner.tone === 'warning' && nextAvailableTask && !isEvaluating && (
              <button
                type="button"
                onClick={handleContinueToOtherTask}
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 whitespace-nowrap"
              >
                <span>Continue to Other Tasks</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setBatchBanner(null)}
              className="font-medium hover:underline whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Evaluation Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Queue Selector */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Task & Question Queue</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {filteredTasks.length} tasks
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'untested', 'retryable', 'tested'] as FilterStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-1.5 py-1.5 text-[11px] font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'retryable' && activeFailedCount > 0
                    ? `Retry (${activeFailedCount})`
                    : st}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by visual type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as VisualType | 'all')}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Visual Types</option>
              <option value="bar_chart">Bar Charts</option>
              <option value="pie_chart">Pie Charts</option>
              <option value="line_chart">Line Charts</option>
              <option value="geometric_shapes">Geometric Shapes</option>
            </select>
          </div>

          <div className="divide-y divide-slate-200 max-h-[680px] overflow-y-auto">
            {filteredTasks.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {statusFilter === 'retryable'
                  ? 'No RETRYABLE UNAVAILABLE questions.'
                  : 'No tasks match the current filter.'}
              </div>
            ) : (
              filteredTasks.map((task) => {
                const isTaskSelected = activeTask?.id === task.id;
                const testedQCount = task.questions.filter(
                  (q) => (runsByQuestion.get(q.id)?.length ?? 0) > 0
                ).length;
                const taskRetryableCount = task.questions.filter((q) =>
                  Boolean(failedAttempts[q.id])
                ).length;

                return (
                  <div key={task.id} className={isTaskSelected ? 'bg-slate-50/80' : 'bg-white'}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTaskId(task.id);
                        setSelectedQuestionId(task.questions[0]?.id ?? '');
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {task.title}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                          {testedQCount}/{task.questions.length}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {VISUAL_TYPE_LABELS[task.type]} ·{' '}
                        {task.difficulty === 'hard' ? 'Hard' : 'Standard'} ·{' '}
                        {taskRetryableCount > 0 ? (
                          <span className="text-amber-700 font-semibold">
                            {taskRetryableCount} retryable unavailable
                          </span>
                        ) : (
                          <span
                            className={
                              testedQCount === 0
                                ? 'text-amber-700 font-medium'
                                : testedQCount === task.questions.length
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-blue-700 font-medium'
                            }
                          >
                            {testedQCount === 0
                              ? 'Untested'
                              : testedQCount === task.questions.length
                                ? 'All Tested'
                                : 'Partially Tested'}
                          </span>
                        )}
                      </p>
                    </button>

                    {isTaskSelected && (
                      <div className="px-3 pb-3 space-y-1">
                        {task.questions.map((q, idx) => {
                          const qRuns = runsByQuestion.get(q.id) ?? [];
                          const latest = qRuns[0];
                          const failedAttempt = failedAttempts[q.id];
                          const isQActive = activeQuestion?.id === q.id;
                          return (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => setSelectedQuestionId(q.id)}
                              className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-start gap-2.5 transition-colors ${
                                isQActive
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
                              }`}
                            >
                              <span className="mt-0.5 shrink-0">
                                {failedAttempt && !latest ? (
                                  <AlertTriangle
                                    className={`w-3.5 h-3.5 ${isQActive ? 'text-amber-300' : 'text-amber-600'}`}
                                  />
                                ) : !latest ? (
                                  <CircleDashed
                                    className={`w-3.5 h-3.5 ${isQActive ? 'text-amber-300' : 'text-amber-600'}`}
                                  />
                                ) : latest.isCorrect ? (
                                  <CheckCircle2
                                    className={`w-3.5 h-3.5 ${isQActive ? 'text-emerald-300' : 'text-emerald-600'}`}
                                  />
                                ) : (
                                  <XCircle
                                    className={`w-3.5 h-3.5 ${isQActive ? 'text-red-300' : 'text-red-600'}`}
                                  />
                                )}
                              </span>
                              <span className="min-w-0 flex-1 space-y-0.5">
                                <span className="block line-clamp-2">
                                  <span className="font-mono font-medium mr-1.5">Q{idx + 1}</span>
                                  <span>{q.prompt}</span>
                                </span>
                                {failedAttempt && (
                                  <span
                                    className={`block text-[10px] font-semibold ${
                                      isQActive ? 'text-amber-300' : 'text-amber-700'
                                    }`}
                                  >
                                    {latest
                                      ? `Preserved run · Latest: ${failedAttempt.causeLabel}`
                                      : `RETRYABLE UNAVAILABLE · ${failedAttempt.causeLabel}`}
                                  </span>
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Active Evaluation & Verification Panel */}
        {activeTask && activeQuestion && (
          <div className="xl:col-span-8 space-y-6">
            {/* Image + Question */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">{activeTask.title}</h2>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {activeTask.id} · {VISUAL_TYPE_LABELS[activeTask.type]} ·{' '}
                    {SKILL_LABELS[activeQuestion.skill]} ·{' '}
                    {activeQuestionRuns.length > 0
                      ? `Completed (${activeQuestionRuns.length} valid ${activeQuestionRuns.length === 1 ? 'run' : 'runs'})`
                      : activeFailedAttempt
                        ? `RETRYABLE UNAVAILABLE (${activeFailedAttempt.causeLabel})`
                        : 'Untested'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowGroundTruth((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    {showGroundTruth ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide Ground Truth</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Reveal Ground Truth</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onInspectTask(activeTask.id)}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                  >
                    Inspect Raw Spec
                  </button>
                  {nextAvailableTask && (
                    <button
                      type="button"
                      onClick={handleContinueToOtherTask}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
                    >
                      <span>Next Task</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7">
                  <img
                    src={activeTask.imageDataUrl}
                    alt={`${activeTask.title} synthetic visual task`}
                    className="w-full h-auto rounded-lg border border-slate-200 bg-white"
                  />
                </div>

                <div className="lg:col-span-5 space-y-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-500">Visual Reasoning Question</p>
                    <p className="text-base font-semibold text-slate-900 leading-snug">
                      {activeQuestion.prompt}
                    </p>
                    <p className="text-xs text-slate-500">{activeQuestion.answerFormatHint}</p>
                  </div>

                  {showGroundTruth ? (
                    <div className="border-t border-slate-200 pt-4 space-y-2.5">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xs font-medium text-slate-600">
                          Reference Ground Truth
                        </span>
                        <span className="text-base font-mono font-bold text-slate-900 tabular-nums">
                          {activeQuestion.expectedAnswer}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Verification rule:{' '}
                        {activeQuestion.tolerance > 0
                          ? `Numeric within ±${activeQuestion.tolerance}`
                          : 'Exact deterministic match'}
                      </p>
                      <div className="bg-slate-50 rounded-lg p-3 text-[11px] font-mono text-slate-600 space-y-1">
                        <p className="font-sans font-semibold text-slate-700 text-xs mb-1">
                          JavaScript Reference Derivation
                        </p>
                        {activeQuestion.derivationSteps.map((s, idx) => (
                          <p key={idx}>
                            {idx + 1}. {s}
                          </p>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="border-t border-slate-200 pt-4 text-xs text-slate-500">
                      Ground truth is hidden in blind evaluation mode.
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Evaluation Runner: Live Multimodal API vs Independent Manual Entry */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Test & Verify Multimodal Response
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Responses are verified locally in JavaScript. Rate limits, 503s, timeouts, and
                    empty outputs are classified as RETRYABLE UNAVAILABLE.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setEvalMode('live_api')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      evalMode === 'live_api'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Live Multimodal API
                  </button>
                  <button
                    type="button"
                    onClick={() => setEvalMode('manual_entry')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      evalMode === 'manual_entry'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Manual / External Model
                  </button>
                </div>
              </div>

              {evalMode === 'live_api' ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-900">
                      Send synthetic PNG + question to{' '}
                      <span className="font-semibold text-blue-700">
                        {LIVE_MODEL_OPTIONS.find((m) => m.key === modelKey)?.label}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      Actual model output is parsed and checked against{' '}
                      <span className="font-mono text-slate-700">{activeQuestion.id}</span> ground
                      truth without modifying prior valid results on failure.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isEvaluating || cooldownRemainingSec > 0}
                    onClick={() => handleRunSingleLive()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    {isEvaluating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Evaluating...</span>
                      </>
                    ) : cooldownRemainingSec > 0 ? (
                      <>
                        <Clock className="w-4 h-4" />
                        <span>Wait {cooldownRemainingSec}s to Retry</span>
                      </>
                    ) : activeFailedAttempt ? (
                      <>
                        <RefreshCw className="w-4 h-4" />
                        <span>Retry Failed Attempt</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>Run Multimodal Evaluation</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-4 space-y-1.5">
                      <label
                        htmlFor="manual-model-name"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Model or Evaluator Label
                      </label>
                      <input
                        id="manual-model-name"
                        type="text"
                        value={manualModelName}
                        onChange={(e) => setManualModelName(e.target.value)}
                        placeholder="e.g., GPT-4o, Claude, Human"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div className="sm:col-span-8 space-y-1.5">
                      <label
                        htmlFor="manual-response-text"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Model Output to Verify Independently
                      </label>
                      <textarea
                        id="manual-response-text"
                        rows={2}
                        value={manualResponseText}
                        onChange={(e) => setManualResponseText(e.target.value)}
                        placeholder='Paste raw model output (e.g., "The largest bar is Delta. FINAL ANSWER: Delta" or simply "42")'
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  {liveManualPreview && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="font-medium text-slate-700">
                          Live Independent Verifier Preview:{' '}
                          <span
                            className={
                              liveManualPreview.isCorrect
                                ? 'text-emerald-700 font-semibold'
                                : 'text-red-700 font-semibold'
                            }
                          >
                            {liveManualPreview.isCorrect ? 'Verified Correct' : 'Verified Incorrect'}
                          </span>
                        </p>
                        <p className="text-slate-600 font-mono text-[11px]">
                          Extracted "{liveManualPreview.extractedAnswer}" vs Ground Truth "
                          {liveManualPreview.expectedAnswer}" · {liveManualPreview.verificationRule}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!manualResponseText.trim()}
                      onClick={handleSubmitManual}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Verify Independently & Log Result</span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Explicitly Separated Display: Actual Model Output | Ground Truth | Verification Status */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Evaluation Output, Ground Truth & Verification Status
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Actual model output, deterministic ground truth, and independent verification
                    are displayed separately.
                  </p>
                </div>
              </div>

              {/* Dedicated RETRYABLE UNAVAILABLE Diagnostic Panel */}
              {activeFailedAttempt && (
                <div className="px-6 py-5 bg-amber-50 border-b border-amber-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-950">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Status: RETRYABLE UNAVAILABLE</span>
                        <span className="text-amber-700" aria-hidden="true">
                          ·
                        </span>
                        <span>Cause: {activeFailedAttempt.causeLabel}</span>
                      </div>
                      <p className="text-xs text-amber-900 leading-relaxed">
                        {activeFailedAttempt.message}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onClearFailedAttempt(activeQuestion.id)}
                      className="text-xs font-medium text-amber-900 hover:underline whitespace-nowrap shrink-0 self-start"
                    >
                      Clear Flag
                    </button>
                  </div>

                  {/* Structured Upstream API Error Diagnostic Table */}
                  <div className="bg-white border border-amber-200 rounded-lg p-3.5 space-y-2 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums text-[11px]">
                      <div>
                        <p className="font-sans text-[10px] text-slate-500">HTTP Status</p>
                        <p className="font-semibold text-slate-900">
                          {activeFailedAttempt.httpStatus}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-[10px] text-slate-500">Upstream Status</p>
                        <p className="font-semibold text-slate-900 truncate">
                          {activeFailedAttempt.upstreamStatus ?? activeFailedAttempt.code}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-[10px] text-slate-500">Model / Attempts</p>
                        <p className="font-semibold text-slate-900 truncate">
                          {activeFailedAttempt.modelId ?? activeFailedAttempt.modelLabel} (#
                          {activeFailedAttempt.attemptCount})
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-[10px] text-slate-500">Elapsed / Time</p>
                        <p className="font-semibold text-slate-900">
                          {activeFailedAttempt.latencyMs !== null &&
                          activeFailedAttempt.latencyMs !== undefined
                            ? `${activeFailedAttempt.latencyMs}ms · `
                            : ''}
                          {new Date(activeFailedAttempt.attemptedAt).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>

                    {activeFailedAttempt.rawError && (
                      <div className="pt-2 border-t border-slate-100">
                        <p className="text-[10px] font-medium text-slate-500 mb-1">
                          Actual Gemini API Error Detail
                        </p>
                        <p className="font-mono text-[11px] text-slate-700 break-words leading-relaxed">
                          {activeFailedAttempt.rawError}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Safe Recovery Actions: Retry, Switch to Faster Model, or Continue to Other Tasks */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isEvaluating || cooldownRemainingSec > 0}
                      onClick={() => handleRunSingleLive()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {cooldownRemainingSec > 0 ? (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          <span>Safe Retry in {cooldownRemainingSec}s</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry This Question</span>
                        </>
                      )}
                    </button>

                    {modelKey !== 'gemini-3.1-flash-lite' && (
                      <button
                        type="button"
                        disabled={isEvaluating}
                        onClick={() => handleRunSingleLive('gemini-3.1-flash-lite')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-amber-300 rounded-lg hover:bg-amber-100/60 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Try with Gemini 3.1 Flash Lite</span>
                      </button>
                    )}

                    {nextAvailableTask && (
                      <button
                        type="button"
                        onClick={handleContinueToOtherTask}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        <span>Continue Testing Other Tasks</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Three Distinct Columns: 1. Actual Model Output | 2. Ground Truth | 3. Verification Status */}
              <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                {/* Column 1: Actual Model Output */}
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-900">1. Actual Model Output</h4>
                    {latestRun && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        {latestRun.latencyMs !== null ? `${latestRun.latencyMs}ms` : 'Manual'}
                      </span>
                    )}
                  </div>

                  {latestRun ? (
                    <div className="space-y-2.5">
                      <p className="text-[11px] text-slate-500">
                        {activeFailedAttempt ? 'Preserved from ' : ''}
                        {latestRun.modelLabel}
                      </p>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-40 overflow-y-auto">
                        <p className="font-mono text-[11px] text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                          {latestRun.rawResponse}
                        </p>
                      </div>
                      <div className="text-xs flex items-baseline justify-between gap-2 pt-1 border-t border-slate-100">
                        <span className="text-slate-500">Parsed Answer</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {latestRun.extractedAnswer}
                        </span>
                      </div>
                    </div>
                  ) : activeFailedAttempt ? (
                    <div className="space-y-2 text-xs text-amber-900">
                      <p className="font-medium">No valid model output received</p>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Cause: {activeFailedAttempt.causeLabel}. No synthetic answer was fabricated.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Not yet evaluated. Run a live model call or submit a manual model output
                      above.
                    </p>
                  )}
                </div>

                {/* Column 2: Verified Ground Truth */}
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-900">2. Ground Truth</h4>
                    <span className="text-[11px] text-slate-500">Deterministic JS</span>
                  </div>

                  {showGroundTruth || latestRun ? (
                    <div className="space-y-2.5">
                      <p className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
                        {activeQuestion.expectedAnswer}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {activeQuestion.tolerance > 0
                          ? `Tolerance: ±${activeQuestion.tolerance}`
                          : 'Exact match required'}
                      </p>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-[11px] font-mono text-slate-600 space-y-1">
                        {activeQuestion.derivationSteps.map((step, idx) => (
                          <p key={idx}>
                            {idx + 1}. {step}
                          </p>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Hidden while in blind evaluation mode. Toggle “Reveal Ground Truth” above to
                      inspect.
                    </p>
                  )}
                </div>

                {/* Column 3: Independent Verification Status */}
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-900">
                      3. Verification Status
                    </h4>
                    <span className="text-[11px] text-slate-500">Independent Engine</span>
                  </div>

                  {latestRun ? (
                    <div className="space-y-3">
                      <div
                        className={`inline-flex items-center gap-2 text-sm font-semibold ${
                          latestRun.isCorrect ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {latestRun.isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {latestRun.isCorrect ? 'Verified Correct' : 'Verified Incorrect'}
                        </span>
                      </div>

                      {activeFailedAttempt && (
                        <p className="text-[11px] font-medium text-amber-800">
                          Previous completed result preserved · Latest retry:{' '}
                          {activeFailedAttempt.causeLabel}
                        </p>
                      )}

                      <dl className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500">Classification</dt>
                          <dd className="font-medium text-slate-900 text-right">
                            {getErrorCategoryLabel(latestRun.errorCategory)}
                          </dd>
                        </div>
                        {latestRun.errorDelta !== null && (
                          <div className="flex items-center justify-between gap-2">
                            <dt className="text-slate-500">Numeric Delta</dt>
                            <dd className="font-mono tabular-nums text-slate-900">
                              {latestRun.errorDelta >= 0 ? '+' : ''}
                              {latestRun.errorDelta}
                            </dd>
                          </div>
                        )}
                      </dl>

                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-[11px] font-mono text-slate-700 leading-relaxed">
                        {latestRun.verificationRule}
                      </div>

                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        Run {latestRun.id} · {new Date(latestRun.evaluatedAt).toLocaleTimeString()}
                      </p>
                    </div>
                  ) : activeFailedAttempt ? (
                    <div className="space-y-2.5">
                      <div className="inline-flex items-center gap-2 text-sm font-semibold text-amber-800">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>RETRYABLE UNAVAILABLE</span>
                      </div>
                      <p className="text-xs font-medium text-slate-700">
                        Cause: {activeFailedAttempt.causeLabel}
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Not graded as Verified Incorrect and excluded from dashboard accuracy.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="inline-flex items-center gap-2 text-sm font-medium text-amber-700">
                        <CircleDashed className="w-4 h-4 shrink-0" />
                        <span>Untested</span>
                      </div>
                      <p className="text-xs text-slate-500">
                        No completed evaluation has been verified for this question yet.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Preserved Previous Runs List */}
              {activeQuestionRuns.length > 1 && (
                <div className="px-6 py-4 border-t border-slate-200 space-y-2">
                  <p className="text-xs font-semibold text-slate-800">
                    Preserved Earlier Valid Evaluations on This Question (
                    {activeQuestionRuns.length - 1})
                  </p>
                  <div className="divide-y divide-slate-100 text-xs">
                    {activeQuestionRuns.slice(1, 5).map((r) => (
                      <div key={r.id} className="py-2 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2 min-w-0">
                          {r.isCorrect ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                          )}
                          <span className="font-medium text-slate-800 truncate">
                            {r.modelLabel}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-600 truncate">
                            {r.extractedAnswer}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className={r.isCorrect ? 'text-emerald-700' : 'text-red-700'}>
                            {r.isCorrect ? 'Verified Correct' : 'Verified Incorrect'}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                          {r.latencyMs !== null ? `${r.latencyMs}ms` : 'Manual'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
