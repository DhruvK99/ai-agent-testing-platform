import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  GitFork,
  FileCode,
  PlaySquare,
  TrendingUp,
  Plus,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { getAgents } from '../api/agents';
import { getWorkflows } from '../api/workflows';
import { getAllTestCases } from '../api/testCases';
import { getTestRuns } from '../api/testRuns';
import { formatDate, runPassRate, statusTone } from '../utils/format';
import type { Agent, TestCase, TestRunSummary, Workflow } from '../types';

const isActive = (run: TestRunSummary) => run.status === 'queued' || run.status === 'running';

/** Local calendar day as YYYY-MM-DD, so the trend buckets match the viewer's clock. */
const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const dayKey = (value: string | null) => {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return localDay(parsed);
};

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [runs, setRuns] = useState<TestRunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [agentList, workflowList, testCaseList, runList] = await Promise.all([
        getAgents(),
        getWorkflows(),
        getAllTestCases(),
        getTestRuns(),
      ]);
      setAgents(agentList);
      setWorkflows(workflowList);
      setTestCases(testCaseList);
      setRuns(runList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Refresh while a run is active, so the rows and counts move without a reload.
  const running = runs.some(isActive);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => { void load(); }, 2000);
    return () => window.clearInterval(timer);
  }, [running, load]);

  const passed = runs.reduce((sum, run) => sum + run.passed_count, 0);
  const failed = runs.reduce((sum, run) => sum + run.failed_count, 0);
  const decisions = passed + failed;
  const passRate = decisions === 0 ? '—' : `${Math.round((passed / decisions) * 1000) / 10}%`;
  const resultsRun = runs.reduce((sum, run) => sum + run.completed_tests, 0);

  const metrics = [
    {
      title: 'Total Agents',
      value: agents.length,
      subtext: 'Connected endpoints',
      icon: Bot,
      color: 'from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30',
      to: '/agents',
    },
    {
      title: 'Workflows',
      value: workflows.length,
      subtext: 'Saved flows',
      icon: GitFork,
      color: 'from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30',
      to: '/workflows',
    },
    {
      title: 'Test Cases',
      value: testCases.length,
      subtext: 'Across all workflows',
      icon: FileCode,
      color: 'from-purple-500/20 to-pink-500/20 text-purple-400 border-purple-500/30',
      to: '/test-cases',
    },
    {
      title: 'Results',
      value: resultsRun,
      subtext: 'Tests finished',
      icon: PlaySquare,
      color: 'from-amber-500/20 to-orange-500/20 text-amber-400 border-amber-500/30',
      to: '/results',
    },
    {
      title: 'Pass Rate',
      value: passRate,
      subtext: 'Over decided results',
      icon: TrendingUp,
      color: 'from-indigo-500/20 to-violet-500/20 text-indigo-400 border-indigo-500/30',
      to: '/results',
    },
  ];

  const testCaseCounts: Record<number, number> = {};
  for (const testCase of testCases) {
    testCaseCounts[testCase.workflow_id] = (testCaseCounts[testCase.workflow_id] ?? 0) + 1;
  }

  // Real pass rate for each of the last 7 days that has decided results.
  const trend = Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - (6 - index));
    const key = localDay(day);
    const dayRuns = runs.filter((run) => dayKey(run.created_at) === key);
    const dayPassed = dayRuns.reduce((sum, run) => sum + run.passed_count, 0);
    const dayFailed = dayRuns.reduce((sum, run) => sum + run.failed_count, 0);
    const dayDecisions = dayPassed + dayFailed;
    return {
      label: day.toLocaleDateString(undefined, { weekday: 'short' }),
      rate: dayDecisions === 0 ? null : Math.round((dayPassed / dayDecisions) * 100),
      hasRuns: dayRuns.length > 0,
    };
  });
  const trendHasData = trend.some((item) => item.rate !== null);

  return (
    <div className="space-y-6">
      {/* Header and quick actions */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-400 mt-1">
            Monitor your agents, workflows, test suites and evaluation results.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => navigate('/agents')}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 text-xs font-medium rounded-lg border border-slate-700/70 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add Agent
          </button>
          <button
            onClick={() => navigate('/workflows')}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 text-xs font-medium rounded-lg border border-slate-700/70 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Create Workflow
          </button>
          <button
            onClick={() => navigate('/test-cases')}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 text-xs font-medium rounded-lg border border-slate-700/70 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Create Test Case
          </button>
          <button
            onClick={() => navigate('/test-runs')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded-lg transition-colors"
          >
            <PlaySquare className="w-3.5 h-3.5" /> Run Test Suite
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 flex items-start gap-2 text-sm text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Metric cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <button
              key={metric.title}
              onClick={() => navigate(metric.to)}
              className="p-5 rounded-xl bg-slate-900/70 border border-slate-800/80 hover:border-slate-700/80 transition-colors text-left"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{metric.title}</span>
                <div className={`p-2 rounded-lg bg-gradient-to-br border ${metric.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-white tracking-tight tabular-nums">
                  {loading ? '…' : metric.value}
                </div>
                <span className="text-[11px] text-slate-500">{metric.subtext}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Agents, workflows and test suites side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-semibold text-white">Agents</h2>
            </div>
            <span className="text-[11px] text-slate-500 tabular-nums">{loading ? '…' : agents.length}</span>
          </div>
          {agents.length === 0 ? (
            <p className="px-5 py-8 text-xs text-slate-500">{loading ? 'Loading…' : 'No agents yet.'}</p>
          ) : (
            <ul className="divide-y divide-slate-800/60">
              {agents.slice(0, 5).map((agent) => (
                <li key={agent.id}>
                  <button
                    onClick={() => navigate('/agents')}
                    className="w-full px-5 py-2.5 text-left hover:bg-slate-800/40 transition-colors"
                  >
                    <span className="block text-xs font-medium text-slate-200 truncate">{agent.name}</span>
                    <span className="block text-[11px] text-slate-500 truncate">{agent.endpoint}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitFork className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">Workflows</h2>
            </div>
            <span className="text-[11px] text-slate-500 tabular-nums">{loading ? '…' : workflows.length}</span>
          </div>
          {workflows.length === 0 ? (
            <p className="px-5 py-8 text-xs text-slate-500">{loading ? 'Loading…' : 'No workflows yet.'}</p>
          ) : (
            <ul className="divide-y divide-slate-800/60">
              {workflows.slice(0, 5).map((workflow) => (
                <li key={workflow.id}>
                  <button
                    onClick={() => navigate(`/workflows/${workflow.id}`)}
                    className="w-full px-5 py-2.5 text-left hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-medium text-slate-200 truncate">{workflow.name}</span>
                    <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                      {testCaseCounts[workflow.id] ?? 0} tests
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileCode className="w-4 h-4 text-purple-400" />
              <h2 className="text-sm font-semibold text-white">Test cases</h2>
            </div>
            <span className="text-[11px] text-slate-500 tabular-nums">{loading ? '…' : testCases.length}</span>
          </div>
          {testCases.length === 0 ? (
            <p className="px-5 py-8 text-xs text-slate-500">{loading ? 'Loading…' : 'No test cases yet.'}</p>
          ) : (
            <ul className="divide-y divide-slate-800/60">
              {testCases.slice(0, 5).map((testCase) => (
                <li key={testCase.id}>
                  <button
                    onClick={() => navigate('/test-cases')}
                    className="w-full px-5 py-2.5 text-left hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-medium text-slate-200 truncate">{testCase.name}</span>
                    {testCase.difficulty && (
                      <span className="text-[10px] text-slate-500 shrink-0">{testCase.difficulty}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Recent runs and trend */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl bg-slate-900/70 border border-slate-800/80 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-white">Recent Test Runs</h2>
              {running && (
                <span className="text-[11px] text-indigo-300 flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin" /> Run in progress
                </span>
              )}
            </div>
            <button
              onClick={() => navigate('/results')}
              className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
            >
              View all results <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-16 justify-center text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading runs…
            </div>
          ) : runs.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm text-slate-300">No test runs yet</p>
              <p className="text-xs text-slate-500">Use “Run Test Suite” to send a saved workflow to an agent.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] border-b border-slate-800/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Test Run</th>
                    <th className="px-4 py-2.5 font-medium">Agent</th>
                    <th className="px-4 py-2.5 font-medium">Workflow</th>
                    <th className="px-4 py-2.5 font-medium text-center">Tests</th>
                    <th className="px-4 py-2.5 font-medium text-center">Passed</th>
                    <th className="px-4 py-2.5 font-medium text-center">Failed</th>
                    <th className="px-4 py-2.5 font-medium text-right">Pass Rate</th>
                    <th className="px-4 py-2.5 font-medium text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {runs.slice(0, 8).map((run) => {
                    const rate = run.passed_count + run.failed_count === 0
                      ? 0
                      : Math.round((run.passed_count / (run.passed_count + run.failed_count)) * 100);
                    return (
                      <tr
                        key={run.id}
                        onClick={() => navigate(`/test-runs/${run.id}`)}
                        className={`hover:bg-slate-800/40 cursor-pointer transition-colors ${
                          isActive(run) ? 'bg-indigo-500/5' : ''
                        }`}
                      >
                        <td className="px-4 py-3 font-medium text-white tabular-nums">#{run.id}</td>
                        <td className="px-4 py-3 truncate max-w-[140px]">{run.agent_name}</td>
                        <td className="px-4 py-3 text-slate-400 truncate max-w-[140px]">{run.workflow_name}</td>
                        <td className="px-4 py-3 text-center tabular-nums">
                          {isActive(run) && <Loader2 className="w-3 h-3 animate-spin inline-block mr-1.5 align-[-1px]" />}
                          {run.completed_tests}/{run.total_tests}
                        </td>
                        <td className="px-4 py-3 text-center text-emerald-400 font-semibold tabular-nums">{run.passed_count}</td>
                        <td className="px-4 py-3 text-center text-rose-400 font-semibold tabular-nums">{run.failed_count}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-12 bg-slate-800 rounded-full h-1.5 overflow-hidden">
                              <div
                                className={`h-full ${
                                  rate >= 90 ? 'bg-emerald-400' : rate >= 50 ? 'bg-amber-400' : 'bg-rose-400'
                                }`}
                                style={{ width: `${rate}%` }}
                              />
                            </div>
                            <span className="font-semibold tabular-nums">{runPassRate(run)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border inline-flex items-center gap-1 ${
                              isActive(run)
                                ? 'bg-sky-500/10 text-sky-300 border-sky-500/20 animate-pulse'
                                : run.status === 'completed'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                : 'bg-rose-500/10 text-rose-300 border-rose-500/20'
                            }`}
                          >
                            {isActive(run) ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className={`w-3 h-3 ${statusTone(run.status)}`} />
                            )}
                            {run.status}
                          </span>
                          <span className="block text-[10px] text-slate-500 mt-0.5">{formatDate(run.created_at)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Pass Rate, Last 7 Days</h2>
            </div>

            <div className="h-44 w-full flex items-end justify-between gap-2 pt-6 pb-2 px-2">
              {trend.map((item, index) => (
                <div key={`${item.label}-${index}`} className="flex-1 flex flex-col items-center gap-2 group relative">
                  <div className="absolute -top-8 bg-slate-950 border border-slate-700 text-[10px] px-2 py-1 rounded text-white opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 whitespace-nowrap">
                    {item.label}: {item.rate === null ? 'no results' : `${item.rate}%`}
                  </div>
                  <div className="w-full bg-slate-800/80 rounded-t h-28 flex items-end overflow-hidden p-0.5">
                    {item.rate !== null && (
                      <div
                        className="w-full bg-gradient-to-t from-indigo-600 to-purple-500 rounded-t transition-all duration-500 group-hover:brightness-125"
                        style={{ height: `${Math.max(item.rate, 4)}%` }}
                      />
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">{item.label}</span>
                </div>
              ))}
            </div>
            {!loading && !trendHasData && (
              <p className="text-[11px] text-slate-500">No decided results in the last 7 days.</p>
            )}
            <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/60">
              <span>Overall: <strong className="text-white">{passRate}</strong></span>
              <span>Decided: <strong className="text-white">{decisions}</strong></span>
            </div>
          </div>

          <button
            onClick={() => navigate('/state-leakage')}
            className="w-full text-left p-4 rounded-xl bg-gradient-to-br from-amber-500/10 via-slate-900 to-slate-900 border border-amber-500/30 hover:border-amber-500/50 transition-colors space-y-2 group"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/30">
                Analysis Feature
              </span>
              <ArrowUpRight className="w-4 h-4 text-amber-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </div>
            <h3 className="text-sm font-semibold text-white">State Leakage Analysis</h3>
            <p className="text-xs text-slate-300">
              Compare test outcomes across execution orders and flag unwanted state dependencies.
            </p>
          </button>
        </div>
      </div>
    </div>
  );
};
