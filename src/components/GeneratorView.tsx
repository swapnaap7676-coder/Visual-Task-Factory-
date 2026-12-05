import { useState } from 'react';
import {
  Dices,
  FlaskConical,
  Layers,
  Plus,
} from 'lucide-react';
import { createVisualTask } from '../lib/factory';
import {
  DifficultyLevel,
  SKILL_LABELS,
  VISUAL_TYPE_LABELS,
  VisualTask,
  VisualType,
} from '../types/benchmark';
import { SpecTable } from './SpecTable';

interface GeneratorViewProps {
  latestTask: VisualTask | null;
  onAddTasks: (tasks: VisualTask[]) => void;
  onEvaluateTask: (taskId: string) => void;
}

const VISUAL_TYPES: VisualType[] = [
  'bar_chart',
  'pie_chart',
  'line_chart',
  'geometric_shapes',
];

export function GeneratorView({
  latestTask,
  onAddTasks,
  onEvaluateTask,
}: GeneratorViewProps) {
  const [selectedType, setSelectedType] = useState<VisualType>('bar_chart');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('standard');
  const [seedInput, setSeedInput] = useState<string>(() =>
    String(Math.floor(Math.random() * 899999) + 100000)
  );
  const [previewTask, setPreviewTask] = useState<VisualTask | null>(latestTask);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleRandomizeSeed = () => {
    setSeedInput(String(Math.floor(Math.random() * 899999) + 100000));
  };

  const handleGenerateSingle = () => {
    const parsedSeed = parseInt(seedInput, 10);
    const seed = Number.isFinite(parsedSeed) && parsedSeed > 0
      ? parsedSeed
      : Math.floor(Math.random() * 899999) + 100000;

    const newTask = createVisualTask({
      type: selectedType,
      difficulty,
      seed,
    });

    onAddTasks([newTask]);
    setPreviewTask(newTask);
    setSeedInput(String(Math.floor(Math.random() * 899999) + 100000));
    setStatusNotice(
      `Generated ${newTask.id} (${VISUAL_TYPE_LABELS[newTask.type]}) with ${newTask.questions.length} deterministic ground-truth questions. Marked Untested.`
    );
  };

  const handleGenerateBalancedSuite = () => {
    const baseSeed = Math.floor(Math.random() * 800000) + 100000;
    const newTasks = VISUAL_TYPES.map((type, idx) =>
      createVisualTask({
        type,
        difficulty,
        seed: baseSeed + idx,
      })
    );
    onAddTasks(newTasks);
    setPreviewTask(newTasks[0]);
    setStatusNotice(
      `Added balanced 4-task suite (Bar, Pie, Line, Geometric · ${difficulty} mode) totaling ${newTasks.reduce((s, t) => s + t.questions.length, 0)} verifiable questions.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Generator Control Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Synthetic Visual Benchmark Generator
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every generated image is rendered deterministically from a structured spec with
              mathematically calculated reference answers.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateBalancedSuite}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Generate Balanced Suite (+4)</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-end">
          {/* Visual Type Segmented Control */}
          <div className="md:col-span-5 space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Visual Task Type</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
              {VISUAL_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setSelectedType(type)}
                  className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    selectedType === type
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {type === 'geometric_shapes'
                    ? 'Shapes'
                    : VISUAL_TYPE_LABELS[type].replace(' Chart', '')}
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty Mode */}
          <div className="md:col-span-3 space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Difficulty Mode</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setDifficulty('standard')}
                className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  difficulty === 'standard'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Standard
              </button>
              <button
                type="button"
                onClick={() => setDifficulty('hard')}
                className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  difficulty === 'hard'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hard
              </button>
            </div>
          </div>

          {/* Deterministic Seed */}
          <div className="md:col-span-2 space-y-1.5">
            <label htmlFor="seed-input" className="block text-xs font-medium text-slate-700">
              Deterministic Seed
            </label>
            <div className="flex items-center">
              <input
                id="seed-input"
                type="number"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-l-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={handleRandomizeSeed}
                title="Randomize seed"
                className="px-2.5 py-2 border border-l-0 border-slate-300 rounded-r-lg bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                aria-label="Randomize seed"
              >
                <Dices className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Generate CTA */}
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={handleGenerateSingle}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap h-[34px]"
            >
              <Plus className="w-4 h-4" />
              <span>Generate Task</span>
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          {difficulty === 'standard'
            ? 'Standard mode displays numeric value labels on charts and 5–7 geometric objects for exact arithmetic and counting verification.'
            : 'Hard mode hides direct numeric labels on bar, pie, and line charts (requiring visual scale estimation) and renders denser 8–10 object geometric scenes.'}
        </p>

        {statusNotice && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
            {statusNotice}
          </div>
        )}
      </section>

      {/* Active Task Preview & Linked Ground Truth */}
      {previewTask && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{previewTask.title}</h3>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {previewTask.id} · {VISUAL_TYPE_LABELS[previewTask.type]} ·{' '}
                {previewTask.difficulty === 'hard' ? 'Hard' : 'Standard'} · Seed {previewTask.seed}{' '}
                · Status: Untested
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEvaluateTask(previewTask.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>Evaluate This Task</span>
            </button>
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <img
                src={previewTask.imageDataUrl}
                alt={`${previewTask.title} generated benchmark visual`}
                className="w-full h-auto rounded-lg border border-slate-200 bg-white"
              />
              <div className="space-y-2 pt-2">
                <h4 className="text-xs font-semibold text-slate-900">
                  Linked Structured Image Data
                </h4>
                <SpecTable spec={previewTask.spec} />
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Auto-Generated Verifiable Questions ({previewTask.questions.length})
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every answer below is derived deterministically from the image data on the left.
                </p>
              </div>

              <div className="divide-y divide-slate-200 border-t border-slate-200">
                {previewTask.questions.map((q, idx) => (
                  <div key={q.id} className="py-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        <span className="font-mono font-semibold text-slate-700">Q{idx + 1}</span> ·{' '}
                        {SKILL_LABELS[q.skill]}
                      </span>
                      <span className="font-mono tabular-nums">
                        {q.tolerance > 0 ? `±${q.tolerance} tol` : 'Exact'}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900">{q.prompt}</p>
                    <div className="flex items-baseline justify-between text-xs pt-1">
                      <span className="text-slate-500">Verified Reference Answer</span>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        {q.expectedAnswer}
                      </span>
                    </div>
                    <div className="bg-slate-50 rounded-md px-3 py-2 text-[11px] font-mono text-slate-600 space-y-0.5">
                      {q.derivationSteps.map((step, sIdx) => (
                        <p key={sIdx}>
                          {sIdx + 1}. {step}
                        </p>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
