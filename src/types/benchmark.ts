export type VisualType = 'bar_chart' | 'pie_chart' | 'line_chart' | 'geometric_shapes';

export type DifficultyLevel = 'standard' | 'hard';

export type ReasoningSkill =
  | 'extremum'
  | 'arithmetic'
  | 'comparison'
  | 'counting'
  | 'spatial'
  | 'trend'
  | 'lookup';

export type AnswerType = 'number' | 'percentage' | 'text' | 'color_shape' | 'period_pair';

export interface BarDatum {
  label: string;
  value: number;
  color: string;
}

export interface BarChartSpec {
  kind: 'bar_chart';
  title: string;
  yAxisLabel: string;
  unit: string;
  showValueLabels: boolean;
  items: BarDatum[];
}

export interface PieSliceDatum {
  label: string;
  percentage: number;
  color: string;
}

export interface PieChartSpec {
  kind: 'pie_chart';
  title: string;
  showPercentages: boolean;
  slices: PieSliceDatum[];
}

export interface LineSeriesDatum {
  name: string;
  color: string;
  values: number[];
}

export interface LineChartSpec {
  kind: 'line_chart';
  title: string;
  yAxisLabel: string;
  unit: string;
  showValueLabels: boolean;
  xLabels: string[];
  series: LineSeriesDatum[];
}

export type ShapeKind = 'circle' | 'square' | 'triangle' | 'pentagon' | 'hexagon';
export type ShapeColorName = 'Cobalt' | 'Crimson' | 'Emerald' | 'Amber' | 'Slate';

export interface GeometricShapeItem {
  id: string;
  kind: ShapeKind;
  colorName: ShapeColorName;
  colorHex: string;
  cx: number;
  cy: number;
  radius: number;
  area: number;
  sides: number;
}

export interface GeometricShapesSpec {
  kind: 'geometric_shapes';
  title: string;
  canvasWidth: number;
  canvasHeight: number;
  showMidlineGuide: boolean;
  shapes: GeometricShapeItem[];
}

export type VisualSpec = BarChartSpec | PieChartSpec | LineChartSpec | GeometricShapesSpec;

export interface BenchmarkQuestion {
  id: string;
  taskId: string;
  skill: ReasoningSkill;
  prompt: string;
  answerType: AnswerType;
  answerFormatHint: string;
  expectedAnswer: string;
  expectedNumeric?: number;
  acceptedAliases?: string[];
  tolerance: number;
  derivationSteps: string[];
}

export interface VisualTask {
  id: string;
  title: string;
  type: VisualType;
  difficulty: DifficultyLevel;
  seed: number;
  createdAt: string;
  imageDataUrl: string;
  spec: VisualSpec;
  questions: BenchmarkQuestion[];
}

export type ErrorCategory =
  | 'exact_match'
  | 'within_tolerance'
  | 'numeric_drift'
  | 'wrong_category'
  | 'count_mismatch'
  | 'unparseable';

export interface VerificationResult {
  isCorrect: boolean;
  extractedAnswer: string;
  expectedAnswer: string;
  errorDelta: number | null;
  errorCategory: ErrorCategory;
  verificationRule: string;
}

export interface EvaluationRun {
  id: string;
  taskId: string;
  questionId: string;
  visualType: VisualType;
  modelKey: string;
  modelLabel: string;
  source: 'live_api' | 'manual_entry';
  rawResponse: string;
  extractedAnswer: string;
  expectedAnswer: string;
  isCorrect: boolean;
  errorDelta: number | null;
  errorCategory: ErrorCategory;
  verificationRule: string;
  latencyMs: number | null;
  evaluatedAt: string;
}

export type FailedAttemptCode =
  | 'MODEL_UNAVAILABLE'
  | 'EMPTY_RESPONSE'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'AUTH_ERROR'
  | 'API_ERROR';

export type FailureCauseCategory =
  | 'rate_limit'
  | 'model_availability'
  | 'timeout'
  | 'response_parsing'
  | 'auth_error'
  | 'api_error';

export interface FailedEvaluationAttempt {
  questionId: string;
  taskId: string;
  modelKey: string;
  modelLabel: string;
  modelId?: string;
  httpStatus: number;
  code: FailedAttemptCode;
  causeCategory: FailureCauseCategory;
  causeLabel: string;
  upstreamStatus?: string;
  rawError?: string;
  attemptsMade?: number;
  retryAfterMs?: number;
  latencyMs?: number | null;
  classification: 'RETRYABLE UNAVAILABLE';
  retryable: true;
  message: string;
  attemptedAt: string;
  attemptCount: number;
}

export interface ModelOption {
  key: string;
  label: string;
  description: string;
}

export const LIVE_MODEL_OPTIONS: ModelOption[] = [
  {
    key: 'gemini-4-hydrogen-low',
    label: 'Gemini 4 Hydrogen (Fast)',
    description: 'Low-latency multimodal evaluation with fast visual reasoning.',
  },
  {
    key: 'gemini-4-hydrogen-high',
    label: 'Gemini 4 Hydrogen (High Reasoning)',
    description: 'Extended reasoning depth for multi-step visual arithmetic and spatial logic.',
  },
  {
    key: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    description: 'Lightweight baseline model for speed vs. accuracy benchmarking.',
  },
];

export const VISUAL_TYPE_LABELS: Record<VisualType, string> = {
  bar_chart: 'Bar Chart',
  pie_chart: 'Pie Chart',
  line_chart: 'Line Chart',
  geometric_shapes: 'Geometric Shapes',
};

export const SKILL_LABELS: Record<ReasoningSkill, string> = {
  extremum: 'Extremum',
  arithmetic: 'Arithmetic',
  comparison: 'Comparison',
  counting: 'Counting',
  spatial: 'Spatial',
  trend: 'Trend',
  lookup: 'Lookup',
};
