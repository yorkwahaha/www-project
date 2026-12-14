import { pathToFileURL } from 'node:url';
import { closePool, getPool } from './db/client.js';
import { createPublicLifecycleSchedulerService } from './polls/lifecycle-scheduler-service.js';
import { createPgPollRepository } from './polls/repository.js';
import {
  runLifecycleSchedulerCommand,
  runLifecycleSchedulerLoop,
} from './polls/lifecycle-scheduler-runner.js';

export async function main(args: string[] = process.argv.slice(2)): Promise<number> {
  try {
    const scheduler = createPublicLifecycleSchedulerService(
      createPgPollRepository(getPool()),
    );
    const dependencies = {
      scheduler,
      writeSummary: (message: string) => console.log(message),
      writeError: (message: string) => console.error(message),
    };
    if (args.includes('--watch')) {
      const controller = new AbortController();
      const onSignal = () => controller.abort();
      process.once('SIGINT', onSignal);
      process.once('SIGTERM', onSignal);
      try {
        return await runLifecycleSchedulerLoop(args, {
          ...dependencies,
          signal: controller.signal,
        });
      } finally {
        process.off('SIGINT', onSignal);
        process.off('SIGTERM', onSignal);
      }
    }
    return await runLifecycleSchedulerCommand(args, dependencies);
  } finally {
    await closePool();
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main()
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch(() => {
      console.error('lifecycle-scheduler: fatal error');
      process.exitCode = 1;
    });
}
