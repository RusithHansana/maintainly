import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function POST() {
  return proxyToApi('/maintenance/schedules/run', { method: 'POST' });
}
