import { describe, expect, it } from 'vitest';
import { normalizeCategoryKey } from '../../src/polls/category-normalization.js';
import { PollValidationError } from '../../src/polls/errors.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';
import { validateCreatePollInput } from '../../src/polls/validation.js';

const creatorId = '11111111-1111-4111-8111-111111111111';

function validInput(category: string) {
  return {
    title: 'A poll',
    description: '',
    category,
    options: ['Option A', 'Option B'],
    closesAt: new Date(Date.now() + 86_400_000),
    publish: true,
  };
}

describe('category normalization (MVP guardrail)', () => {
  it('removes case, separators and full-width variants', () => {
    expect(normalizeCategoryKey('High-Sensitivity')).toBe('highsensitivity');
    expect(normalizeCategoryKey('high sensitivity')).toBe('highsensitivity');
    expect(normalizeCategoryKey('HIGH_SENSITIVITY')).toBe('highsensitivity');
    expect(normalizeCategoryKey('ｈｉｇｈ＿ｓｅｎｓｉｔｉｖｉｔｙ')).toBe('highsensitivity');
    expect(normalizeCategoryKey('　General　')).toBe('general');
  });

  it('blocks blocked-category variants at poll creation', () => {
    for (const category of [
      'high_sensitivity',
      'High-Sensitivity',
      'high sensitivity',
      'ｈｉｇｈ＿ｓｅｎｓｉｔｉｖｉｔｙ',
      'highsensitivity',
      'my_high_sensitivity_poll',
    ]) {
      expect(() => validateCreatePollInput(validInput(category))).toThrow(
        PollValidationError,
      );
    }
  });

  it('allows ordinary MVP categories', () => {
    for (const category of ['general', 'life', 'workplace', 'General']) {
      expect(() => validateCreatePollInput(validInput(category))).not.toThrow();
    }
  });
});

describe('Final Review self-declaration recording', () => {
  async function setup() {
    const repository = createInMemoryPollRepository();
    const service = createPollService(repository);
    return { repository, service };
  }

  const base = {
    creatorId,
    title: 'Declaration Poll',
    description: '',
    category: 'general',
    options: ['Option A', 'Option B'],
    eligibleRuleId: null,
    closesAt: new Date(Date.now() + 86_400_000),
  };

  it('records declaration time only when publishing with declaration', async () => {
    const { repository, service } = await setup();

    const declared = await service.createPoll(
      { ...base, publish: true, finalReviewDeclared: true },
      'Creator',
    );
    const declaredPoll = repository.polls.get(declared.poll_id)!;
    expect(declaredPoll.final_review_declared_at).toBeInstanceOf(Date);

    const undeclared = await service.createPoll({ ...base, publish: true }, 'Creator');
    expect(repository.polls.get(undeclared.poll_id)!.final_review_declared_at).toBeNull();

    const draft = await service.createPoll(
      { ...base, publish: false, finalReviewDeclared: true },
      'Creator',
    );
    expect(repository.polls.get(draft.poll_id)!.final_review_declared_at).toBeNull();
  });
});
