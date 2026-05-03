const fs = require('fs');
const path = require('path');

class DatasetReader {
  constructor() {
    this.datasetPath = path.join(__dirname, '../../dataset/preprocessed');
    this.cache = new Map();
    this.lastLoadTime = new Map();
  }

  // Read CSV file and parse into array of objects
  async readCSV(filename) {
    const filePath = path.join(this.datasetPath, filename);
    
    // Check cache (cache for 5 minutes)
    const cacheKey = filename;
    const now = Date.now();
    if (this.cache.has(cacheKey) && (now - this.lastLoadTime.get(cacheKey)) < 300000) {
      return this.cache.get(cacheKey);
    }

    try {
      const data = fs.readFileSync(filePath, 'utf8');
      const lines = data.split('\n').filter(line => line.trim());
      
      if (lines.length === 0) {
        return [];
      }

      const headers = lines[0].split(',').map(h => h.trim());
      const records = [];

      for (let i = 1; i < lines.length; i++) {
        const values = this.parseCSVLine(lines[i]);
        if (values.length === headers.length) {
          const record = {};
          headers.forEach((header, index) => {
            record[header] = values[index];
          });
          records.push(record);
        }
      }

      // Cache the results
      this.cache.set(cacheKey, records);
      this.lastLoadTime.set(cacheKey, now);
      
      return records;
    } catch (error) {
      console.error(`Error reading ${filename}:`, error);
      return [];
    }
  }

  // Parse CSV line handling quoted values
  parseCSVLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    
    result.push(current.trim());
    return result;
  }

  // Get anomaly labels
  async getAnomalyLabels() {
    return await this.readCSV('anomaly_label.csv');
  }

  // Get event traces
  async getEventTraces() {
    return await this.readCSV('Event_traces.csv');
  }

  // Get log templates
  async getLogTemplates() {
    return await this.readCSV('HDFS.log_templates.csv');
  }

  // Get event occurrence matrix
  async getEventOccurrenceMatrix() {
    return await this.readCSV('Event_occurrence_matrix.csv');
  }

  // Clear cache
  clearCache() {
    this.cache.clear();
    this.lastLoadTime.clear();
  }

  // Get dataset statistics
  async getDatasetStats() {
    const [anomalies, traces, templates] = await Promise.all([
      this.getAnomalyLabels(),
      this.getEventTraces(),
      this.getLogTemplates()
    ]);

    const anomalyCount = anomalies.filter(a => a.Label === 'Anomaly').length;
    const normalCount = anomalies.filter(a => a.Label === 'Normal').length;
    const totalBlocks = anomalies.length;
    const anomalyRate = totalBlocks > 0 ? (anomalyCount / totalBlocks * 100).toFixed(2) : 0;

    const successTraces = traces.filter(t => t.Label === 'Success').length;
    const failTraces = traces.filter(t => t.Label === 'Fail').length;
    const totalTraces = traces.length;

    return {
      totalBlocks,
      anomalyCount,
      normalCount,
      anomalyRate: parseFloat(anomalyRate),
      totalTraces,
      successTraces,
      failTraces,
      templateCount: templates.length
    };
  }

  // Get recent anomalies (last N records)
  async getRecentAnomalies(limit = 10) {
    const anomalies = await this.getAnomalyLabels();
    return anomalies
      .filter(a => a.Label === 'Anomaly')
      .slice(-limit)
      .reverse();
  }

  // Get failed traces
  async getFailedTraces(limit = 10) {
    const traces = await this.getEventTraces();
    return traces
      .filter(t => t.Label === 'Fail')
      .slice(-limit)
      .reverse();
  }

  // Get event type distribution
  async getEventTypeDistribution() {
    const traces = await this.getEventTraces();
    const distribution = {};
    
    traces.forEach(trace => {
      const type = trace.Type || 'Unknown';
      distribution[type] = (distribution[type] || 0) + 1;
    });
    
    return distribution;
  }

  // Get latency statistics
  async getLatencyStats() {
    const traces = await this.getEventTraces();
    const latencies = traces
      .filter(t => t.Latency && !isNaN(t.Latency))
      .map(t => parseFloat(t.Latency));

    if (latencies.length === 0) {
      return { min: 0, max: 0, avg: 0, median: 0 };
    }

    latencies.sort((a, b) => a - b);
    const min = latencies[0];
    const max = latencies[latencies.length - 1];
    const avg = latencies.reduce((sum, val) => sum + val, 0) / latencies.length;
    const median = latencies[Math.floor(latencies.length / 2)];

    return { min, max, avg: parseFloat(avg.toFixed(2)), median };
  }
}

module.exports = new DatasetReader();
