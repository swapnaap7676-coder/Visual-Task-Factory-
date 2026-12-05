import {
  BarChartSpec,
  DifficultyLevel,
  GeometricShapeItem,
  GeometricShapesSpec,
  LineChartSpec,
  PieChartSpec,
  ShapeColorName,
  ShapeKind,
  VisualSpec,
  VisualTask,
  VisualType,
} from '../types/benchmark';
import { SeededRandom } from './prng';
import { generateDeterministicQuestions } from './questionEngine';
import { renderVisualSpecToDataUrl } from './renderer';

const CHART_PALETTE = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#6366F1'];

const BAR_THEMES = [
  {
    title: 'Regional Compute Throughput',
    yAxisLabel: 'Throughput (TFLOPS)',
    unit: 'TFLOPS',
    categories: ['North', 'South', 'East', 'West', 'Central', 'Coastal'],
  },
  {
    title: 'Sensor Yield by Assembly Line',
    yAxisLabel: 'Units Passed',
    unit: 'units',
    categories: ['Line A', 'Line B', 'Line C', 'Line D', 'Line E', 'Line F'],
  },
  {
    title: 'Quarterly Lab Energy Output',
    yAxisLabel: 'Output (MWh)',
    unit: 'MWh',
    categories: ['Solar', 'Wind', 'Hydro', 'Geo', 'Battery', 'Grid'],
  },
  {
    title: 'Inference Latency by Cluster',
    yAxisLabel: 'Latency (ms)',
    unit: 'ms',
    categories: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'],
  },
];

const PIE_THEMES = [
  {
    title: 'Training Compute Allocation',
    segments: ['Vision', 'Language', 'Audio', 'Robotics', 'Simulations', 'Eval'],
  },
  {
    title: 'Benchmark Error Distribution',
    segments: ['Counting', 'Arithmetic', 'Spatial', 'Trend', 'Lookup', 'Formatting'],
  },
  {
    title: 'Data Pipeline Storage Share',
    segments: ['Raw Images', 'Annotations', 'Embeddings', 'Checkpoints', 'Logs', 'Backups'],
  },
  {
    title: 'Fleet Battery Consumption',
    segments: ['Navigation', 'Perception', 'Actuators', 'Comms', 'Cooling', 'Idle'],
  },
];

const LINE_THEMES = [
  {
    title: 'Model Validation Score Trajectory',
    yAxisLabel: 'Score (pts)',
    unit: 'pts',
    xLabels: ['Epoch 1', 'Epoch 2', 'Epoch 3', 'Epoch 4', 'Epoch 5', 'Epoch 6'],
    seriesNames: ['Model A', 'Baseline B'],
  },
  {
    title: 'Monthly Request Throughput',
    yAxisLabel: 'Requests (k/min)',
    unit: 'k/min',
    xLabels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'],
    seriesNames: ['Cluster Primary', 'Cluster Reserve'],
  },
  {
    title: 'Thermal Chamber Response Curve',
    yAxisLabel: 'Temperature (C)',
    unit: 'C',
    xLabels: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'],
    seriesNames: ['Sensor Core', 'Ambient Ref'],
  },
];

const SHAPE_COLORS: Array<{ name: ShapeColorName; hex: string }> = [
  { name: 'Cobalt', hex: '#2563EB' },
  { name: 'Crimson', hex: '#DC2626' },
  { name: 'Emerald', hex: '#16A34A' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Slate', hex: '#475569' },
];

const SHAPE_KINDS: Array<{ kind: ShapeKind; sides: number }> = [
  { kind: 'circle', sides: 0 },
  { kind: 'square', sides: 4 },
  { kind: 'triangle', sides: 3 },
  { kind: 'pentagon', sides: 5 },
  { kind: 'hexagon', sides: 6 },
];

function computeShapeArea(kind: ShapeKind, radius: number): number {
  switch (kind) {
    case 'circle':
      return Math.PI * radius * radius;
    case 'square': {
      const side = radius * 0.88 * 2;
      return side * side;
    }
    case 'triangle': {
      const r = radius * 1.12;
      return (3 * Math.sqrt(3) * r * r) / 4;
    }
    case 'pentagon': {
      const r = radius * 1.04;
      return (5 / 2) * r * r * Math.sin((2 * Math.PI) / 5);
    }
    case 'hexagon': {
      const r = radius * 1.04;
      return (3 * Math.sqrt(3) * r * r) / 2;
    }
  }
}

function buildBarChartSpec(rng: SeededRandom, difficulty: DifficultyLevel): BarChartSpec {
  const theme = rng.pick(BAR_THEMES);
  const count = difficulty === 'hard' ? 6 : rng.int(4, 5);
  const labels = theme.categories.slice(0, count);
  // Unique values guarantee unambiguous argmax, argmin, and second-highest
  const values = rng.uniqueInts(count, 14, 98, 2);

  return {
    kind: 'bar_chart',
    title: theme.title,
    yAxisLabel: theme.yAxisLabel,
    unit: theme.unit,
    showValueLabels: difficulty === 'standard',
    items: labels.map((label, idx) => ({
      label,
      value: values[idx],
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    })),
  };
}

function buildPieChartSpec(rng: SeededRandom, difficulty: DifficultyLevel): PieChartSpec {
  const theme = rng.pick(PIE_THEMES);
  const count = difficulty === 'hard' ? 5 : 4;
  const labels = theme.segments.slice(0, count);

  // Build strictly unique integer percentages summing to 100
  const templates4 = [
    [42, 26, 19, 13],
    [38, 29, 21, 12],
    [45, 24, 18, 13],
    [36, 28, 22, 14],
    [41, 27, 20, 12],
  ];
  const templates5 = [
    [34, 24, 18, 14, 10],
    [32, 25, 19, 15, 9],
    [36, 23, 17, 13, 11],
    [31, 26, 20, 14, 9],
  ];

  const baseWeights = rng.shuffle(rng.pick(count === 5 ? templates5 : templates4));

  return {
    kind: 'pie_chart',
    title: theme.title,
    showPercentages: difficulty === 'standard',
    slices: labels.map((label, idx) => ({
      label,
      percentage: baseWeights[idx],
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    })),
  };
}

function buildLineChartSpec(rng: SeededRandom, difficulty: DifficultyLevel): LineChartSpec {
  const theme = rng.pick(LINE_THEMES);
  const n = theme.xLabels.length;

  // Generate primary values with unique maximum and unique largest step increase
  let primaryValues: number[] = [];
  for (let attempt = 0; attempt < 30; attempt++) {
    const candidate = rng.uniqueInts(n, 16, 96, 2);
    const deltas = candidate.slice(0, -1).map((v, i) => candidate[i + 1] - v);
    const maxDelta = Math.max(...deltas);
    const maxDeltaCount = deltas.filter((d) => d === maxDelta).length;
    if (maxDelta > 0 && maxDeltaCount === 1) {
      primaryValues = candidate;
      break;
    }
  }
  if (primaryValues.length === 0) {
    primaryValues = [22, 34, 62, 54, 78, 70].slice(0, n);
  }

  const series: LineChartSpec['series'] = [
    {
      name: theme.seriesNames[0],
      color: '#2563EB',
      values: primaryValues,
    },
  ];

  if (difficulty === 'hard' || rng.next() > 0.4) {
    const secondaryValues = primaryValues.map((v) => {
      const offset = rng.int(-22, 22);
      const adjusted = Math.max(10, Math.min(98, v + (offset === 0 ? 8 : offset)));
      return adjusted === v ? adjusted + 6 : adjusted;
    });
    series.push({
      name: theme.seriesNames[1],
      color: '#D97706',
      values: secondaryValues,
    });
  }

  return {
    kind: 'line_chart',
    title: theme.title,
    yAxisLabel: theme.yAxisLabel,
    unit: theme.unit,
    showValueLabels: difficulty === 'standard',
    xLabels: theme.xLabels,
    series,
  };
}

function buildGeometricShapesSpec(
  rng: SeededRandom,
  difficulty: DifficultyLevel
): GeometricShapesSpec {
  const canvasWidth = 720;
  const canvasHeight = 480;
  const midX = canvasWidth / 2;
  const count = difficulty === 'hard' ? rng.int(8, 10) : rng.int(5, 7);

  const shapes: GeometricShapeItem[] = [];

  // Place one clearly largest hero shape first so largest-area question is unambiguous
  const heroRadius = 42;
  const heroKindObj = rng.pick(SHAPE_KINDS);
  const heroColor = rng.pick(SHAPE_COLORS);

  const tryPlace = (radius: number, preferSide?: 'left' | 'right'): { cx: number; cy: number } | null => {
    const minY = 90 + radius;
    const maxY = 408 - radius;
    const pad = 16;

    for (let tries = 0; tries < 180; tries++) {
      const side = preferSide ?? (rng.next() < 0.5 ? 'left' : 'right');
      // Keep shapes clearly away from the midline x=360 so left/right classification is 100% unambiguous
      const minX = side === 'left' ? 48 + radius : midX + 20 + radius;
      const maxX = side === 'left' ? midX - 20 - radius : canvasWidth - 48 - radius;
      if (minX >= maxX) continue;

      const cx = rng.int(Math.ceil(minX), Math.floor(maxX));
      const cy = rng.int(Math.ceil(minY), Math.floor(maxY));

      const overlaps = shapes.some((other) => {
        const dx = cx - other.cx;
        const dy = cy - other.cy;
        const minDist = radius * 1.15 + other.radius * 1.15 + pad;
        return dx * dx + dy * dy < minDist * minDist;
      });

      if (!overlaps) {
        return { cx, cy };
      }
    }
    return null;
  };

  const heroPos = tryPlace(heroRadius);
  if (heroPos) {
    shapes.push({
      id: 'S1',
      kind: heroKindObj.kind,
      sides: heroKindObj.sides,
      colorName: heroColor.name,
      colorHex: heroColor.hex,
      cx: heroPos.cx,
      cy: heroPos.cy,
      radius: heroRadius,
      area: computeShapeArea(heroKindObj.kind, heroRadius),
    });
  }

  for (let i = 1; i < count; i++) {
    // Keep other shapes strictly smaller in area than hero shape
    const radius = rng.int(17, 29);
    const kindObj = rng.pick(SHAPE_KINDS);
    const colorObj = rng.pick(SHAPE_COLORS);
    const pos = tryPlace(radius);
    if (!pos) continue;

    const area = computeShapeArea(kindObj.kind, radius);
    shapes.push({
      id: `S${shapes.length + 1}`,
      kind: kindObj.kind,
      sides: kindObj.sides,
      colorName: colorObj.name,
      colorHex: colorObj.hex,
      cx: pos.cx,
      cy: pos.cy,
      radius,
      area,
    });
  }

  // Ensure the hero shape is strictly largest by at least 20% area margin
  if (shapes.length >= 2) {
    const othersMaxArea = Math.max(...shapes.slice(1).map((s) => s.area));
    if (shapes[0].area < othersMaxArea * 1.2) {
      shapes[0].radius = 45;
      shapes[0].area = computeShapeArea(shapes[0].kind, 45);
    }
  }

  return {
    kind: 'geometric_shapes',
    title:
      difficulty === 'hard'
        ? 'Dense Geometric Spatial Reasoning Scene'
        : 'Geometric Shape Counting & Spatial Scene',
    canvasWidth,
    canvasHeight,
    showMidlineGuide: true,
    shapes,
  };
}

export interface CreateTaskOptions {
  type: VisualType;
  difficulty: DifficultyLevel;
  seed?: number;
}

export function createVisualTask(options: CreateTaskOptions): VisualTask {
  const seed = options.seed ?? Math.floor(Math.random() * 899999) + 100000;
  const rng = new SeededRandom(seed);
  const taskId = `VTF-${options.type.slice(0, 3).toUpperCase()}-${seed}`;

  let spec: VisualSpec;
  switch (options.type) {
    case 'bar_chart':
      spec = buildBarChartSpec(rng, options.difficulty);
      break;
    case 'pie_chart':
      spec = buildPieChartSpec(rng, options.difficulty);
      break;
    case 'line_chart':
      spec = buildLineChartSpec(rng, options.difficulty);
      break;
    case 'geometric_shapes':
      spec = buildGeometricShapesSpec(rng, options.difficulty);
      break;
  }

  const imageDataUrl = renderVisualSpecToDataUrl(spec);
  const questions = generateDeterministicQuestions(taskId, spec);

  return {
    id: taskId,
    title: spec.title,
    type: options.type,
    difficulty: options.difficulty,
    seed,
    createdAt: new Date().toISOString(),
    imageDataUrl,
    spec,
    questions,
  };
}

/**
 * Generates an initial balanced 8-task starter suite (2 of each visual type, 32 verifiable questions).
 * All tasks start genuinely UNTESTED so dashboard metrics strictly reflect real user evaluations.
 */
export function createStarterBenchmarkSuite(): VisualTask[] {
  const starterConfigs: CreateTaskOptions[] = [
    { type: 'bar_chart', difficulty: 'standard', seed: 202601 },
    { type: 'pie_chart', difficulty: 'standard', seed: 202602 },
    { type: 'line_chart', difficulty: 'standard', seed: 202603 },
    { type: 'geometric_shapes', difficulty: 'standard', seed: 202604 },
    { type: 'bar_chart', difficulty: 'hard', seed: 202605 },
    { type: 'pie_chart', difficulty: 'hard', seed: 202606 },
    { type: 'line_chart', difficulty: 'hard', seed: 202607 },
    { type: 'geometric_shapes', difficulty: 'hard', seed: 202608 },
  ];

  return starterConfigs.map((cfg) => createVisualTask(cfg));
}
