import type { TestRunSummary } from '../types';

export function formatDate(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

/** Pass rate over decided results only, so errors are not hidden. */
export function runPassRate(run: TestRunSummary): string {
  const decided = run.passed_count + run.failed_count;
  if (decided === 0) return '—';
  return `${Math.round((run.passed_count / decided) * 1000) / 10}%`;
}

/** One text colour per status. Passed is the only green. */
export function statusTone(status: string): string {
  if (status === 'passed' || status === 'completed') return 'text-emerald-300';
  if (status === 'failed') return 'text-rose-300';
  if (status === 'error') return 'text-amber-300';
  if (status === 'queued' || status === 'running') return 'text-sky-300';
  return 'text-slate-400';
}
