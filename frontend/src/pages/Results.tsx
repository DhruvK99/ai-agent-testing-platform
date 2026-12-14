import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  RefreshCw,
  X,
  XCircle,
  Clock3,
  Database,
  Sparkles,
  Loader2,
  GitCompare,
} from 'lucide-react';
import { getResults } from '../api/results';
import { evaluateResultSemanticSimilarity, evaluateResultWithGemini } from '../api/evaluations';
import type { TestResultHistory } from '../types';

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatLatency(value: number | null): string {
  return value === null ? '—' : `${value} ms`;
}

function statusClass(status: string): string {
  if (status === 'passed') return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
  if (status === 'failed') return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
  if (status === 'error') return 'bg-amber-500/10 text-amber-300 border-amber-500/20';
  return 'bg-slate-500/10 text-slate-300 border-slate-500/20';
}

export const Results: React.FC = () => {
  const [results, setResults] = useState<TestResultHistory[]>([]);
  const [selectedResult, setSelectedResult] = useState<TestResultHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [judgingResultId, setJudgingResultId] = useState<number | null>(null);
  const [similarityError, setSimilarityError] = useState<string | null>(null);
  const [similarityResultId, setSimilarityResultId] = useState<number | null>(null);

  const loadResults = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setResults(await getResults());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load results from the backend.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getResults().then((data) => {
      if (active) setResults(data);
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : 'Unable to load results from the backend.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const runGeminiJudge = async () => {
    if (!selectedResult) return;
    const target = selectedResult;
    setJudgingResultId(target.id);
    setGeminiError(null);
    try {
      const updated = await evaluateResultWithGemini(target.id);
      setResults((current) => current.map((row) => row.id === updated.id ? { ...row, ...updated } : row));
      setSelectedResult((current) => current && current.id === updated.id ? { ...current, ...updated } : current);
    } catch (err) {
      setGeminiError(err instanceof Error ? err.message : 'Gemini evaluation failed.');
    } finally {
      setJudgingResultId(null);
    }
  };

  const runSemanticSimilarity = async () => {
    if (!selectedResult) return;
    const target = selectedResult;
    setSimilarityResultId(target.id);
    setSimilarityError(null);
    try {
      const updated = await evaluateResultSemanticSimilarity(target.id);
      setResults((current) => current.map((row) => row.id === updated.id ? { ...row, ...updated } : row));
      setSelectedResult((current) => current && current.id === updated.id ? { ...current, ...updated } : current);
    } catch (err) {
      setSimilarityError(err instanceof Error ? err.message : 'Semantic similarity evaluation failed.');
    } finally {
      setSimilarityResultId(null);
    }
  };

  const metrics = useMemo(() => {
    const passed = results.filter((result) => result.status === 'passed').length;
    const failed = results.filter((result) => result.status === 'failed').length;
    const errors = results.filter((result) => result.status === 'error').length;
    const decided = passed + failed;
    return {
      total: results.length,
      passed,
      failed,
      errors,
      passRate: decided ? Math.round((passed / decided) * 1000) / 10 : null,
    };
  }, [results]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Test Results</h1>
          <p className="text-sm text-slate-400 mt-1">Actual responses and rule-based evaluation results saved by your test runs.</p>
        </div>
        <button onClick={() => void loadResults(true)} disabled={refreshing} className="px-3 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-50 text-xs flex items-center gap-2">
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh results
        </button>
      </div>

      {error && <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-200 text-sm flex gap-2"><AlertCircle className="w-5 h-5 shrink-0" /><span>{error}</span></div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Metric title="Results Stored" value={loading ? '—' : String(metrics.total)} note="Persisted test-result records" />
        <Metric title="Passed" value={loading ? '—' : String(metrics.passed)} note="Expected text matched" tone="green" />
        <Metric title="Failed" value={loading ? '—' : String(metrics.failed)} note="Expected text did not match" tone="red" />
        <Metric title="Pass Rate" value={loading || metrics.passRate === null ? '—' : `${metrics.passRate}%`} note={`${metrics.errors} execution errors excluded`} tone="indigo" />
      </div>

      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Persisted test results</h2>
          <span className="text-xs text-slate-500">Showing up to 200 most recent records · Click a row for details</span>
        </div>
        {loading ? <div className="py-12 text-center text-sm text-slate-400">Loading results from the backend…</div> : results.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Database className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm text-slate-300">No test results yet</p>
            <p className="text-xs text-slate-500 font-sans">Run a saved workflow from Test Runs to create actual results.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-3 py-3">Test Case</th><th className="px-3 py-3">Workflow</th><th className="px-3 py-3">Agent</th><th className="px-3 py-3 text-center">Status</th><th className="px-3 py-3 text-center">Rule Score</th><th className="px-3 py-3 text-center">Latency</th><th className="px-3 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {results.map((result) => (
                  <tr key={result.id} onClick={() => setSelectedResult(result)} className="hover:bg-slate-800/40 cursor-pointer transition-colors group">
                    <td className="px-3 py-3"><div className="font-semibold text-white">{result.test_case_name}</div><div className="text-[10px] text-slate-500 mt-1">Result #{result.id} · Run #{result.test_run_id}</div></td>
                    <td className="px-3 py-3 text-slate-400">{result.workflow_name}</td>
                    <td className="px-3 py-3 text-slate-400">{result.agent_name}</td>
                    <td className="px-3 py-3 text-center"><span className={`px-2 py-1 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${statusClass(result.status)}`}>{result.status === 'passed' ? <CheckCircle2 className="w-3 h-3" /> : result.status === 'failed' ? <XCircle className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}{result.status.toUpperCase()}</span></td>
                    <td className="px-3 py-3 text-center font-bold">{result.evaluation_score === null ? '—' : `${result.evaluation_score}%`}</td>
                    <td className="px-3 py-3 text-center text-slate-400">{formatLatency(result.latency_ms)}</td>
                    <td className="px-3 py-3 text-right"><button aria-label={`View ${result.test_case_name} details`} className="text-indigo-400 group-hover:text-indigo-300 p-1"><ChevronRight className="w-4 h-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedResult && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-end p-4">
          <div role="dialog" aria-modal="true" aria-label="Test result details" className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full h-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-right duration-200">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
              <div><h2 className="text-base font-bold text-white">{selectedResult.test_case_name}</h2><p className="text-xs text-slate-400 mt-1">{selectedResult.workflow_name} · {selectedResult.agent_name}</p></div>
              <button aria-label="Close details" onClick={() => setSelectedResult(null)} className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div className="p-4 rounded-xl border border-slate-700 bg-slate-950/50 flex flex-wrap items-center justify-between gap-3">
                <div><span className={`px-2 py-1 rounded-full border text-[10px] font-bold ${statusClass(selectedResult.status)}`}>{selectedResult.status.toUpperCase()}</span><p className="text-[11px] text-slate-400 mt-3 flex items-center gap-1"><Clock3 className="w-3 h-3" /> {formatLatency(selectedResult.latency_ms)} · {formatDate(selectedResult.test_run_created_at)}</p></div>
                <div className="text-right"><span className="text-[10px] uppercase text-slate-500 block">Rule score</span><span className="text-2xl font-bold text-white">{selectedResult.evaluation_score === null ? 'N/A' : `${selectedResult.evaluation_score}%`}</span></div>
              </div>
              {selectedResult.failure_reason && <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-200"><div className="font-bold flex items-center gap-2 mb-1"><AlertTriangle className="w-4 h-4" />Diagnostic</div>{selectedResult.failure_reason}</div>}
              <DetailBlock title="Input prompt" value={selectedResult.prompt} />
              <DetailBlock title="Expected output" value={selectedResult.expected_output || '(not configured)'} />
              <DetailBlock title="Actual agent response" value={selectedResult.actual_output ?? '(no response captured)'} />
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">Rule evaluation</h3>
                <p className="text-slate-300 font-sans">{selectedResult.evaluation_summary ?? 'This historical result has not been evaluated by the current rule engine. Rerun the test to generate a score.'}</p>
                {selectedResult.evaluation_details?.checks?.length ? <div className="space-y-2">{selectedResult.evaluation_details.checks.map((check) => <div key={check.name} className="flex items-start gap-2"><span className={check.passed ? 'text-emerald-400' : 'text-rose-400'}>{check.passed ? '✓' : '✕'}</span><div><div className="text-slate-200">{check.label}</div><div className="text-[11px] text-slate-500 font-sans">{check.description}</div></div></div>)}</div> : <p className="text-slate-500">No rule checks are available for this record.</p>}
                {selectedResult.evaluation_details?.limitations?.map((limitation) => <p key={limitation} className="text-[11px] text-amber-300/80 font-sans">Note: {limitation}</p>)}
              </div>
              <div className="p-4 rounded-xl bg-slate-950 border border-indigo-500/30 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1"><h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2"><Sparkles className="w-4 h-4 text-indigo-300" /> Gemini LLM-as-a-Judge</h3><p className="text-[11px] text-slate-400 font-sans mt-1">Independently scores correctness, relevance, completeness, instruction-following and safety. It does not change the rule-based pass/fail status.</p></div>
                  <button onClick={() => void runGeminiJudge()} disabled={judgingResultId !== null || !selectedResult.actual_output || selectedResult.status === 'error'} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap">
                    {judgingResultId === selectedResult.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {judgingResultId === selectedResult.id ? 'Judging…' : selectedResult.evaluation_details?.gemini_judge ? 'Run Gemini again' : 'Evaluate with Gemini'}
                  </button>
                </div>
                <p className="text-[10px] text-slate-500 font-sans">This explicit action sends this result's prompt, expected answer and actual response to Google Gemini. It may consume API quota and incur charges.</p>
                {geminiError && <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-[11px] text-rose-200">{geminiError}</div>}
                {selectedResult.evaluation_details?.gemini_judge && <div className="space-y-3 border-t border-slate-800 pt-3">
                  <div className="flex items-center justify-between gap-3"><div><div className="text-sm font-bold text-white">Gemini score: {selectedResult.evaluation_details.gemini_judge.score}/100</div><div className="text-[10px] text-slate-500">{selectedResult.evaluation_details.gemini_judge.model} · {formatDate(selectedResult.evaluation_details.gemini_judge.evaluated_at)}</div></div><span className={`px-2 py-1 rounded border text-[10px] uppercase font-bold ${selectedResult.evaluation_details.gemini_judge.verdict === 'pass' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' : selectedResult.evaluation_details.gemini_judge.verdict === 'fail' ? 'bg-rose-500/10 border-rose-500/20 text-rose-300' : 'bg-amber-500/10 border-amber-500/20 text-amber-300'}`}>{selectedResult.evaluation_details.gemini_judge.verdict.replace('_', ' ')}</span></div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{Object.values(selectedResult.evaluation_details.gemini_judge.criteria).map((criterion) => <div key={criterion.label} className="rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"><span className="text-[11px] text-slate-300">{criterion.label}</span><span className="text-xs text-indigo-200 font-bold">{criterion.score}/{criterion.max_score}</span></div>)}</div>
                  <div><div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1">Judge rationale</div><p className="text-xs text-slate-300 font-sans leading-relaxed">{selectedResult.evaluation_details.gemini_judge.rationale}</p></div>
                  <div><div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1">Improvement suggestion</div><p className="text-xs text-slate-300 font-sans leading-relaxed">{selectedResult.evaluation_details.gemini_judge.improvement_suggestion}</p></div>
                  {selectedResult.evaluation_details.gemini_judge.limitations.map((limitation) => <p key={limitation} className="text-[10px] text-amber-300/80 font-sans">Note: {limitation}</p>)}
                </div>}
              </div>
              <div className="p-4 rounded-xl bg-slate-950 border border-cyan-500/30 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1"><h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2"><GitCompare className="w-4 h-4 text-cyan-300" /> Semantic Similarity</h3><p className="text-[11px] text-slate-400 font-sans mt-1">Compares embeddings of the expected and actual answers using cosine similarity. This is separate from the rule score and Gemini judge.</p></div>
                  <button onClick={() => void runSemanticSimilarity()} disabled={similarityResultId !== null || judgingResultId !== null || !selectedResult.actual_output || !selectedResult.expected_output.trim() || selectedResult.status === 'error'} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white text-[11px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap">
                    {similarityResultId === selectedResult.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitCompare className="w-4 h-4" />}
                    {similarityResultId === selectedResult.id ? 'Comparing…' : selectedResult.evaluation_details?.semantic_similarity ? 'Recalculate similarity' : 'Evaluate semantic similarity'}
                  </button>
                </div>
                <p className="text-[10px] text-slate-500 font-sans">This explicit action sends the expected and actual answer to Google Gemini Embeddings. It may consume API quota. Similarity measures semantic closeness, not factual correctness or safety.</p>
                {similarityError && <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-[11px] text-rose-200">{similarityError}</div>}
                {selectedResult.evaluation_details?.semantic_similarity && <div className="space-y-3 border-t border-slate-800 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-sm font-bold text-white">Cosine similarity: {selectedResult.evaluation_details.semantic_similarity.similarity_score.toFixed(4)}</div><div className="text-[10px] text-slate-500">{selectedResult.evaluation_details.semantic_similarity.model} · {formatDate(selectedResult.evaluation_details.semantic_similarity.evaluated_at)}</div></div><span className={`px-2 py-1 rounded border text-[10px] uppercase font-bold ${selectedResult.evaluation_details.semantic_similarity.verdict === 'similar' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' : 'bg-amber-500/10 border-amber-500/20 text-amber-300'}`}>{selectedResult.evaluation_details.semantic_similarity.verdict.replace('_', ' ')}</span></div>
                  <div className="text-xs text-slate-300 font-sans">{selectedResult.evaluation_details.semantic_similarity.summary}</div>
                  <div className="text-[11px] text-slate-400">Configured threshold: {selectedResult.evaluation_details.semantic_similarity.threshold.toFixed(2)}</div>
                  {selectedResult.evaluation_details.semantic_similarity.limitations.map((limitation) => <p key={limitation} className="text-[10px] text-amber-300/80 font-sans">Note: {limitation}</p>)}
                </div>}
              </div>
            </div>
            <div className="p-4 border-t border-slate-800 flex justify-end"><button onClick={() => setSelectedResult(null)} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold">Close details</button></div>
          </div>
        </div>
      )}
    </div>
  );
};

function Metric({ title, value, note, tone = 'slate' }: { title: string; value: string; note: string; tone?: 'slate' | 'green' | 'red' | 'indigo' }) {
  const styles = { slate: 'text-white', green: 'text-emerald-300', red: 'text-rose-300', indigo: 'text-indigo-300' };
  return <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800/80"><span className="text-xs text-slate-400 uppercase tracking-wider block">{title}</span><div className={`text-2xl font-bold mt-1 ${styles[tone]}`}>{value}</div><span className="text-[11px] text-slate-500 font-sans mt-1 block">{note}</span></div>;
}

function DetailBlock({ title, value }: { title: string; value: string }) {
  return <div><span className="text-slate-400 font-bold uppercase tracking-wider block mb-1">{title}</span><div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 font-sans leading-relaxed whitespace-pre-wrap break-words">{value}</div></div>;
}
