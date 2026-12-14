import { apiFetch } from './client';
import type { TestRunCreate, TestRunDetail, TestRunSummary } from '../types';

export async function getTestRuns(): Promise<TestRunSummary[]> {
  return apiFetch<TestRunSummary[]>('/test-runs');
}

export async function getTestRun(id: number): Promise<TestRunDetail> {
  return apiFetch<TestRunDetail>(`/test-runs/${id}`);
}

export async function createTestRun(data: TestRunCreate): Promise<TestRunSummary> {
  return apiFetch<TestRunSummary>('/test-runs', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}
