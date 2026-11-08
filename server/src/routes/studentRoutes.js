const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { userIdParamsSchema, createProfileSchema, updateProfileSchema } = require('./studentSchemas');
const students = require('../controllers/studentController');

const router = express.Router();

// D56: staff do not edit profiles in version 1; volunteers see students only through queue entries (D57).
router.use(authenticate);

router.post('/', requireRole('student'), validate({ body: createProfileSchema }), students.createProfile);
router.get('/me', requireRole('student'), students.getMyProfile);
router.get(
  '/:userId',
  requireRole('student', 'admin', 'po', 'coordinator'),
  validate({ params: userIdParamsSchema }),
  students.getProfile
);
router.patch(
  '/:userId',
  requireRole('student'),
  validate({ params: userIdParamsSchema, body: updateProfileSchema }),
  students.updateProfile
);

module.exports = router;
