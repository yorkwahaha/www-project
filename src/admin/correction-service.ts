import type { CorrectionRepository } from './correction-repository.js';
import type { CreateCorrectionRequestInput, CreateCorrectionRequestResult } from './types.js';

export type CorrectionService = {
  createCorrectionRequest(
    input: CreateCorrectionRequestInput,
  ): Promise<CreateCorrectionRequestResult>;
};

export type CreateCorrectionServiceOptions = {
  now?: () => Date;
};

export function createCorrectionService(
  repository: CorrectionRepository,
  options: CreateCorrectionServiceOptions = {},
): CorrectionService {
  const now = options.now ?? (() => new Date());

  return {
    async createCorrectionRequest(input) {
      const submittedAt = now();
      const inserted = await repository.createCorrectionRequestAtomic({
        ...input,
        submittedAt,
      });

      return {
        request_id: inserted.id,
        status: 'pending',
        requires_dual_admin: inserted.requires_dual_admin,
        spread_score_at_submit: inserted.spread_score_at_submit,
        valid_until: inserted.valid_until.toISOString(),
      };
    },
  };
}
