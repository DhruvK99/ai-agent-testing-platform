import { apiFetch } from './client';
import type { TestCase, TestCaseCreate, TestCaseUpdate } from '../types';
import { getWorkflows } from './workflows';

export async function getWorkflowTestCases(workflowId: number): Promise<TestCase[]> {
  return apiFetch<TestCase[]>(`/workflows/${workflowId}/testcases`);
}

export async function getAllTestCases(): Promise<TestCase[]> {
  const workflows = await getWorkflows();
  const results = await Promise.all(workflows.map((w) => getWorkflowTestCases(w.id)));
  return results.flat();
}

/** Number of test cases per workflow id, so the UI can hide empty workflows. */
export async function getTestCaseCounts(): Promise<Record<number, number>> {
  const testCases = await getAllTestCases();
  const counts: Record<number, number> = {};
  for (const testCase of testCases) {
    counts[testCase.workflow_id] = (counts[testCase.workflow_id] ?? 0) + 1;
  }
  return counts;
}

export async function getTestCase(testCaseId: number): Promise<TestCase> {
  return apiFetch<TestCase>(`/testcases/${testCaseId}`);
}

export async function createTestCase(workflowId: number, data: TestCaseCreate): Promise<TestCase> {
  return apiFetch<TestCase>(`/workflows/${workflowId}/testcases`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateTestCase(testCaseId: number, data: TestCaseUpdate): Promise<TestCase> {
  return apiFetch<TestCase>(`/testcases/${testCaseId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteTestCase(testCaseId: number): Promise<void> {
  return apiFetch<void>(`/testcases/${testCaseId}`, {
    method: 'DELETE',
  });
}
