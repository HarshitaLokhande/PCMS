const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { ROLES } = require('../models/enums');
const { idParamsSchema, listNotificationsQuerySchema, emptyBodySchema } = require('./notificationSchemas');
const notifications = require('../controllers/notificationController');

const router = express.Router();

// Every role has notifications; the service limits each caller to their own (NOT-4).
router.use(authenticate, requireRole(...ROLES));

router.get('/', validate({ query: listNotificationsQuerySchema }), notifications.listMine);
router.get('/unread-count', notifications.unreadCount);
router.post('/read-all', validate({ body: emptyBodySchema }), notifications.markAllRead);
router.post('/:id/read', validate({ params: idParamsSchema, body: emptyBodySchema }), notifications.markRead);

module.exports = router;
