import { apiFetch } from './client';
import type { EvaluationSummary, TestResultHistory } from '../types';

export function getEvaluationSummary(): Promise<EvaluationSummary> {
  return apiFetch<EvaluationSummary>('/evaluations/summary');
}

/** Explicitly judge one saved result; this may consume Gemini API quota. */
export function evaluateResultWithGemini(resultId: number): Promise<TestResultHistory> {
  return apiFetch<TestResultHistory>(`/evaluations/results/${resultId}/gemini`, {
    method: 'POST',
  });
}

/** Explicitly compare the expected and actual outputs using text embeddings. */
export function evaluateResultSemanticSimilarity(resultId: number): Promise<TestResultHistory> {
  return apiFetch<TestResultHistory>(`/evaluations/results/${resultId}/semantic-similarity`, {
    method: 'POST',
  });
}
