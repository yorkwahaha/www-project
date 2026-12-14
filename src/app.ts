import { createUserAuthResolverFromEnv } from './auth/user-auth-resolver.js';
import { createProductionCredentialVerifierFromEnv } from './auth/production-credential-verifier.js';
import { createAdminCorrectionServices } from './admin/create-admin-correction-services.js';
import { createPgAbuseAuditEventRepository } from './abuse/audit.js';
import { createPgAbuseReviewRepository } from './abuse/review-repository.js';
import { createCreatorSessionConfigFromEnv } from './creator-sessions/config.js';
import { createPgCreatorSessionRepository } from './creator-sessions/repository.js';
import { createCreatorSessionService } from './creator-sessions/service.js';
import { checkDatabaseReady, getPool } from './db/client.js';
import { createAdminAuthFromEnv } from './http/admin-auth.js';
import {
  createHttpRateLimitOptionsFromEnv,
  createPostgresHttpRateLimiter,
} from './http/rate-limit.js';
import { createHttpServer } from './http/server.js';
import { getHealthStatus, type HealthStatus } from './milestone.js';
import { createPgPollRepository } from './polls/repository.js';
import { createPollService } from './polls/service.js';
import type { PollService } from './polls/service.js';
import { createPgPublicGovernanceEventRepository } from './governance/repository.js';
import { createPublicGovernanceEventService } from './governance/service.js';
import { createPgPublicNoticeRepository } from './public-notices/repository.js';
import { createPublicNoticeService } from './public-notices/service.js';
import { createLoginSessionConfigFromEnv } from './http/login-session-routes.js';
import { createPgUserSessionRepository } from './user-sessions/repository.js';

export type WwwApp = {
  health(): HealthStatus;
  startHttpServer(port?: number): ReturnType<typeof createHttpServer>;
};

export function createApp(): WwwApp {
  return {
    health() {
      return getHealthStatus();
    },
    startHttpServer(port = Number(process.env.PORT ?? 3000)) {
      const pool = getPool();
      const trustedCredentialVerifier = createProductionCredentialVerifierFromEnv();
      const userSessionRepository = createPgUserSessionRepository(pool);
      const pollRepository = createPgPollRepository(pool);
      const pollService = createPollService(pollRepository);
      const publicNoticeService = createPublicNoticeService(
        createPgPublicNoticeRepository(pool),
      );
      const publicGovernanceEventService = createPublicGovernanceEventService(
        createPgPublicGovernanceEventRepository(pool),
      );
      const creatorSessionConfig = createCreatorSessionConfigFromEnv();
      const appEnv = process.env.APP_ENV?.trim() ?? '';
      const productionLike = appEnv === '' || appEnv === 'production';
      const server = createHttpServer({
        pollService,
        // Keep the executable closed to submissions until storage privacy review passes.
        submissionsPaused: true,
        userAuthResolver: createUserAuthResolverFromEnv(process.env, {
          userSessionRepository,
        }),
        adminCorrection: createAdminCorrectionServices(pool),
        adminAuth: createAdminAuthFromEnv(),
        publicNoticeService,
        publicGovernanceEventService,
        loginSession: trustedCredentialVerifier
          ? {
              repository: userSessionRepository,
              trustedCredentialVerifier,
              config: createLoginSessionConfigFromEnv(),
            }
          : undefined,
        registration: trustedCredentialVerifier
          ? {
              repository: pollRepository,
              trustedCredentialVerifier,
              config: createLoginSessionConfigFromEnv(),
            }
          : undefined,
        rateLimit: createPostgresHttpRateLimiter(
          pool,
          createHttpRateLimitOptionsFromEnv(),
        ),
        abuseAudit: createPgAbuseAuditEventRepository(pool),
        abuseReviewRepository: createPgAbuseReviewRepository(pool),
        userSessionRepository,
        requestLog: productionLike,
        metrics: productionLike,
        metricsToken: process.env.WWW_METRICS_TOKEN?.trim()
          ? process.env.WWW_METRICS_TOKEN
          : undefined,
        checkReady: () => checkDatabaseReady(),
        creatorSession: {
          config: creatorSessionConfig,
          service: createCreatorSessionService(
            createPgCreatorSessionRepository(pool),
            creatorSessionConfig,
          ),
        },
      });
      listenOnRequestedHost(server, port);
      return server;
    },
  };
}

export function createAppWithPollService(pollService: PollService): WwwApp {
  return {
    health() {
      return getHealthStatus();
    },
    startHttpServer(port = Number(process.env.PORT ?? 3000)) {
      const server = createHttpServer({
        pollService,
        userAuthResolver: createUserAuthResolverFromEnv(),
      });
      listenOnRequestedHost(server, port);
      return server;
    },
  };
}

function listenOnRequestedHost(
  server: ReturnType<typeof createHttpServer>,
  port: number,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const host = env.WWW_BIND_HOST?.trim() ?? '';
  if (host === '') {
    server.listen(port);
    return;
  }
  server.listen(port, host);
}
