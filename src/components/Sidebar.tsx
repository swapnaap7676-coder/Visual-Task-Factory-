import React from 'react';
import {
  BarChart3,
  Database,
  FlaskConical,
  History,
  PlusSquare,
  X,
} from 'lucide-react';

export type WorkspaceTab = 'dashboard' | 'generator' | 'evaluate' | 'dataset' | 'history';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  totalTasks: number;
  testedQuestions: number;
  totalQuestions: number;
  totalRuns: number;
  retryableCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'generator', label: 'Task Generator', icon: PlusSquare },
  { id: 'evaluate', label: 'Evaluation Lab', icon: FlaskConical },
  { id: 'dataset', label: 'Dataset Manager', icon: Database },
  { id: 'history', label: 'Test History', icon: History },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  totalTasks,
  testedQuestions,
  totalQuestions,
  totalRuns,
  retryableCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const untestedQuestions = Math.max(0, totalQuestions - testedQuestions);

  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-6 h-16 border-b border-slate-200 shrink-0">
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          Visual Task Factory
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-blue-600"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600 ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-5 border-t border-slate-200 space-y-3 text-xs">
        <p className="font-semibold text-slate-900">Benchmark Inventory</p>
        <dl className="space-y-2 text-slate-600">
          <div className="flex items-center justify-between">
            <dt>Visual Tasks</dt>
            <dd className="font-mono tabular-nums font-medium text-slate-900">{totalTasks}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt>Tested Questions</dt>
            <dd className="font-mono tabular-nums font-medium text-emerald-700">
              {testedQuestions}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt>Untested Questions</dt>
            <dd className="font-mono tabular-nums font-medium text-amber-700">
              {untestedQuestions}
            </dd>
          </div>
          {retryableCount > 0 && (
            <div className="flex items-center justify-between">
              <dt>Retryable Unavailable</dt>
              <dd className="font-mono tabular-nums font-medium text-amber-700">
                {retryableCount}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between">
            <dt>Evaluation Runs</dt>
            <dd className="font-mono tabular-nums font-medium text-slate-900">{totalRuns}</dd>
          </div>
        </dl>
        <p className="pt-2 border-t border-slate-100 text-[11px] text-slate-500">
          Frontier AI Hackathon 2026
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-62 shrink-0 h-screen sticky top-0">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 max-w-[80vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
