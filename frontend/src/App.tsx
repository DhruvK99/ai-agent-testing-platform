import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MainLayout } from './components/layout/MainLayout';
import { Dashboard } from './pages/Dashboard';
import { Agents } from './pages/Agents';
import { Workflows } from './pages/Workflows';
import { WorkflowDetail } from './pages/WorkflowDetail';
import { TestCases } from './pages/TestCases';
import { TestRuns } from './pages/TestRuns';
import { RunDetail } from './pages/RunDetail';
import { Results } from './pages/Results';
import { Evaluations } from './pages/Evaluations';
import { StateLeakage } from './pages/StateLeakage';
import { Settings } from './pages/Settings';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MainLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="agents" element={<Agents />} />
          <Route path="workflows" element={<Workflows />} />
          <Route path="workflows/:id" element={<WorkflowDetail />} />
          <Route path="test-cases" element={<TestCases />} />
          <Route path="test-runs" element={<TestRuns />} />
          <Route path="test-runs/:id" element={<RunDetail />} />
          <Route path="results" element={<Results />} />
          <Route path="evaluations" element={<Evaluations />} />
          <Route path="state-leakage" element={<StateLeakage />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
