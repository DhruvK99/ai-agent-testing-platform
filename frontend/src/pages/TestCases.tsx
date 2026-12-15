import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileCode,
  Plus,
  Search,
  Filter,
  Edit,
  Trash2,
  Loader2,
  X,
  AlertCircle,
  GitFork,
} from 'lucide-react';
import type { TestCase, Workflow } from '../types';
import { getWorkflows } from '../api/workflows';
import {
  getAllTestCases,
  createTestCase,
  updateTestCase,
  deleteTestCase,
} from '../api/testCases';
import { useToast } from '../components/ui/toastContext';

export const TestCases: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingTestCase, setEditingTestCase] = useState<TestCase | null>(null);

  // Form fields matching TestCase model
  const [name, setName] = useState<string>('');
  const [targetWorkflowId, setTargetWorkflowId] = useState<number>(0);
  const [prompt, setPrompt] = useState<string>('');
  const [expectedOutput, setExpectedOutput] = useState<string>('');
  const [difficulty, setDifficulty] = useState<string>('Medium');
  const [category, setCategory] = useState<string>('Functional');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Delete State
  const [deletingTestCase, setDeletingTestCase] = useState<TestCase | null>(null);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const realWorkflows = await getWorkflows();
      setWorkflows(realWorkflows);

      setTargetWorkflowId((prev) =>
        prev === 0 && realWorkflows.length > 0 ? realWorkflows[0].id : prev
      );

      const realTestCases = await getAllTestCases();
      setTestCases(realTestCases);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch test cases from backend';
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    // Fetch on mount. State updates happen after the async request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadInitialData();
  }, [loadInitialData]);

  const openCreateModal = () => {
    setEditingTestCase(null);
    setName('');
    if (workflows.length > 0) setTargetWorkflowId(workflows[0].id);
    setPrompt('');
    setExpectedOutput('');
    setDifficulty('Medium');
    setCategory('Functional');
    setIsModalOpen(true);
  };

  const openEditModal = (tc: TestCase) => {
    setEditingTestCase(tc);
    setName(tc.name);
    setTargetWorkflowId(tc.workflow_id);
    setPrompt(tc.prompt);
    setExpectedOutput(tc.expected_output);
    setDifficulty(tc.difficulty || 'Medium');
    setCategory(tc.category || 'Functional');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim() || !expectedOutput.trim()) {
      showToast('Name, Prompt, and Expected Output are required', 'error');
      return;
    }
    if (!targetWorkflowId) {
      showToast('Please select a valid Workflow', 'error');
      return;
    }

    setSubmitting(true);
    try {
      if (editingTestCase) {
        await updateTestCase(editingTestCase.id, {
          name,
          prompt,
          expected_output: expectedOutput,
          difficulty,
          category,
        });
        showToast(`Test Case "${name}" updated successfully`);
      } else {
        await createTestCase(targetWorkflowId, {
          name,
          prompt,
          expected_output: expectedOutput,
          difficulty,
          category,
        });
        showToast(`Test Case "${name}" created successfully`);
      }
      setIsModalOpen(false);
      await loadInitialData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingTestCase) return;
    setSubmitting(true);
    try {
      await deleteTestCase(deletingTestCase.id);
      showToast(`Test Case "${deletingTestCase.name}" deleted`);
      setDeletingTestCase(null);
      await loadInitialData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete test case', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Filter logic
  const filteredTestCases = testCases.filter((tc) => {
    const matchesSearch =
      tc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tc.prompt.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tc.id.toString().includes(searchQuery);

    const matchesWorkflow =
      selectedWorkflowId === 'all' || tc.workflow_id.toString() === selectedWorkflowId;

    const matchesCategory =
      selectedCategory === 'all' || (tc.category && tc.category === selectedCategory);

    const matchesDifficulty =
      selectedDifficulty === 'all' || (tc.difficulty && tc.difficulty === selectedDifficulty);

    return matchesSearch && matchesWorkflow && matchesCategory && matchesDifficulty;
  });

  const getWorkflowName = (wId: number) => {
    const found = workflows.find((w) => w.id === wId);
    return found ? found.name : `Workflow #${wId}`;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Test Cases</h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage test prompts and expected evaluation standards across workflows.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          disabled={workflows.length === 0}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg shadow-md shadow-indigo-950 transition-all self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create Test Case</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Search prompt or name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Workflow Filter */}
        <div className="flex items-center gap-2">
          <GitFork className="w-4 h-4 text-slate-500 shrink-0" />
          <select
            value={selectedWorkflowId}
            onChange={(e) => setSelectedWorkflowId(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Workflows</option>
            {workflows.map((w) => (
              <option key={w.id} value={w.id.toString()}>
                {w.name} (#{w.id})
              </option>
            ))}
          </select>
        </div>

        {/* Category Filter */}
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-500 shrink-0" />
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Categories</option>
            <option value="Functional">Functional</option>
            <option value="Edge Case">Edge Case</option>
            <option value="Security">Security</option>
            <option value="Compliance">Compliance</option>
          </select>
        </div>

        {/* Difficulty Filter */}
        <div className="flex items-center gap-2">
          <select
            value={selectedDifficulty}
            onChange={(e) => setSelectedDifficulty(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex flex-col items-center justify-center p-12 bg-slate-900/50 border border-slate-800 rounded-2xl">
          <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
          <p className="text-xs text-slate-400">Loading test cases from FastAPI backend...</p>
        </div>
      )}

      {/* Error */}
      {error && !loading && (
        <div className="p-4 bg-rose-950/40 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            onClick={loadInitialData}
            className="px-3 py-1 bg-rose-900/60 hover:bg-rose-800/60 rounded text-white"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty Table State */}
      {!loading && !error && filteredTestCases.length === 0 && (
        <div className="p-12 text-center bg-slate-900/50 border border-slate-800/80 rounded-2xl space-y-3">
          <FileCode className="w-8 h-8 text-slate-600 mx-auto" />
          <h3 className="text-sm font-bold text-white">No Test Cases Found</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto font-sans">
            {testCases.length === 0
              ? 'No test cases exist in the database yet. Create a workflow first or add your first test case.'
              : 'No test cases match your current filter criteria.'}
          </p>
          {workflows.length > 0 && (
            <button
              onClick={openCreateModal}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg"
            >
              Create Test Case
            </button>
          )}
        </div>
      )}

      {/* Test Cases Table */}
      {!loading && !error && filteredTestCases.length > 0 && (
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>
              Showing <strong className="text-white">{filteredTestCases.length}</strong> of{' '}
              <strong className="text-white">{testCases.length}</strong> test cases
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-3 py-2.5">ID</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Workflow</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">Difficulty</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {filteredTestCases.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-3 py-3 font-bold text-slate-400">#TC-{tc.id}</td>
                    <td className="px-3 py-3 font-semibold text-white">{tc.name}</td>
                    <td
                      onClick={() => navigate(`/workflows/${tc.workflow_id}`)}
                      className="px-3 py-3 text-indigo-400 hover:underline cursor-pointer"
                    >
                      {getWorkflowName(tc.workflow_id)}
                    </td>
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
                    <td className="px-3 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openEditModal(tc)}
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
        </div>
      )}

      {/* Create / Edit Test Case Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingTestCase ? `Edit Test Case #${editingTestCase.id}` : 'Create Test Case'}
              </h3>
              <button onClick={() => setIsModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400 hover:text-white" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">Test Case Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Refund Edge Case Validation"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>

              {!editingTestCase && (
                <div>
                  <label className="block text-slate-300 mb-1">Workflow *</label>
                  <select
                    value={targetWorkflowId}
                    onChange={(e) => setTargetWorkflowId(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                  >
                    {workflows.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} (#{w.id})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-300 mb-1">Prompt *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Prompt text sent to agent during evaluation..."
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Expected Output *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Expected behavior description or gold answer..."
                  value={expectedOutput}
                  onChange={(e) => setExpectedOutput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Difficulty</label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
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
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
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
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 bg-slate-800 rounded text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded text-white font-semibold flex items-center gap-1.5"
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
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setDeletingTestCase(null)}
                className="px-3 py-1.5 bg-slate-800 rounded text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={submitting}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 rounded text-white font-semibold flex items-center gap-1.5"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
