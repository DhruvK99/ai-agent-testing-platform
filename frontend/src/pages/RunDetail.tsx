import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Clock, Loader2, PlaySquare } from 'lucide-react';
import { createTestRun, getTestRun } from '../api/testRuns';
import { useToast } from '../components/ui/toastContext';
import { formatDate, runPassRate, statusTone } from '../utils/format';
import type { TestRunDetail, TestRunStatus } from '../types';

const isActive = (status: TestRunStatus) => status === 'queued' || status === 'running';

export const RunDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const runId = Number(id);
  const [run, setRun] = useState<TestRunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rerunning, setRerunning] = useState(false);

  const load = useCallback(async () => {
    try {
      const detail = await getTestRun(runId);
      setRun(detail);
      setError(null);
      return detail;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this test run.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [runId]);

  useEffect(() => {
    // Fetch on mount. State updates happen after the async request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const status = run?.status;
  useEffect(() => {
    if (!status || !isActive(status)) return;
    const timer = window.setInterval(() => { void load(); }, 1000);
    return () => window.clearInterval(timer);
  }, [status, load]);

  const handleRunAgain = async () => {
    if (!run || run.agent_id === null || run.workflow_id === null) return;
    setRerunning(true);
    try {
      const created = await createTestRun({ agent_id: run.agent_id, workflow_id: run.workflow_id });
      showToast(`Started run #${created.id}.`, 'info');
      navigate(`/test-runs/${created.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start a new run.', 'error');
    } finally {
      setRerunning(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400 py-10">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading run…
      </div>
    );
  }

  if (error || !run) {
    return (
      <div className="space-y-4 max-w-3xl">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
          <ArrowLeft className="w-3.5 h-3.5" /> All runs
        </Link>
        <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 flex items-start gap-2 text-sm text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error ?? 'Test run not found.'}</span>
        </div>
      </div>
    );
  }

  const total = run.total_tests;
  const progress = total === 0 ? 0 : Math.round((run.completed_tests / total) * 100);
  const active = isActive(run.status);

  return (
    <div className="space-y-6">
      <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
        <ArrowLeft className="w-3.5 h-3.5" /> All runs
      </Link>

      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Run #{run.id}</h1>
          <p className="text-sm text-slate-400 mt-1">
            {run.agent_name} · {run.workflow_name}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Created {formatDate(run.created_at)}
            {run.completed_at ? ` · finished ${formatDate(run.completed_at)}` : ''}
          </p>
          {run.error_message && <p className="text-xs text-rose-300 mt-2">{run.error_message}</p>}
        </div>
        <button
          onClick={() => { void handleRunAgain(); }}
          disabled={rerunning || isActive(run.status) || run.agent_id === null || run.workflow_id === null}
          className="flex items-center gap-2 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium rounded-lg transition-colors self-start"
        >
          {rerunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlaySquare className="w-3.5 h-3.5" />}
          Run again
        </button>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <dl className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          {[
            { label: 'Status', value: run.status, tone: statusTone(run.status) },
            { label: 'Tests', value: `${run.completed_tests}/${total}` },
            { label: 'Passed', value: String(run.passed_count), tone: 'text-emerald-300' },
            { label: 'Failed', value: String(run.failed_count), tone: 'text-rose-300' },
            { label: 'Errors', value: String(run.error_count), tone: 'text-amber-300' },
          ].map((item) => (
            <div key={item.label}>
              <dt className="text-[10px] uppercase tracking-wide text-slate-500">{item.label}</dt>
              <dd className={`text-lg font-semibold tabular-nums mt-1 ${item.tone ?? 'text-white'}`}>{item.value}</dd>
            </div>
          ))}
        </dl>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className={active ? 'text-indigo-300 flex items-center gap-1.5' : 'text-slate-500'}>
              {active && <Loader2 className="w-3 h-3 animate-spin" />}
              {active
                ? `Running test ${Math.min(run.completed_tests + 1, total)} of ${total}…`
                : `Finished ${run.completed_tests} of ${total} test${total === 1 ? '' : 's'}`}
            </span>
            <span className="text-slate-400 tabular-nums">{progress}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full bg-indigo-500 transition-all duration-500${active ? ' progress-active' : ''}`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white">
            Results · pass rate {runPassRate(run)}
          </h2>
          {active && (
            <span className="text-[11px] text-indigo-300 flex items-center gap-1.5">
              <Clock className="w-3 h-3 animate-spin" /> live, updates every second
            </span>
          )}
        </div>

        {run.results.length === 0 ? (
          <p className="px-5 py-10 text-xs text-slate-500">
            This run has no stored results. It may have stopped before any test case ran.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {run.results.map((result) => {
              const waiting = result.status === 'queued';
              const inFlight = result.status === 'running';
              return (
                <div
                  key={result.id}
                  className={`px-5 py-4 space-y-2 transition-colors ${
                    inFlight ? 'bg-indigo-500/5 border-l-2 border-indigo-500' : waiting ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="font-semibold text-white">{result.test_case_name}</span>
                    <span className={`inline-flex items-center gap-1.5 ${statusTone(result.status)}`}>
                      {(waiting || inFlight) && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span className={waiting || inFlight ? 'animate-pulse' : ''}>
                        {waiting ? 'waiting' : result.status}
                      </span>
                    </span>
                    {(waiting || inFlight) ? (
                      <span className="text-slate-500">not finished</span>
                    ) : (
                      <>
                        <span className="text-slate-500 tabular-nums">
                          {result.latency_ms === null ? 'no latency' : `${result.latency_ms} ms`}
                        </span>
                        {result.http_status !== null && (
                          <span className="text-slate-500 tabular-nums">HTTP {result.http_status}</span>
                        )}
                      </>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">Prompt: {result.prompt}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[10px] uppercase text-slate-500">Expected</span>
                      <p className="text-slate-300 whitespace-pre-wrap break-words mt-0.5">{result.expected_output}</p>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-500">Actual</span>
                      {waiting || inFlight ? (
                        <div className="mt-1 space-y-1.5" aria-label="waiting for the agent reply">
                          <div className="h-2.5 rounded skeleton-line w-11/12" />
                          <div className="h-2.5 rounded skeleton-line w-2/3" />
                          <p className="text-[11px] text-indigo-300/80 pt-0.5">
                            {inFlight ? 'Waiting for the agent to answer…' : 'This test has not started yet.'}
                          </p>
                        </div>
                      ) : (
                        <p className="text-slate-100 whitespace-pre-wrap break-words mt-0.5">
                          {result.actual_output ?? 'no response stored'}
                        </p>
                      )}
                    </div>
                  </div>
                  {result.failure_reason && (
                    <p className={`text-[11px] ${result.status === 'passed' ? 'text-slate-500' : 'text-rose-300'}`}>
                      {result.failure_reason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
