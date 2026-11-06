const express = require('express');
const healthRoutes = require('./healthRoutes');
const authRoutes = require('./authRoutes');
const orgRoutes = require('./orgRoutes');
const sessionRoutes = require('./sessionRoutes');
const policyRoutes = require('./policyRoutes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/org', orgRoutes);
router.use('/sessions', sessionRoutes);
router.use('/policy', policyRoutes);

module.exports = router;
