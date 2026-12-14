import { apiFetch } from './client';
import type { PlatformConfig } from '../types';

export async function getPlatformConfig(): Promise<PlatformConfig> {
  return apiFetch<PlatformConfig>('/config');
}
