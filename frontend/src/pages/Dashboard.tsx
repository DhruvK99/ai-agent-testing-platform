import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2, PlaySquare, Plus } from 'lucide-react';
import { getAgents } from '../api/agents';
import { getWorkflows } from '../api/workflows';
import { getAllTestCases } from '../api/testCases';
import { getTestRuns } from '../api/testRuns';
import { Brand } from '../components/ui/Brand';
import { formatDate, runPassRate, statusTone } from '../utils/format';
import type { TestRunSummary } from '../types';

const isActive = (run: TestRunSummary) => run.status === 'queued' || run.status === 'running';

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const [counts, setCounts] = useState({ agents: 0, workflows: 0, testCases: 0 });
  const [runs, setRuns] = useState<TestRunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [agents, workflows, testCases, allRuns] = await Promise.all([
        getAgents(),
        getWorkflows(),
        getAllTestCases(),
        getTestRuns(),
      ]);
      setCounts({
        agents: agents.length,
        workflows: workflows.length,
        testCases: testCases.length,
      });
      setRuns(allRuns);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load test runs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Refresh while a run is active, so the status and counts move without a reload.
  const running = runs.some(isActive);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => { void load(); }, 2000);
    return () => window.clearInterval(timer);
  }, [running, load]);

  const passed = runs.reduce((sum, run) => sum + run.passed_count, 0);
  const failed = runs.reduce((sum, run) => sum + run.failed_count, 0);
  const overallPassRate = passed + failed === 0 ? '—' : `${Math.round((passed / (passed + failed)) * 1000) / 10}%`;

  const stats = [
    { label: 'Agents', value: counts.agents, to: '/agents' },
    { label: 'Workflows', value: counts.workflows, to: '/workflows' },
    { label: 'Test cases', value: counts.testCases, to: '/test-cases' },
    { label: 'Runs', value: runs.length, to: '/' },
    { label: 'Pass rate', value: overallPassRate, to: '/' },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/40 p-6 sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-3">
            <Brand size="lg" />
            <p className="text-sm text-slate-300 max-w-xl">
              Send saved workflows to a real agent, score every answer and keep the run history.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start">
            <Link
              to="/test-cases"
              className="flex items-center gap-1.5 px-3 py-2 text-slate-300 hover:text-white text-xs rounded-lg border border-slate-700 hover:border-slate-500 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Test cases
            </Link>
            <button
              onClick={() => navigate('/test-runs')}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded-lg transition-colors"
            >
              <PlaySquare className="w-3.5 h-3.5" /> New run
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 flex items-start gap-2 text-sm text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            to={stat.to}
            className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 hover:border-slate-700 transition-colors"
          >
            <p className="text-[10px] uppercase tracking-wide text-slate-500">{stat.label}</p>
            <p className="text-xl font-semibold text-white tabular-nums mt-1">
              {loading ? '—' : stat.value}
            </p>
          </Link>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white">Test runs</h2>
          {running && (
            <span className="text-[11px] text-indigo-300 flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" /> Run in progress
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-16 justify-center text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading runs…
          </div>
        ) : runs.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <p className="text-sm text-slate-300">No test runs yet</p>
            <p className="text-xs text-slate-500">Use “New run” to send a saved workflow to an agent.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-medium">Run</th>
                  <th className="px-4 py-3 font-medium">Agent</th>
                  <th className="px-4 py-3 font-medium">Workflow</th>
                  <th className="px-4 py-3 font-medium text-right">Tests</th>
                  <th className="px-4 py-3 font-medium text-right">Pass rate</th>
                  <th className="px-4 py-3 font-medium">Started</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {runs.map((run) => (
                  <tr
                    key={run.id}
                    onClick={() => navigate(`/test-runs/${run.id}`)}
                    className={`hover:bg-slate-800/40 cursor-pointer transition-colors ${
                      isActive(run) ? 'bg-indigo-500/5' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-medium text-white tabular-nums">#{run.id}</td>
                    <td className="px-4 py-3">{run.agent_name}</td>
                    <td className="px-4 py-3 text-slate-400">{run.workflow_name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {isActive(run) && <Loader2 className="w-3 h-3 animate-spin inline-block mr-1.5 align-[-1px]" />}
                      {run.completed_tests}/{run.total_tests}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{runPassRate(run)}</td>
                    <td className="px-4 py-3 text-slate-400">{formatDate(run.created_at)}</td>
                    <td className={`px-4 py-3 ${statusTone(run.status)}`}>
                      <span className={`inline-flex items-center gap-1.5 ${isActive(run) ? 'animate-pulse' : ''}`}>
                        {run.status}
                      </span>
                      {run.error_message && (
                        <span className="block text-[11px] text-rose-300/80 max-w-[260px] truncate" title={run.error_message}>
                          {run.error_message}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
