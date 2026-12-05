import { useEffect, useMemo, useState } from 'react';
import { FlaskConical, Menu, PlusSquare } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { DatasetView } from './components/DatasetView';
import { EvaluationLabView } from './components/EvaluationLabView';
import { GeneratorView } from './components/GeneratorView';
import { HistoryView } from './components/HistoryView';
import { Sidebar, WorkspaceTab } from './components/Sidebar';
import { TaskDetailModal } from './components/TaskDetailModal';
import { computeBenchmarkAnalytics, isValidCompletedRun } from './lib/analytics';
import { createStarterBenchmarkSuite } from './lib/factory';
import {
  loadStoredFailedAttempts,
  loadStoredRuns,
  loadStoredTasks,
  saveStoredFailedAttempts,
  saveStoredRuns,
  saveStoredTasks,
} from './lib/storage';
import { EvaluationRun, FailedEvaluationAttempt, VisualTask } from './types/benchmark';

const TAB_TITLES: Record<WorkspaceTab, string> = {
  dashboard: 'Dashboard',
  generator: 'Task Generator',
  evaluate: 'Evaluation Lab',
  dataset: 'Dataset Manager',
  history: 'Test History',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [tasks, setTasks] = useState<VisualTask[]>(() => {
    const stored = loadStoredTasks();
    if (stored && stored.length > 0) return stored;
    return createStarterBenchmarkSuite();
  });

  const [runs, setRuns] = useState<EvaluationRun[]>(() => loadStoredRuns());

  const [failedAttempts, setFailedAttempts] = useState<Record<string, FailedEvaluationAttempt>>(
    () => loadStoredFailedAttempts()
  );

  const [evalTarget, setEvalTarget] = useState<{
    taskId: string | null;
    questionId: string | null;
  }>({ taskId: null, questionId: null });

  const [inspectedTaskId, setInspectedTaskId] = useState<string | null>(null);

  useEffect(() => {
    saveStoredTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    saveStoredRuns(runs);
  }, [runs]);

  useEffect(() => {
    saveStoredFailedAttempts(failedAttempts);
  }, [failedAttempts]);

  const analytics = useMemo(() => computeBenchmarkAnalytics(tasks, runs), [tasks, runs]);

  const activeRetryableCount = useMemo(() => {
    const validQIds = new Set<string>();
    tasks.forEach((t) => t.questions.forEach((q) => validQIds.add(q.id)));
    return Object.values(failedAttempts).filter(
      (a) => validQIds.has(a.questionId) && a.retryable
    ).length;
  }, [tasks, failedAttempts]);

  const inspectedTask = useMemo(
    () => (inspectedTaskId ? tasks.find((t) => t.id === inspectedTaskId) ?? null : null),
    [tasks, inspectedTaskId]
  );

  const handleAddTasks = (newTasks: VisualTask[]) => {
    setTasks((prev) => [...newTasks, ...prev]);
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setRuns((prev) => prev.filter((r) => r.taskId !== taskId));
    setFailedAttempts((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((qId) => {
        if (next[qId]?.taskId === taskId) {
          delete next[qId];
        }
      });
      return next;
    });
    if (inspectedTaskId === taskId) {
      setInspectedTaskId(null);
    }
  };

  const handleResetStarterSuite = () => {
    const fresh = createStarterBenchmarkSuite();
    setTasks(fresh);
    setRuns([]);
    setFailedAttempts({});
    setEvalTarget({ taskId: fresh[0]?.id ?? null, questionId: null });
  };

  const handleRecordRun = (run: EvaluationRun) => {
    if (!isValidCompletedRun(run)) return;
    setRuns((prev) => [run, ...prev]);
    // Clear any pending retryable unavailable flag for this question once verified
    setFailedAttempts((prev) => {
      if (!prev[run.questionId]) return prev;
      const next = { ...prev };
      delete next[run.questionId];
      return next;
    });
  };

  const handleRecordFailedAttempt = (attempt: FailedEvaluationAttempt) => {
    setFailedAttempts((prev) => ({
      ...prev,
      [attempt.questionId]: attempt,
    }));
  };

  const handleClearFailedAttempt = (questionId: string) => {
    setFailedAttempts((prev) => {
      if (!prev[questionId]) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleDeleteRun = (runId: string) => {
    setRuns((prev) => prev.filter((r) => r.id !== runId));
  };

  const handleClearHistory = () => {
    setRuns([]);
    setFailedAttempts({});
  };

  const handleNavigateEvaluate = (taskId?: string, questionId?: string) => {
    setEvalTarget({
      taskId: taskId ?? tasks[0]?.id ?? null,
      questionId: questionId ?? null,
    });
    setActiveTab('evaluate');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        totalTasks={analytics.totalTasks}
        testedQuestions={analytics.testedQuestions}
        totalQuestions={analytics.totalQuestions}
        totalRuns={analytics.totalRuns}
        retryableCount={activeRetryableCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb trail on left, at most 2 concise actions on right */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap"
            >
              <span className="text-slate-500 hidden sm:inline">Visual Task Factory</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{TAB_TITLES[activeTab]}</h1>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab !== 'generator' && (
              <button
                type="button"
                onClick={() => setActiveTab('generator')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <PlusSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Generate Task</span>
                <span className="sm:hidden">New</span>
              </button>
            )}
            {activeTab !== 'evaluate' && (
              <button
                type="button"
                onClick={() => handleNavigateEvaluate()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                <span>Evaluation Lab</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-7 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              analytics={analytics}
              tasks={tasks}
              runs={runs}
              retryableAttemptsCount={activeRetryableCount}
              onNavigateEvaluate={handleNavigateEvaluate}
              onNavigateGenerator={() => setActiveTab('generator')}
              onInspectTask={(id) => setInspectedTaskId(id)}
            />
          )}

          {activeTab === 'generator' && (
            <GeneratorView
              latestTask={tasks[0] ?? null}
              onAddTasks={handleAddTasks}
              onEvaluateTask={(taskId) => handleNavigateEvaluate(taskId)}
            />
          )}

          {activeTab === 'evaluate' && (
            <EvaluationLabView
              tasks={tasks}
              runs={runs}
              failedAttempts={failedAttempts}
              initialTaskId={evalTarget.taskId}
              initialQuestionId={evalTarget.questionId}
              onRecordRun={handleRecordRun}
              onRecordFailedAttempt={handleRecordFailedAttempt}
              onClearFailedAttempt={handleClearFailedAttempt}
              onInspectTask={(id) => setInspectedTaskId(id)}
            />
          )}

          {activeTab === 'dataset' && (
            <DatasetView
              tasks={tasks}
              runs={runs}
              onAddTasks={handleAddTasks}
              onDeleteTask={handleDeleteTask}
              onResetStarterSuite={handleResetStarterSuite}
              onInspectTask={(id) => setInspectedTaskId(id)}
              onEvaluateTask={(taskId) => handleNavigateEvaluate(taskId)}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              runs={runs}
              tasks={tasks}
              onDeleteRun={handleDeleteRun}
              onClearHistory={handleClearHistory}
              onInspectTask={(id) => setInspectedTaskId(id)}
            />
          )}
        </main>
      </div>

      <TaskDetailModal
        task={inspectedTask}
        runs={runs}
        failedAttempts={failedAttempts}
        onClose={() => setInspectedTaskId(null)}
        onEvaluateTask={(taskId, questionId) => handleNavigateEvaluate(taskId, questionId)}
      />
    </div>
  );
}
