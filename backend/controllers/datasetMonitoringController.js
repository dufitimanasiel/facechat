const datasetMonitoringService = require('../services/datasetMonitoringService');

class DatasetMonitoringController {
  // Get current incidents (anomalies from dataset)
  async getIncidents(req, res) {
    try {
      const analysis = datasetMonitoringService.getCurrentAnalysis();
      
      if (!analysis) {
        return res.status(503).json({
          success: false,
          message: 'Dataset analysis not available'
        });
      }

      // Convert anomalies to incident format
      const incidents = analysis.anomalies.patterns.map((pattern, index) => ({
        id: `incident_${Date.now()}_${index}`,
        type: 'anomaly',
        severity: analysis.anomalies.severity,
        title: `Anomaly Pattern: ${pattern.pattern}`,
        description: `Detected ${pattern.count} anomalies with pattern ${pattern.pattern}`,
        timestamp: new Date().toISOString(),
        status: 'active',
        details: {
          pattern: pattern.pattern,
          count: pattern.count,
          anomalyRate: analysis.anomalies.rate,
          totalAnomalies: analysis.anomalies.count
        }
      }));

      // Add performance issues as incidents if any
      if (analysis.performance.bottlenecks.length > 0) {
        analysis.performance.bottlenecks.forEach((bottleneck, index) => {
          incidents.push({
            id: `perf_${Date.now()}_${index}`,
            type: 'performance',
            severity: 'medium',
            title: 'Performance Bottleneck',
            description: bottleneck,
            timestamp: new Date().toISOString(),
            status: 'active',
            details: {
              bottleneck: bottleneck,
              latency: analysis.performance.latency
            }
          });
        });
      }

      // Add system health issues as incidents
      if (analysis.systemHealth.issues.length > 0) {
        analysis.systemHealth.issues.forEach((issue, index) => {
          incidents.push({
            id: `health_${Date.now()}_${index}`,
            type: 'system_health',
            severity: analysis.systemHealth.status === 'critical' ? 'high' : 'medium',
            title: 'System Health Issue',
            description: issue,
            timestamp: new Date().toISOString(),
            status: 'active',
            details: {
              issue: issue,
              healthScore: analysis.systemHealth.score,
              status: analysis.systemHealth.status
            }
          });
        });
      }

      res.json({
        success: true,
        data: incidents
      });
    } catch (error) {
      console.error('Error fetching incidents:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch incidents'
      });
    }
  }

  // Get analytics data from dataset
  async getAnalytics(req, res) {
    try {
      const analysis = datasetMonitoringService.getCurrentAnalysis();
      
      if (!analysis) {
        return res.status(503).json({
          success: false,
          message: 'Dataset analysis not available'
        });
      }

      const analytics = {
        overview: {
          totalBlocks: analysis.stats.totalBlocks,
          totalTraces: analysis.stats.totalTraces,
          anomalyCount: analysis.stats.anomalyCount,
          normalCount: analysis.stats.normalCount,
          anomalyRate: analysis.stats.anomalyRate,
          successRate: analysis.stats.totalTraces > 0 ? 
            ((analysis.stats.successTraces / analysis.stats.totalTraces) * 100).toFixed(2) : 0,
          failureRate: analysis.failures.rate
        },
        systemHealth: analysis.systemHealth,
        anomalies: analysis.anomalies,
        performance: analysis.performance,
        failures: analysis.failures,
        recommendations: analysis.recommendations,
        timestamp: analysis.timestamp
      };

      res.json({
        success: true,
        data: analytics
      });
    } catch (error) {
      console.error('Error fetching analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch analytics'
      });
    }
  }

  // Get monitoring status
  async getMonitoringStatus(req, res) {
    try {
      const status = datasetMonitoringService.getStatus();
      const analysis = datasetMonitoringService.getCurrentAnalysis();

      const monitoringStatus = {
        isMonitoring: status.isMonitoring,
        lastAnalysis: status.lastAnalysis,
        datasetPath: status.datasetPath,
        systemStatus: analysis ? analysis.systemHealth.status : 'unknown',
        healthScore: analysis ? analysis.systemHealth.score : 0,
        uptime: status.isMonitoring ? 'Active' : 'Inactive',
        nextAnalysis: status.isMonitoring ? 
          new Date(Date.now() + 5 * 60 * 1000).toISOString() : null,
        dataSources: [
          {
            name: 'Preprocessed Datasets',
            path: status.datasetPath,
            status: 'active',
            lastUpdate: analysis?.timestamp || null
          }
        ]
      };

      res.json({
        success: true,
        data: monitoringStatus
      });
    } catch (error) {
      console.error('Error fetching monitoring status:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch monitoring status'
      });
    }
  }

  // Refresh analysis
  async refreshAnalysis(req, res) {
    try {
      const analysis = await datasetMonitoringService.refreshAnalysis();
      
      if (!analysis) {
        return res.status(503).json({
          success: false,
          message: 'Failed to refresh analysis'
        });
      }

      res.json({
        success: true,
        message: 'Analysis refreshed successfully',
        data: analysis
      });
    } catch (error) {
      console.error('Error refreshing analysis:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to refresh analysis'
      });
    }
  }

  // Start monitoring
  async startMonitoring(req, res) {
    try {
      const { intervalMinutes = 5 } = req.body;
      datasetMonitoringService.startMonitoring(intervalMinutes);
      
      res.json({
        success: true,
        message: `Dataset monitoring started with ${intervalMinutes} minute intervals`
      });
    } catch (error) {
      console.error('Error starting monitoring:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to start monitoring'
      });
    }
  }

  // Stop monitoring
  async stopMonitoring(req, res) {
    try {
      datasetMonitoringService.stopMonitoring();
      
      res.json({
        success: true,
        message: 'Dataset monitoring stopped'
      });
    } catch (error) {
      console.error('Error stopping monitoring:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to stop monitoring'
      });
    }
  }
}

module.exports = new DatasetMonitoringController();
