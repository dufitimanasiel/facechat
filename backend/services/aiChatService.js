const datasetMonitoringService = require('./datasetMonitoringService');

class AIChatService {
  constructor() {
    this.conversationHistory = new Map();
  }

  // Process user message using only preprocessed datasets
  async processMessage(message, adminId) {
    try {
      // Store user message
      this.addToHistory(adminId, 'user', message);
      
      // Detect language
      const language = this.detectLanguage(message);
      
      // Analyze intent
      const intent = this.analyzeIntent(message, language);
      
      // Generate response based on dataset analysis
      const response = await this.generateResponse(intent, language, message);
      
      // Store AI response
      this.addToHistory(adminId, 'assistant', response.text);
      
      return response;
    } catch (error) {
      console.error('Error processing message:', error);
      return {
        text: 'I apologize, but I encountered an error processing your request.',
        data: null
      };
    }
  }

  // Add message to conversation history
  addToHistory(adminId, role, message) {
    if (!this.conversationHistory.has(adminId)) {
      this.conversationHistory.set(adminId, []);
    }
    
    const history = this.conversationHistory.get(adminId);
    history.push({
      role,
      message,
      timestamp: new Date().toISOString()
    });
    
    // Keep only last 20 messages
    if (history.length > 20) {
      history.splice(0, history.length - 20);
    }
  }

  // Detect language (simplified for dataset-only approach)
  detectLanguage(message) {
    const kinyarwandaKeywords = [
      'sistema', 'ubuziranenge', 'ibikorwa', 'kibazo', 'gufasha', 
      'abakoresha', 'online', 'kwinjira', 'cyiza', 'biiza', 'kora',
      'reba', 'subira', 'gukemura', 'umutekano', 'ibyago', 'garagaze',
      'imibare', 'ikigeragezo', 'ibisubizo', 'amakuru', 'ubushishanyi'
    ];
    
    const lowerMessage = message.toLowerCase();
    const kinyarwandaCount = kinyarwandaKeywords.filter(keyword => 
      lowerMessage.includes(keyword)
    ).length;
    
    return kinyarwandaCount >= 2 ? 'kinyarwanda' : 'english';
  }

  // Analyze intent based on dataset-related queries
  analyzeIntent(message, language) {
    const lowerMessage = message.toLowerCase();
    
    // System status and health queries
    if (lowerMessage.includes('system') || lowerMessage.includes('health') || 
        lowerMessage.includes('status') || lowerMessage.includes('sistema') ||
        lowerMessage.includes('imeze') || lowerMessage.includes('ubuzima')) {
      return 'system_health';
    }
    
    // Anomaly detection queries
    if (lowerMessage.includes('anomaly') || lowerMessage.includes('abnormal') ||
        lowerMessage.includes('ikibazo') || lowerMessage.includes('garagaze') ||
        lowerMessage.includes('unusual') || lowerMessage.includes('strange')) {
      return 'anomaly_detection';
    }
    
    // Performance queries
    if (lowerMessage.includes('performance') || lowerMessage.includes('latency') ||
        lowerMessage.includes('speed') || lowerMessage.includes('ubwoko') ||
        lowerMessage.includes('velocity') || lowerMessage.includes('vuba')) {
      return 'performance_analysis';
    }
    
    // Failure analysis queries
    if (lowerMessage.includes('failure') || lowerMessage.includes('fail') ||
        lowerMessage.includes('error') || lowerMessage.includes('ikosa') ||
        lowerMessage.includes('dakora') || lowerMessage.includes('bikora')) {
      return 'failure_analysis';
    }
    
    // Dataset statistics queries
    if (lowerMessage.includes('statistics') || lowerMessage.includes('stats') ||
        lowerMessage.includes('numbers') || lowerMessage.includes('imibare') ||
        lowerMessage.includes('count') || lowerMessage.includes('ububiko')) {
      return 'dataset_statistics';
    }
    
    // Event analysis queries
    if (lowerMessage.includes('event') || lowerMessage.includes('trace') ||
        lowerMessage.includes('activity') || lowerMessage.includes('ibikorwa') ||
        lowerMessage.includes('logs') || lowerMessage.includes('record')) {
      return 'event_analysis';
    }
    
    // Monitoring status queries
    if (lowerMessage.includes('monitoring') || lowerMessage.includes('watching') ||
        lowerMessage.includes('gukora') || lowerMessage.includes('kugenzura') ||
        lowerMessage.includes('tracking') || lowerMessage.includes('reba')) {
      return 'monitoring_status';
    }
    
    // Recommendation queries
    if (lowerMessage.includes('recommend') || lowerMessage.includes('suggest') ||
        lowerMessage.includes('advice') || lowerMessage.includes('ubushishanyi') ||
        lowerMessage.includes('gufasha') || lowerMessage.includes('ihame')) {
      return 'recommendations';
    }
    
    // General dataset query
    return 'dataset_query';
  }

  // Generate response based on dataset analysis
  async generateResponse(intent, language, originalMessage) {
    try {
      // Get current dataset analysis
      const analysis = await datasetMonitoringService.refreshAnalysis();
      
      if (!analysis) {
        return this.getErrorResponse(language);
      }
      
      switch (intent) {
        case 'system_health':
          return this.getSystemHealthResponse(analysis, language);
        case 'anomaly_detection':
          return this.getAnomalyDetectionResponse(analysis, language);
        case 'performance_analysis':
          return this.getPerformanceAnalysisResponse(analysis, language);
        case 'failure_analysis':
          return this.getFailureAnalysisResponse(analysis, language);
        case 'dataset_statistics':
          return this.getDatasetStatisticsResponse(analysis, language);
        case 'event_analysis':
          return this.getEventAnalysisResponse(analysis, language);
        case 'monitoring_status':
          return this.getMonitoringStatusResponse(analysis, language);
        case 'recommendations':
          return this.getRecommendationsResponse(analysis, language);
        default:
          return this.getGeneralDatasetResponse(analysis, language);
      }
    } catch (error) {
      console.error('Error generating response:', error);
      return this.getErrorResponse(language);
    }
  }

  // System health response
  getSystemHealthResponse(analysis, language) {
    const { systemHealth, stats } = analysis;
    
    if (language === 'kinyarwanda') {
      const response = `🏥 **Imiterere ya Sistema**

**Akarere:** ${systemHealth.status.toUpperCase()}
**Intambwe:** ${systemHealth.score}/100

**Ibyambu:** ${stats.totalBlocks} blocks
**Anomalies:** ${stats.anomalyCount} (${stats.anomalyRate}%)
**Traces:** ${stats.totalTraces} (${stats.successTraces} success, ${stats.failTraces} fail)

${systemHealth.issues.length > 0 ? 
  `**Ibibazo:**\n${systemHealth.issues.map(issue => `• ${issue}`).join('\n')}` : 
  '✅ Sistema ikora neza, nta bibazo bifatika.'}

**Uburyo bwo kubona:** Sistema iri ${systemHealth.score > 80 ? 'ikora neza' : 'ikenera gukurikirana.'}`;

      return { text: response, data: { systemHealth, stats } };
    } else {
      const response = `🏥 **System Health**

**Status:** ${systemHealth.status.toUpperCase()}
**Score:** ${systemHealth.score}/100

**Blocks:** ${stats.totalBlocks} blocks
**Anomalies:** ${stats.anomalyCount} (${stats.anomalyRate}%)
**Traces:** ${stats.totalTraces} (${stats.successTraces} success, ${stats.failTraces} fail)

${systemHealth.issues.length > 0 ? 
  `**Issues:**\n${systemHealth.issues.map(issue => `• ${issue}`).join('\n')}` : 
  '✅ System is operating normally with no critical issues.'}

**Assessment:** System is ${systemHealth.score > 80 ? 'performing well' : 'needs attention.'}`;

      return { text: response, data: { systemHealth, stats } };
    }
  }

  // Anomaly detection response
  getAnomalyDetectionResponse(analysis, language) {
    const { anomalies, stats } = analysis;
    
    if (language === 'kinyarwanda') {
      const response = `🔍 **Gukora Anomalies**

**Anomalies Zose:** ${anomalies.count}
**Ubutunzi:** ${anomalies.rate}%

${anomalies.patterns.length > 0 ? 
  `**Iboneza rya Anomalies:**\n${anomalies.patterns.map(p => `• ${p.pattern}: ${p.count} times`).join('\n')}` : 
  '✅ Nta boneza rya anomalies ribonetse.'}

**Urwego:** ${anomalies.severity}

**Impaka:** ${anomalies.severity === 'high' ? 'Bikenewe gukurikirana vuba!' : 'Komeza kugenzura.'}`;

      return { text: response, data: { anomalies, stats } };
    } else {
      const response = `🔍 **Anomaly Detection**

**Total Anomalies:** ${anomalies.count}
**Rate:** ${anomalies.rate}%

${anomalies.patterns.length > 0 ? 
  `**Anomaly Patterns:**\n${anomalies.patterns.map(p => `• ${p.pattern}: ${p.count} times`).join('\n')}` : 
  '✅ No anomaly patterns detected.'}

**Severity:** ${anomalies.severity}

**Recommendation:** ${anomalies.severity === 'high' ? 'Immediate attention required!' : 'Continue monitoring.'}`;

      return { text: response, data: { anomalies, stats } };
    }
  }

  // Performance analysis response
  getPerformanceAnalysisResponse(analysis, language) {
    const { performance, stats } = analysis;
    
    if (language === 'kinyarwanda') {
      const response = `⚡ **Ubufasha bw'Ibikorwa**

**Latency:**
• Ibiro by'hasi: ${performance.latency.min}ms
• Ibiro byo hejuru: ${performance.latency.max}ms
• Buri gihe: ${performance.latency.avg}ms
• Hagati: ${performance.latency.median}ms

**Event Types:** ${Object.keys(performance.eventTypes).length} types
${performance.bottlenecks.length > 0 ? 
  `**Bottlenecks:**\n${performance.bottlenecks.map(b => `• ${b}`).join('\n')}` : 
  '✅ Nta bottlenecks zibonetse.'}

**Uraributsa:** Performance ${performance.latency.avg < 5000 ? 'ikora neza' : 'ikenera gukurikirana.'}`;

      return { text: response, data: { performance, stats } };
    } else {
      const response = `⚡ **Performance Analysis**

**Latency:**
• Min: ${performance.latency.min}ms
• Max: ${performance.latency.max}ms
• Average: ${performance.latency.avg}ms
• Median: ${performance.latency.median}ms

**Event Types:** ${Object.keys(performance.eventTypes).length} types
${performance.bottlenecks.length > 0 ? 
  `**Bottlenecks:**\n${performance.bottlenecks.map(b => `• ${b}`).join('\n')}` : 
  '✅ No bottlenecks detected.'}

**Assessment:** Performance is ${performance.latency.avg < 5000 ? 'optimal' : 'needs attention.'}`;

      return { text: response, data: { performance, stats } };
    }
  }

  // Failure analysis response
  getFailureAnalysisResponse(analysis, language) {
    const { failures, stats } = analysis;
    
    if (language === 'kinyarwanda') {
      const response = `❌ **Gukora Ibyanditswe**

**Failures Zose:** ${failures.count}
**Ubutunzi:** ${failures.rate.toFixed(2)}%

${failures.commonTypes.length > 0 ? 
  `**Failure Types Ikoreshwa:**\n${failures.commonTypes.map(t => `• ${t.type}: ${t.count} times`).join('\n')}` : 
  '✅ Nta failure patterns zibonetse.'}

**Uraributsa:** Failure rate ${failures.rate < 5 ? 'iri hasi' : failures.rate < 10 ? 'ikabije' : 'ikomeye'}.`;

      return { text: response, data: { failures, stats } };
    } else {
      const response = `❌ **Failure Analysis**

**Total Failures:** ${failures.count}
**Rate:** ${failures.rate.toFixed(2)}%

${failures.commonTypes.length > 0 ? 
  `**Common Failure Types:**\n${failures.commonTypes.map(t => `• ${t.type}: ${t.count} times`).join('\n')}` : 
  '✅ No failure patterns detected.'}

**Assessment:** Failure rate is ${failures.rate < 5 ? 'low' : failures.rate < 10 ? 'moderate' : 'high'}.`;

      return { text: response, data: { failures, stats } };
    }
  }

  // Dataset statistics response
  getDatasetStatisticsResponse(analysis, language) {
    const { stats } = analysis;
    
    if (language === 'kinyarwanda') {
      const response = `📊 **Imibare y'Ububiko**

**Blocks:** ${stats.totalBlocks}
• Normal: ${stats.normalCount}
• Anomaly: ${stats.anomalyCount}

**Event Traces:** ${stats.totalTraces}
• Success: ${stats.successTraces}
• Fail: ${stats.failTraces}

**Log Templates:** ${stats.templateCount}

**Anomaly Rate:** ${stats.anomalyRate}%
**Success Rate:** ${stats.totalTraces > 0 ? ((stats.successTraces / stats.totalTraces) * 100).toFixed(2) : 0}%`;

      return { text: response, data: { stats } };
    } else {
      const response = `📊 **Dataset Statistics**

**Blocks:** ${stats.totalBlocks}
• Normal: ${stats.normalCount}
• Anomaly: ${stats.anomalyCount}

**Event Traces:** ${stats.totalTraces}
• Success: ${stats.successTraces}
• Fail: ${stats.failTraces}

**Log Templates:** ${stats.templateCount}

**Anomaly Rate:** ${stats.anomalyRate}%
**Success Rate:** ${stats.totalTraces > 0 ? ((stats.successTraces / stats.totalTraces) * 100).toFixed(2) : 0}%`;

      return { text: response, data: { stats } };
    }
  }

  // Event analysis response
  getEventAnalysisResponse(analysis, language) {
    const { performance, stats } = analysis;
    
    if (language === 'kinyarwanda') {
      const response = `📈 **Gukora Events**

**Event Types:** ${Object.keys(performance.eventTypes).length}

**Distribution:**\n${Object.entries(performance.eventTypes)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 10)
  .map(([type, count]) => `• ${type}: ${count} events`)
  .join('\n')}

**Total Events Analyzed:** ${stats.totalTraces}`;

      return { text: response, data: { performance, stats } };
    } else {
      const response = `📈 **Event Analysis**

**Event Types:** ${Object.keys(performance.eventTypes).length}

**Distribution:**\n${Object.entries(performance.eventTypes)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 10)
  .map(([type, count]) => `• ${type}: ${count} events`)
  .join('\n')}

**Total Events Analyzed:** ${stats.totalTraces}`;

      return { text: response, data: { performance, stats } };
    }
  }

  // Monitoring status response
  getMonitoringStatusResponse(analysis, language) {
    const status = datasetMonitoringService.getStatus();
    
    if (language === 'kinyarwanda') {
      const response = `👁️ **Imiterere yo Gukora**

**Status:** ${status.isMonitoring ? 'Ikora' : 'Itakora'}
**Ukurikanywe:** ${status.lastAnalysis ? new Date(status.lastAnalysis).toLocaleString() : 'Nta kurikanye rwabonetse'}

**Dataset Path:** ${status.datasetPath}

**Ibyashize:** ${analysis.timestamp ? new Date(analysis.timestamp).toLocaleString() : 'Nta byashize'}`;

      return { text: response, data: { status, analysis } };
    } else {
      const response = `👁️ **Monitoring Status**

**Status:** ${status.isMonitoring ? 'Active' : 'Inactive'}
**Last Analysis:** ${status.lastAnalysis ? new Date(status.lastAnalysis).toLocaleString() : 'No analysis performed'}

**Dataset Path:** ${status.datasetPath}

**Last Update:** ${analysis.timestamp ? new Date(analysis.timestamp).toLocaleString() : 'No updates'}`;

      return { text: response, data: { status, analysis } };
    }
  }

  // Recommendations response
  getRecommendationsResponse(analysis, language) {
    const { recommendations } = analysis;
    
    if (language === 'kinyarwanda') {
      if (recommendations.length === 0) {
        const response = `💡 **Ibishingirwaho**

✅ Sistema ikora neza, nta bishingirwaho biga kuri hano.
Komeza kugenzura buri gihe.`;

        return { text: response, data: { recommendations: [] } };
      }

      const response = `💡 **Ibishingirwaho**

${recommendations.map(rec => 
  `**${rec.priority.toUpperCase()}** - ${rec.message}\n*Ibikorwa:* ${rec.action}`
).join('\n\n')}`;

      return { text: response, data: { recommendations } };
    } else {
      if (recommendations.length === 0) {
        const response = `💡 **Recommendations**

✅ System is performing optimally. No recommendations at this time.
Continue regular monitoring.`;

        return { text: response, data: { recommendations: [] } };
      }

      const response = `💡 **Recommendations**

${recommendations.map(rec => 
  `**${rec.priority.toUpperCase()}** - ${rec.message}\n*Action:* ${rec.action}`
).join('\n\n')}`;

      return { text: response, data: { recommendations } };
    }
  }

  // General dataset response
  getGeneralDatasetResponse(analysis, language) {
    const { systemHealth, stats } = analysis;
    
    if (language === 'kinyarwanda') {
      const response = `📊 **Ibisobanuro by'Ububiko**

**Imiterere ya Sistema:** ${systemHealth.status.toUpperCase()} (${systemHealth.score}/100)
**Blocks:** ${stats.totalBlocks} (Anomalies: ${stats.anomalyCount})
**Traces:** ${stats.totalTraces} (Success: ${stats.successTraces})

**Ibisobanuro byinshi:** Reba "system health", "anomaly detection", "performance analysis", cyangwa "statistics" kugirango amakuru yihariye y'ububiko.`;

      return { text: response, data: { systemHealth, stats } };
    } else {
      const response = `📊 **Dataset Overview**

**System Health:** ${systemHealth.status.toUpperCase()} (${systemHealth.score}/100)
**Blocks:** ${stats.totalBlocks} (Anomalies: ${stats.anomalyCount})
**Traces:** ${stats.totalTraces} (Success: ${stats.successTraces})

**For detailed information, ask about "system health", "anomaly detection", "performance analysis", or "statistics".`;

      return { text: response, data: { systemHealth, stats } };
    }
  }

  // Error response
  getErrorResponse(language) {
    if (language === 'kinyarwanda') {
      return {
        text: 'Nshweye ariko, ndabasha kubona amakuru y\'ububiko. Mwongere kugerageze.',
        data: null
      };
    } else {
      return {
        text: 'I apologize, but I\'m unable to access the dataset data right now. Please try again.',
        data: null
      };
    }
  }

  // Get conversation history
  getConversationHistory(adminId) {
    return this.conversationHistory.get(adminId) || [];
  }

  // Clear conversation history
  clearHistory(adminId) {
    this.conversationHistory.delete(adminId);
  }

  // Get formatted conversation history
  getConversationHistoryFormatted(adminId) {
    const history = this.conversationHistory.get(adminId) || [];
    return history.map(msg => ({
      role: msg.role,
      content: msg.message,
      timestamp: msg.timestamp
    }));
  }
}

module.exports = new AIChatService();
