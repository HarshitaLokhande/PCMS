const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { auditQuerySchema } = require('./auditSchemas');
const audit = require('../controllers/auditController');

const router = express.Router();

router.use(authenticate);

// AUD-2: reading is the only thing this router does. No other method or path exists.
router.get('/', requireRole('admin', 'po', 'coordinator'), validate({ query: auditQuerySchema }), audit.list);

module.exports = router;
