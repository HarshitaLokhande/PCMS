const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const forbidSelfStatusChange = require('../middleware/forbidSelfStatusChange');
const { csvUpload } = require('../middleware/csvUpload');
const {
  userIdParamsSchema,
  createProfileSchema,
  updateProfileSchema,
  declarationSchema,
  listStudentsQuerySchema,
} = require('./studentSchemas');
const students = require('../controllers/studentController');
const offers = require('../controllers/offerController');

const router = express.Router();

// Ids are lowercased because the params schema accepts uppercase hex, which would slip past a string compare.
const targetStudentId = (req) => req.validated.params.userId.toLowerCase();

// D56: staff do not edit profiles in version 1; volunteers see students only through queue entries (D57).
router.use(authenticate);

// Declared before the /:userId routes. The role check runs before multer reads the upload.
router.post('/import', requireRole('admin', 'po', 'coordinator'), csvUpload, students.importStudents);
router.post('/', requireRole('student'), validate({ body: createProfileSchema }), students.createProfile);
router.get(
  '/',
  requireRole('admin', 'po', 'coordinator'),
  validate({ query: listStudentsQuerySchema }),
  students.listStudents
);
router.get('/me', requireRole('student'), students.getMyProfile);
// D154: offer reads. Scope and lazy resolve live in the service.
router.get(
  '/:userId/offers',
  requireRole('student', 'admin', 'po', 'coordinator', 'volunteer', 'training'),
  validate({ params: userIdParamsSchema }),
  offers.listStudentOffers
);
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
router.put(
  '/:userId/declaration',
  requireRole('student'),
  validate({ params: userIdParamsSchema, body: declarationSchema }),
  students.recordDeclaration
);
router.post(
  '/:userId/verify',
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: userIdParamsSchema }),
  forbidSelfStatusChange(targetStudentId),
  students.verifyProfile
);

module.exports = router;
