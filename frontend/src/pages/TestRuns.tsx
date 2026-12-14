import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2, PlaySquare } from 'lucide-react';
import { getAgents } from '../api/agents';
import { getWorkflows } from '../api/workflows';
import { getTestCaseCounts } from '../api/testCases';
import { createTestRun } from '../api/testRuns';
import { useToast } from '../components/ui/Toast';
import type { Agent, Workflow } from '../types';

export const TestRuns: React.FC = () => {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [selectedWorkflowId, setSelectedWorkflowId] = useState('');
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [loadedAgents, loadedWorkflows, testCaseCounts] = await Promise.all([
          getAgents(),
          getWorkflows(),
          getTestCaseCounts(),
        ]);
        if (!mounted) return;
        const runnable = loadedWorkflows.filter((workflow) => (testCaseCounts[workflow.id] ?? 0) > 0);
        setAgents(loadedAgents);
        setWorkflows(loadedWorkflows);
        setCounts(testCaseCounts);
        setSelectedAgentId((previous) => previous || (loadedAgents[0] ? String(loadedAgents[0].id) : ''));
        setSelectedWorkflowId((previous) => previous || (runnable[0] ? String(runnable[0].id) : ''));
      } catch (err) {
        if (mounted) setError(err instanceof Error ? err.message : 'Failed to load agents, workflows, or test runs.');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => { mounted = false; };
  }, []);

  const runnableWorkflows = useMemo(
    () => workflows.filter((workflow) => (counts[workflow.id] ?? 0) > 0),
    [workflows, counts],
  );
  const emptyWorkflowCount = workflows.length - runnableWorkflows.length;

  const handleStartRun = async () => {
    if (!selectedAgentId || !selectedWorkflowId) {
      showToast('Choose an agent and a workflow with at least one test case.', 'error');
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const created = await createTestRun({ agent_id: Number(selectedAgentId), workflow_id: Number(selectedWorkflowId) });
      showToast(`Started test run #${created.id}.`, 'info');
      navigate(`/test-runs/${created.id}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start the test run.';
      setError(message);
      showToast(message, 'error');
    } finally {
      setStarting(false);
    }
  };

  const selectedWorkflow = workflows.find((workflow) => String(workflow.id) === selectedWorkflowId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">New run</h1>
        <p className="text-sm text-slate-400 mt-1">
          Send every test case of a workflow to an agent and save each response.
        </p>
      </div>

      {error && (
        <div className="p-4 bg-rose-950/30 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>{error}</span>
        </div>
      )}

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-400 py-4">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading agents and workflows…
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label htmlFor="run-agent" className="block text-slate-300 mb-1.5">Agent</label>
                <select
                  id="run-agent"
                  disabled={starting || agents.length === 0}
                  value={selectedAgentId}
                  onChange={(event) => setSelectedAgentId(event.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-indigo-500 disabled:opacity-50"
                >
                  <option value="">Select an agent</option>
                  {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                </select>
                {agents.length === 0 && <p className="text-[11px] text-amber-300 mt-1.5">No agent saved yet. Add one on the Agents page.</p>}
              </div>
              <div>
                <label htmlFor="run-workflow" className="block text-slate-300 mb-1.5">Workflow</label>
                <select
                  id="run-workflow"
                  disabled={starting || runnableWorkflows.length === 0}
                  value={selectedWorkflowId}
                  onChange={(event) => setSelectedWorkflowId(event.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-indigo-500 disabled:opacity-50"
                >
                  <option value="">Select a workflow</option>
                  {runnableWorkflows.map((workflow) => (
                    <option key={workflow.id} value={workflow.id}>
                      {workflow.name} ({counts[workflow.id]} test{counts[workflow.id] === 1 ? '' : 's'})
                    </option>
                  ))}
                </select>
                {selectedWorkflow && (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    {selectedWorkflow.description || 'No description'}
                  </p>
                )}
                {runnableWorkflows.length === 0 && !loading && (
                  <p className="text-[11px] text-amber-300 mt-1.5">No workflow has test cases yet. Add test cases first.</p>
                )}
                {emptyWorkflowCount > 0 && (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    {emptyWorkflowCount} workflow{emptyWorkflowCount === 1 ? '' : 's'} hidden because {emptyWorkflowCount === 1 ? 'it has' : 'they have'} no test cases.
                  </p>
                )}
              </div>
            </div>
            <div className="pt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-800">
              <p className="text-[11px] text-slate-500 max-w-2xl">
                Each test case sends one real request to the agent. The deterministic rule engine scores the reply.
                Gemini judging and semantic similarity stay on-demand actions on the Results page.
              </p>
              <button
                onClick={() => { void handleStartRun(); }}
                disabled={starting || loading || agents.length === 0 || runnableWorkflows.length === 0}
                className="flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors shrink-0"
              >
                {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlaySquare className="w-4 h-4" />}
                <span>{starting ? 'Running all test cases…' : 'Run tests'}</span>
              </button>
            </div>
          </>
        )}
      </div>

      <p className="text-xs text-slate-500">
        Run history is on the{' '}
        <Link to="/" className="text-slate-300 hover:text-white underline underline-offset-2">Test runs</Link>{' '}
        page.
      </p>
    </div>
  );
};
