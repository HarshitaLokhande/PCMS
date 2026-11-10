const express = require('express');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const {
  idParamsSchema,
  listCompaniesQuerySchema,
  createCompanySchema,
  updateCompanySchema,
} = require('./companySchemas');
const companies = require('../controllers/companyController');

const router = express.Router();

// Companies have no login and no DELETE route (DRV-1, D79).
router.use(authenticate, requireRole('admin', 'po'));

router.get('/', validate({ query: listCompaniesQuerySchema }), companies.listCompanies);
router.get('/:id', validate({ params: idParamsSchema }), companies.getCompany);
router.post('/', validate({ body: createCompanySchema }), companies.createCompany);
router.patch('/:id', validate({ params: idParamsSchema, body: updateCompanySchema }), companies.updateCompany);

module.exports = router;
