import React, { useState, useEffect } from 'react';
import { Shield, AlertTriangle, CheckCircle, XCircle, Clock, Activity, Settings, Eye, Play, Pause, RefreshCw } from 'lucide-react';
import axios from '../../utils/axios';
import useAuthStore from '../../store/authStore';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';

const AIMonitoring = () => {
  const user = useAuthStore((state) => state.user);
  const [incidents, setIncidents] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [monitoringStatus, setMonitoringStatus] = useState(null);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showIncidentDetails, setShowIncidentDetails] = useState(false);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000); // Refresh every 30 seconds
    return () => clearInterval(interval);
  }, []);

  const fetchData = async () => {
    try {
      const [incidentsRes, analyticsRes, statusRes] = await Promise.all([
        axios.get('/ai/incidents'),
        axios.get('/ai/analytics'),
        axios.get('/ai/monitoring/status')
      ]);

      setIncidents(incidentsRes.data.data || []);
      setAnalytics(analyticsRes.data.data);
      setMonitoringStatus(statusRes.data.data);
    } catch (error) {
      console.error('Error fetching AI monitoring data:', error);
      toast.error('Failed to fetch monitoring data');
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
    toast.success('Data refreshed');
  };

  const handleApproveResolution = async (incidentId) => {
    try {
      await axios.post(`/ai/incidents/${incidentId}/approve`);
      toast.success('AI resolution approved and executed');
      await fetchData();
      setShowIncidentDetails(false);
    } catch (error) {
      console.error('Error approving resolution:', error);
      toast.error(error.response?.data?.message || 'Failed to approve resolution');
    }
  };

  const handleIgnoreIncident = async (incidentId) => {
    const reason = prompt('Please provide a reason for ignoring this incident:');
    if (!reason) return;

    try {
      await axios.post(`/ai/incidents/${incidentId}/ignore`, { reason });
      toast.success('Incident ignored');
      await fetchData();
      setShowIncidentDetails(false);
    } catch (error) {
      console.error('Error ignoring incident:', error);
      toast.error(error.response?.data?.message || 'Failed to ignore incident');
    }
  };

  const getSeverityColor = (severity) => {
    const colors = {
      low: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
      medium: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
      high: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300',
      critical: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300'
    };
    return colors[severity] || colors.low;
  };

  const getStatusColor = (status) => {
    const colors = {
      detected: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300',
      reviewing: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
      approved: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
      resolved: 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300',
      ignored: 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300'
    };
    return colors[status] || colors.detected;
  };

  const getIncidentTypeIcon = (type) => {
    const icons = {
      security: Shield,
      performance: Activity,
      database: Activity,
      api_abuse: AlertTriangle,
      user_behavior: Shield,
      system_error: AlertTriangle
    };
    return icons[type] || AlertTriangle;
  };

  const getStats = () => {
    return {
      total: incidents.length,
      critical: incidents.filter(i => i.severity === 'critical').length,
      high: incidents.filter(i => i.severity === 'high').length,
      pending: incidents.filter(i => i.status === 'detected').length,
      resolved: incidents.filter(i => i.status === 'resolved').length
    };
  };

  const stats = getStats();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">AI Security Monitoring</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Real-time security monitoring and automated incident resolution
          </p>
        </div>
        <div className="flex space-x-2">
          <Button variant="outline" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Total Incidents</p>
                <p className="text-2xl font-bold">{stats.total}</p>
              </div>
              <Shield className="h-8 w-8 text-primary-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Critical</p>
                <p className="text-2xl font-bold text-red-600">{stats.critical}</p>
              </div>
              <XCircle className="h-8 w-8 text-red-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">High Priority</p>
                <p className="text-2xl font-bold text-orange-600">{stats.high}</p>
              </div>
              <AlertTriangle className="h-8 w-8 text-orange-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Pending</p>
                <p className="text-2xl font-bold text-purple-600">{stats.pending}</p>
              </div>
              <Clock className="h-8 w-8 text-purple-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Resolved</p>
                <p className="text-2xl font-bold text-green-600">{stats.resolved}</p>
              </div>
              <CheckCircle className="h-8 w-8 text-green-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Monitoring Status */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center">
            <Activity className="h-5 w-5 mr-2" />
            Monitoring Status
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex items-center">
                <div className={`w-3 h-3 rounded-full mr-2 ${monitoringStatus?.isMonitoring ? 'bg-green-500' : 'bg-red-500'}`}></div>
                <span className="font-medium">
                  {monitoringStatus?.isMonitoring ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="text-sm text-gray-500">
                {monitoringStatus?.detectionRulesCount || 0} detection rules loaded
              </div>
            </div>
            {user?.is_super_admin && (
              <Button
                variant={monitoringStatus?.isMonitoring ? "destructive" : "default"}
                size="sm"
              >
                {monitoringStatus?.isMonitoring ? (
                  <>
                    <Pause className="h-4 w-4 mr-2" />
                    Stop Monitoring
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 mr-2" />
                    Start Monitoring
                  </>
                )}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Incidents List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <Shield className="h-5 w-5 mr-2" />
            Security Incidents
          </CardTitle>
        </CardHeader>
        <CardContent>
          {incidents.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <Shield className="h-12 w-12 mx-auto mb-4 text-gray-400" />
              <p>No security incidents detected</p>
            </div>
          ) : (
            <div className="space-y-4">
              {incidents.map((incident) => {
                const Icon = getIncidentTypeIcon(incident.incident_type);
                return (
                  <div
                    key={incident.id}
                    className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                    onClick={() => {
                      setSelectedIncident(incident);
                      setShowIncidentDetails(true);
                    }}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-start space-x-3">
                        <div className={`p-2 rounded-lg ${getSeverityColor(incident.severity)}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center space-x-2 mb-1">
                            <h3 className="font-semibold">{incident.title}</h3>
                            <Badge className={getSeverityColor(incident.severity)}>
                              {incident.severity}
                            </Badge>
                            <Badge className={getStatusColor(incident.status)}>
                              {incident.status}
                            </Badge>
                          </div>
                          <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                            {incident.description}
                          </p>
                          <div className="flex items-center space-x-4 text-xs text-gray-500">
                            <span>{new Date(incident.created_at).toLocaleString()}</span>
                            <span className="capitalize">{incident.incident_type.replace('_', ' ')}</span>
                            {incident.ai_resolution_available && (
                              <span className="text-green-600 font-medium">AI Resolution Available</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <Eye className="h-5 w-5 text-gray-400" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Incident Details Modal */}
      {showIncidentDetails && selectedIncident && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h2 className="text-2xl font-bold mb-2">{selectedIncident.title}</h2>
                  <div className="flex items-center space-x-2">
                    <Badge className={getSeverityColor(selectedIncident.severity)}>
                      {selectedIncident.severity}
                    </Badge>
                    <Badge className={getStatusColor(selectedIncident.status)}>
                      {selectedIncident.status}
                    </Badge>
                    <span className="text-sm text-gray-500">
                      {new Date(selectedIncident.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setShowIncidentDetails(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <XCircle className="h-6 w-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold mb-2">Description</h3>
                  <p className="text-gray-600 dark:text-gray-400">{selectedIncident.description}</p>
                </div>

                {selectedIncident.ai_resolution_available && (
                  <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4">
                    <h3 className="font-semibold mb-2 text-green-800 dark:text-green-300">
                      AI Resolution Available
                    </h3>
                    <p className="text-sm text-green-700 dark:text-green-400">
                      {selectedIncident.ai_resolution_description}
                    </p>
                  </div>
                )}

                {selectedIncident.metadata && (
                  <div>
                    <h3 className="font-semibold mb-2">Details</h3>
                    <pre className="bg-gray-100 dark:bg-gray-900 p-4 rounded-lg overflow-x-auto text-sm">
                      {JSON.stringify(selectedIncident.metadata, null, 2)}
                    </pre>
                  </div>
                )}

                {selectedIncident.actions && selectedIncident.actions.length > 0 && (
                  <div>
                    <h3 className="font-semibold mb-2">Resolution Actions</h3>
                    <div className="space-y-2">
                      {selectedIncident.actions.map((action) => (
                        <div
                          key={action.id}
                          className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-900 rounded-lg"
                        >
                          <div>
                            <p className="font-medium capitalize">{action.action_type.replace('_', ' ')}</p>
                            <p className="text-sm text-gray-500">{action.action_description}</p>
                          </div>
                          <Badge
                            className={
                              action.execution_status === 'completed'
                                ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
                                : action.execution_status === 'failed'
                                ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300'
                                : 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300'
                            }
                          >
                            {action.execution_status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex space-x-3 pt-4 border-t border-gray-200 dark:border-gray-700">
                  {selectedIncident.ai_resolution_available && selectedIncident.status === 'detected' && (
                    <Button
                      onClick={() => handleApproveResolution(selectedIncident.id)}
                      className="flex-1"
                    >
                      <CheckCircle className="h-4 w-4 mr-2" />
                      Approve AI Resolution
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => handleIgnoreIncident(selectedIncident.id)}
                    className="flex-1"
                  >
                    <XCircle className="h-4 w-4 mr-2" />
                    Ignore Incident
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AIMonitoring;
