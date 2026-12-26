import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET() {
  return proxyToApi('/work-orders/technicians');
}
