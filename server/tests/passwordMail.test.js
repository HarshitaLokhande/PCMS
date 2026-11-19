// Day 9, prompt 3: the password reset mail (D32, D40 item 5, D237, D239, AUTH-11).
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const logger = require('../src/utils/logger');
const mailService = require('../src/services/mailService');
const { resetLoginLimiterForTests, resetPasswordResetLimiterForTests } = require('../src/middleware/rateLimiters');
const { createUser } = require('./helpers/auth');

const FORGOT_MESSAGE = 'If the account exists, a reset link has been sent.';
const ORIGIN = 'http://localhost:5173';
const NEW_PASSWORD = 'BrandNewPass456!';

let transport;
let output;

const forgot = (email) => request(app).post('/api/auth/forgot-password').send({ email });
const reset = (token) => request(app).post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD });
const flush = () => mailService.flushMailQueueForTests();

// Everything written through the logger or the console.
function captureOutput() {
  const spies = [
    jest.spyOn(logger, 'info'),
    jest.spyOn(logger, 'warn'),
    jest.spyOn(logger, 'error'),
    jest.spyOn(console, 'log').mockImplementation(() => {}),
    jest.spyOn(console, 'info').mockImplementation(() => {}),
    jest.spyOn(console, 'warn').mockImplementation(() => {}),
    jest.spyOn(console, 'error').mockImplementation(() => {}),
  ];
  return {
    spies,
    text: () => JSON.stringify(spies.flatMap((spy) => spy.mock.calls.map((call) => call.map(String)))),
    count: () => spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0),
  };
}

beforeAll(async () => {
  await User.init();
});

beforeEach(() => {
  resetLoginLimiterForTests();
  resetPasswordResetLimiterForTests();
  mailService.resetMailForTests();
  mailService.setSendGapMsForTests(0);
  transport = { sendMail: jest.fn().mockResolvedValue({}) };
  mailService.setTransportForTests(transport);
  output = captureOutput();
});

afterEach(() => {
  mailService.resetMailForTests();
  jest.restoreAllMocks();
});

describe('forgot-password mail', () => {
  it('queues one mail with the fragment link and the real token, and the route accepts that token', async () => {
    const user = await createUser();

    const res = await forgot(user.email);
    await flush();

    expect(res.status).toBe(200);
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    const mail = transport.sendMail.mock.calls[0][0];
    expect(mail.to).toBe(user.email);
    expect(mail.subject).toBe('PCMS: reset your password');
    expect(mail).not.toHaveProperty('html');
    expect(mail).not.toHaveProperty('cc');
    expect(mail).not.toHaveProperty('bcc');

    const match = new RegExp(`${ORIGIN}/reset-password#token=([0-9a-f]{64})`).exec(mail.text);
    expect(match).not.toBeNull();
    expect(mail.text).toContain('The link works once and expires in 30 minutes.');
    expect(JSON.stringify(res.body)).not.toContain(match[1]);

    expect((await reset(match[1])).status).toBe(200);
    expect((await reset(match[1])).status).toBe(400);
  });

  it('sends nothing for an unknown or an inactive address, and the answers are identical', async () => {
    const [active, inactive] = await Promise.all([createUser(), createUser({ active: false })]);

    const known = await forgot(active.email);
    await flush();
    transport.sendMail.mockClear();
    const unknown = await forgot('nobody@college.edu');
    const dormant = await forgot(inactive.email);
    await flush();

    expect(transport.sendMail).not.toHaveBeenCalled();
    for (const res of [known, unknown, dormant]) {
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { message: FORGOT_MESSAGE } });
    }
    expect(unknown.body).toEqual(known.body);
    expect(dormant.body).toEqual(known.body);
  });

  it('does not wait for a transport that never answers', async () => {
    transport.sendMail.mockReturnValue(new Promise(() => {}));
    const user = await createUser();

    const res = await forgot(user.email);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { message: FORGOT_MESSAGE } });
    await new Promise((resolve) => setImmediate(resolve));
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
  });

  it('keeps the same 200 answer when the transport fails, and logs only the error name', async () => {
    const user = await createUser();
    const failure = new Error(`550 ${user.email} refused`);
    failure.name = 'SmtpError';
    transport.sendMail.mockRejectedValue(failure);

    const res = await forgot(user.email);
    await flush();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { message: FORGOT_MESSAGE } });
    expect(logger.error).toHaveBeenCalledWith('Mail send failed:', 'SmtpError');
    expect(output.text()).not.toContain(user.email);
  });

  it('never writes the token, the address or the link to the logger or the console when mail is enabled', async () => {
    const user = await createUser();

    await forgot(user.email);
    await flush();

    const token = /#token=([0-9a-f]{64})/.exec(transport.sendMail.mock.calls[0][0].text)[1];
    const text = output.text();
    expect(text).not.toContain(token);
    expect(text).not.toContain(user.email);
    expect(text).not.toContain('reset-password');
  });

  it('logs nothing with mail disabled and NODE_ENV test, and does not send', async () => {
    mailService.resetMailForTests();
    expect(mailService.isEnabled()).toBe(false);
    const user = await createUser();

    const res = await forgot(user.email);

    expect(res.status).toBe(200);
    expect(transport.sendMail).not.toHaveBeenCalled();
    expect(output.count()).toBe(0);
    expect((await User.findById(user._id).select('+resetTokenHash')).resetTokenHash).toBeDefined();
  });
});
