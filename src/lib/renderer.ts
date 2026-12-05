import {
  BarChartSpec,
  GeometricShapeItem,
  GeometricShapesSpec,
  LineChartSpec,
  PieChartSpec,
  VisualSpec,
} from '../types/benchmark';

const CANVAS_W = 720;
const CANVAS_H = 480;

function createCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D rendering context.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  return [canvas, ctx];
}

function niceAxisMax(maxVal: number): { top: number; step: number } {
  if (maxVal <= 20) return { top: 20, step: 5 };
  if (maxVal <= 50) return { top: 50, step: 10 };
  if (maxVal <= 100) return { top: 100, step: 20 };
  if (maxVal <= 120) return { top: 120, step: 20 };
  if (maxVal <= 150) return { top: 150, step: 30 };
  if (maxVal <= 200) return { top: 200, step: 40 };
  const top = Math.ceil(maxVal / 50) * 50;
  return { top, step: top / 5 };
}

function drawFrameAndTitle(ctx: CanvasRenderingContext2D, title: string, subtitle?: string) {
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, CANVAS_W - 2, CANVAS_H - 2);

  ctx.fillStyle = '#0F172A';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 32, 24);

  if (subtitle) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(subtitle, CANVAS_W - 32, 28);
  }
}

function renderBarChart(spec: BarChartSpec): string {
  const [canvas, ctx] = createCanvas();
  drawFrameAndTitle(
    ctx,
    spec.title,
    spec.showValueLabels ? `Unit: ${spec.unit}` : `Scale Reading · ${spec.unit}`
  );

  const margin = { top: 76, right: 36, bottom: 72, left: 74 };
  const plotW = CANVAS_W - margin.left - margin.right;
  const plotH = CANVAS_H - margin.top - margin.bottom;

  const maxData = Math.max(...spec.items.map((i) => i.value));
  const { top, step } = niceAxisMax(maxData);

  // Horizontal gridlines & Y ticks
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = '500 12px "IBM Plex Mono", monospace';

  for (let v = 0; v <= top; v += step) {
    const y = margin.top + plotH - (v / top) * plotH;
    ctx.strokeStyle = v === 0 ? '#94A3B8' : '#E2E8F0';
    ctx.lineWidth = v === 0 ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(margin.left, y);
    ctx.lineTo(margin.left + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.fillText(String(v), margin.left - 12, y);
  }

  // Y axis label
  ctx.save();
  ctx.translate(22, margin.top + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#475569';
  ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(spec.yAxisLabel, 0, 0);
  ctx.restore();

  // Bars
  const count = spec.items.length;
  const slotW = plotW / count;
  const barW = Math.min(72, slotW * 0.56);

  spec.items.forEach((item, idx) => {
    const barH = (item.value / top) * plotH;
    const x = margin.left + idx * slotW + (slotW - barW) / 2;
    const y = margin.top + plotH - barH;

    // Bar body with crisp top corners
    const r = 5;
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.moveTo(x, y + barH);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.lineTo(x + barW - r, y);
    ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
    ctx.lineTo(x + barW, y + barH);
    ctx.closePath();
    ctx.fill();

    // Optional numeric label
    if (spec.showValueLabels) {
      ctx.fillStyle = '#0F172A';
      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(item.value), x + barW / 2, y - 7);
    }

    // X category label
    ctx.fillStyle = '#1E293B';
    ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(item.label, x + barW / 2, margin.top + plotH + 14);
  });

  return canvas.toDataURL('image/png');
}

function renderPieChart(spec: PieChartSpec): string {
  const [canvas, ctx] = createCanvas();
  drawFrameAndTitle(ctx, spec.title, 'Total = 100%');

  const cx = 248;
  const cy = 262;
  const radius = 152;
  let startAngle = -Math.PI / 2;

  spec.slices.forEach((slice) => {
    const sweep = (slice.percentage / 100) * Math.PI * 2;
    const endAngle = startAngle + sweep;
    const midAngle = startAngle + sweep / 2;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = slice.color;
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Label percentage inside slice if large enough and enabled
    if (spec.showPercentages && slice.percentage >= 8) {
      const labelR = radius * 0.64;
      const lx = cx + Math.cos(midAngle) * labelR;
      const ly = cy + Math.sin(midAngle) * labelR;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${slice.percentage}%`, lx, ly);
    }

    startAngle = endAngle;
  });

  // Clean Legend panel on the right
  const legendX = 456;
  let legendY = 128;

  ctx.fillStyle = '#475569';
  ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Segments', legendX, legendY - 26);

  spec.slices.forEach((slice) => {
    ctx.fillStyle = slice.color;
    ctx.fillRect(legendX, legendY + 2, 14, 14);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(slice.label, legendX + 24, legendY);

    if (spec.showPercentages) {
      ctx.fillStyle = '#334155';
      ctx.font = '500 13px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${slice.percentage}%`, CANVAS_W - 36, legendY + 1);
    }

    // Subtle divider
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(legendX, legendY + 28);
    ctx.lineTo(CANVAS_W - 36, legendY + 28);
    ctx.stroke();

    legendY += 40;
  });

  return canvas.toDataURL('image/png');
}

function renderLineChart(spec: LineChartSpec): string {
  const [canvas, ctx] = createCanvas();
  drawFrameAndTitle(
    ctx,
    spec.title,
    spec.showValueLabels ? `Unit: ${spec.unit}` : `Axis Reading · ${spec.unit}`
  );

  const margin = { top: 84, right: 44, bottom: 72, left: 74 };
  const plotW = CANVAS_W - margin.left - margin.right;
  const plotH = CANVAS_H - margin.top - margin.bottom;

  const allVals = spec.series.flatMap((s) => s.values);
  const maxData = Math.max(...allVals);
  const { top, step } = niceAxisMax(maxData);

  // Horizontal gridlines & Y ticks
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = '500 12px "IBM Plex Mono", monospace';

  for (let v = 0; v <= top; v += step) {
    const y = margin.top + plotH - (v / top) * plotH;
    ctx.strokeStyle = v === 0 ? '#94A3B8' : '#E2E8F0';
    ctx.lineWidth = v === 0 ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(margin.left, y);
    ctx.lineTo(margin.left + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.fillText(String(v), margin.left - 12, y);
  }

  // Vertical dashed guides & X labels
  const n = spec.xLabels.length;
  const xAt = (idx: number) => margin.left + (idx / Math.max(1, n - 1)) * plotW;
  const yAt = (val: number) => margin.top + plotH - (val / top) * plotH;

  spec.xLabels.forEach((lbl, idx) => {
    const x = xAt(idx);
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, margin.top);
    ctx.lineTo(x, margin.top + plotH);
    ctx.stroke();

    ctx.fillStyle = '#1E293B';
    ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(lbl, x, margin.top + plotH + 14);
  });

  // Y axis label
  ctx.save();
  ctx.translate(22, margin.top + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#475569';
  ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(spec.yAxisLabel, 0, 0);
  ctx.restore();

  // Legend at top-left above plot
  let lx = margin.left;
  spec.series.forEach((series) => {
    ctx.fillStyle = series.color;
    ctx.fillRect(lx, 56, 16, 4);
    ctx.fillStyle = '#334155';
    ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(series.name, lx + 22, 58);
    lx += ctx.measureText(series.name).width + 48;
  });

  // Lines & Data markers
  spec.series.forEach((series, sIdx) => {
    ctx.strokeStyle = series.color;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    series.values.forEach((val, idx) => {
      const x = xAt(idx);
      const y = yAt(val);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    series.values.forEach((val, idx) => {
      const x = xAt(idx);
      const y = yAt(val);

      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = series.color;
      ctx.stroke();

      if (spec.showValueLabels) {
        ctx.fillStyle = series.color;
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        const offset = sIdx === 0 ? -12 : 16;
        ctx.textBaseline = sIdx === 0 ? 'bottom' : 'top';
        ctx.fillText(String(val), x, y + offset);
      }
    });
  });

  return canvas.toDataURL('image/png');
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotationOffset: number
) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const angle = rotationOffset + (i * 2 * Math.PI) / sides;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawShape(ctx: CanvasRenderingContext2D, shape: GeometricShapeItem) {
  ctx.fillStyle = shape.colorHex;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;

  if (shape.kind === 'circle') {
    ctx.beginPath();
    ctx.arc(shape.cx, shape.cy, shape.radius, 0, Math.PI * 2);
    ctx.closePath();
  } else if (shape.kind === 'square') {
    const half = shape.radius * 0.88;
    ctx.beginPath();
    ctx.rect(shape.cx - half, shape.cy - half, half * 2, half * 2);
    ctx.closePath();
  } else if (shape.kind === 'triangle') {
    drawPolygon(ctx, shape.cx, shape.cy, shape.radius * 1.12, 3, -Math.PI / 2);
  } else if (shape.kind === 'pentagon') {
    drawPolygon(ctx, shape.cx, shape.cy, shape.radius * 1.04, 5, -Math.PI / 2);
  } else {
    drawPolygon(ctx, shape.cx, shape.cy, shape.radius * 1.04, 6, 0);
  }

  ctx.fill();
  ctx.stroke();
}

function renderGeometricShapes(spec: GeometricShapesSpec): string {
  const [canvas, ctx] = createCanvas();
  drawFrameAndTitle(ctx, spec.title, `${spec.canvasWidth}x${spec.canvasHeight} Coordinate Field`);

  // Subtle coordinate grid in scene bounds
  const fieldTop = 64;
  const fieldBottom = 424;
  const fieldLeft = 32;
  const fieldRight = CANVAS_W - 32;

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(fieldLeft, fieldTop, fieldRight - fieldLeft, fieldBottom - fieldTop);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(fieldLeft, fieldTop, fieldRight - fieldLeft, fieldBottom - fieldTop);

  // Subtle gridlines
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  for (let gx = fieldLeft + 60; gx < fieldRight; gx += 60) {
    ctx.beginPath();
    ctx.moveTo(gx, fieldTop);
    ctx.lineTo(gx, fieldBottom);
    ctx.stroke();
  }
  for (let gy = fieldTop + 60; gy < fieldBottom; gy += 60) {
    ctx.beginPath();
    ctx.moveTo(fieldLeft, gy);
    ctx.lineTo(fieldRight, gy);
    ctx.stroke();
  }

  // Optional vertical midline reference for left/right spatial queries
  if (spec.showMidlineGuide) {
    const midX = CANVAS_W / 2;
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(midX, fieldTop);
    ctx.lineTo(midX, fieldBottom);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#64748B';
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('LEFT HALF', fieldLeft + 10, fieldTop + 8);
    ctx.textAlign = 'right';
    ctx.fillText('RIGHT HALF', fieldRight - 10, fieldTop + 8);
  }

  // Draw all shapes
  spec.shapes.forEach((shape) => drawShape(ctx, shape));

  // Color Key strip at bottom so exact color names are unambiguous
  const colorKey: Array<{ name: string; hex: string }> = [
    { name: 'Cobalt', hex: '#2563EB' },
    { name: 'Crimson', hex: '#DC2626' },
    { name: 'Emerald', hex: '#16A34A' },
    { name: 'Amber', hex: '#D97706' },
    { name: 'Slate', hex: '#475569' },
  ];

  let kx = fieldLeft;
  const ky = 442;
  ctx.fillStyle = '#64748B';
  ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Color Key:', kx, ky + 7);
  kx += 72;

  colorKey.forEach((c) => {
    ctx.fillStyle = c.hex;
    ctx.fillRect(kx, ky + 1, 12, 12);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1;
    ctx.strokeRect(kx, ky + 1, 12, 12);
    ctx.fillStyle = '#334155';
    ctx.font = '500 12px "IBM Plex Mono", monospace';
    ctx.fillText(c.name, kx + 18, ky + 7);
    kx += ctx.measureText(c.name).width + 38;
  });

  return canvas.toDataURL('image/png');
}

export function renderVisualSpecToDataUrl(spec: VisualSpec): string {
  switch (spec.kind) {
    case 'bar_chart':
      return renderBarChart(spec);
    case 'pie_chart':
      return renderPieChart(spec);
    case 'line_chart':
      return renderLineChart(spec);
    case 'geometric_shapes':
      return renderGeometricShapes(spec);
  }
}
