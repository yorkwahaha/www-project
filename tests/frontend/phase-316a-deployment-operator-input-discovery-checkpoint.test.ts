import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const PHASE_316A_DOC =
  'docs/www-project-phase-316a-deployment-operator-input-discovery-checkpoint-v1.md';

describe('Phase 316-A deployment operator input discovery checkpoint (static guards)', () => {
  it('aligns documented env names with source modules', async () => {
    const doc = await readFile(join(process.cwd(), PHASE_316A_DOC), 'utf8');
    const packageJson = await readFile(join(process.cwd(), 'package.json'), 'utf8');
    const adminAuth = await readFile(
      join(process.cwd(), 'src/http/admin-auth.ts'),
      'utf8',
    );
    const userAuth = await readFile(
      join(process.cwd(), 'src/auth/production-credential-verifier.ts'),
      'utf8',
    );
    const loginSession = await readFile(
      join(process.cwd(), 'src/http/login-session-routes.ts'),
      'utf8',
    );
    const creatorConfig = await readFile(
      join(process.cwd(), 'src/creator-sessions/config.ts'),
      'utf8',
    );

    expect(doc).toContain('BLOCKED');
    expect(doc).toContain('4442241');
    expect(adminAuth).toContain('ADMIN_AUTH_CREDENTIALS_JSON');
    expect(userAuth).toContain('USER_AUTH_CREDENTIALS_JSON');
    expect(loginSession).toContain('LOGIN_SESSION_ALLOWED_ORIGINS_JSON');
    expect(creatorConfig).toContain('CREATOR_SESSION_ALLOWED_ORIGINS_JSON');
    expect(packageJson).toContain('"start": "node dist/index.js"');
    expect(packageJson).toContain('"migrate:check"');
    expect(doc).toContain('OI-1');
    expect(doc).toContain('OI-15');
  });

  it('keeps no deploy scripts and documents app wiring for auth routes', async () => {
    const doc = await readFile(join(process.cwd(), PHASE_316A_DOC), 'utf8');
    const app = await readFile(join(process.cwd(), 'src/app.ts'), 'utf8');
    const scriptFiles = await readdir(join(process.cwd(), 'scripts'));

    expect(doc).toContain('no deploy scripts');
    expect(app).toContain('createProductionCredentialVerifierFromEnv');
    expect(app).toContain('loginSession: trustedCredentialVerifier');
    for (const fileName of scriptFiles) {
      expect(fileName).not.toMatch(/^deploy/i);
    }
  });

  it('documents migration count consistent with migrations directory', async () => {
    const doc = await readFile(join(process.cwd(), PHASE_316A_DOC), 'utf8');
    const migrationFiles = await readdir(join(process.cwd(), 'migrations'));
    const sqlFiles = migrationFiles.filter((name) => name.endsWith('.sql'));

    expectRequiredMigrationsPresent(sqlFiles);
    expect(doc).toContain('**17**');
  });
});

const REQUIRED_MIGRATIONS = [
  '001_phase0_schema_migrations.sql',
  '002_phase1_poll_core.sql',
  '003_phase2_reference_answer_tokens.sql',
  '004_phase3_official_vote.sql',
  '005_phase5c_public_feed_index.sql',
  '006_phase6a_poll_visibility_archive.sql',
  '007_phase6b_admin_correction_foundation.sql',
  '008_phase54_public_lifecycle_foundation.sql',
  '009_phase65a_creator_session_foundation.sql',
  '010_phase66b_user_profile_foundation.sql',
  '011_phase78_production_user_session_foundation.sql',
  '012_phase177_quality_feedback_aggregate_foundation.sql',
  '013_phase317_production_abuse_controls_foundation.sql',
  '014_g3_poll_reports.sql',
  '015_g4_quality_feedback_receipts.sql',
  '016_g5_public_governance_events.sql',
  '017_g6_poll_jury.sql',
];

function expectRequiredMigrationsPresent(sqlFiles: string[]): void {
  for (const name of REQUIRED_MIGRATIONS) {
    expect(sqlFiles, name).toContain(name);
  }
  expect(sqlFiles.length).toBeGreaterThanOrEqual(REQUIRED_MIGRATIONS.length);
}
