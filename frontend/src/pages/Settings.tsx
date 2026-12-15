import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { getPlatformConfig } from '../api/config';
import type { PlatformConfig } from '../types';

interface Row {
  label: string;
  value: React.ReactNode;
  note?: string;
}

const Group: React.FC<{ title: string; description: string; rows: Row[] }> = ({
  title,
  description,
  rows,
}) => (
  <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
    <div>
      <h2 className="text-sm font-semibold text-white">{title}</h2>
      <p className="text-xs text-slate-500 mt-0.5">{description}</p>
    </div>
    <dl className="divide-y divide-slate-800/70">
      {rows.map((row) => (
        <div key={row.label} className="py-2.5 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
          <dt className="text-xs text-slate-400 sm:w-64 shrink-0">{row.label}</dt>
          <dd className="text-xs text-slate-100 font-mono break-all">
            {row.value}
            {row.note && <p className="text-[11px] text-slate-500 font-sans mt-0.5">{row.note}</p>}
          </dd>
        </div>
      ))}
    </dl>
  </section>
);

export const Settings: React.FC = () => {
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setConfig(await getPlatformConfig());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load configuration from the backend.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Fetch on mount. State updates happen after the async request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Settings</h1>
          <p className="text-sm text-slate-400 mt-1">
            Read-only values reported by the running backend. Nothing on this page changes the system.
          </p>
        </div>
        <button
          onClick={() => { void load(); }}
          className="flex items-center gap-2 px-3 py-2 border border-slate-700 hover:border-slate-500 text-slate-300 text-xs rounded-lg transition-colors self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Reload
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 flex items-start gap-2 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-400 py-10">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading configuration…
        </div>
      ) : config ? (
        <>
          <Group
            title="Evaluation"
            description="The engines this backend uses to score test results."
            rows={[
              {
                label: 'Deterministic rule engine',
                value: `${config.rule_engine.name} ${config.rule_engine.version}`,
                note: 'Decides pass or fail for every test case. It does not need the network.',
              },
              {
                label: 'Gemini judge',
                value: config.gemini.configured ? config.gemini.model : 'not configured (no API key)',
                note: 'Runs only when you press the Gemini action on a saved result.',
              },
              {
                label: 'Semantic similarity',
                value: config.semantic_similarity.configured
                  ? `${config.semantic_similarity.model}, threshold ${config.semantic_similarity.threshold}`
                  : 'not configured (no API key)',
                note: 'Also on demand only. It stores a score and never changes pass or fail.',
              },
            ]}
          />

          <Group
            title="Agents and runs"
            description="How the platform calls agents and executes runs."
            rows={[
              {
                label: 'Test case timeout',
                value: `${config.test_case_timeout_seconds} s`,
                note: 'A test case that takes longer is recorded as an error with the reason “request timed out”.',
              },
              {
                label: 'Connection test timeout',
                value: `${config.agent_request_timeout_seconds} s`,
                note: 'Used only by the “test connection” button on the Agents page.',
              },
              { label: 'Run execution', value: config.test_run_execution },
            ]}
          />

          <Group
            title="Storage"
            description="Where saved runs and results live."
            rows={[
              {
                label: 'Database driver',
                value: config.database_driver,
                note: 'The connection string and API keys are kept in backend/.env and are not shown here.',
              },
            ]}
          />
        </>
      ) : null}
    </div>
  );
};
