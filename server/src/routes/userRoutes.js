const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { idParamsSchema, createUserSchema, listUsersQuerySchema, updateUserSchema } = require('./userSchemas');
const users = require('../controllers/userController');

const router = express.Router();

// No DELETE route: accounts are deactivated with active:false (AUTH-9).
// Request bodies here carry account data and must never be logged.
router.use(authenticate, requireRole('admin', 'po'));

router.post('/', validate({ body: createUserSchema }), users.createUser);
router.get('/', validate({ query: listUsersQuerySchema }), users.listUsers);
router.patch('/:id', validate({ params: idParamsSchema, body: updateUserSchema }), users.updateUser);

module.exports = router;
