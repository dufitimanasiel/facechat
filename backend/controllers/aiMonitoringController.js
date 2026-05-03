const aiMonitoringService = require('../services/aiMonitoringService');

// @desc    Get all security incidents
// @route   GET /api/ai/incidents
// @access  Private (Admin only)
exports.getIncidents = async (req, res) => {
  try {
    const { severity, status, incident_type, limit } = req.query;
    const incidents = await aiMonitoringService.getIncidents({
      severity,
      status,
      incident_type,
      limit: limit ? parseInt(limit) : 50
    });

    res.status(200).json({
      success: true,
      count: incidents.length,
      data: incidents
    });
  } catch (error) {
    console.error('Error getting incidents:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// @desc    Get incident details
// @route   GET /api/ai/incidents/:id
// @access  Private (Admin only)
exports.getIncidentDetails = async (req, res) => {
  try {
    const incident = await aiMonitoringService.getIncidentDetails(req.params.id);

    if (!incident) {
      return res.status(404).json({
        success: false,
        message: 'Incident not found'
      });
    }

    res.status(200).json({
      success: true,
      data: incident
    });
  } catch (error) {
    console.error('Error getting incident details:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// @desc    Approve AI resolution for incident
// @route   POST /api/ai/incidents/:id/approve
// @access  Private (Admin only)
exports.approveResolution = async (req, res) => {
  try {
    const result = await aiMonitoringService.approveAIResolution(
      req.params.id,
      req.user.id
    );

    res.status(200).json({
      success: true,
      message: result.message,
      data: result
    });
  } catch (error) {
    console.error('Error approving resolution:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Server error'
    });
  }
};

// @desc    Ignore incident
// @route   POST /api/ai/incidents/:id/ignore
// @access  Private (Admin only)
exports.ignoreIncident = async (req, res) => {
  try {
    const { reason } = req.body;
    const result = await aiMonitoringService.ignoreIncident(
      req.params.id,
      req.user.id,
      reason
    );

    res.status(200).json({
      success: true,
      message: result.message,
      data: result
    });
  } catch (error) {
    console.error('Error ignoring incident:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Server error'
    });
  }
};

// @desc    Get AI analytics
// @route   GET /api/ai/analytics
// @access  Private (Admin only)
exports.getAnalytics = async (req, res) => {
  try {
    const { timeRange = '24h' } = req.query;
    const analytics = await aiMonitoringService.getAnalytics(timeRange);

    res.status(200).json({
      success: true,
      data: analytics
    });
  } catch (error) {
    console.error('Error getting analytics:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// @desc    Get detection rules
// @route   GET /api/ai/rules
// @access  Private (Admin only)
exports.getDetectionRules = async (req, res) => {
  try {
    const rules = await aiMonitoringService.getDetectionRules();

    res.status(200).json({
      success: true,
      count: rules.length,
      data: rules
    });
  } catch (error) {
    console.error('Error getting detection rules:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// @desc    Update detection rule
// @route   PUT /api/ai/rules/:id
// @access  Private (Admin only)
exports.updateDetectionRule = async (req, res) => {
  try {
    const result = await aiMonitoringService.updateDetectionRule(
      req.params.id,
      req.body
    );

    res.status(200).json({
      success: true,
      message: 'Detection rule updated successfully',
      data: result
    });
  } catch (error) {
    console.error('Error updating detection rule:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Server error'
    });
  }
};

// @desc    Get system logs
// @route   GET /api/ai/logs
// @access  Private (Admin only)
exports.getSystemLogs = async (req, res) => {
  try {
    const { level, component, limit } = req.query;
    const logs = await aiMonitoringService.getSystemLogs({
      level,
      component,
      limit: limit ? parseInt(limit) : 100
    });

    res.status(200).json({
      success: true,
      count: logs.length,
      data: logs
    });
  } catch (error) {
    console.error('Error getting system logs:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// @desc    Start AI monitoring
// @route   POST /api/ai/monitoring/start
// @access  Private (Super Admin only)
exports.startMonitoring = async (req, res) => {
  try {
    const { intervalMinutes = 5 } = req.body;
    await aiMonitoringService.startMonitoring(intervalMinutes);

    res.status(200).json({
      success: true,
      message: 'AI monitoring started successfully'
    });
  } catch (error) {
    console.error('Error starting monitoring:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Server error'
    });
  }
};

// @desc    Stop AI monitoring
// @route   POST /api/ai/monitoring/stop
// @access  Private (Super Admin only)
exports.stopMonitoring = async (req, res) => {
  try {
    await aiMonitoringService.stopMonitoring();

    res.status(200).json({
      success: true,
      message: 'AI monitoring stopped successfully'
    });
  } catch (error) {
    console.error('Error stopping monitoring:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Server error'
    });
  }
};

// @desc    Get monitoring status
// @route   GET /api/ai/monitoring/status
// @access  Private (Admin only)
exports.getMonitoringStatus = async (req, res) => {
  try {
    const status = {
      isMonitoring: aiMonitoringService.isMonitoring,
      detectionRulesCount: aiMonitoringService.detectionRules.length
    };

    res.status(200).json({
      success: true,
      data: status
    });
  } catch (error) {
    console.error('Error getting monitoring status:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};
