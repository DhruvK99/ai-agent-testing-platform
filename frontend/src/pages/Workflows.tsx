import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GitFork,
  Plus,
  Edit,
  Trash2,
  Eye,
  FileCode,
  Calendar,
  Loader2,
  X,
  AlertCircle,
} from 'lucide-react';
import type { Workflow } from '../types';
import { getWorkflows, createWorkflow, updateWorkflow, deleteWorkflow } from '../api/workflows';
import { getWorkflowTestCases } from '../api/testCases';
import { useToast } from '../components/ui/toastContext';

interface WorkflowWithCount extends Workflow {
  testCasesCount: number;
}

export const Workflows: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [workflows, setWorkflows] = useState<WorkflowWithCount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingWorkflow, setEditingWorkflow] = useState<Workflow | null>(null);
  const [name, setName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Delete Confirmation Modal State
  const [deletingWorkflow, setDeletingWorkflow] = useState<WorkflowWithCount | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadWorkflowsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const realWorkflows = await getWorkflows();
      const withCounts = await Promise.all(
        realWorkflows.map(async (w) => {
          try {
            const cases = await getWorkflowTestCases(w.id);
            return { ...w, testCasesCount: cases.length };
          } catch {
            return { ...w, testCasesCount: 0 };
          }
        })
      );
      setWorkflows(withCounts);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch workflows from backend';
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    // Fetch on mount. State updates happen after the async request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadWorkflowsData();
  }, [loadWorkflowsData]);

  const openCreateModal = () => {
    setEditingWorkflow(null);
    setName('');
    setDescription('');
    setIsModalOpen(true);
  };

  const openEditModal = (workflow: Workflow) => {
    setEditingWorkflow(workflow);
    setName(workflow.name);
    setDescription(workflow.description);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Workflow name is required', 'error');
      return;
    }
    setSubmitting(true);
    try {
      if (editingWorkflow) {
        await updateWorkflow(editingWorkflow.id, { name, description });
        showToast(`Workflow "${name}" updated successfully`);
      } else {
        await createWorkflow({ name, description });
        showToast(`Workflow "${name}" created successfully`);
      }
      setIsModalOpen(false);
      await loadWorkflowsData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingWorkflow) return;
    setSubmitting(true);
    setDeleteError(null);
    try {
      await deleteWorkflow(deletingWorkflow.id);
      showToast(`Workflow "${deletingWorkflow.name}" deleted successfully`);
      setDeletingWorkflow(null);
      await loadWorkflowsData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete workflow';
      setDeleteError(message);
      showToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Workflows</h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage your evaluation workflows stored in PostgreSQL.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-semibold rounded-lg shadow-md shadow-indigo-950 transition-all self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create Workflow</span>
        </button>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="flex flex-col items-center justify-center p-12 bg-slate-900/50 border border-slate-800 rounded-2xl">
          <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
          <p className="text-xs font-mono text-slate-400">Fetching workflows from FastAPI backend...</p>
        </div>
      )}

      {/* Error Message */}
      {error && !loading && (
        <div className="p-4 bg-rose-950/40 border border-rose-500/30 rounded-xl text-xs font-mono text-rose-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            onClick={loadWorkflowsData}
            className="px-3 py-1 bg-rose-900/60 hover:bg-rose-800/60 rounded text-white"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && workflows.length === 0 && (
        <div className="flex flex-col items-center justify-center p-12 bg-slate-900/50 border border-slate-800/80 rounded-2xl text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-400">
            <GitFork className="w-6 h-6" />
          </div>
          <div className="max-w-md">
            <h3 className="text-sm font-bold text-white font-mono">No Workflows Created Yet</h3>
            <p className="text-xs text-slate-400 mt-1">
              Create your first workflow to organize test cases into modular evaluation pipelines.
            </p>
          </div>
          <button
            onClick={openCreateModal}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-semibold rounded-lg shadow-md shadow-indigo-950"
          >
            Create First Workflow
          </button>
        </div>
      )}

      {/* Workflows Cards Grid */}
      {!loading && !error && workflows.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {workflows.map((workflow) => (
            <div
              key={workflow.id}
              className="p-5 rounded-xl bg-slate-900/70 border border-slate-800/80 hover:border-slate-700/80 transition-all flex flex-col justify-between space-y-4 shadow-sm group"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 font-mono text-xs font-bold">
                      #{workflow.id}
                    </div>
                    <div>
                      <h3
                        onClick={() => navigate(`/workflows/${workflow.id}`)}
                        className="text-sm font-bold text-white font-mono hover:text-indigo-300 cursor-pointer transition-colors"
                      >
                        {workflow.name}
                      </h3>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono mt-0.5">
                        <Calendar className="w-3 h-3 text-slate-500" />
                        <span>{new Date(workflow.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-300 line-clamp-2 min-h-[36px]">
                  {workflow.description || 'No description provided.'}
                </p>

                <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950/80 border border-slate-800/80 font-mono text-xs text-slate-300">
                  <div className="flex items-center gap-2">
                    <FileCode className="w-4 h-4 text-purple-400" />
                    <span>Test Cases:</span>
                  </div>
                  <span className="font-bold text-white px-2 py-0.5 bg-purple-500/10 border border-purple-500/20 rounded">
                    {workflow.testCasesCount} Cases
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <button
                  onClick={() => navigate(`/workflows/${workflow.id}`)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 text-xs font-mono font-medium border border-indigo-500/30 transition-colors flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Details</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(workflow)}
                    className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
                    title="Edit Workflow"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      setDeleteError(null);
                      setDeletingWorkflow(workflow);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition-colors"
                    title="Delete Workflow"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl p-6 space-y-5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2">
                <GitFork className="w-5 h-5 text-indigo-400" />
                <h2 className="text-base font-bold text-white font-mono">
                  {editingWorkflow ? 'Edit Workflow' : 'Create New Workflow'}
                </h2>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs font-mono">
              <div>
                <label className="block text-slate-300 mb-1">Workflow Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Refund Workflow"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Description</label>
                <textarea
                  rows={3}
                  placeholder="Describe the workflow scope and requirements..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-md shadow-indigo-950 flex items-center gap-1.5"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingWorkflow ? 'Save Changes' : 'Create Workflow'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingWorkflow && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/30 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4 font-mono text-xs">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertCircle className="w-6 h-6 shrink-0" />
              <h3 className="text-sm font-bold text-white">Delete Workflow?</h3>
            </div>
            <p className="text-slate-300">
              Are you sure you want to delete workflow <strong className="text-white">"{deletingWorkflow.name}"</strong>? This cannot be undone.
            </p>
            {deletingWorkflow.testCasesCount > 0 && (
              <p className="text-amber-300">
                This workflow has {deletingWorkflow.testCasesCount} test case(s). Delete them first, then delete the workflow.
              </p>
            )}
            {deleteError && (
              <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200">
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                onClick={() => {
                  setDeleteError(null);
                  setDeletingWorkflow(null);
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={submitting || deletingWorkflow.testCasesCount > 0}
                title={
                  deletingWorkflow.testCasesCount > 0
                    ? 'Delete the test cases in this workflow first'
                    : 'Delete this workflow'
                }
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold shadow-md shadow-rose-950 flex items-center gap-1.5"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete Workflow</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
