const express = require('express');
const healthRoutes = require('./healthRoutes');
const authRoutes = require('./authRoutes');
const orgRoutes = require('./orgRoutes');
const sessionRoutes = require('./sessionRoutes');
const policyRoutes = require('./policyRoutes');
const userRoutes = require('./userRoutes');
const studentRoutes = require('./studentRoutes');
const companyRoutes = require('./companyRoutes');
const driveRoutes = require('./driveRoutes');
const applicationRoutes = require('./applicationRoutes');
const offerRoutes = require('./offerRoutes');
const debarmentRoutes = require('./debarmentRoutes');
const notificationRoutes = require('./notificationRoutes');
const assignmentRoutes = require('./assignmentRoutes');
const interviewRoutes = require('./interviewRoutes');
const analyticsRoutes = require('./analyticsRoutes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/students', studentRoutes);
router.use('/org', orgRoutes);
router.use('/sessions', sessionRoutes);
router.use('/policy', policyRoutes);
router.use('/companies', companyRoutes);
router.use('/drives', driveRoutes);
router.use('/applications', applicationRoutes);
router.use('/offers', offerRoutes);
router.use('/debarments', debarmentRoutes);
router.use('/notifications', notificationRoutes);
router.use('/assignments', assignmentRoutes);
router.use('/interviews', interviewRoutes);
router.use('/analytics', analyticsRoutes);

module.exports = router;
