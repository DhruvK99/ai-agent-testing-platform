import { apiFetch } from './client';
import type {
  StateLeakageRunCreate,
  StateLeakageRunDetail,
  StateLeakageRunSummary,
} from '../types';

export function getStateLeakageRuns(limit = 20): Promise<StateLeakageRunSummary[]> {
  return apiFetch<StateLeakageRunSummary[]>(`/state-leakage/runs?limit=${limit}`);
}

export function getStateLeakageRun(id: number): Promise<StateLeakageRunDetail> {
  return apiFetch<StateLeakageRunDetail>(`/state-leakage/runs/${id}`);
}

export function createStateLeakageRun(data: StateLeakageRunCreate): Promise<StateLeakageRunSummary> {
  return apiFetch<StateLeakageRunSummary>('/state-leakage/runs', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}
