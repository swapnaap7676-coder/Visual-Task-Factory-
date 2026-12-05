import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CircleDashed,
  Download,
  Eye,
  FlaskConical,
  Layers,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { createVisualTask } from '../lib/factory';
import { downloadJsonFile } from '../lib/storage';
import {
  EvaluationRun,
  VISUAL_TYPE_LABELS,
  VisualTask,
  VisualType,
} from '../types/benchmark';

interface DatasetViewProps {
  tasks: VisualTask[];
  runs: EvaluationRun[];
  onAddTasks: (tasks: VisualTask[]) => void;
  onDeleteTask: (taskId: string) => void;
  onResetStarterSuite: () => void;
  onInspectTask: (taskId: string) => void;
  onEvaluateTask: (taskId: string) => void;
}

type StatusFilter = 'all' | 'tested' | 'untested';

export function DatasetView({
  tasks,
  runs,
  onAddTasks,
  onDeleteTask,
  onResetStarterSuite,
  onInspectTask,
  onEvaluateTask,
}: DatasetViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<VisualType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const runsByTask = useMemo(() => {
    const map = new Map<string, EvaluationRun[]>();
    runs.forEach((r) => {
      const list = map.get(r.taskId) ?? [];
      list.push(r);
      map.set(r.taskId, list);
    });
    return map;
  }, [runs]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (typeFilter !== 'all' && task.type !== typeFilter) return false;
      const taskRuns = runsByTask.get(task.id) ?? [];
      const isTested = taskRuns.length > 0;
      if (statusFilter === 'tested' && !isTested) return false;
      if (statusFilter === 'untested' && isTested) return false;
      if (q) {
        const hay = `${task.id} ${task.title} ${VISUAL_TYPE_LABELS[task.type]} ${task.seed}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, typeFilter, statusFilter, searchQuery, runsByTask]);

  const handleExportDataset = () => {
    const payload = {
      platform: 'Visual Task Factory — Frontier AI Hackathon 2026',
      exportedAt: new Date().toISOString(),
      taskCount: tasks.length,
      questionCount: tasks.reduce((s, t) => s + t.questions.length, 0),
      tasks,
    };
    downloadJsonFile(
      `visual-task-factory-dataset-${new Date().toISOString().slice(0, 10)}.json`,
      payload
    );
  };

  const handleQuickAddSuite = () => {
    const baseSeed = Math.floor(Math.random() * 800000) + 100000;
    const types: VisualType[] = ['bar_chart', 'pie_chart', 'line_chart', 'geometric_shapes'];
    const created = types.map((type, i) =>
      createVisualTask({
        type,
        difficulty: i % 2 === 0 ? 'standard' : 'hard',
        seed: baseSeed + i,
      })
    );
    onAddTasks(created);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Image Dataset Manager</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every visual image remains permanently bound to its structured data spec, questions,
              and deterministic reference answers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleQuickAddSuite}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Add 4 Tasks</span>
            </button>
            <button
              type="button"
              onClick={handleExportDataset}
              disabled={tasks.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={onResetStarterSuite}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Starter Suite</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, task ID, or seed..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filter dataset by visual type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as VisualType | 'all')}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Visual Types ({tasks.length})</option>
              <option value="bar_chart">Bar Charts</option>
              <option value="pie_chart">Pie Charts</option>
              <option value="line_chart">Line Charts</option>
              <option value="geometric_shapes">Geometric Shapes</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'untested', 'tested'] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                    statusFilter === st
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

      {/* Dataset Grid */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">No dataset items match your filters</p>
          <p className="text-xs text-slate-500">
            Adjust your search query or generate new synthetic tasks.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredTasks.map((task) => {
            const taskRuns = runsByTask.get(task.id) ?? [];
            const testedQIds = new Set(taskRuns.map((r) => r.questionId));
            const testedCount = testedQIds.size;
            const correctRuns = taskRuns.filter((r) => r.isCorrect).length;
            const taskAccuracy =
              taskRuns.length > 0 ? Math.round((correctRuns / taskRuns.length) * 100) : null;

            return (
              <article
                key={task.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="bg-slate-50 border-b border-slate-200 p-3">
                  <img
                    src={task.imageDataUrl}
                    alt={`${task.title} synthetic dataset image`}
                    className="w-full h-auto rounded-md border border-slate-200 bg-white"
                  />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        {VISUAL_TYPE_LABELS[task.type]} ·{' '}
                        {task.difficulty === 'hard' ? 'Hard' : 'Standard'}
                      </span>
                      <span className="font-mono tabular-nums">{task.id}</span>
                    </div>

                    <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                      {task.title}
                    </h3>

                    <div className="pt-1 flex items-center justify-between text-xs">
                      {testedCount === 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                          <CircleDashed className="w-3.5 h-3.5" />
                          <span>Untested ({task.questions.length} questions)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium font-mono tabular-nums">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {testedCount}/{task.questions.length} tested · {taskAccuracy}% acc
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectTask(task.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEvaluateTask(task.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        <span>Test</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors"
                      aria-label={`Delete task ${task.id}`}
                      title="Delete task"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
