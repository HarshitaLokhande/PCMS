const express = require('express');
const healthRoutes = require('./healthRoutes');
const authRoutes = require('./authRoutes');
const orgRoutes = require('./orgRoutes');
const sessionRoutes = require('./sessionRoutes');
const policyRoutes = require('./policyRoutes');
const userRoutes = require('./userRoutes');
const studentRoutes = require('./studentRoutes');
const companyRoutes = require('./companyRoutes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/students', studentRoutes);
router.use('/org', orgRoutes);
router.use('/sessions', sessionRoutes);
router.use('/policy', policyRoutes);
router.use('/companies', companyRoutes);

module.exports = router;
