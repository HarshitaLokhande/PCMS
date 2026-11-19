// D32, D239: the reset token is printed only with mail disabled AND NODE_ENV development.
// The configuration is replaced in this file only, so the real config stays untouched elsewhere.
let mockNodeEnv = 'development';

jest.mock('../src/config/env', () => {
  const actual = jest.requireActual('../src/config/env');
  // A copy, because the real config is frozen and a proxy may not change a frozen value.
  return new Proxy(
    { ...actual },
    { get: (target, key) => (key === 'nodeEnv' ? mockNodeEnv : target[key]) }
  );
});

const User = require('../src/models/User');
const logger = require('../src/utils/logger');
const authService = require('../src/services/authService');
const mailService = require('../src/services/mailService');
const { createUser } = require('./helpers/auth');

beforeAll(async () => {
  await User.init();
});

beforeEach(() => {
  mailService.resetMailForTests();
  mockNodeEnv = 'development';
  jest.spyOn(logger, 'info').mockImplementation(() => {});
  jest.spyOn(logger, 'error').mockImplementation(() => {});
});

afterEach(() => {
  mailService.resetMailForTests();
  jest.restoreAllMocks();
});

const loggedText = () => JSON.stringify(logger.info.mock.calls.concat(logger.error.mock.calls));

describe('development token log', () => {
  it('prints the token with mail disabled in development', async () => {
    const user = await createUser();

    await authService.requestPasswordReset(user.email);

    const stored = await User.findById(user._id).select('+resetTokenHash');
    expect(stored.resetTokenHash).toBeDefined();
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info.mock.calls[0][0]).toMatch(/\[DEV MAIL\] password reset for .+: [0-9a-f]{64}$/);
  });

  it.each(['production', 'test'])('prints nothing with mail disabled in %s', async (env) => {
    mockNodeEnv = env;
    const user = await createUser();

    await authService.requestPasswordReset(user.email);

    expect(logger.info).not.toHaveBeenCalled();
  });

  it('prints nothing in development when mail is enabled; the mail is queued instead', async () => {
    const transport = { sendMail: jest.fn().mockResolvedValue({}) };
    mailService.setTransportForTests(transport);
    mailService.setSendGapMsForTests(0);
    const user = await createUser();

    await authService.requestPasswordReset(user.email);
    await mailService.flushMailQueueForTests();

    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    const token = /#token=([0-9a-f]{64})/.exec(transport.sendMail.mock.calls[0][0].text)[1];
    expect(loggedText()).not.toContain(token);
    expect(logger.info).not.toHaveBeenCalled();
  });
});
