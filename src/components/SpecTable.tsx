import { VisualSpec } from '../types/benchmark';

interface SpecTableProps {
  spec: VisualSpec;
}

export function SpecTable({ spec }: SpecTableProps) {
  if (spec.kind === 'bar_chart') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 pr-4 font-medium">Category</th>
              <th className="py-2 pl-4 font-medium text-right">Value ({spec.unit})</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {spec.items.map((item) => (
              <tr key={item.label} className="hover:bg-slate-50">
                <td className="py-2 pr-4 font-medium text-slate-900 flex items-center gap-2">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </td>
                <td className="py-2 pl-4 text-right font-mono tabular-nums text-slate-800">
                  {item.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (spec.kind === 'pie_chart') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 pr-4 font-medium">Segment</th>
              <th className="py-2 pl-4 font-medium text-right">Share (%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {spec.slices.map((slice) => (
              <tr key={slice.label} className="hover:bg-slate-50">
                <td className="py-2 pr-4 font-medium text-slate-900 flex items-center gap-2">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <span>{slice.label}</span>
                </td>
                <td className="py-2 pl-4 text-right font-mono tabular-nums text-slate-800">
                  {slice.percentage}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (spec.kind === 'line_chart') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 pr-3 font-medium">Period</th>
              {spec.series.map((s) => (
                <th key={s.name} className="py-2 px-3 font-medium text-right whitespace-nowrap">
                  {s.name} ({spec.unit})
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {spec.xLabels.map((label, idx) => (
              <tr key={label} className="hover:bg-slate-50">
                <td className="py-2 pr-3 font-medium text-slate-900">{label}</td>
                {spec.series.map((s) => (
                  <td
                    key={s.name}
                    className="py-2 px-3 text-right font-mono tabular-nums text-slate-800"
                  >
                    {s.values[idx]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Geometric shapes
  const midX = spec.canvasWidth / 2;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-200 text-slate-500">
            <th className="py-2 pr-3 font-medium">ID</th>
            <th className="py-2 px-3 font-medium">Object</th>
            <th className="py-2 px-3 font-medium text-right">Center (x, y)</th>
            <th className="py-2 px-3 font-medium text-right">Area (px²)</th>
            <th className="py-2 pl-3 font-medium text-right">Region</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {spec.shapes.map((s) => (
            <tr key={s.id} className="hover:bg-slate-50">
              <td className="py-2 pr-3 font-mono tabular-nums text-slate-500">{s.id}</td>
              <td className="py-2 px-3 font-medium text-slate-900 flex items-center gap-2">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: s.colorHex }}
                  aria-hidden="true"
                />
                <span>
                  {s.colorName} {s.kind}
                </span>
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                ({Math.round(s.cx)}, {Math.round(s.cy)})
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                {Math.round(s.area)}
              </td>
              <td className="py-2 pl-3 text-right text-slate-600">
                {s.cx < midX ? 'Left' : 'Right'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
