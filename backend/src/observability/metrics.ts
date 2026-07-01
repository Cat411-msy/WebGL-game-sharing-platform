export interface QueueDepths {
  queued: number;
  running: number;
  retryWait: number;
  dead: number;
}

export interface ProcessingResult {
  success: boolean;
  durationMs: number;
  retryCount?: number;
}

export interface ApiRequestMetric {
  method: string;
  route: string;
  statusCode: number;
  durationMs: number;
}

interface DurationSnapshot {
  count: number;
  total: number;
  average: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

const nonNegative = (value: number) =>
  Number.isFinite(value) ? Math.max(0, value) : 0;

const percentile = (sortedValues: number[], ratio: number) => {
  if (sortedValues.length === 0) return 0;
  const index = Math.max(0, Math.ceil(sortedValues.length * ratio) - 1);
  return sortedValues[index];
};

const durationSnapshot = (values: number[]): DurationSnapshot => {
  const sorted = [...values].sort((left, right) => left - right);
  const total = sorted.reduce((sum, value) => sum + value, 0);

  return {
    count: sorted.length,
    total,
    average: sorted.length === 0 ? 0 : total / sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted.length === 0 ? 0 : sorted[sorted.length - 1],
  };
};

export class InMemoryMetrics {
  private queueDepths: QueueDepths = {
    queued: 0,
    running: 0,
    retryWait: 0,
    dead: 0,
  };

  private processingTotal = 0;
  private processingFailures = 0;
  private processingRetryCount = 0;
  private processingDurations: number[] = [];

  private apiTotal = 0;
  private apiErrors = 0;
  private apiDurations: number[] = [];
  private apiRequests = new Map<string, {
    method: string;
    route: string;
    statusCode: number;
    count: number;
  }>();

  setQueueDepths(depths: QueueDepths) {
    this.queueDepths = {
      queued: nonNegative(depths.queued),
      running: nonNegative(depths.running),
      retryWait: nonNegative(depths.retryWait),
      dead: nonNegative(depths.dead),
    };
  }

  recordProcessing(result: ProcessingResult) {
    this.processingTotal += 1;
    if (!result.success) {
      this.processingFailures += 1;
    }
    this.processingRetryCount += nonNegative(result.retryCount ?? 0);
    this.processingDurations.push(nonNegative(result.durationMs));
  }

  recordApiRequest(metric: ApiRequestMetric) {
    const method = metric.method.toUpperCase();
    const route = metric.route || 'unknown';
    const statusCode = metric.statusCode;
    const key = `${method}\u0000${route}\u0000${statusCode}`;
    const existing = this.apiRequests.get(key);

    this.apiTotal += 1;
    if (statusCode >= 400) {
      this.apiErrors += 1;
    }
    this.apiDurations.push(nonNegative(metric.durationMs));

    if (existing) {
      existing.count += 1;
    } else {
      this.apiRequests.set(key, {
        method,
        route,
        statusCode,
        count: 1,
      });
    }
  }

  getSnapshot() {
    const queueDepth = {
      ...this.queueDepths,
      total: Object.values(this.queueDepths).reduce((sum, value) => sum + value, 0),
    };

    return {
      queueDepth,
      processing: {
        total: this.processingTotal,
        failures: this.processingFailures,
        failureRate: this.processingTotal === 0
          ? 0
          : this.processingFailures / this.processingTotal,
        retryCount: this.processingRetryCount,
        durationMs: durationSnapshot(this.processingDurations),
      },
      api: {
        total: this.apiTotal,
        errors: this.apiErrors,
        errorRate: this.apiTotal === 0 ? 0 : this.apiErrors / this.apiTotal,
        durationMs: durationSnapshot(this.apiDurations),
        requests: Array.from(this.apiRequests.values()),
      },
    };
  }

  reset() {
    this.queueDepths = {
      queued: 0,
      running: 0,
      retryWait: 0,
      dead: 0,
    };
    this.processingTotal = 0;
    this.processingFailures = 0;
    this.processingRetryCount = 0;
    this.processingDurations = [];
    this.apiTotal = 0;
    this.apiErrors = 0;
    this.apiDurations = [];
    this.apiRequests.clear();
  }
}

export const metrics = new InMemoryMetrics();

export default metrics;
