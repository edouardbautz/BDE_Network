// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What the server does when it starts: load the settings, then either check them and run, or open the installer. */

const mocks = vi.hoisted(() => {
  class PlatformSettingsError extends Error {}
  return {
    PlatformSettingsError,
    initializePlatform: vi.fn(),
    runStartupChecks: vi.fn(),
    refuseToStart: vi.fn((): never => {
      throw new Error('refused');
    }),
    enterSetupMode: vi.fn(),
    warnFortyTwo: vi.fn(),
    startScheduler: vi.fn(),
    convert: vi.fn(),
    startBackups: vi.fn(),
    reconcile: vi.fn(async () => ({ promoted: [], demoted: [] })),
    userCount: vi.fn(async () => 0),
  };
});

vi.mock('./lib/settings/store', () => ({
  initializePlatform: mocks.initializePlatform,
  PlatformSettingsError: mocks.PlatformSettingsError,
}));
vi.mock('./lib/startup-checks', () => ({
  runStartupChecks: mocks.runStartupChecks,
  refuseToStart: mocks.refuseToStart,
}));
vi.mock('./lib/prisma', () => ({ prisma: { user: { count: mocks.userCount } } }));
vi.mock('./lib/setup/mode', () => ({ enterSetupMode: mocks.enterSetupMode }));
vi.mock('./lib/auth/oauth-check', () => ({
  warnIfFortyTwoRejectsTheApplication: mocks.warnFortyTwo,
}));
vi.mock('./lib/settings/owners', () => ({ reconcileOwnerAccounts: mocks.reconcile }));
vi.mock('./config', () => ({ getConfig: () => ({ auth: { owners: ['alice', 'bob'] } }) }));
vi.mock('./lib/notifications/templates/convert-run', () => ({
  convertTemplatesOnce: mocks.convert,
}));
vi.mock('./lib/events/scheduler', () => ({ startEventReminderScheduler: mocks.startScheduler }));

vi.mock('./lib/backups/scheduler', () => ({ startBackupScheduler: mocks.startBackups }));

const { register } = await import('./instrumentation');

describe('register', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('NEXT_PHASE', 'phase-production-server');
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([{ source: 'database' }, { source: 'import' }, { source: 'files' }])(
    'checks the settings and starts what runs in the background (%j)',
    async (result) => {
      mocks.initializePlatform.mockResolvedValue(result);
      await register();
      expect(mocks.runStartupChecks).toHaveBeenCalledTimes(1);
      expect(mocks.warnFortyTwo).toHaveBeenCalledTimes(1);
      expect(mocks.startScheduler).toHaveBeenCalledTimes(1);
      // the templates are converted before anything can be sent
      expect(mocks.convert.mock.invocationCallOrder[0]!).toBeLessThan(
        mocks.startScheduler.mock.invocationCallOrder[0]!,
      );
      expect(mocks.startBackups).toHaveBeenCalledTimes(1);
      expect(mocks.enterSetupMode).not.toHaveBeenCalled();
      // the accounts follow the list of owners, before anything else needs them
      expect(mocks.reconcile).toHaveBeenCalledWith(['alice', 'bob']);
    },
  );

  it('opens the installer when nothing is decided, and runs nothing else', async () => {
    mocks.initializePlatform.mockResolvedValue({ source: 'setup' });
    await register();
    expect(mocks.enterSetupMode).toHaveBeenCalledTimes(1);
    expect(mocks.runStartupChecks).not.toHaveBeenCalled(); // the .env of a platform not installed is empty
    expect(mocks.warnFortyTwo).not.toHaveBeenCalled();
    expect(mocks.startScheduler).not.toHaveBeenCalled();
    expect(mocks.convert).not.toHaveBeenCalled();
    expect(mocks.startBackups).not.toHaveBeenCalled(); // started by the installer when it finishes
    expect(mocks.reconcile).not.toHaveBeenCalled(); // there is no account yet
  });

  it('never opens the installer over a database that already has accounts: it says so instead', async () => {
    mocks.initializePlatform.mockResolvedValue({ source: 'setup' });
    mocks.userCount.mockResolvedValue(7);
    await expect(register()).rejects.toThrow('refused');
    expect(mocks.refuseToStart).toHaveBeenCalledWith(
      'existing-data',
      expect.stringContaining('installateur'),
    );
    expect(mocks.enterSetupMode).not.toHaveBeenCalled();
  });

  it('refuses to start, with the explanation, when the stored settings cannot be used', async () => {
    mocks.initializePlatform.mockRejectedValue(new mocks.PlatformSettingsError('invalid'));
    await expect(register()).rejects.toThrow('refused');
    expect(mocks.refuseToStart).toHaveBeenCalledWith('settings-invalid', 'invalid');
    expect(mocks.runStartupChecks).not.toHaveBeenCalled();
  });

  it('lets any other error through: a database that fails here is a crash, not a setting', async () => {
    mocks.initializePlatform.mockRejectedValue(new TypeError('boom'));
    await expect(register()).rejects.toThrow('boom');
    expect(mocks.refuseToStart).not.toHaveBeenCalled();
  });

  it('does nothing on the Edge runtime, nor while the image is being built', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    await register();
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    await register();
    expect(mocks.initializePlatform).not.toHaveBeenCalled();
  });
});
