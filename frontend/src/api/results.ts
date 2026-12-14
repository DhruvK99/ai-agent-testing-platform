import { apiFetch } from './client';
import type { TestResultHistory } from '../types';

export function getResults(limit = 200): Promise<TestResultHistory[]> {
  return apiFetch<TestResultHistory[]>(`/results?limit=${limit}`);
}
