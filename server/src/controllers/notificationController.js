const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const notificationService = require('../services/notificationService');

const listMine = asyncHandler(async (req, res) => {
  const { items, meta } = await notificationService.listMine(req.user, req.validated.query);
  return ok(res, items, 200, meta);
});

const unreadCount = asyncHandler(async (req, res) => {
  return ok(res, await notificationService.unreadCount(req.user));
});

const markAllRead = asyncHandler(async (req, res) => {
  return ok(res, await notificationService.markAllRead(req.user));
});

const markRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markRead(req.validated.params.id, req.user);
  return ok(res, { notification });
});

module.exports = { listMine, unreadCount, markAllRead, markRead };
