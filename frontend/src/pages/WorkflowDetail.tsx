import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  PlaySquare,
  Edit,
  Trash2,
  FileCode,
  Calendar,
  Loader2,
  AlertCircle,
  Database,
  X,
} from 'lucide-react';
import type { Workflow, TestCase } from '../types';
import { getWorkflow, updateWorkflow } from '../api/workflows';
import {
  getWorkflowTestCases,
  createTestCase,
  updateTestCase,
  deleteTestCase,
} from '../api/testCases';
import { useToast } from '../components/ui/toastContext';

export const WorkflowDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const workflowId = Number(id);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Workflow Edit Modal
  const [isEditWorkflowOpen, setIsEditWorkflowOpen] = useState<boolean>(false);
  const [wfName, setWfName] = useState<string>('');
  const [wfDesc, setWfDesc] = useState<string>('');

  // Test Case Modal
  const [isTestCaseModalOpen, setIsTestCaseModalOpen] = useState<boolean>(false);
  const [editingTestCase, setEditingTestCase] = useState<TestCase | null>(null);
  const [tcName, setTcName] = useState<string>('');
  const [tcPrompt, setTcPrompt] = useState<string>('');
  const [tcExpectedOutput, setTcExpectedOutput] = useState<string>('');
  const [tcDifficulty, setTcDifficulty] = useState<string>('Medium');
  const [tcCategory, setTcCategory] = useState<string>('Functional');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Delete TestCase State
  const [deletingTestCase, setDeletingTestCase] = useState<TestCase | null>(null);

  const loadData = useCallback(async () => {
    if (!workflowId || isNaN(workflowId)) {
      setError('Invalid workflow ID');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [wfData, casesData] = await Promise.all([
        getWorkflow(workflowId),
        getWorkflowTestCases(workflowId),
      ]);
      setWorkflow(wfData);
      setTestCases(casesData);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load workflow details';
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [workflowId, showToast]);

  useEffect(() => {
    // Fetch on mount. State updates happen after the async request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  const handleUpdateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfName.trim()) return;
    setSubmitting(true);
    try {
      const updated = await updateWorkflow(workflowId, { name: wfName, description: wfDesc });
      setWorkflow(updated);
      showToast('Workflow details updated');
      setIsEditWorkflowOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openAddTestCaseModal = () => {
    setEditingTestCase(null);
    setTcName('');
    setTcPrompt('');
    setTcExpectedOutput('');
    setTcDifficulty('Medium');
    setTcCategory('Functional');
    setIsTestCaseModalOpen(true);
  };

  const openEditTestCaseModal = (tc: TestCase) => {
    setEditingTestCase(tc);
    setTcName(tc.name);
    setTcPrompt(tc.prompt);
    setTcExpectedOutput(tc.expected_output);
    setTcDifficulty(tc.difficulty || 'Medium');
    setTcCategory(tc.category || 'Functional');
    setIsTestCaseModalOpen(true);
  };

  const handleSaveTestCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tcName.trim() || !tcPrompt.trim() || !tcExpectedOutput.trim()) {
      showToast('Name, Prompt, and Expected Output are required', 'error');
      return;
    }
    setSubmitting(true);
    try {
      if (editingTestCase) {
        await updateTestCase(editingTestCase.id, {
          name: tcName,
          prompt: tcPrompt,
          expected_output: tcExpectedOutput,
          difficulty: tcDifficulty,
          category: tcCategory,
        });
        showToast(`Test Case "${tcName}" updated`);
      } else {
        await createTestCase(workflowId, {
          name: tcName,
          prompt: tcPrompt,
          expected_output: tcExpectedOutput,
          difficulty: tcDifficulty,
          category: tcCategory,
        });
        showToast(`Test Case "${tcName}" created`);
      }
      setIsTestCaseModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save test case', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTestCase = async () => {
    if (!deletingTestCase) return;
    setSubmitting(true);
    try {
      await deleteTestCase(deletingTestCase.id);
      showToast(`Test Case "${deletingTestCase.name}" deleted`);
      setDeletingTestCase(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete test case', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 bg-slate-900/50 border border-slate-800 rounded-2xl">
        <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
        <p className="text-xs font-mono text-slate-400">Loading workflow #{workflowId} from FastAPI...</p>
      </div>
    );
  }

  if (error || !workflow) {
    return (
      <div className="space-y-4 font-mono">
        <button
          onClick={() => navigate('/workflows')}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Workflows</span>
        </button>
        <div className="p-6 bg-rose-950/40 border border-rose-500/30 rounded-2xl text-xs text-rose-300 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            <AlertCircle className="w-5 h-5 text-rose-400" />
            <span>Workflow Not Found</span>
          </div>
          <p>{error || 'The requested workflow could not be found in the database.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300 font-mono">
      {/* Back Button */}
      <button
        onClick={() => navigate('/workflows')}
        className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Workflows</span>
      </button>

      {/* Workflow Header Banner */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800/80 space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-semibold">
                ID #{workflow.id}
              </span>
              <h1 className="text-2xl font-bold text-white tracking-tight">{workflow.name}</h1>
            </div>
            <p className="text-xs text-slate-300 font-sans">{workflow.description || 'No description provided.'}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setWfName(workflow.name);
                setWfDesc(workflow.description);
                setIsEditWorkflowOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg border border-slate-700 transition-all"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Edit Workflow</span>
            </button>
            <button
              onClick={() => navigate('/test-runs')}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg shadow-md shadow-indigo-950 transition-all"
            >
              <PlaySquare className="w-4 h-4" />
              <span>Run Workflow</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800/60 flex flex-wrap items-center gap-6 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-500" />
            <span>Created: {new Date(workflow.created_at).toLocaleString()}</span>
          </div>
          <div className="flex items-center gap-2">
            <FileCode className="w-4 h-4 text-purple-400" />
            <span>Total Test Cases: <strong className="text-white">{testCases.length}</strong></span>
          </div>
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-400" />
            <span>PostgreSQL Table: <strong className="text-emerald-300">workflows</strong></span>
          </div>
        </div>
      </div>

      {/* Test Cases Section */}
      <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Test Cases</h2>
            <p className="text-xs text-slate-400 font-sans">
              Test cases associated with this workflow in the database.
            </p>
          </div>
          <button
            onClick={openAddTestCaseModal}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Test Case</span>
          </button>
        </div>

        {testCases.length === 0 ? (
          <div className="p-8 text-center bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-3">
            <FileCode className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-xs text-slate-400 font-sans">No test cases created for this workflow yet.</p>
            <button
              onClick={openAddTestCaseModal}
              className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-lg font-sans"
            >
              Create First Test Case
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-3 py-2.5">ID</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">Difficulty</th>
                  <th className="px-3 py-2.5">Prompt Preview</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {testCases.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-3 py-3 font-bold text-slate-400">#TC-{tc.id}</td>
                    <td className="px-3 py-3 font-semibold text-white">{tc.name}</td>
                    <td className="px-3 py-3">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 text-[10px]">
                        {tc.category || 'General'}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          tc.difficulty === 'Hard'
                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                            : tc.difficulty === 'Medium'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                            : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        }`}
                      >
                        {tc.difficulty || 'Medium'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-400 max-w-xs truncate font-sans">
                      {tc.prompt}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openEditTestCaseModal(tc)}
                          className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingTestCase(tc)}
                          className="p-1.5 text-slate-400 hover:text-rose-400 rounded hover:bg-slate-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Workflow Modal */}
      {isEditWorkflowOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">Edit Workflow #{workflow.id}</h3>
              <button onClick={() => setIsEditWorkflowOpen(false)}>
                <X className="w-4 h-4 text-slate-400 hover:text-white" />
              </button>
            </div>
            <form onSubmit={handleUpdateWorkflow} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={wfName}
                  onChange={(e) => setWfName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={wfDesc}
                  onChange={(e) => setWfDesc(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditWorkflowOpen(false)}
                  className="px-3 py-1.5 bg-slate-800 rounded text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded text-white font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Test Case Modal */}
      {isTestCaseModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingTestCase ? `Edit Test Case #${editingTestCase.id}` : 'Create Test Case'}
              </h3>
              <button onClick={() => setIsTestCaseModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400 hover:text-white" />
              </button>
            </div>

            <form onSubmit={handleSaveTestCase} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">Test Case Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Standard Refund Invalidation"
                  value={tcName}
                  onChange={(e) => setTcName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Prompt *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Prompt sent to the AI agent..."
                  value={tcPrompt}
                  onChange={(e) => setTcPrompt(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Expected Output *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Expected ideal response or evaluation behavior..."
                  value={tcExpectedOutput}
                  onChange={(e) => setTcExpectedOutput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Difficulty</label>
                  <select
                    value={tcDifficulty}
                    onChange={(e) => setTcDifficulty(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Category</label>
                  <select
                    value={tcCategory}
                    onChange={(e) => setTcCategory(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                  >
                    <option value="Functional">Functional</option>
                    <option value="Edge Case">Edge Case</option>
                    <option value="Security">Security</option>
                    <option value="Compliance">Compliance</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsTestCaseModalOpen(false)}
                  className="px-3 py-1.5 bg-slate-800 rounded text-slate-300 font-sans"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded text-white font-semibold flex items-center gap-1.5 font-sans"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingTestCase ? 'Save Changes' : 'Create Test Case'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Test Case Modal */}
      {deletingTestCase && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/30 rounded-2xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2 text-rose-400 font-bold">
              <AlertCircle className="w-5 h-5" />
              <span>Delete Test Case #{deletingTestCase.id}?</span>
            </div>
            <p className="text-slate-300 font-sans">
              Are you sure you want to delete test case "{deletingTestCase.name}" from PostgreSQL?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 font-sans">
              <button
                onClick={() => setDeletingTestCase(null)}
                className="px-3 py-1.5 bg-slate-800 rounded text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteTestCase}
                disabled={submitting}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 rounded text-white font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
