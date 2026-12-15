import React, { useEffect, useState } from 'react';
import {
  Bot,
  Plus,
  Wifi,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Edit,
  Key,
  ShieldCheck,
  X,
  Loader2,
  Lock,
} from 'lucide-react';
import type { Agent, AgentAuthType, AgentConnectionTestResult, AgentCreate, AgentUpdate } from '../types';
import { getAgents, createAgent, updateAgent, deleteAgent, testAgentConnection } from '../api/agents';
import { useToast } from '../components/ui/toastContext';

// ---------------------------------------------------------------------------
// Auth type options presented in the UI
// ---------------------------------------------------------------------------
const AUTH_OPTIONS: { value: AgentAuthType; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'api_key', label: 'API Key' },
  { value: 'bearer_token', label: 'Bearer Token' },
];

// Default header name suggestions per auth type
const DEFAULT_HEADERS: Record<AgentAuthType, string> = {
  none: '',
  api_key: 'X-Api-Key',
  bearer_token: 'Authorization',
};

// ---------------------------------------------------------------------------
// Helper: auth label for display
// ---------------------------------------------------------------------------
function authLabel(type: AgentAuthType): string {
  return AUTH_OPTIONS.find((o) => o.value === type)?.label ?? type;
}

// ---------------------------------------------------------------------------
// Empty form state factory
// ---------------------------------------------------------------------------
function emptyForm() {
  return {
    name: '',
    description: '',
    endpoint: '',
    auth_type: 'none' as AgentAuthType,
    auth_header_name: '',
    credential: '',
    request_template: '{\n  "prompt": "{{prompt}}"\n}',
    response_path: 'response',
  };
}

export const Agents: React.FC = () => {
  const { showToast } = useToast();

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionResults, setConnectionResults] = useState<Record<number, AgentConnectionTestResult>>({});
  const [testingAgentIds, setTestingAgentIds] = useState<Set<number>>(new Set());

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);

  // Form fields
  const [form, setForm] = useState(emptyForm());

  // ---------------------------------------------------------------------------
  // Load agents on mount
  // ---------------------------------------------------------------------------
  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        setError(null);
        const data = await getAgents();
        if (isMounted) setAgents(data);
      } catch (err) {
        if (isMounted) setError(err instanceof Error ? err.message : 'Failed to load agents');
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    load();
    return () => { isMounted = false; };
  }, []);

  // ---------------------------------------------------------------------------
  // Modal helpers
  // ---------------------------------------------------------------------------
  const openAddModal = () => {
    setEditingAgent(null);
    setForm(emptyForm());
    setIsModalOpen(true);
  };

  const openEditModal = (agent: Agent) => {
    setEditingAgent(agent);
    setForm({
      name: agent.name,
      description: agent.description ?? '',
      endpoint: agent.endpoint,
      auth_type: agent.auth_type,
      auth_header_name: agent.auth_header_name ?? DEFAULT_HEADERS[agent.auth_type],
      // Never pre-fill credential — user must re-enter to change it
      credential: '',
      request_template: agent.request_template,
      response_path: agent.response_path,
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingAgent(null);
    setForm(emptyForm());
  };

  // ---------------------------------------------------------------------------
  // Form field change
  // ---------------------------------------------------------------------------
  const setField = <K extends keyof ReturnType<typeof emptyForm>>(
    key: K,
    value: ReturnType<typeof emptyForm>[K]
  ) => {
    setForm((prev) => {
      const updated = { ...prev, [key]: value };
      // Auto-set header name suggestion when auth type changes
      if (key === 'auth_type') {
        const newType = value as AgentAuthType;
        if (!prev.auth_header_name || prev.auth_header_name === DEFAULT_HEADERS[prev.auth_type]) {
          updated.auth_header_name = DEFAULT_HEADERS[newType];
        }
      }
      return updated;
    });
  };

  // ---------------------------------------------------------------------------
  // Submit — Create or Update
  // ---------------------------------------------------------------------------
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('Agent name is required', 'error');
      return;
    }
    if (!form.endpoint.trim() || !form.endpoint.startsWith('http')) {
      showToast('A valid HTTP/HTTPS endpoint URL is required', 'error');
      return;
    }
    if (!form.request_template.includes('{{prompt}}')) {
      showToast('Request template must contain {{prompt}}', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingAgent) {
        // Build update payload — only include credential if user typed something
        const payload: AgentUpdate = {
          name: form.name.trim(),
          description: form.description.trim() || null,
          endpoint: form.endpoint.trim(),
          auth_type: form.auth_type,
          auth_header_name:
            form.auth_type !== 'none'
              ? (form.auth_header_name.trim() || null)
              : null,
          request_template: form.request_template,
          response_path: form.response_path.trim() || 'response',
        };
        // Only include credential field if user explicitly typed a new one
        // Omitting it preserves the existing credential on the server
        if (form.credential !== '') {
          payload.credential = form.credential;
        }

        const updated = await updateAgent(editingAgent.id, payload);
        setAgents((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        setConnectionResults((prev) => {
          const next = { ...prev };
          delete next[updated.id];
          return next;
        });
        showToast(`Agent "${updated.name}" updated successfully`);
      } else {
        const payload: AgentCreate = {
          name: form.name.trim(),
          description: form.description.trim() || null,
          endpoint: form.endpoint.trim(),
          auth_type: form.auth_type,
          auth_header_name:
            form.auth_type !== 'none'
              ? (form.auth_header_name.trim() || null)
              : null,
          credential: form.credential || null,
          request_template: form.request_template,
          response_path: form.response_path.trim() || 'response',
        };
        const created = await createAgent(payload);
        setAgents((prev) => [created, ...prev]);
        showToast(`Agent "${created.name}" added successfully`);
      }
      closeModal();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save agent',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Real connection / inference probe
  // ---------------------------------------------------------------------------
  const handleTestConnection = async (agent: Agent) => {
    setTestingAgentIds((prev) => new Set(prev).add(agent.id));
    setConnectionResults((prev) => {
      const next = { ...prev };
      delete next[agent.id];
      return next;
    });

    try {
      const result = await testAgentConnection(agent.id);
      setConnectionResults((prev) => ({ ...prev, [agent.id]: result }));
      if (result.success) {
        const latency = result.latency_ms === null ? '' : ` (${result.latency_ms} ms)`;
        showToast(`${agent.name}: endpoint accepted the test prompt${latency}`);
      } else {
        showToast(`${agent.name}: ${result.message}`, 'error');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'The connection test request failed.';
      const fallback: AgentConnectionTestResult = {
        success: false,
        status: 'unreachable',
        message: `Could not run the connection test: ${message}`,
        latency_ms: null,
        http_status: null,
        tested_at: new Date().toISOString(),
      };
      setConnectionResults((prev) => ({ ...prev, [agent.id]: fallback }));
      showToast(fallback.message, 'error');
    } finally {
      setTestingAgentIds((prev) => {
        const next = new Set(prev);
        next.delete(agent.id);
        return next;
      });
    }
  };

  // ---------------------------------------------------------------------------
  // Delete
  // ---------------------------------------------------------------------------
  const handleDelete = async (agent: Agent) => {
    if (!window.confirm(`Delete agent "${agent.name}"? This cannot be undone.`)) return;
    try {
      await deleteAgent(agent.id);
      setAgents((prev) => prev.filter((a) => a.id !== agent.id));
      setConnectionResults((prev) => {
        const next = { ...prev };
        delete next[agent.id];
        return next;
      });
      showToast(`Agent "${agent.name}" deleted`, 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to delete agent',
        'error'
      );
    }
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Agents</h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure and manage the AI agents you want to evaluate.
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-semibold rounded-lg shadow-md shadow-indigo-950 transition-all self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Agent</span>
        </button>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin mr-2 text-indigo-400" />
          <span className="text-sm font-mono">Loading agents…</span>
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 flex items-center gap-3 text-rose-300 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && agents.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
            <Bot className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white font-mono">No agents yet</h2>
            <p className="text-sm text-slate-400 mt-1">
              Add an AI agent to start running evaluations.
            </p>
          </div>
          <button
            onClick={openAddModal}
            className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-semibold rounded-lg shadow-md shadow-indigo-950 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Agent</span>
          </button>
        </div>
      )}

      {/* Agent Cards */}
      {!loading && !error && agents.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {agents.map((agent) => (
            <div
              key={agent.id}
              className="p-5 rounded-xl bg-slate-900/70 border border-slate-800/80 hover:border-slate-700/80 transition-all flex flex-col justify-between space-y-4 shadow-sm group"
            >
              <div className="space-y-3">
                {/* Agent Title & Auth */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                      <Bot className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white font-mono">{agent.name}</h3>
                      <span className="text-[11px] text-slate-400 font-mono">
                        Auth: {authLabel(agent.auth_type)}
                        {agent.has_credentials && (
                          <Lock className="w-2.5 h-2.5 inline ml-1 text-amber-400" />
                        )}
                      </span>
                    </div>
                  </div>

                </div>

                {agent.description && (
                  <p className="text-xs text-slate-300 line-clamp-2">{agent.description}</p>
                )}

                {/* Endpoint Code Box */}
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800/80 font-mono text-[11px] text-slate-400 truncate">
                  <span className="text-indigo-400 select-none">POST </span>
                  {agent.endpoint}
                </div>

                {/* Meta row */}
                <div className="grid grid-cols-2 gap-2 text-xs font-mono text-slate-400 pt-1">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block">Response Path</span>
                    <span className="font-semibold text-slate-200 truncate block">
                      {agent.response_path}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block">Credentials</span>
                    <span className={`font-semibold ${agent.has_credentials ? 'text-amber-300' : 'text-slate-400'}`}>
                      {agent.has_credentials ? 'Stored' : 'None'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Bar */}
              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-1">
                <button
                  onClick={() => void handleTestConnection(agent)}
                  disabled={testingAgentIds.has(agent.id)}
                  title="Send a small test prompt to verify this endpoint and response format. This may incur a small inference/API cost."
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-300 text-xs font-mono font-medium border border-indigo-500/20 flex items-center gap-1 disabled:opacity-50 disabled:cursor-wait transition-colors"
                >
                  {testingAgentIds.has(agent.id) ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Wifi className="w-3 h-3" />
                  )}
                  <span>{testingAgentIds.has(agent.id) ? 'Testing…' : 'Test Connection'}</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(agent)}
                    className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
                    title="Edit Agent"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(agent)}
                    className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition-colors"
                    title="Delete Agent"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {connectionResults[agent.id] && (() => {
                const result = connectionResults[agent.id];
                const tone = result.success
                  ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-300'
                  : 'border-rose-500/20 bg-rose-500/5 text-rose-300';
                const statusLabel: Record<AgentConnectionTestResult['status'], string> = {
                  connected: 'Endpoint responded',
                  configuration_error: 'Configuration issue',
                  timeout: 'Request timed out',
                  unreachable: 'Endpoint unreachable',
                  authentication_error: 'Authentication rejected',
                  unsupported_method: 'POST not supported',
                  rate_limited: 'Rate limited',
                  invalid_response: 'Unexpected response',
                  http_error: 'HTTP error',
                };
                return (
                  <div aria-live="polite" className={`mt-3 rounded-lg border p-2.5 ${tone}`}>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        {result.success ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                        {statusLabel[result.status]}
                      </span>
                      <span className="text-slate-400 font-normal">
                        {result.latency_ms !== null ? `${result.latency_ms} ms` : ''}
                        {result.http_status !== null ? `${result.latency_ms !== null ? ' · ' : ''}HTTP ${result.http_status}` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{result.message}</p>
                  </div>
                );
              })()}
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5 text-indigo-400" />
                <h2 className="text-base font-bold text-white font-mono">
                  {editingAgent ? 'Edit Agent' : 'Add New AI Agent'}
                </h2>
              </div>
              <button
                onClick={closeModal}
                className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs font-mono">
              {/* Name */}
              <div>
                <label className="block text-slate-300 mb-1">Agent Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Customer Support Agent"
                  value={form.name}
                  onChange={(e) => setField('name', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Describe agent role and responsibilities…"
                  value={form.description}
                  onChange={(e) => setField('description', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Endpoint */}
              <div>
                <label className="block text-slate-300 mb-1">API Endpoint URL *</label>
                <input
                  type="url"
                  required
                  placeholder="https://api.yourdomain.com/v1/agent"
                  value={form.endpoint}
                  onChange={(e) => setField('endpoint', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Auth Type */}
              <div>
                <label className="block text-slate-300 mb-1">Authentication Type</label>
                <div className="flex gap-3">
                  {AUTH_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex-1 flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                        form.auth_type === opt.value
                          ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300 font-semibold'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="auth_type"
                        value={opt.value}
                        checked={form.auth_type === opt.value}
                        onChange={() => setField('auth_type', opt.value)}
                        className="sr-only"
                      />
                      <ShieldCheck className="w-4 h-4" />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Credential fields when auth is required */}
              {form.auth_type !== 'none' && (
                <>
                  <div>
                    <label className="block text-slate-300 mb-1">Header Name</label>
                    <input
                      type="text"
                      placeholder={DEFAULT_HEADERS[form.auth_type]}
                      value={form.auth_header_name}
                      onChange={(e) => setField('auth_header_name', e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      The HTTP header name used to send the credential.
                    </p>
                  </div>

                  <div>
                    <label className="block text-slate-300 mb-1">
                      {form.auth_type === 'bearer_token' ? 'Bearer Token' : 'API Key'}
                      {editingAgent?.has_credentials && (
                        <span className="ml-2 text-[10px] text-amber-400 font-sans normal-case">
                          (leave blank to keep existing)
                        </span>
                      )}
                    </label>
                    <div className="relative">
                      <Key className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input
                        type="password"
                        placeholder={
                          editingAgent?.has_credentials
                            ? '••••••••  (stored — enter new value to replace)'
                            : form.auth_type === 'bearer_token'
                            ? 'eyJhbGci…'
                            : 'sk_live_…'
                        }
                        value={form.credential}
                        onChange={(e) => setField('credential', e.target.value)}
                        autoComplete="new-password"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1 font-sans">
                      ⚠ Stored server-side for this development prototype. Not production-secure.
                    </p>
                  </div>
                </>
              )}

              {/* Request & Response templates */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Request Template (JSON)</label>
                  <textarea
                    rows={4}
                    value={form.request_template}
                    onChange={(e) => setField('request_template', e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-slate-300 font-mono text-[11px] focus:outline-none focus:border-indigo-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">Must contain {'{{prompt}}'}.</p>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Response Path</label>
                  <input
                    type="text"
                    placeholder="response"
                    value={form.response_path}
                    onChange={(e) => setField('response_path', e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-300 focus:outline-none focus:border-indigo-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Dot-separated path to the text field in the JSON response.
                    <br />
                    e.g. <span className="text-slate-400">choices.0.message.content</span>
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-md shadow-indigo-950 disabled:opacity-50 flex items-center gap-2"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingAgent ? 'Save Changes' : 'Add Agent'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
