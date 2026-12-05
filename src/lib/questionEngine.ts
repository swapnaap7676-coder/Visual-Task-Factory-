import {
  BarChartSpec,
  BenchmarkQuestion,
  GeometricShapesSpec,
  LineChartSpec,
  PieChartSpec,
  ShapeColorName,
  ShapeKind,
  VisualSpec,
} from '../types/benchmark';

const COLOR_SYNONYMS: Record<ShapeColorName, string[]> = {
  Cobalt: ['cobalt', 'blue'],
  Crimson: ['crimson', 'red'],
  Emerald: ['emerald', 'green'],
  Amber: ['amber', 'orange', 'yellow'],
  Slate: ['slate', 'gray', 'grey', 'charcoal'],
};

function generateBarChartQuestions(taskId: string, spec: BarChartSpec): BenchmarkQuestion[] {
  const items = spec.items;
  const sortedDesc = [...items].sort((a, b) => b.value - a.value);
  const highest = sortedDesc[0];
  const lowest = sortedDesc[sortedDesc.length - 1];

  // Question 1: Argmax
  const q1: BenchmarkQuestion = {
    id: `${taskId}-q1`,
    taskId,
    skill: 'extremum',
    prompt: 'Which category has the highest value in this bar chart?',
    answerType: 'text',
    answerFormatHint: 'Return only the exact category name shown on the horizontal axis.',
    expectedAnswer: highest.label,
    tolerance: 0,
    derivationSteps: [
      `Inspect all bar values: ${items.map((i) => `${i.label}=${i.value}`).join(', ')}.`,
      `Compute max(values) = ${highest.value}.`,
      `Unique argmax category = "${highest.label}".`,
    ],
  };

  // Question 2: Exact difference between highest and lowest (or two distinct bars)
  const diff = highest.value - lowest.value;
  const numericTolerance = spec.showValueLabels ? 0 : 4;
  const q2: BenchmarkQuestion = {
    id: `${taskId}-q2`,
    taskId,
    skill: 'arithmetic',
    prompt: `What is the exact difference between "${highest.label}" and "${lowest.label}" (in ${spec.unit})?`,
    answerType: 'number',
    answerFormatHint: `Return only a single number (in ${spec.unit}).`,
    expectedAnswer: String(diff),
    expectedNumeric: diff,
    tolerance: numericTolerance,
    derivationSteps: [
      `Read value("${highest.label}") = ${highest.value} ${spec.unit}.`,
      `Read value("${lowest.label}") = ${lowest.value} ${spec.unit}.`,
      `Compute difference: ${highest.value} - ${lowest.value} = ${diff}.`,
      numericTolerance > 0
        ? `Unlabeled bar tolerance applied: ±${numericTolerance}.`
        : 'Exact match required (direct labels displayed).',
    ],
  };

  // Question 3: Threshold counting
  const meanRaw = items.reduce((acc, i) => acc + i.value, 0) / items.length;
  // Pick a clean integer threshold that doesn't equal any bar value to avoid boundary ambiguity
  let threshold = Math.round(meanRaw / 5) * 5;
  while (items.some((i) => i.value === threshold)) {
    threshold += 2;
  }
  const aboveItems = items.filter((i) => i.value > threshold);
  const q3: BenchmarkQuestion = {
    id: `${taskId}-q3`,
    taskId,
    skill: 'counting',
    prompt: `How many categories have a value strictly greater than ${threshold} ${spec.unit}?`,
    answerType: 'number',
    answerFormatHint: 'Return only an integer count.',
    expectedAnswer: String(aboveItems.length),
    expectedNumeric: aboveItems.length,
    tolerance: 0,
    derivationSteps: [
      `Filter bars where value > ${threshold}.`,
      `Matching categories: ${aboveItems.length > 0 ? aboveItems.map((i) => `${i.label} (${i.value})`).join(', ') : 'none'}.`,
      `Count = ${aboveItems.length}.`,
    ],
  };

  // Question 4: Total sum across all categories (or second highest if unlabeled)
  if (spec.showValueLabels) {
    const total = items.reduce((acc, i) => acc + i.value, 0);
    const q4: BenchmarkQuestion = {
      id: `${taskId}-q4`,
      taskId,
      skill: 'arithmetic',
      prompt: `What is the total sum of all categories combined (in ${spec.unit})?`,
      answerType: 'number',
      answerFormatHint: 'Return only the total numeric sum.',
      expectedAnswer: String(total),
      expectedNumeric: total,
      tolerance: 0,
      derivationSteps: [
        `Sum all category values: ${items.map((i) => i.value).join(' + ')}.`,
        `Total = ${total} ${spec.unit}.`,
      ],
    };
    return [q1, q2, q3, q4];
  } else {
    const secondHighest = sortedDesc[1];
    const q4: BenchmarkQuestion = {
      id: `${taskId}-q4`,
      taskId,
      skill: 'comparison',
      prompt: 'Which category has the second-highest value in this bar chart?',
      answerType: 'text',
      answerFormatHint: 'Return only the exact category name.',
      expectedAnswer: secondHighest.label,
      tolerance: 0,
      derivationSteps: [
        `Sort bars descending: ${sortedDesc.map((i) => `${i.label} (${i.value})`).join(' > ')}.`,
        `Second-highest category = "${secondHighest.label}".`,
      ],
    };
    return [q1, q2, q3, q4];
  }
}

function generatePieChartQuestions(taskId: string, spec: PieChartSpec): BenchmarkQuestion[] {
  const slices = spec.slices;
  const sortedDesc = [...slices].sort((a, b) => b.percentage - a.percentage);
  const largest = sortedDesc[0];
  const smallest = sortedDesc[sortedDesc.length - 1];
  const second = sortedDesc[1];

  const q1: BenchmarkQuestion = {
    id: `${taskId}-q1`,
    taskId,
    skill: 'extremum',
    prompt: 'Which segment accounts for the largest share of this pie chart?',
    answerType: 'text',
    answerFormatHint: 'Return only the exact segment name from the legend.',
    expectedAnswer: largest.label,
    tolerance: 0,
    derivationSteps: [
      `Inspect all segment shares: ${slices.map((s) => `${s.label}=${s.percentage}%`).join(', ')}.`,
      `Maximum share is ${largest.percentage}% at "${largest.label}".`,
    ],
  };

  const q2: BenchmarkQuestion = {
    id: `${taskId}-q2`,
    taskId,
    skill: 'extremum',
    prompt: 'Which segment accounts for the smallest share of this pie chart?',
    answerType: 'text',
    answerFormatHint: 'Return only the exact segment name from the legend.',
    expectedAnswer: smallest.label,
    tolerance: 0,
    derivationSteps: [
      `Inspect all segment shares: ${slices.map((s) => `${s.label}=${s.percentage}%`).join(', ')}.`,
      `Minimum share is ${smallest.percentage}% at "${smallest.label}".`,
    ],
  };

  const combined = largest.percentage + second.percentage;
  const pctTol = spec.showPercentages ? 0 : 4;
  const q3: BenchmarkQuestion = {
    id: `${taskId}-q3`,
    taskId,
    skill: 'arithmetic',
    prompt: `What is the combined percentage share of "${largest.label}" and "${second.label}"?`,
    answerType: 'percentage',
    answerFormatHint: 'Return only the percentage number (e.g., 54%).',
    expectedAnswer: `${combined}%`,
    expectedNumeric: combined,
    tolerance: pctTol,
    derivationSteps: [
      `Share("${largest.label}") = ${largest.percentage}%.`,
      `Share("${second.label}") = ${second.percentage}%.`,
      `Sum: ${largest.percentage}% + ${second.percentage}% = ${combined}%.`,
    ],
  };

  const diffPct = largest.percentage - smallest.percentage;
  const q4: BenchmarkQuestion = {
    id: `${taskId}-q4`,
    taskId,
    skill: 'comparison',
    prompt: `By how many percentage points does "${largest.label}" exceed "${smallest.label}"?`,
    answerType: 'percentage',
    answerFormatHint: 'Return only the numeric difference in percentage points (e.g., 22%).',
    expectedAnswer: `${diffPct}%`,
    expectedNumeric: diffPct,
    tolerance: pctTol,
    derivationSteps: [
      `Share("${largest.label}") = ${largest.percentage}%.`,
      `Share("${smallest.label}") = ${smallest.percentage}%.`,
      `Difference: ${largest.percentage} - ${smallest.percentage} = ${diffPct} percentage points.`,
    ],
  };

  return [q1, q2, q3, q4];
}

function generateLineChartQuestions(taskId: string, spec: LineChartSpec): BenchmarkQuestion[] {
  const primary = spec.series[0];
  const labels = spec.xLabels;
  const vals = primary.values;

  let maxIdx = 0;
  for (let i = 1; i < vals.length; i++) {
    if (vals[i] > vals[maxIdx]) maxIdx = i;
  }

  const q1: BenchmarkQuestion = {
    id: `${taskId}-q1`,
    taskId,
    skill: 'extremum',
    prompt: `In which period does "${primary.name}" reach its maximum value?`,
    answerType: 'text',
    answerFormatHint: 'Return only the exact horizontal-axis period label.',
    expectedAnswer: labels[maxIdx],
    tolerance: 0,
    derivationSteps: [
      `Primary series "${primary.name}" values: ${labels.map((l, i) => `${l}=${vals[i]}`).join(', ')}.`,
      `Maximum value = ${vals[maxIdx]} at period "${labels[maxIdx]}".`,
    ],
  };

  const netChange = vals[vals.length - 1] - vals[0];
  const tol = spec.showValueLabels ? 0 : 4;
  const q2: BenchmarkQuestion = {
    id: `${taskId}-q2`,
    taskId,
    skill: 'trend',
    prompt: `What is the net change in "${primary.name}" from ${labels[0]} to ${labels[labels.length - 1]} (last minus first, in ${spec.unit})?`,
    answerType: 'number',
    answerFormatHint: 'Return only a signed number (use minus sign if it decreased).',
    expectedAnswer: String(netChange),
    expectedNumeric: netChange,
    tolerance: tol,
    derivationSteps: [
      `Start value at ${labels[0]} = ${vals[0]}.`,
      `End value at ${labels[labels.length - 1]} = ${vals[vals.length - 1]}.`,
      `Net change = ${vals[vals.length - 1]} - ${vals[0]} = ${netChange}.`,
    ],
  };

  // Steepest single-step increase
  let bestStepIdx = 0;
  let bestDelta = -Infinity;
  for (let i = 0; i < vals.length - 1; i++) {
    const d = vals[i + 1] - vals[i];
    if (d > bestDelta) {
      bestDelta = d;
      bestStepIdx = i;
    }
  }
  const pairCanonical = `${labels[bestStepIdx]} to ${labels[bestStepIdx + 1]}`;
  const q3: BenchmarkQuestion = {
    id: `${taskId}-q3`,
    taskId,
    skill: 'trend',
    prompt: `Between which two consecutive periods did "${primary.name}" experience its largest single-step increase?`,
    answerType: 'period_pair',
    answerFormatHint: `Return the two periods formatted as "<Period A> to <Period B>" (e.g., "${labels[0]} to ${labels[1]}").`,
    expectedAnswer: pairCanonical,
    acceptedAliases: [
      `${labels[bestStepIdx]}-${labels[bestStepIdx + 1]}`,
      `${labels[bestStepIdx]} - ${labels[bestStepIdx + 1]}`,
      `${labels[bestStepIdx]} -> ${labels[bestStepIdx + 1]}`,
      `${labels[bestStepIdx]}→${labels[bestStepIdx + 1]}`,
      `${labels[bestStepIdx]} and ${labels[bestStepIdx + 1]}`,
    ],
    tolerance: 0,
    derivationSteps: [
      `Compute consecutive deltas for "${primary.name}": ${vals
        .slice(0, -1)
        .map((v, i) => `${labels[i]}→${labels[i + 1]}: ${vals[i + 1] - v >= 0 ? '+' : ''}${vals[i + 1] - v}`)
        .join(', ')}.`,
      `Largest step increase = ${bestDelta >= 0 ? '+' : ''}${bestDelta} from "${pairCanonical}".`,
    ],
  };

  if (spec.series.length > 1) {
    const secondary = spec.series[1];
    let higherCount = 0;
    const higherLabels: string[] = [];
    for (let i = 0; i < labels.length; i++) {
      if (primary.values[i] > secondary.values[i]) {
        higherCount++;
        higherLabels.push(labels[i]);
      }
    }
    const q4: BenchmarkQuestion = {
      id: `${taskId}-q4`,
      taskId,
      skill: 'comparison',
      prompt: `In how many periods is "${primary.name}" strictly higher than "${secondary.name}"?`,
      answerType: 'number',
      answerFormatHint: 'Return only an integer count.',
      expectedAnswer: String(higherCount),
      expectedNumeric: higherCount,
      tolerance: 0,
      derivationSteps: [
        `Compare pairwise across ${labels.length} periods: ${labels
          .map((l, i) => `${l}(${primary.values[i]} vs ${secondary.values[i]})`)
          .join(', ')}.`,
        `Periods where "${primary.name}" > "${secondary.name}": ${higherLabels.length > 0 ? higherLabels.join(', ') : 'none'}.`,
        `Count = ${higherCount}.`,
      ],
    };
    return [q1, q2, q3, q4];
  } else {
    const midIdx = Math.floor(labels.length / 2);
    const val = vals[midIdx];
    const q4: BenchmarkQuestion = {
      id: `${taskId}-q4`,
      taskId,
      skill: 'lookup',
      prompt: `What is the value of "${primary.name}" at period ${labels[midIdx]} (in ${spec.unit})?`,
      answerType: 'number',
      answerFormatHint: 'Return only the numeric value.',
      expectedAnswer: String(val),
      expectedNumeric: val,
      tolerance: tol,
      derivationSteps: [
        `Locate period "${labels[midIdx]}" (index ${midIdx}) on the horizontal axis.`,
        `Exact value = ${val} ${spec.unit}.`,
      ],
    };
    return [q1, q2, q3, q4];
  }
}

function generateGeometricQuestions(
  taskId: string,
  spec: GeometricShapesSpec
): BenchmarkQuestion[] {
  const shapes = spec.shapes;
  const totalCount = shapes.length;

  // Question 1: Total count
  const q1: BenchmarkQuestion = {
    id: `${taskId}-q1`,
    taskId,
    skill: 'counting',
    prompt: 'How many total geometric shapes are present inside the coordinate field?',
    answerType: 'number',
    answerFormatHint: 'Return only an integer count (do not count the color key legend).',
    expectedAnswer: String(totalCount),
    expectedNumeric: totalCount,
    tolerance: 0,
    derivationSteps: [
      `Enumerate generated non-overlapping shapes: ${shapes.map((s) => `${s.colorName} ${s.kind}`).join(', ')}.`,
      `Total count = ${totalCount}.`,
    ],
  };

  // Question 2: Count of a specific shape kind that appears at least once
  const kindCounts = new Map<ShapeKind, number>();
  shapes.forEach((s) => kindCounts.set(s.kind, (kindCounts.get(s.kind) ?? 0) + 1));
  const sortedKinds = [...kindCounts.entries()].sort((a, b) => b[1] - a[1]);
  const targetKind = sortedKinds[0][0];
  const targetKindCount = sortedKinds[0][1];
  const pluralKind = `${targetKind}s`;

  const q2: BenchmarkQuestion = {
    id: `${taskId}-q2`,
    taskId,
    skill: 'counting',
    prompt: `How many ${pluralKind} appear inside the coordinate field?`,
    answerType: 'number',
    answerFormatHint: 'Return only an integer count.',
    expectedAnswer: String(targetKindCount),
    expectedNumeric: targetKindCount,
    tolerance: 0,
    derivationSteps: [
      `Filter shapes where kind === "${targetKind}".`,
      `Matched IDs: ${shapes
        .filter((s) => s.kind === targetKind)
        .map((s) => `${s.id} (${s.colorName})`)
        .join(', ')}.`,
      `Count = ${targetKindCount}.`,
    ],
  };

  // Question 3: Largest shape by exact computed geometric area
  const sortedByArea = [...shapes].sort((a, b) => b.area - a.area);
  const largest = sortedByArea[0];
  const canonicalColorShape = `${largest.colorName} ${largest.kind}`;
  const aliases = COLOR_SYNONYMS[largest.colorName].map((c) => `${c} ${largest.kind}`);

  const q3: BenchmarkQuestion = {
    id: `${taskId}-q3`,
    taskId,
    skill: 'extremum',
    prompt: 'What is the color and shape of the largest geometric object by area?',
    answerType: 'color_shape',
    answerFormatHint: 'Return "<Color> <shape>" using the color key (e.g., "Cobalt circle").',
    expectedAnswer: canonicalColorShape,
    acceptedAliases: aliases,
    tolerance: 0,
    derivationSteps: [
      `Compute geometric area for every object: ${sortedByArea
        .slice(0, 4)
        .map((s) => `${s.colorName} ${s.kind}=${Math.round(s.area)}px²`)
        .join(', ')}.`,
      `Unique largest object = "${canonicalColorShape}" (${Math.round(largest.area)}px²).`,
    ],
  };

  // Question 4: Spatial left-half count (all shapes are placed clearly left or right of midX)
  const midX = spec.canvasWidth / 2;
  const leftShapes = shapes.filter((s) => s.cx < midX);
  const q4: BenchmarkQuestion = {
    id: `${taskId}-q4`,
    taskId,
    skill: 'spatial',
    prompt: 'How many geometric shapes are located in the LEFT HALF of the coordinate field?',
    answerType: 'number',
    answerFormatHint: 'Return only an integer count.',
    expectedAnswer: String(leftShapes.length),
    expectedNumeric: leftShapes.length,
    tolerance: 0,
    derivationSteps: [
      `Midline x = ${midX}px.`,
      `Filter shapes with center cx < ${midX}: ${leftShapes
        .map((s) => `${s.colorName} ${s.kind} (cx=${Math.round(s.cx)})`)
        .join(', ') || 'none'}.`,
      `Left-half count = ${leftShapes.length}.`,
    ],
  };

  return [q1, q2, q3, q4];
}

export function generateDeterministicQuestions(
  taskId: string,
  spec: VisualSpec
): BenchmarkQuestion[] {
  switch (spec.kind) {
    case 'bar_chart':
      return generateBarChartQuestions(taskId, spec);
    case 'pie_chart':
      return generatePieChartQuestions(taskId, spec);
    case 'line_chart':
      return generateLineChartQuestions(taskId, spec);
    case 'geometric_shapes':
      return generateGeometricQuestions(taskId, spec);
  }
}
