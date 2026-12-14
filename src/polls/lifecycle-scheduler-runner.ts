import {
  MAX_PUBLIC_LIFECYCLE_SCHEDULER_BATCH_LIMIT,
  type PublicLifecycleSchedulerBatchResult,
  type PublicLifecycleSchedulerService,
} from './lifecycle-scheduler-service.js';

export type LifecycleSchedulerRunnerDependencies = {
  scheduler: PublicLifecycleSchedulerService;
  writeSummary(message: string): void;
  writeError(message: string): void;
};

export type LifecycleSchedulerLoopDependencies =
  LifecycleSchedulerRunnerDependencies & {
    /** Injectable sleep for tests; production resolves early on abort. */
    sleep?: (intervalMs: number, signal?: AbortSignal) => Promise<void>;
    signal?: AbortSignal;
  };

const DEFAULT_INTERVAL_MS = 60_000;
const MIN_INTERVAL_MS = 1_000;
const MAX_INTERVAL_MS = 3_600_000;

const USAGE_MESSAGE =
  `lifecycle-scheduler: usage: scheduler:lifecycle -- ` +
  `[--limit <1..${MAX_PUBLIC_LIFECYCLE_SCHEDULER_BATCH_LIMIT}>] ` +
  `[--watch] [--interval-ms <${MIN_INTERVAL_MS}..${MAX_INTERVAL_MS}>]`;

type ParsedSchedulerArgs = {
  limit: number | undefined;
  watch: boolean;
  intervalMs: number;
};

function parseSchedulerArgs(args: string[]): ParsedSchedulerArgs {
  let limit: number | undefined;
  let watch = false;
  let intervalMs = DEFAULT_INTERVAL_MS;
  let seenLimit = false;
  let seenInterval = false;

  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    if (flag === '--watch') {
      if (watch) {
        throw new Error('Invalid lifecycle scheduler arguments');
      }
      watch = true;
      continue;
    }
    if (flag === '--limit' || flag === '--interval-ms') {
      const raw = args[i + 1];
      if (raw === undefined) {
        throw new Error('Invalid lifecycle scheduler arguments');
      }
      const value = Number(raw);
      const max = flag === '--limit' ? MAX_PUBLIC_LIFECYCLE_SCHEDULER_BATCH_LIMIT : MAX_INTERVAL_MS;
      const min = flag === '--limit' ? 1 : MIN_INTERVAL_MS;
      if (!Number.isInteger(value) || value < min || value > max) {
        throw new Error('Invalid lifecycle scheduler arguments');
      }
      if (flag === '--limit') {
        if (seenLimit) throw new Error('Invalid lifecycle scheduler arguments');
        seenLimit = true;
        limit = value;
      } else {
        if (seenInterval) throw new Error('Invalid lifecycle scheduler arguments');
        seenInterval = true;
        intervalMs = value;
      }
      i += 1;
      continue;
    }
    throw new Error('Invalid lifecycle scheduler arguments');
  }

  return { limit, watch, intervalMs };
}

async function runOneBatch(
  limit: number | undefined,
  dependencies: LifecycleSchedulerRunnerDependencies,
): Promise<PublicLifecycleSchedulerBatchResult> {
  const result =
    await dependencies.scheduler.runDuePublicLifecycleAdvancementBatch(limit);
  dependencies.writeSummary(formatSafeSummary(result));
  return result;
}

export async function runLifecycleSchedulerCommand(
  args: string[],
  dependencies: LifecycleSchedulerRunnerDependencies,
): Promise<number> {
  let parsed: ParsedSchedulerArgs;
  try {
    parsed = parseSchedulerArgs(args);
  } catch {
    dependencies.writeError(USAGE_MESSAGE);
    return 1;
  }
  // One-shot command only; --watch is handled by runLifecycleSchedulerLoop
  // from the process entry point so signal handling stays at the edge.
  if (parsed.watch) {
    dependencies.writeError(USAGE_MESSAGE);
    return 1;
  }

  let result: PublicLifecycleSchedulerBatchResult;
  try {
    result = await runOneBatch(parsed.limit, dependencies);
  } catch {
    dependencies.writeError('lifecycle-scheduler: run failed');
    return 1;
  }
  return result.failed.length === 0 ? 0 : 2;
}

/**
 * Resident loop: run one bounded batch, sleep, repeat until aborted.
 * A failed batch is reported with the fixed generic message and the loop
 * continues to the next tick; summaries never contain poll identifiers.
 */
export async function runLifecycleSchedulerLoop(
  args: string[],
  dependencies: LifecycleSchedulerLoopDependencies,
): Promise<number> {
  let parsed: ParsedSchedulerArgs;
  try {
    parsed = parseSchedulerArgs(args);
  } catch {
    dependencies.writeError(USAGE_MESSAGE);
    return 1;
  }
  if (!parsed.watch) {
    dependencies.writeError(USAGE_MESSAGE);
    return 1;
  }

  const sleep =
    dependencies.sleep ??
    ((intervalMs: number, signal?: AbortSignal) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, intervalMs);
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      }));

  while (!dependencies.signal?.aborted) {
    try {
      await runOneBatch(parsed.limit, dependencies);
    } catch {
      dependencies.writeError('lifecycle-scheduler: run failed');
    }
    if (dependencies.signal?.aborted) {
      break;
    }
    await sleep(parsed.intervalMs, dependencies.signal);
  }
  return 0;
}

function formatSafeSummary(result: PublicLifecycleSchedulerBatchResult): string {
  const failedByCode: Record<string, number> = {};
  for (const failure of result.failed) {
    failedByCode[failure.error_code] = (failedByCode[failure.error_code] ?? 0) + 1;
  }
  const summary = {
    candidate_count: result.candidate_count,
    advanced_count: result.advanced.length,
    locked_count: result.advanced.filter(
      (poll) => poll.public_lifecycle_state === 'locked',
    ).length,
    post_lock_count: result.advanced.filter(
      (poll) => poll.public_lifecycle_state === 'post_lock',
    ).length,
    failed_count: result.failed.length,
    failed_by_code: Object.fromEntries(
      Object.entries(failedByCode).sort(([left], [right]) =>
        left.localeCompare(right),
      ),
    ),
  };
  return `lifecycle-scheduler: ${JSON.stringify(summary)}`;
}
