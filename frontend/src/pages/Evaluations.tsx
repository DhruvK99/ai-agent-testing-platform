import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Binary, CheckCircle2, Database, GitCompare, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import { getEvaluationSummary } from '../api/evaluations';
import type { EvaluationSummary } from '../types';

export const Evaluations: React.FC = () => {
  const [summary, setSummary] = useState<EvaluationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setSummary(await getEvaluationSummary());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load evaluation summary.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getEvaluationSummary().then((data) => {
      if (active) setSummary(data);
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : 'Unable to load evaluation summary.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const cards = [
    { title: 'Runs Recorded', value: summary ? String(summary.total_runs) : '—', note: 'Saved executions', color: 'text-white' },
    { title: 'Rule-Evaluated Results', value: summary ? String(summary.evaluated_results) : '—', note: 'Results with deterministic rule scores', color: 'text-blue-300' },
    { title: 'Pass Rate', value: summary?.pass_rate == null ? '—' : `${summary.pass_rate}%`, note: 'Excludes execution errors', color: 'text-emerald-300' },
    { title: 'Average Rule Score', value: summary?.average_rule_score == null ? '—' : `${summary.average_rule_score}%`, note: 'Average of stored 0/100 scores', color: 'text-indigo-300' },
    { title: 'Gemini Judged', value: summary ? String(summary.gemini_evaluated_results) : '—', note: 'Results explicitly reviewed by Gemini', color: 'text-violet-300' },
    { title: 'Average Gemini Score', value: summary?.average_gemini_score == null ? '—' : `${summary.average_gemini_score}%`, note: 'Weighted 0–100 judge score', color: 'text-fuchsia-300' },
    { title: 'Semantic Comparisons', value: summary ? String(summary.semantic_similarity_evaluated_results) : '—', note: 'Results compared using embeddings', color: 'text-cyan-300' },
    { title: 'Average Cosine Similarity', value: summary?.average_semantic_similarity == null ? '—' : summary.average_semantic_similarity.toFixed(4), note: 'Raw cosine similarity, from −1 to 1', color: 'text-cyan-200' },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Evaluations</h1>
          <p className="text-sm text-slate-400 mt-1">Persisted deterministic rule outcomes plus optional, on-demand Gemini LLM-as-a-Judge reports.</p>
        </div>
        <button onClick={() => void loadSummary(true)} disabled={refreshing} className="px-3 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-50 text-xs flex items-center gap-2">
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh summary
        </button>
      </div>

      {error && <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-200 text-sm flex gap-2"><AlertCircle className="w-5 h-5 shrink-0" />{error}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {cards.map((card) => <div key={card.title} className="p-5 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-2"><span className="text-xs text-slate-400 uppercase tracking-wider block">{card.title}</span><div className={`text-3xl font-bold ${card.color}`}>{loading ? '—' : card.value}</div><span className="text-[11px] text-slate-500 font-sans block">{card.note}</span></div>)}
      </div>

      {!loading && summary && summary.total_results === 0 && !error && <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800 text-sm text-slate-400">No evaluation data yet. Run a workflow from Test Runs to generate real evaluation records.</div>}

      <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 border-b border-slate-800 pb-4">
          <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400"><Binary className="w-5 h-5" /></div>
          <div className="flex-1"><h2 className="text-base font-bold text-white">Current evaluator: deterministic rules</h2><p className="text-xs text-slate-400 font-sans mt-1">{summary?.engine_name ?? 'Rule-Based Expected-Text Evaluator'} · Version {summary?.engine_version ?? 'rule_based_v1'}</p></div>
          <span className="text-xs px-2.5 py-1 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-semibold">Active</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <RuleCard title="Response is not empty" description="Checks that the endpoint returned non-empty text for evaluation." />
          <RuleCard title="Expected output is configured" description="Requires a non-empty reference answer on the saved test case." />
          <RuleCard title="Expected text matches" description="Case-insensitive substring match with normalized whitespace. The expected text must appear in the response to pass." />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <CountCard title="Passed" count={loading ? '—' : String(summary?.passed_count ?? 0)} icon={<CheckCircle2 className="w-4 h-4" />} tone="green" />
          <CountCard title="Failed" count={loading ? '—' : String(summary?.failed_count ?? 0)} icon={<XCircle className="w-4 h-4" />} tone="red" />
          <CountCard title="Execution errors" count={loading ? '—' : String(summary?.error_count ?? 0)} icon={<AlertCircle className="w-4 h-4" />} tone="amber" />
        </div>

        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-800 flex items-center justify-center text-slate-300"><Database className="w-4 h-4" /></div>
          <div className="flex-1"><h3 className="text-sm font-bold text-white">Recorded performance</h3><p className="text-xs text-slate-400 font-sans mt-1">Average response latency across records with a measured latency.</p></div>
          <div className="text-xl font-bold text-white">{loading || summary?.average_latency_ms == null ? '—' : `${summary.average_latency_ms} ms`}</div>
        </div>

        <div className={`p-4 rounded-xl border flex items-start gap-3 ${summary?.gemini_available ? 'bg-violet-950/20 border-violet-500/20' : 'bg-amber-950/20 border-amber-500/20'}`}>
          <Sparkles className={`w-5 h-5 shrink-0 mt-0.5 ${summary?.gemini_available ? 'text-violet-300' : 'text-amber-300'}`} />
          <div className="space-y-1">
            <h3 className={`text-sm font-bold ${summary?.gemini_available ? 'text-violet-200' : 'text-amber-200'}`}>{summary?.gemini_available ? 'Gemini LLM-as-a-Judge is configured' : 'Gemini API key not configured'}</h3>
            <p className="text-xs font-sans leading-relaxed text-slate-300">{summary?.gemini_available
              ? `Model: ${summary.gemini_model}. Open Results, choose a saved result, then select “Evaluate with Gemini”. Judge requests are explicit so routine test runs do not unexpectedly consume API quota.`
              : 'To enable judging, add GEMINI_API_KEY to backend/.env and restart the backend. Then open Results, choose a completed result, and select “Evaluate with Gemini”.'}</p>
            <p className="text-[11px] font-sans leading-relaxed text-slate-400">The selected prompt, expected answer and actual response are sent to Google Gemini for scoring. The judge returns correctness, relevance, completeness, instruction-following and safety ratings. Its score is stored separately and does not overwrite the deterministic rule result.</p>
            <p className="text-[11px] font-sans leading-relaxed text-slate-500">LLM judgments are probabilistic and should not be treated as ground truth. Semantic similarity is a separate embedding-based comparison and does not replace rule pass/fail.</p>
          </div>
        </div>

        <div className={`p-4 rounded-xl border flex items-start gap-3 ${summary?.semantic_similarity_available ? 'bg-cyan-950/20 border-cyan-500/20' : 'bg-amber-950/20 border-amber-500/20'}`}>
          <GitCompare className={`w-5 h-5 shrink-0 mt-0.5 ${summary?.semantic_similarity_available ? 'text-cyan-300' : 'text-amber-300'}`} />
          <div className="space-y-1">
            <h3 className={`text-sm font-bold ${summary?.semantic_similarity_available ? 'text-cyan-200' : 'text-amber-200'}`}>{summary?.semantic_similarity_available ? 'Semantic similarity is configured' : 'Semantic similarity needs GEMINI_API_KEY'}</h3>
            <p className="text-xs font-sans leading-relaxed text-slate-300">{summary?.semantic_similarity_available
              ? `Embedding model: ${summary.semantic_similarity_model}. The current threshold is ${summary.semantic_similarity_threshold.toFixed(2)}. Open Results and choose “Evaluate semantic similarity” on a saved result.`
              : 'Add GEMINI_API_KEY to backend/.env and restart the backend, then evaluate a saved result from Results.'}</p>
            <p className="text-[11px] font-sans leading-relaxed text-slate-500">Similarity compares the expected answer with the actual response using cosine similarity. A high score indicates similar meaning, not guaranteed correctness, completeness, or safety. The threshold is a heuristic and should be calibrated for your test set.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

function RuleCard({ title, description }: { title: string; description: string }) {
  return <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2"><div className="text-sm font-bold text-white">{title}</div><p className="text-xs text-slate-400 font-sans leading-relaxed">{description}</p></div>;
}

function CountCard({ title, count, icon, tone }: { title: string; count: string; icon: React.ReactNode; tone: 'green' | 'red' | 'amber' }) {
  const styles = { green: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20', red: 'text-rose-300 bg-rose-500/10 border-rose-500/20', amber: 'text-amber-300 bg-amber-500/10 border-amber-500/20' };
  return <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center gap-3"><div className={`w-9 h-9 rounded-lg border flex items-center justify-center ${styles[tone]}`}>{icon}</div><div className="flex-1 text-xs text-slate-400">{title}</div><div className="text-xl font-bold text-white">{count}</div></div>;
}
