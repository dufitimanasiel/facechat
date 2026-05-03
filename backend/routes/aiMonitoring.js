const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { isSuperAdmin } = require('../middleware/auth');
const {
  getIncidents,
  getIncidentDetails,
  approveResolution,
  ignoreIncident,
  getAnalytics,
  getDetectionRules,
  updateDetectionRule,
  getSystemLogs,
  startMonitoring,
  stopMonitoring,
  getMonitoringStatus
} = require('../controllers/aiMonitoringController');

// Incidents
router.route('/incidents')
  .get(protect, authorize('admin'), getIncidents);

router.route('/incidents/:id')
  .get(protect, authorize('admin'), getIncidentDetails);

router.route('/incidents/:id/approve')
  .post(protect, authorize('admin'), approveResolution);

router.route('/incidents/:id/ignore')
  .post(protect, authorize('admin'), ignoreIncident);

// Analytics
router.route('/analytics')
  .get(protect, authorize('admin'), getAnalytics);

// Detection Rules
router.route('/rules')
  .get(protect, authorize('admin'), getDetectionRules);

router.route('/rules/:id')
  .put(protect, authorize('admin'), updateDetectionRule);

// System Logs
router.route('/logs')
  .get(protect, authorize('admin'), getSystemLogs);

// Monitoring Control (Super Admin only)
router.route('/monitoring/start')
  .post(protect, isSuperAdmin, startMonitoring);

router.route('/monitoring/stop')
  .post(protect, isSuperAdmin, stopMonitoring);

router.route('/monitoring/status')
  .get(protect, authorize('admin'), getMonitoringStatus);

module.exports = router;
