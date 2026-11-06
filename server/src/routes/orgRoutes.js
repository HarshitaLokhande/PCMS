const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  idParamsSchema,
  namedListQuerySchema,
  createNamedSchema,
  updateNamedSchema,
  programmeListQuerySchema,
  createProgrammeSchema,
  updateProgrammeSchema,
} = require('./orgSchemas');
const org = require('../controllers/orgController');

const router = express.Router();

// No DELETE routes: records are deactivated with active:false (ORG-2, D29).
router.use(authenticate);

const adminOnly = requireRole('admin');
const programmeManagers = requireRole('admin', 'po');

router.get('/departments', validate({ query: namedListQuerySchema }), org.listDepartments);
router.post('/departments', adminOnly, validate({ body: createNamedSchema }), org.createDepartment);
router.patch(
  '/departments/:id',
  adminOnly,
  validate({ params: idParamsSchema, body: updateNamedSchema }),
  org.updateDepartment
);

router.get('/categories', validate({ query: namedListQuerySchema }), org.listCategories);
router.post('/categories', adminOnly, validate({ body: createNamedSchema }), org.createCategory);
router.patch(
  '/categories/:id',
  adminOnly,
  validate({ params: idParamsSchema, body: updateNamedSchema }),
  org.updateCategory
);

router.get('/programmes', validate({ query: programmeListQuerySchema }), org.listProgrammes);
router.post('/programmes', programmeManagers, validate({ body: createProgrammeSchema }), org.createProgramme);
router.patch(
  '/programmes/:id',
  programmeManagers,
  validate({ params: idParamsSchema, body: updateProgrammeSchema }),
  org.updateProgramme
);

module.exports = router;
