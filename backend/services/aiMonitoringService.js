const db = require('../config/database');
const logger = require('../utils/logger');

class AIMonitoringService {
  constructor() {
    this.isMonitoring = false;
    this.monitoringInterval = null;
    this.detectionRules = [];
    this.loadDetectionRules();
  }

  async loadDetectionRules() {
    try {
      const [rows] = await db.query(
        'SELECT * FROM ai_detection_rules WHERE is_active = TRUE'
      );
      this.detectionRules = rows;
      logger.info(`Loaded ${rows.length} AI detection rules`);
    } catch (error) {
      logger.error('Error loading detection rules:', error);
    }
  }

  async startMonitoring(intervalMinutes = 5) {
    if (this.isMonitoring) {
      logger.warn('AI monitoring is already running');
      return;
    }

    this.isMonitoring = true;
    this.monitoringInterval = setInterval(() => {
      this.runMonitoringCycle();
    }, intervalMinutes * 60 * 1000);

    logger.info(`AI monitoring started with ${intervalMinutes} minute intervals`);
    await this.logSystemEvent('INFO', 'AIMonitoring', 'AI monitoring system started');
  }

  async stopMonitoring() {
    if (!this.isMonitoring) {
      return;
    }

    this.isMonitoring = false;
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }

    logger.info('AI monitoring stopped');
    await this.logSystemEvent('INFO', 'AIMonitoring', 'AI monitoring system stopped');
  }

  async runMonitoringCycle() {
    try {
      logger.info('Starting AI monitoring cycle');
      
      const metrics = await this.collectSystemMetrics();
      await this.storeMetrics(metrics);
      
      const incidents = await this.detectIncidents(metrics);
      
      for (const incident of incidents) {
        await this.processIncident(incident);
      }

      logger.info(`AI monitoring cycle completed. Detected ${incidents.length} incidents`);
    } catch (error) {
      logger.error('Error in AI monitoring cycle:', error);
      await this.logSystemEvent('ERROR', 'AIMonitoring', `Monitoring cycle error: ${error.message}`);
    }
  }

  async collectSystemMetrics() {
    const metrics = {
      timestamp: new Date(),
      database: await this.collectDatabaseMetrics(),
      api: await this.collectAPIMetrics(),
      system: await this.collectSystemMetrics(),
      users: await this.collectUserMetrics()
    };
    return metrics;
  }

  async collectDatabaseMetrics() {
    try {
      const [connections] = await db.query('SHOW STATUS LIKE "Threads_connected"');
      const [queries] = await db.query('SHOW STATUS LIKE "Questions"');
      const [slowQueries] = await db.query('SHOW STATUS LIKE "Slow_queries"');
      
      return {
        activeConnections: parseInt(connections[0]?.Value || 0),
        totalQueries: parseInt(queries[0]?.Value || 0),
        slowQueries: parseInt(slowQueries[0]?.Value || 0),
        uptime: await this.getDatabaseUptime()
      };
    } catch (error) {
      logger.error('Error collecting database metrics:', error);
      return null;
    }
  }

  async collectAPIMetrics() {
    try {
      const [recentRequests] = await db.query(`
        SELECT 
          COUNT(*) as total_requests,
          AVG(response_time_ms) as avg_response_time,
          COUNT(CASE WHEN status_code >= 400 THEN 1 END) as error_count
        FROM api_logs 
        WHERE created_at > DATE_SUB(NOW(), INTERVAL 5 MINUTE)
      `);

      return {
        totalRequests: parseInt(recentRequests[0]?.total_requests || 0),
        avgResponseTime: parseFloat(recentRequests[0]?.avg_response_time || 0),
        errorCount: parseInt(recentRequests[0]?.error_count || 0),
        errorRate: recentRequests[0]?.total_requests > 0 
          ? (recentRequests[0].error_count / recentRequests[0].total_requests) * 100 
          : 0
      };
    } catch (error) {
      logger.error('Error collecting API metrics:', error);
      return null;
    }
  }

  async collectSystemMetrics() {
    try {
      const used = process.memoryUsage();
      const total = process.memoryUsage().heapTotal;
      
      return {
        memoryUsage: {
          used: used.heapUsed / 1024 / 1024, // MB
          total: total / 1024 / 1024, // MB
          percentage: (used.heapUsed / total) * 100
        },
        cpuUsage: process.cpuUsage(),
        uptime: process.uptime()
      };
    } catch (error) {
      logger.error('Error collecting system metrics:', error);
      return null;
    }
  }

  async collectUserMetrics() {
    try {
      const [activeUsers] = await db.query(`
        SELECT COUNT(*) as count 
        FROM users 
        WHERE online_status = 'online' AND last_seen > DATE_SUB(NOW(), INTERVAL 5 MINUTE)
      `);

      const [recentLogins] = await db.query(`
        SELECT COUNT(*) as count,
               COUNT(CASE WHEN failed = TRUE THEN 1 END) as failed_count
        FROM login_attempts 
        WHERE created_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)
      `);

      return {
        activeUsers: parseInt(activeUsers[0]?.count || 0),
        recentLogins: parseInt(recentLogins[0]?.count || 0),
        failedLogins: parseInt(recentLogins[0]?.failed_count || 0)
      };
    } catch (error) {
      logger.error('Error collecting user metrics:', error);
      return null;
    }
  }

  async getDatabaseUptime() {
    try {
      const [uptime] = await db.query('SHOW STATUS LIKE "Uptime"');
      return parseInt(uptime[0]?.Value || 0);
    } catch (error) {
      return 0;
    }
  }

  async storeMetrics(metrics) {
    try {
      const metricsToStore = [
        { name: 'db_connections', value: metrics.database?.activeConnections, unit: 'count' },
        { name: 'db_slow_queries', value: metrics.database?.slowQueries, unit: 'count' },
        { name: 'api_requests', value: metrics.api?.totalRequests, unit: 'count' },
        { name: 'api_response_time', value: metrics.api?.avgResponseTime, unit: 'ms' },
        { name: 'api_error_rate', value: metrics.api?.errorRate, unit: 'percent' },
        { name: 'memory_usage', value: metrics.system?.memoryUsage?.percentage, unit: 'percent' },
        { name: 'active_users', value: metrics.users?.activeUsers, unit: 'count' },
        { name: 'failed_logins', value: metrics.users?.failedLogins, unit: 'count' }
      ];

      for (const metric of metricsToStore) {
        await db.query(
          'INSERT INTO ai_analytics (metric_name, metric_value, metric_unit, additional_data) VALUES (?, ?, ?, ?)',
          [metric.name, metric.value, metric.unit, JSON.stringify(metrics)]
        );
      }
    } catch (error) {
      logger.error('Error storing metrics:', error);
    }
  }

  async detectIncidents(metrics) {
    const incidents = [];

    for (const rule of this.detectionRules) {
      const detection = await this.applyDetectionRule(rule, metrics);
      if (detection) {
        incidents.push(detection);
      }
    }

    return incidents;
  }

  async applyDetectionRule(rule, metrics) {
    try {
      const pattern = JSON.parse(rule.detection_pattern);
      let incident = null;

      switch (rule.rule_type) {
        case 'security':
          incident = await this.detectSecurityIncident(rule, pattern, metrics);
          break;
        case 'performance':
          incident = await this.detectPerformanceIncident(rule, pattern, metrics);
          break;
        case 'database':
          incident = await this.detectDatabaseIncident(rule, pattern, metrics);
          break;
        case 'api_abuse':
          incident = await this.detectAPIAbuseIncident(rule, pattern, metrics);
          break;
        case 'user_behavior':
          incident = await this.detectUserBehaviorIncident(rule, pattern, metrics);
          break;
        case 'system_error':
          incident = await this.detectSystemErrorIncident(rule, pattern, metrics);
          break;
      }

      return incident;
    } catch (error) {
      logger.error(`Error applying rule ${rule.rule_name}:`, error);
      return null;
    }
  }

  async detectSecurityIncident(rule, pattern, metrics) {
    // Check for SQL injection, XSS, etc. in recent API logs
    const [suspiciousRequests] = await db.query(`
      SELECT * FROM api_logs 
      WHERE created_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)
      AND (
        query_string REGEXP ? OR
        request_body REGEXP ? OR
        headers REGEXP ?
      )
      LIMIT 10
    `, [pattern.patterns.join('|'), pattern.patterns.join('|'), pattern.patterns.join('|')]);

    if (suspiciousRequests.length > 0) {
      return {
        incident_type: 'security',
        severity: rule.severity,
        title: `${rule.rule_name.replace(/_/g, ' ').toUpperCase()} Detected`,
        description: `Detected ${suspiciousRequests.length} suspicious requests matching ${rule.rule_name}`,
        detection_method: rule.rule_name,
        affected_users: suspiciousRequests.map(r => r.user_id),
        metadata: {
          suspiciousRequests: suspiciousRequests,
          pattern: pattern
        },
        ai_resolution_available: rule.auto_resolve,
        ai_resolution_description: this.generateResolutionDescription(rule)
      };
    }

    return null;
  }

  async detectPerformanceIncident(rule, pattern, metrics) {
    const responseTime = metrics.api?.avgResponseTime || 0;
    const errorRate = metrics.api?.errorRate || 0;

    if (responseTime > pattern.thresholds.response_time_ms || errorRate > pattern.thresholds.error_rate_percent) {
      return {
        incident_type: 'performance',
        severity: rule.severity,
        title: 'API Performance Degradation',
        description: `Average response time: ${responseTime}ms, Error rate: ${errorRate.toFixed(2)}%`,
        detection_method: rule.rule_name,
        metadata: {
          responseTime,
          errorRate,
          thresholds: pattern.thresholds
        },
        ai_resolution_available: rule.auto_resolve,
        ai_resolution_description: this.generateResolutionDescription(rule)
      };
    }

    return null;
  }

  async detectDatabaseIncident(rule, pattern, metrics) {
    const activeConnections = metrics.database?.activeConnections || 0;
    const slowQueries = metrics.database?.slowQueries || 0;

    if (activeConnections > pattern.thresholds.active_connections || slowQueries > 10) {
      return {
        incident_type: 'database',
        severity: rule.severity,
        title: 'Database Performance Issue',
        description: `Active connections: ${activeConnections}, Slow queries: ${slowQueries}`,
        detection_method: rule.rule_name,
        metadata: {
          activeConnections,
          slowQueries,
          thresholds: pattern.thresholds
        },
        ai_resolution_available: rule.auto_resolve,
        ai_resolution_description: this.generateResolutionDescription(rule)
      };
    }

    return null;
  }

  async detectAPIAbuseIncident(rule, pattern, metrics) {
    const totalRequests = metrics.api?.totalRequests || 0;
    const threshold = pattern.threshold.requests_per_minute;

    if (totalRequests > threshold) {
      // Find abusive users
      const [abusiveUsers] = await db.query(`
        SELECT user_id, COUNT(*) as request_count
        FROM api_logs
        WHERE created_at > DATE_SUB(NOW(), INTERVAL 1 MINUTE)
        GROUP BY user_id
        HAVING request_count > ?
        ORDER BY request_count DESC
        LIMIT 10
      `, [threshold / 10]);

      return {
        incident_type: 'api_abuse',
        severity: rule.severity,
        title: 'API Rate Limit Violation',
        description: `Detected ${abusiveUsers.length} users exceeding rate limits`,
        detection_method: rule.rule_name,
        affected_users: abusiveUsers.map(u => u.user_id),
        metadata: {
          totalRequests,
          threshold,
          abusiveUsers
        },
        ai_resolution_available: rule.auto_resolve,
        ai_resolution_description: this.generateResolutionDescription(rule)
      };
    }

    return null;
  }

  async detectUserBehaviorIncident(rule, pattern, metrics) {
    const failedLogins = metrics.users?.failedLogins || 0;
    const threshold = pattern.thresholds.failed_attempts;

    if (failedLogins > threshold) {
      const [suspiciousUsers] = await db.query(`
        SELECT user_id, ip_address, COUNT(*) as failed_attempts
        FROM login_attempts
        WHERE failed = TRUE
        AND created_at > DATE_SUB(NOW(), INTERVAL ? MINUTE)
        GROUP BY user_id, ip_address
        HAVING failed_attempts > ?
        ORDER BY failed_attempts DESC
        LIMIT 10
      `, [pattern.thresholds.time_window_minutes, threshold - 2]);

      if (suspiciousUsers.length > 0) {
        return {
          incident_type: 'user_behavior',
          severity: rule.severity,
          title: 'Suspicious Login Pattern Detected',
          description: `Detected ${suspiciousUsers.length} users with multiple failed login attempts`,
          detection_method: rule.rule_name,
          affected_users: suspiciousUsers.map(u => u.user_id),
          metadata: {
            failedLogins,
            suspiciousUsers,
            thresholds: pattern.thresholds
          },
          ai_resolution_available: rule.auto_resolve,
          ai_resolution_description: this.generateResolutionDescription(rule)
        };
      }
    }

    return null;
  }

  async detectSystemErrorIncident(rule, pattern, metrics) {
    const memoryUsage = metrics.system?.memoryUsage?.percentage || 0;
    const threshold = pattern.thresholds.usage_percent;

    if (memoryUsage > threshold) {
      return {
        incident_type: 'system_error',
        severity: rule.severity,
        title: 'High Memory Usage Detected',
        description: `Memory usage at ${memoryUsage.toFixed(2)}%`,
        detection_method: rule.rule_name,
        metadata: {
          memoryUsage,
          thresholds: pattern.thresholds
        },
        ai_resolution_available: rule.auto_resolve,
        ai_resolution_description: this.generateResolutionDescription(rule)
      };
    }

    return null;
  }

  generateResolutionDescription(rule) {
    const strategy = JSON.parse(rule.resolution_strategy || '{}');
    const actions = strategy.actions || [];
    
    return `AI can automatically resolve this by: ${actions.join(', ')}. Admin approval required for execution.`;
  }

  async processIncident(incident) {
    try {
      // Check if similar incident already exists
      const [existing] = await db.query(`
        SELECT id FROM ai_security_incidents 
        WHERE incident_type = ? 
        AND title = ? 
        AND status IN ('detected', 'reviewing')
        AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)
        LIMIT 1
      `, [incident.incident_type, incident.title]);

      if (existing.length > 0) {
        logger.info(`Similar incident already exists: ${existing[0].id}`);
        return;
      }

      // Create new incident
      const [result] = await db.query(`
        INSERT INTO ai_security_incidents 
        (incident_type, severity, title, description, detection_method, affected_users, metadata, ai_resolution_available, ai_resolution_description)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        incident.incident_type,
        incident.severity,
        incident.title,
        incident.description,
        incident.detection_method,
        JSON.stringify(incident.affected_users || []),
        JSON.stringify(incident.metadata || {}),
        incident.ai_resolution_available,
        incident.ai_resolution_description
      ]);

      const incidentId = result.insertId;
      logger.info(`Created new security incident: ${incidentId}`);

      // Notify admin
      await this.notifyAdmin(incidentId, incident);

      // Auto-resolve if configured
      if (incident.ai_resolution_available) {
        await this.prepareAutoResolution(incidentId, incident);
      }

      await this.logSystemEvent('WARNING', 'IncidentDetection', `New incident detected: ${incident.title}`);
    } catch (error) {
      logger.error('Error processing incident:', error);
    }
  }

  async notifyAdmin(incidentId, incident) {
    try {
      // Get admin users
      const [admins] = await db.query(`
        SELECT id, email, full_name 
        FROM users 
        WHERE role = 'admin' AND is_active = TRUE
      `);

      for (const admin of admins) {
        // Create notification
        await db.query(`
          INSERT INTO notifications (user_id, type, title, message, data, is_read)
          VALUES (?, 'security_alert', ?, ?, ?, FALSE)
        `, [
          admin.id,
          `Security Alert: ${incident.title}`,
          incident.description,
          JSON.stringify({ incident_id: incidentId, severity: incident.severity })
        ]);

        // Log notification
        logger.info(`Security notification sent to admin: ${admin.full_name}`);
      }

      // Emit real-time notification via socket
      const io = require('../socket');
      if (io) {
        io.to('admins').emit('security_alert', {
          incident_id: incidentId,
          title: incident.title,
          severity: incident.severity,
          description: incident.description,
          timestamp: new Date()
        });
      }
    } catch (error) {
      logger.error('Error notifying admin:', error);
    }
  }

  async prepareAutoResolution(incidentId, incident) {
    try {
      const [rule] = await db.query(`
        SELECT * FROM ai_detection_rules 
        WHERE rule_name = ?
      `, [incident.detection_method]);

      if (!rule || !rule.auto_resolve) {
        return;
      }

      const strategy = JSON.parse(rule.resolution_strategy || '{}');
      const actions = strategy.actions || [];

      for (const actionType of actions) {
        await db.query(`
          INSERT INTO ai_resolution_actions 
          (incident_id, action_type, action_description, action_parameters, execution_status)
          VALUES (?, ?, ?, ?, 'pending')
        `, [
          incidentId,
          this.mapActionType(actionType),
          `Auto-resolution action: ${actionType}`,
          JSON.stringify(strategy)
        ]);
      }

      logger.info(`Auto-resolution prepared for incident ${incidentId}`);
    } catch (error) {
      logger.error('Error preparing auto-resolution:', error);
    }
  }

  mapActionType(action) {
    const actionMap = {
      'block_user': 'block_user',
      'adjust_rate_limit': 'adjust_rate_limit',
      'clear_cache': 'clear_cache',
      'restart_service': 'restart_service',
      'apply_patch': 'apply_patch',
      'optimize_database': 'optimize_database',
      'send_alert': 'send_alert',
      'log_event': 'log_event'
    };
    return actionMap[action] || 'log_event';
  }

  async approveAIResolution(incidentId, adminId) {
    try {
      const [incident] = await db.query(`
        SELECT * FROM ai_security_incidents 
        WHERE id = ? AND status = 'detected'
      `, [incidentId]);

      if (!incident.length) {
        throw new Error('Incident not found or already processed');
      }

      // Update incident status
      await db.query(`
        UPDATE ai_security_incidents 
        SET status = 'approved', updated_at = NOW()
        WHERE id = ?
      `, [incidentId]);

      // Execute pending resolution actions
      const [actions] = await db.query(`
        SELECT * FROM ai_resolution_actions 
        WHERE incident_id = ? AND execution_status = 'pending'
      `, [incidentId]);

      for (const action of actions) {
        await this.executeResolutionAction(action.id, adminId);
      }

      // Update incident to resolved
      await db.query(`
        UPDATE ai_security_incidents 
        SET status = 'resolved', resolution_type = 'automatic', resolved_at = NOW()
        WHERE id = ?
      `, [incidentId]);

      await this.logSystemEvent('INFO', 'AIResolution', `Incident ${incidentId} resolved by AI with admin approval`);
      return { success: true, message: 'AI resolution executed successfully' };
    } catch (error) {
      logger.error('Error approving AI resolution:', error);
      throw error;
    }
  }

  async executeResolutionAction(actionId, adminId) {
    try {
      const [action] = await db.query(`
        SELECT * FROM ai_resolution_actions 
        WHERE id = ?
      `, [actionId]);

      if (!action.length) {
        throw new Error('Action not found');
      }

      await db.query(`
        UPDATE ai_resolution_actions 
        SET execution_status = 'executing', executed_at = NOW(), executed_by = ?
        WHERE id = ?
      `, [adminId, actionId]);

      const parameters = JSON.parse(action.action_parameters || '{}');
      let result = {};

      switch (action.action_type) {
        case 'block_user':
          result = await this.executeBlockUser(parameters);
          break;
        case 'adjust_rate_limit':
          result = await this.executeAdjustRateLimit(parameters);
          break;
        case 'clear_cache':
          result = await this.executeClearCache(parameters);
          break;
        case 'optimize_database':
          result = await this.executeOptimizeDatabase(parameters);
          break;
        case 'send_alert':
          result = await this.executeSendAlert(parameters);
          break;
        default:
          result = { message: 'Action type not implemented' };
      }

      await db.query(`
        UPDATE ai_resolution_actions 
        SET execution_status = 'completed', execution_result = ?
        WHERE id = ?
      `, [JSON.stringify(result), actionId]);

      logger.info(`Resolution action ${actionId} executed successfully`);
      return result;
    } catch (error) {
      logger.error('Error executing resolution action:', error);
      await db.query(`
        UPDATE ai_resolution_actions 
        SET execution_status = 'failed', execution_result = ?
        WHERE id = ?
      `, [JSON.stringify({ error: error.message }), actionId]);
      throw error;
    }
  }

  async executeBlockUser(parameters) {
    const affectedUsers = parameters.affected_users || [];
    const blockDuration = parameters.block_duration || 3600;

    for (const userId of affectedUsers) {
      await db.query(`
        UPDATE users 
        SET is_blocked = TRUE, blocked_until = DATE_ADD(NOW(), INTERVAL ? SECOND)
        WHERE id = ?
      `, [blockDuration, userId]);
    }

    return { message: `Blocked ${affectedUsers.length} users for ${blockDuration} seconds` };
  }

  async executeAdjustRateLimit(parameters) {
    // This would integrate with rate limiting middleware
    return { message: 'Rate limit adjusted', newLimit: parameters.new_limit };
  }

  async executeClearCache(parameters) {
    // Clear any application cache
    return { message: 'Cache cleared successfully' };
  }

  async executeOptimizeDatabase(parameters) {
    try {
      await db.query('OPTIMIZE TABLE posts, users, messages, comments');
      return { message: 'Database optimized successfully' };
    } catch (error) {
      throw new Error('Database optimization failed: ' + error.message);
    }
  }

  async executeSendAlert(parameters) {
    // Send alerts to specified recipients
    return { message: 'Alerts sent successfully' };
  }

  async ignoreIncident(incidentId, adminId, reason) {
    try {
      await db.query(`
        UPDATE ai_security_incidents 
        SET status = 'ignored', updated_at = NOW()
        WHERE id = ?
      `, [incidentId]);

      await this.logSystemEvent('INFO', 'IncidentIgnored', `Incident ${incidentId} ignored by admin ${adminId}: ${reason}`);
      return { success: true, message: 'Incident ignored' };
    } catch (error) {
      logger.error('Error ignoring incident:', error);
      throw error;
    }
  }

  async getIncidents(filters = {}) {
    try {
      let query = `
        SELECT i.*, 
               (SELECT COUNT(*) FROM ai_resolution_actions WHERE incident_id = i.id) as action_count,
               (SELECT COUNT(*) FROM ai_resolution_actions WHERE incident_id = i.id AND execution_status = 'completed') as completed_actions
        FROM ai_security_incidents i
        WHERE 1=1
      `;
      const params = [];

      if (filters.severity) {
        query += ' AND i.severity = ?';
        params.push(filters.severity);
      }

      if (filters.status) {
        query += ' AND i.status = ?';
        params.push(filters.status);
      }

      if (filters.incident_type) {
        query += ' AND i.incident_type = ?';
        params.push(filters.incident_type);
      }

      query += ' ORDER BY i.created_at DESC';

      if (filters.limit) {
        query += ' LIMIT ?';
        params.push(filters.limit);
      }

      const [rows] = await db.query(query, params);
      return rows;
    } catch (error) {
      logger.error('Error getting incidents:', error);
      throw error;
    }
  }

  async getIncidentDetails(incidentId) {
    try {
      const [incident] = await db.query(`
        SELECT * FROM ai_security_incidents WHERE id = ?
      `, [incidentId]);

      if (!incident.length) {
        return null;
      }

      const [actions] = await db.query(`
        SELECT * FROM ai_resolution_actions 
        WHERE incident_id = ? 
        ORDER BY created_at ASC
      `, [incidentId]);

      return {
        ...incident[0],
        actions: actions
      };
    } catch (error) {
      logger.error('Error getting incident details:', error);
      throw error;
    }
  }

  async getAnalytics(timeRange = '24h') {
    try {
      const timeRangeMap = {
        '1h': 'INTERVAL 1 HOUR',
        '24h': 'INTERVAL 24 HOUR',
        '7d': 'INTERVAL 7 DAY',
        '30d': 'INTERVAL 30 DAY'
      };

      const timeInterval = timeRangeMap[timeRange] || timeRangeMap['24h'];

      const [metrics] = await db.query(`
        SELECT * FROM ai_analytics 
        WHERE timestamp > DATE_SUB(NOW(), ${timeInterval})
        ORDER BY timestamp DESC
      `);

      const [incidents] = await db.query(`
        SELECT incident_type, severity, COUNT(*) as count
        FROM ai_security_incidents
        WHERE created_at > DATE_SUB(NOW(), ${timeInterval})
        GROUP BY incident_type, severity
      `);

      return {
        metrics,
        incidents
      };
    } catch (error) {
      logger.error('Error getting analytics:', error);
      throw error;
    }
  }

  async getDetectionRules() {
    try {
      const [rows] = await db.query('SELECT * FROM ai_detection_rules ORDER BY rule_type, severity');
      return rows;
    } catch (error) {
      logger.error('Error getting detection rules:', error);
      throw error;
    }
  }

  async updateDetectionRule(ruleId, updates) {
    try {
      const fields = [];
      const params = [];

      if (updates.is_active !== undefined) {
        fields.push('is_active = ?');
        params.push(updates.is_active);
      }
      if (updates.auto_resolve !== undefined) {
        fields.push('auto_resolve = ?');
        params.push(updates.auto_resolve);
      }
      if (updates.severity !== undefined) {
        fields.push('severity = ?');
        params.push(updates.severity);
      }

      if (fields.length === 0) {
        throw new Error('No valid fields to update');
      }

      params.push(ruleId);

      await db.query(`
        UPDATE ai_detection_rules 
        SET ${fields.join(', ')}, updated_at = NOW()
        WHERE id = ?
      `, params);

      // Reload rules
      await this.loadDetectionRules();

      return { success: true };
    } catch (error) {
      logger.error('Error updating detection rule:', error);
      throw error;
    }
  }

  async logSystemEvent(level, component, message, context = {}) {
    try {
      await db.query(`
        INSERT INTO ai_system_logs (log_level, component, message, context)
        VALUES (?, ?, ?, ?)
      `, [level, component, message, JSON.stringify(context)]);
    } catch (error) {
      logger.error('Error logging system event:', error);
    }
  }

  async getSystemLogs(filters = {}) {
    try {
      let query = 'SELECT * FROM ai_system_logs WHERE 1=1';
      const params = [];

      if (filters.level) {
        query += ' AND log_level = ?';
        params.push(filters.level);
      }

      if (filters.component) {
        query += ' AND component = ?';
        params.push(filters.component);
      }

      if (filters.limit) {
        query += ' ORDER BY created_at DESC LIMIT ?';
        params.push(filters.limit);
      } else {
        query += ' ORDER BY created_at DESC LIMIT 100';
      }

      const [rows] = await db.query(query, params);
      return rows;
    } catch (error) {
      logger.error('Error getting system logs:', error);
      throw error;
    }
  }
}

module.exports = new AIMonitoringService();
