const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  idParamsSchema,
  createAssignmentSchema,
  updateAssignmentSchema,
  listAssignmentsQuerySchema,
} = require('./assignmentSchemas');
const assignments = require('../controllers/assignmentController');

const router = express.Router();

// Fixed path before /:id (D187).
router.get(
  '/',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ query: listAssignmentsQuerySchema }),
  assignments.listAssignments
);

router.post(
  '/',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ body: createAssignmentSchema }),
  assignments.createAssignment
);

router.get('/mine', authenticate, requireRole('coordinator', 'volunteer'), assignments.listMine);

router.patch(
  '/:id',
  authenticate,
  requireRole('admin', 'po', 'coordinator'),
  validate({ params: idParamsSchema, body: updateAssignmentSchema }),
  assignments.updateAssignment
);

module.exports = router;
