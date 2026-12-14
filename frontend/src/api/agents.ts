import { apiFetch } from './client';
import type { Agent, AgentConnectionTestResult, AgentCreate, AgentUpdate } from '../types';

export async function getAgents(): Promise<Agent[]> {
  return apiFetch<Agent[]>('/agents');
}

export async function getAgent(id: number): Promise<Agent> {
  return apiFetch<Agent>(`/agents/${id}`);
}

export async function createAgent(data: AgentCreate): Promise<Agent> {
  return apiFetch<Agent>('/agents', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateAgent(id: number, data: AgentUpdate): Promise<Agent> {
  return apiFetch<Agent>(`/agents/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteAgent(id: number): Promise<void> {
  return apiFetch<void>(`/agents/${id}`, {
    method: 'DELETE',
  });
}


export async function testAgentConnection(id: number): Promise<AgentConnectionTestResult> {
  return apiFetch<AgentConnectionTestResult>(`/agents/${id}/ping`, {
    method: 'POST',
  });
}
