// D239: email through Nodemailer. One message per recipient, plain text only, never CC or BCC.
// Sending never throws and never fails the action that caused it ("Email provider fails" in the architecture).
// Only fixed phrases and the error name are logged, never an address, a subject or a body (D125, D223, D239).
const config = require('../config/env');
const logger = require('../utils/logger');

const DAILY_CAP = 250;
const QUEUE_MAX = 500;
const DEFAULT_SEND_GAP_MS = 150;
const FOOTER = 'You get this email because you have an account at PCMS.';
const EMAIL_PATTERN = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

// D244: the seeded demo accounts use made-up addresses; mail to these domains is never sent.
const SKIPPED_DOMAINS = Object.freeze(['pcms.demo']);

// D239: emails go for these notification types only. The label is the end of the subject.
const EMAIL_LABELS = Object.freeze({
  drive_new: 'New drive for you',
  registration_closing: 'Registration closing',
  shortlist: 'You are shortlisted',
  result: 'Result update',
  interview_scheduled: 'Interview scheduled',
  offer_choice_deadline: 'Choose your offer',
  offer_fallback_applied: 'Offer decision applied',
});
const EMAIL_TYPES = Object.freeze(Object.keys(EMAIL_LABELS));

let testTransport = null;
let transport = null;
let queue = [];
let draining = false;
let generation = 0;
let flushWaiters = [];
let sendGapMs = DEFAULT_SEND_GAP_MS;
let counter = { day: null, count: 0 };
let capNoticeLogged = false;

const mailConfig = () => config.mail || {};

function buildTransportOptions(source) {
  const settings = (source && source.mail) || source || {};
  const port = Number(settings.port);
  return {
    host: settings.host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: settings.user, pass: settings.pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  };
}

function isEnabled() {
  return testTransport !== null || mailConfig().enabled === true;
}

function getTransport() {
  if (testTransport) return testTransport;
  if (!transport) {
    // Loaded on first use, so a server with email disabled never loads the library.
    const nodemailer = require('nodemailer');
    transport = nodemailer.createTransport(buildTransportOptions(mailConfig()));
  }
  return transport;
}

// Whole-domain match, ignoring case and a trailing dot; "pcms.demo.example.com" is not skipped.
function isSkippedAddress(address) {
  const domain = address.slice(address.lastIndexOf('@') + 1).toLowerCase().replace(/\.+$/, '');
  return SKIPPED_DOMAINS.includes(domain);
}

const today = () => new Date().toISOString().slice(0, 10);

function resolveFlushWaiters() {
  const waiters = flushWaiters;
  flushWaiters = [];
  waiters.forEach((resolve) => resolve());
}

// Returns true or false and never throws. A daily cap counts every attempt per UTC day.
async function sendMail({ to, subject, text } = {}) {
  try {
    if (!isEnabled()) return false;
    if (typeof to !== 'string' || !EMAIL_PATTERN.test(to)) return false;
    if (isSkippedAddress(to)) return false; // D244: before the daily counter, nothing is logged
    if (typeof subject !== 'string' || subject === '' || /[\r\n]/.test(subject)) return false;
    if (typeof text !== 'string' || text === '') return false;

    const day = today();
    if (counter.day !== day) {
      counter = { day, count: 0 };
      capNoticeLogged = false;
    }
    if (counter.count >= DAILY_CAP) {
      if (!capNoticeLogged) {
        capNoticeLogged = true;
        logger.warn('Mail daily limit reached; emails are skipped until tomorrow');
      }
      return false;
    }
    counter.count += 1;

    await getTransport().sendMail({ from: mailConfig().from, to, subject, text });
    return true;
  } catch (err) {
    logger.error('Mail send failed:', (err && err.name) || 'Error');
    return false;
  }
}

const sleep = (ms) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (typeof timer.unref === 'function') timer.unref();
  });

// One background worker, one message at a time. No timer exists while the queue is empty.
async function drain(runGeneration) {
  try {
    while (runGeneration === generation && queue.length > 0) {
      const message = queue.shift();
      await sendMail(message);
      if (runGeneration !== generation) return;
      if (queue.length > 0 && sendGapMs > 0) await sleep(sendGapMs);
    }
  } catch (err) {
    logger.error('Mail worker failed:', (err && err.name) || 'Error');
  } finally {
    if (runGeneration === generation) {
      draining = false;
      if (queue.length === 0) resolveFlushWaiters();
    }
  }
}

function startWorker() {
  if (draining || queue.length === 0) return;
  draining = true;
  const runGeneration = generation;
  Promise.resolve().then(() => drain(runGeneration));
}

// Adds messages to the queue and returns at once; the sends happen in the background.
function enqueueMail(messages) {
  try {
    if (!isEnabled()) return 0;
    const list = Array.isArray(messages) ? messages : [messages];
    let added = 0;
    let dropped = false;
    for (const message of list) {
      if (!message || typeof message !== 'object') continue;
      if (queue.length >= QUEUE_MAX) {
        dropped = true;
        continue;
      }
      queue.push({ to: message.to, subject: message.subject, text: message.text });
      added += 1;
    }
    if (dropped) logger.warn('Mail queue is full; some emails were dropped');
    startWorker();
    return added;
  } catch (err) {
    logger.error('Mail queue failed:', (err && err.name) || 'Error');
    return 0;
  }
}

// The first origin of CLIENT_URL (the setting can list several, separated by commas).
function firstOrigin(clientOrigin) {
  const first = String(clientOrigin || '')
    .split(',')[0]
    .trim();
  try {
    return new URL(first).origin;
  } catch {
    return first.replace(/\/+$/, '');
  }
}

function linkFor(type, data, origin) {
  const driveId = data && data.driveId != null ? String(data.driveId) : '';
  const hasDrive = OBJECT_ID_PATTERN.test(driveId);
  switch (type) {
    case 'drive_new':
    case 'registration_closing':
    case 'shortlist':
    case 'result':
      return hasDrive ? `${origin}/drives/${driveId}` : `${origin}/notifications`;
    case 'interview_scheduled':
      return `${origin}/interview-status`;
    case 'offer_choice_deadline':
    case 'offer_fallback_applied':
      return `${origin}/offers`;
    default:
      return `${origin}/notifications`;
  }
}

function buildNotificationMail({ type, message, data, clientOrigin } = {}) {
  if (!EMAIL_TYPES.includes(type)) return null;
  const origin = firstOrigin(clientOrigin);
  return {
    subject: `PCMS: ${EMAIL_LABELS[type]}`,
    text: `${String(message)}\n\n${linkFor(type, data, origin)}\n\n${FOOTER}`,
  };
}

function buildResetMail({ token, clientOrigin } = {}) {
  const origin = firstOrigin(clientOrigin);
  return {
    subject: 'PCMS: reset your password',
    text: [
      `${origin}/reset-password#token=${token}`,
      '',
      'The link works once and expires in 30 minutes. If you did not ask for this, ignore this email.',
      '',
      FOOTER,
    ].join('\n'),
  };
}

function setTransportForTests(value) {
  testTransport = value || null;
}

function setSendGapMsForTests(ms) {
  sendGapMs = Number.isFinite(ms) && ms >= 0 ? ms : DEFAULT_SEND_GAP_MS;
}

function setDailyCountForTests(count) {
  counter = { day: today(), count };
}

function resetMailForTests() {
  generation += 1;
  testTransport = null;
  transport = null;
  queue = [];
  draining = false;
  sendGapMs = DEFAULT_SEND_GAP_MS;
  counter = { day: null, count: 0 };
  capNoticeLogged = false;
  resolveFlushWaiters();
}

// Resolves when the queue is empty and the worker is idle.
function flushMailQueueForTests() {
  if (!draining && queue.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    flushWaiters.push(resolve);
    startWorker();
  });
}

module.exports = {
  DAILY_CAP,
  QUEUE_MAX,
  EMAIL_TYPES,
  SKIPPED_DOMAINS,
  buildTransportOptions,
  isEnabled,
  sendMail,
  enqueueMail,
  buildNotificationMail,
  buildResetMail,
  setTransportForTests,
  setSendGapMsForTests,
  setDailyCountForTests,
  resetMailForTests,
  flushMailQueueForTests,
};
