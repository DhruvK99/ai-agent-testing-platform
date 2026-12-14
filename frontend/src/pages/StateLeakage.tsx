import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  FlaskConical,
  History,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Shuffle,
  XCircle,
} from 'lucide-react';
import { getAgents } from '../api/agents';
import { getWorkflows } from '../api/workflows';
import { getWorkflowTestCases } from '../api/testCases';
import {
  createStateLeakageRun,
  getStateLeakageRun,
  getStateLeakageRuns,
} from '../api/stateLeakage';
import type {
  Agent,
  StateLeakageComparison,
  StateLeakageRunDetail,
  StateLeakageRunSummary,
  Workflow,
} from '../types';

const delay = (milliseconds: number) => new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));
const MAX_PERMUTATIONS = 5;
const MAX_TEST_CASES = 8;

function factorial(value: number): number {
  if (value < 2) return 1;
  let result = 1;
  for (let number = 2; number <= value; number += 1) result *= number;
  return result;
}

export const StateLeakage: React.FC = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [history, setHistory] = useState<StateLeakageRunSummary[]>([]);
  const [selectedRun, setSelectedRun] = useState<StateLeakageRunDetail | null>(null);
  const [agentId, setAgentId] = useState('');
  const [workflowId, setWorkflowId] = useState('');
  const [workflowTestCaseInfo, setWorkflowTestCaseInfo] = useState<{ workflowId: number; count: number } | null>(null);
  const [permutations, setPermutations] = useState('2');
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedTestId, setExpandedTestId] = useState<number | null>(null);

  const loadHistory = useCallback(async (preferredId?: number) => {
    const rows = await getStateLeakageRuns();
    setHistory(rows);
    const runId = preferredId ?? selectedRun?.id ?? rows[0]?.id;
    if (runId) {
      try {
        setSelectedRun(await getStateLeakageRun(runId));
      } catch {
        if (preferredId === undefined && selectedRun?.id !== runId) setSelectedRun(null);
      }
    } else {
      setSelectedRun(null);
    }
  }, [selectedRun?.id]);

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [agentRows, workflowRows, runRows] = await Promise.all([
        getAgents(),
        getWorkflows(),
        getStateLeakageRuns(),
      ]);
      setAgents(agentRows);
      setWorkflows(workflowRows);
      setHistory(runRows);
      setAgentId((current) => current || (agentRows[0] ? String(agentRows[0].id) : ''));
      setWorkflowId((current) => current || (workflowRows[0] ? String(workflowRows[0].id) : ''));
      if (runRows.length) {
        const first = await getStateLeakageRun(runRows[0].id);
        setSelectedRun(first);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load agents, workflows, or leakage history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Defer initial data loading so the effect itself does not synchronously set state.
    const timer = window.setTimeout(() => { void loadPage(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadPage]);

  useEffect(() => {
    if (!workflowId) return;
    let cancelled = false;
    const selectedWorkflow = Number(workflowId);

    void getWorkflowTestCases(selectedWorkflow)
      .then((testCases) => {
        if (cancelled) return;
        const count = testCases.length;
        setWorkflowTestCaseInfo({ workflowId: selectedWorkflow, count });
        const maxAvailable = Math.min(MAX_PERMUTATIONS, factorial(count));
        setPermutations((current) => {
          const currentValue = Number(current);
          if (maxAvailable < 2) return '2';
          const boundedValue = Number.isFinite(currentValue) ? currentValue : 2;
          return String(Math.max(2, Math.min(boundedValue, maxAvailable)));
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setWorkflowTestCaseInfo(null);
          setError(err instanceof Error ? `Could not load test cases for the selected workflow: ${err.message}` : 'Could not load test cases for the selected workflow.');
        }
      });

    return () => { cancelled = true; };
  }, [workflowId]);

  const refresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh state leakage history.');
    } finally {
      setRefreshing(false);
    }
  };

  const startAnalysis = async () => {
    if (!agentId || !workflowId) {
      setError('Select an agent and workflow before starting an analysis.');
      return;
    }
    if (selectedWorkflowTestCaseCount === null) {
      setError('Wait for the selected workflow test cases to finish loading, then try again.');
      return;
    }
    if (selectedWorkflowTestCaseCount < 2 || selectedWorkflowTestCaseCount > MAX_TEST_CASES) {
      setError(`State leakage analysis requires a workflow with 2–${MAX_TEST_CASES} test cases.`);
      return;
    }
    if (Number(permutations) > maxAvailablePermutations) {
      setError(`This workflow supports at most ${maxAvailablePermutations} unique execution orders.`);
      return;
    }
    setStarting(true);
    setError(null);
    setExpandedTestId(null);
    try {
      const created = await createStateLeakageRun({
        agent_id: Number(agentId),
        workflow_id: Number(workflowId),
        permutations: Number(permutations),
      });
      const deadline = Date.now() + 5 * 60 * 1000;
      let report = await getStateLeakageRun(created.id);
      setSelectedRun(report);
      while ((report.status === 'queued' || report.status === 'running') && Date.now() < deadline) {
        await delay(1000);
        report = await getStateLeakageRun(created.id);
        setSelectedRun(report);
      }
      await loadHistory(created.id);
      if (report.status === 'queued' || report.status === 'running') {
        setError('The analysis is still running. Use Refresh history to check its status.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the state leakage analysis.');
    } finally {
      setStarting(false);
    }
  };

  const selectedWorkflowTestCaseCount =
    workflowTestCaseInfo?.workflowId === Number(workflowId) ? workflowTestCaseInfo.count : null;
  const possibleUniqueOrders = selectedWorkflowTestCaseCount === null ? 0 : factorial(selectedWorkflowTestCaseCount);
  const maxAvailablePermutations = Math.min(MAX_PERMUTATIONS, possibleUniqueOrders);
  const permutationOptions = maxAvailablePermutations >= 2
    ? Array.from({ length: maxAvailablePermutations - 1 }, (_, index) => index + 2)
    : [];
  const validWorkflowSize = selectedWorkflowTestCaseCount !== null
    && selectedWorkflowTestCaseCount >= 2
    && selectedWorkflowTestCaseCount <= MAX_TEST_CASES;
  const comparisons = selectedRun?.details?.comparisons ?? [];
  const completed = selectedRun?.status === 'completed';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">State Leakage Analysis</h1>
          <p className="text-sm text-slate-400 mt-1 font-sans">Compare the same test case under different preceding test histories.</p>
        </div>
        <button onClick={() => void refresh()} disabled={refreshing || loading} className="px-3 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-50 text-xs flex items-center gap-2">
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh history
        </button>
      </div>

      <div className="p-5 rounded-2xl bg-slate-900/70 border border-indigo-500/30 space-y-3">
        <div className="flex items-center gap-2 text-indigo-300 font-bold text-xs uppercase tracking-wider">
          <Shuffle className="w-4 h-4" /> Cross-Test State Leakage Detection
        </div>
        <p className="text-sm text-slate-200 font-sans leading-relaxed max-w-5xl">
          The detector runs the selected workflow in several unique orders, then compares each test case's response across the different preceding histories. If the same test changes its response or rule outcome, it is flagged as <strong className="text-amber-300">potentially order-sensitive</strong>.
        </p>
        <div className="flex items-start gap-2 text-xs text-slate-400 font-sans leading-relaxed">
          <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          This is evidence of possible state dependency, not proof of memory leakage. Non-deterministic responses can also vary. Each permutation uses a fresh HTTP client, but generic endpoints do not provide a universal way to reset server-side memory or external tool state. Use independent test cases only when they are expected to be independent.
        </div>
      </div>

      {error && <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-200 text-sm flex gap-2"><AlertCircle className="w-5 h-5 shrink-0" />{error}</div>}

      <section className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="flex items-center gap-2 text-white"><FlaskConical className="w-4 h-4 text-indigo-300" /><h2 className="text-sm font-bold">Configure analysis</h2></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-2 text-xs text-slate-400">
            <span>AI Agent</span>
            <select value={agentId} onChange={(e) => setAgentId(e.target.value)} disabled={loading || starting || agents.length === 0} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500">
              {agents.length === 0 && <option value="">No agents available</option>}
              {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
            </select>
          </label>
          <label className="space-y-2 text-xs text-slate-400">
            <span>Workflow suite (2–8 test cases)</span>
            <select value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} disabled={loading || starting || workflows.length === 0} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500">
              {workflows.length === 0 && <option value="">No workflows available</option>}
              {workflows.map((workflow) => <option key={workflow.id} value={workflow.id}>{workflow.name}</option>)}
            </select>
          </label>
          <label className="space-y-2 text-xs text-slate-400">
            <span>Unique execution orders{maxAvailablePermutations >= 2 ? ` (up to ${maxAvailablePermutations})` : ''}</span>
            <select value={permutations} onChange={(e) => setPermutations(e.target.value)} disabled={starting || selectedWorkflowTestCaseCount === null || !validWorkflowSize || maxAvailablePermutations < 2} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50">
              {permutationOptions.map((value) => <option key={value} value={value}>{value} {value === 1 ? 'permutation' : 'permutations'}</option>)}
            </select>
          </label>
        </div>
        <div className="space-y-1 text-[11px] font-sans leading-relaxed">
          {selectedWorkflowTestCaseCount === null && workflowId && <p className="text-slate-500">Loading the selected workflow's test cases…</p>}
          {selectedWorkflowTestCaseCount !== null && selectedWorkflowTestCaseCount < 2 && <p className="text-amber-300">This workflow has {selectedWorkflowTestCaseCount} test case(s). Add at least 2 to run an order comparison.</p>}
          {selectedWorkflowTestCaseCount !== null && selectedWorkflowTestCaseCount > MAX_TEST_CASES && <p className="text-amber-300">This workflow has {selectedWorkflowTestCaseCount} test cases. Select a workflow with no more than {MAX_TEST_CASES} for this analysis.</p>}
          {validWorkflowSize && <p className="text-slate-500">This workflow has {selectedWorkflowTestCaseCount} test cases and {possibleUniqueOrders} mathematically unique order(s). AgentEval can test up to {maxAvailablePermutations} order(s) per analysis, for up to {selectedWorkflowTestCaseCount * Number(permutations)} agent requests.</p>}
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-800 pt-4">
          <p className="text-[11px] text-slate-500 font-sans leading-relaxed">Each order sends one real request per test case. Analyses are limited to 2–{MAX_TEST_CASES} test cases and at most {MAX_PERMUTATIONS} unique orders (40 requests maximum).</p>
          <button onClick={() => void startAnalysis()} disabled={loading || starting || !agentId || !workflowId || agents.length === 0 || workflows.length === 0 || !validWorkflowSize || Number(permutations) > maxAvailablePermutations} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap">
            {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {starting ? 'Analyzing orders…' : 'Run leakage analysis'}
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <MetricCard label="Analysis status" value={selectedRun?.status ?? 'Not run'} note={selectedRun ? `Run #${selectedRun.id}` : 'Start an analysis'} tone="neutral" />
        <MetricCard label="Orders completed" value={selectedRun ? `${selectedRun.permutations_completed}/${selectedRun.permutations_requested}` : '—'} note="Unique orders executed" tone="blue" />
        <MetricCard label="Tests comparable" value={selectedRun ? String(selectedRun.tests_analyzed) : '—'} note="At least two successful observations" tone="neutral" />
        <MetricCard label="Order-sensitive" value={selectedRun ? String(selectedRun.order_sensitive_count) : '—'} note="Output or rule outcome varied" tone="amber" />
        <MetricCard label="Potential findings" value={selectedRun ? String(selectedRun.potential_leakage_count) : '—'} note="Review before classifying as a bug" tone="rose" />
      </div>

      {selectedRun && <section className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-4">
          <div><h2 className="text-sm font-bold text-white">{selectedRun.agent_name} · {selectedRun.workflow_name}</h2><p className="text-xs text-slate-400 font-sans mt-1">Run #{selectedRun.id} · {new Date(selectedRun.created_at).toLocaleString()}</p></div>
          <span className={`text-[10px] uppercase tracking-wider font-bold px-2.5 py-1 rounded border ${selectedRun.status === 'completed' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20' : selectedRun.status === 'failed' ? 'bg-rose-500/10 text-rose-300 border-rose-500/20' : 'bg-indigo-500/10 text-indigo-300 border-indigo-500/20'}`}>{selectedRun.status}</span>
        </div>
        {selectedRun.error_message && <div className="text-sm text-rose-300">{selectedRun.error_message}</div>}
        {selectedRun.summary && <p className="text-sm font-sans text-slate-300">{selectedRun.summary}</p>}
        {completed && comparisons.length === 0 && <p className="text-sm text-slate-400">The run completed, but no per-test comparison report was returned.</p>}
        {comparisons.length > 0 && <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400 uppercase text-[10px]"><tr><th className="px-3 py-3">Test case</th><th className="px-3 py-3 text-center">Observations</th><th className="px-3 py-3 text-center">Output variants</th><th className="px-3 py-3 text-center">Rule outcome variants</th><th className="px-3 py-3 text-right">Assessment</th><th className="px-3 py-3" /></tr></thead>
            <tbody className="divide-y divide-slate-800/70">
              {comparisons.map((comparison) => <React.Fragment key={comparison.test_case_id}>
                <tr className="hover:bg-slate-800/30 cursor-pointer" onClick={() => setExpandedTestId((current) => current === comparison.test_case_id ? null : comparison.test_case_id)}>
                  <td className="px-3 py-3"><div className="font-bold text-white">{comparison.test_case_name}</div><div className="text-[10px] text-slate-500 mt-1">ID {comparison.test_case_id}</div></td>
                  <td className="px-3 py-3 text-center">{comparison.successful_observations}/{comparison.observation_count}</td>
                  <td className="px-3 py-3 text-center">{comparison.output_variants}</td>
                  <td className="px-3 py-3 text-center">{comparison.outcome_variants}</td>
                  <td className="px-3 py-3 text-right"><AssessmentBadge comparison={comparison} /></td>
                  <td className="px-3 py-3 text-right text-slate-500">{expandedTestId === comparison.test_case_id ? <ChevronDown className="w-4 h-4 inline" /> : <ChevronRight className="w-4 h-4 inline" />}</td>
                </tr>
                {expandedTestId === comparison.test_case_id && <tr><td colSpan={6} className="px-3 py-4 bg-slate-950/40"><p className="text-xs text-slate-300 font-sans mb-3">{comparison.explanation}</p><div className="grid grid-cols-1 lg:grid-cols-2 gap-3">{comparison.observations.map((observation, index) => <div key={`${observation.permutation_label}-${observation.test_case_id}-${index}`} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2"><div className="flex items-center justify-between"><span className="text-xs font-bold text-white">{observation.permutation_label} · Position {observation.position}</span><span className={`text-[10px] uppercase ${observation.status === 'passed' ? 'text-emerald-300' : observation.status === 'failed' ? 'text-rose-300' : 'text-amber-300'}`}>{observation.status}</span></div><p className="text-[11px] text-slate-400 font-sans">Preceded by: {observation.preceding_test_case_names.length ? observation.preceding_test_case_names.join(' → ') : 'No previous tests (first in order)'}</p>{observation.output_preview && <p className="text-xs text-slate-200 font-sans break-words">Response: “{observation.output_preview}”</p>}{observation.error_reason && <p className="text-xs text-amber-300 font-sans">{observation.error_reason}</p>}<div className="text-[10px] text-slate-500">HTTP {observation.http_status ?? '—'} · {observation.latency_ms ?? '—'} ms</div></div>)}</div></td></tr>}
              </React.Fragment>)}
            </tbody>
          </table>
        </div>}
        {selectedRun.details?.permutations && <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4">{selectedRun.details.permutations.map((permutation) => <div key={permutation.label} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300"><span className="font-bold text-indigo-300">{permutation.label}:</span> {permutation.test_case_names.join(' → ')}</div>)}</div>}
      </section>}

      <section className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="flex items-center gap-2"><History className="w-4 h-4 text-slate-400" /><h2 className="text-sm font-bold text-white">Saved analysis history</h2><span className="ml-auto text-[11px] text-slate-500">{history.length} runs</span></div>
        {history.length === 0 && <p className="text-sm text-slate-400 font-sans">No state leakage analyses have been run yet.</p>}
        <div className="space-y-2">{history.map((run) => <button key={run.id} onClick={async () => { try { setSelectedRun(await getStateLeakageRun(run.id)); setExpandedTestId(null); setError(null); } catch (err) { setError(err instanceof Error ? err.message : 'Could not load the selected report.'); } }} className={`w-full text-left p-3 rounded-lg border transition-colors ${selectedRun?.id === run.id ? 'border-indigo-500/70 bg-indigo-500/5' : 'border-slate-800 bg-slate-950/40 hover:bg-slate-800/40'}`}>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2"><div className="flex-1"><div className="text-xs font-bold text-white">Run #{run.id} · {run.agent_name}</div><div className="text-[10px] text-slate-500 font-sans mt-1">{run.workflow_name} · {new Date(run.created_at).toLocaleString()}</div></div><div className="flex items-center gap-3 text-[10px]"><span className="text-slate-400">{run.permutations_completed}/{run.permutations_requested} orders</span><span className="text-amber-300">{run.potential_leakage_count} potential</span><span className={`uppercase font-bold ${run.status === 'completed' ? 'text-emerald-300' : run.status === 'failed' ? 'text-rose-300' : 'text-indigo-300'}`}>{run.status}</span></div></div>
        </button>)}</div>
      </section>

      <div className="text-[11px] text-slate-500 font-sans flex items-start gap-2"><Clock3 className="w-4 h-4 shrink-0" /><span>Analysis performs real agent requests. It is bounded to 2–8 test cases and 2–5 unique orders to limit request volume. A potential finding requires at least two successful observations of the same test with differing normalized outputs or rule outcomes.</span></div>
    </div>
  );
};

function MetricCard({ label, value, note, tone }: { label: string; value: string; note: string; tone: 'neutral' | 'blue' | 'amber' | 'rose' }) {
  const text = { neutral: 'text-white', blue: 'text-blue-300', amber: 'text-amber-300', rose: 'text-rose-300' };
  return <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800/80"><span className="text-[10px] text-slate-400 uppercase tracking-wider block">{label}</span><div className={`text-xl font-bold mt-2 ${text[tone]}`}>{value}</div><span className="text-[10px] text-slate-500 font-sans block mt-1">{note}</span></div>;
}

function AssessmentBadge({ comparison }: { comparison: StateLeakageComparison }) {
  if (comparison.status === 'potential_leakage') return <span className="inline-flex items-center gap-1 px-2 py-1 rounded border bg-amber-500/10 text-amber-300 border-amber-500/20"><AlertTriangle className="w-3 h-3" /> Potential</span>;
  if (comparison.status === 'stable') return <span className="inline-flex items-center gap-1 px-2 py-1 rounded border bg-emerald-500/10 text-emerald-300 border-emerald-500/20"><CheckCircle2 className="w-3 h-3" /> Stable</span>;
  return <span className="inline-flex items-center gap-1 px-2 py-1 rounded border bg-slate-700/40 text-slate-300 border-slate-600"><XCircle className="w-3 h-3" /> Inconclusive</span>;
}
