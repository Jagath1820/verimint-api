import type { IHealthResponse } from './health.schema'

export class HealthService {
  check(): IHealthResponse {
    return {
      ok: true,
      service: 'verimint-api',
    }
  }
}
