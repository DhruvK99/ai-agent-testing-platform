import { apiFetch } from './client';
import type { Workflow, WorkflowCreate, WorkflowUpdate } from '../types';

export async function getWorkflows(): Promise<Workflow[]> {
  return apiFetch<Workflow[]>('/workflows');
}

export async function getWorkflow(id: number): Promise<Workflow> {
  return apiFetch<Workflow>(`/workflows/${id}`);
}

export async function createWorkflow(data: WorkflowCreate): Promise<Workflow> {
  return apiFetch<Workflow>('/workflows', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateWorkflow(id: number, data: WorkflowUpdate): Promise<Workflow> {
  return apiFetch<Workflow>(`/workflows/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteWorkflow(id: number): Promise<void> {
  return apiFetch<void>(`/workflows/${id}`, {
    method: 'DELETE',
  });
}
