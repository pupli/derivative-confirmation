import sqlite3 from 'sqlite3';
import { promisify } from 'util';
import path from 'path';
import { logger } from '../utils/logger';

export interface OverviewMetrics {
  trades: {
    total: number;
    today: number;
    pending: number;
    confirmed: number;
  };
  confirmations: {
    total: number;
    generated: number;
    delivered: number;
    failed: number;
    pending: number;
  };
  sla: {
    onTime: number;
    breached: number;
    percentage: number;
  };
  system: {
    health: 'healthy' | 'warning' | 'critical';
    uptime: number;
    services: ServiceStatus[];
  };
}

export interface ServiceStatus {
  name: string;
  status: 'healthy' | 'warning' | 'critical';
  lastCheck: Date;
  response_time?: number;
  error_message?: string;
}

export interface TradeStatistics {
  period: string;
  total: number;
  by_status: Record<string, number>;
  by_product_type: Record<string, number>;
  by_currency: Record<string, number>;
  daily_counts: Array<{
    date: string;
    count: number;
  }>;
}

export interface ConfirmationStatistics {
  period: string;
  total: number;
  by_status: Record<string, number>;
  by_channel: Record<string, number>;
  by_format: Record<string, number>;
  delivery_performance: {
    avg_delivery_time: number;
    success_rate: number;
  };
}

export interface SLAPerformance {
  period: string;
  total_confirmations: number;
  on_time: number;
  breached: number;
  percentage: number;
  avg_generation_time: number;
  worst_performers: Array<{
    conf_id: string;
    trade_id: string;
    delay_minutes: number;
    reason: string;
  }>;
}

export interface Activity {
  id: string;
  type: 'trade_created' | 'confirmation_generated' | 'confirmation_delivered' | 'sla_breach' | 'system_error';
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'error';
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface Alert {
  id: string;
  type: 'sla_breach' | 'delivery_failure' | 'system_error' | 'high_volume';
  title: string;
  description: string;
  severity: 'warning' | 'critical';
  status: 'active' | 'acknowledged' | 'resolved';
  created_at: Date;
  acknowledged_at?: Date;
  acknowledged_by?: string;
  resolved_at?: Date;
}

export class DashboardService {
  private db: sqlite3.Database;
  private dbPath: string;

  constructor() {
    // Connect to the main trade confirmation database
    this.dbPath = process.env.MAIN_DB_PATH || path.join(process.cwd(), '../../data/confirmation_platform.db');
    this.db = new sqlite3.Database(this.dbPath);
  }

  async getOverviewMetrics(): Promise<OverviewMetrics> {
    const getAsync = promisify(this.db.get.bind(this.db));
    const allAsync = promisify(this.db.all.bind(this.db));

    try {
      // Get trade metrics
      const tradesTotal = await getAsync('SELECT COUNT(*) as count FROM trades') as any;
      const tradesToday = await getAsync(`
        SELECT COUNT(*) as count FROM trades
        WHERE DATE(created_at) = DATE('now')
      `) as any;
      const tradesByStatus = await allAsync(`
        SELECT status, COUNT(*) as count FROM trades
        GROUP BY status
      `) as any[];

      // Get confirmation metrics
      const confirmationsTotal = await getAsync('SELECT COUNT(*) as count FROM confirmations') as any;
      const confirmationsByStatus = await allAsync(`
        SELECT delivery_status, COUNT(*) as count FROM confirmations
        GROUP BY delivery_status
      `) as any[];

      // Get SLA metrics
      const slaMetrics = await this.calculateSLAMetrics();

      // Get system health
      const systemHealth = await this.getSystemHealth();

      const statusCounts = tradesByStatus.reduce((acc, row) => {
        acc[row.status] = row.count;
        return acc;
      }, {});

      const confirmationStatusCounts = confirmationsByStatus.reduce((acc, row) => {
        acc[row.delivery_status] = row.count;
        return acc;
      }, {});

      return {
        trades: {
          total: tradesTotal.count,
          today: tradesToday.count,
          pending: statusCounts.Pending || 0,
          confirmed: statusCounts.Confirmed || 0,
        },
        confirmations: {
          total: confirmationsTotal.count,
          generated: confirmationStatusCounts.Generated || 0,
          delivered: confirmationStatusCounts.Delivered || 0,
          failed: confirmationStatusCounts.Failed || 0,
          pending: confirmationStatusCounts.Pending || 0,
        },
        sla: slaMetrics,
        system: systemHealth,
      };
    } catch (error) {
      logger.error('Failed to get overview metrics', { error: error instanceof Error ? error.message : 'Unknown error' });
      throw error;
    }
  }

  async getSystemMetrics(): Promise<any> {
    // This would typically integrate with monitoring systems
    // For now, return mock data with some real system metrics
    const uptime = process.uptime();
    const memoryUsage = process.memoryUsage();

    return {
      uptime: Math.floor(uptime),
      memory: {
        used: Math.round(memoryUsage.heapUsed / 1024 / 1024),
        total: Math.round(memoryUsage.heapTotal / 1024 / 1024),
        percentage: Math.round((memoryUsage.heapUsed / memoryUsage.heapTotal) * 100),
      },
      cpu: {
        usage: Math.random() * 100, // Mock CPU usage
      },
      database: {
        connections: 5, // Mock
        size: '1.2GB', // Mock
      },
      services: await this.getServiceStatuses(),
    };
  }

  async getTradeStatistics(period: string): Promise<TradeStatistics> {
    const allAsync = promisify(this.db.all.bind(this.db));
    const getAsync = promisify(this.db.get.bind(this.db));

    try {
      const dateFilter = this.getDateFilter(period);

      // Total trades in period
      const totalResult = await getAsync(`
        SELECT COUNT(*) as count FROM trades
        WHERE created_at >= datetime('now', '${dateFilter}')
      `) as any;

      // Trades by status
      const statusResults = await allAsync(`
        SELECT status, COUNT(*) as count FROM trades
        WHERE created_at >= datetime('now', '${dateFilter}')
        GROUP BY status
      `) as any[];

      // Trades by product type
      const productResults = await allAsync(`
        SELECT product_type, COUNT(*) as count FROM trades
        WHERE created_at >= datetime('now', '${dateFilter}')
        GROUP BY product_type
      `) as any[];

      // Trades by currency
      const currencyResults = await allAsync(`
        SELECT currency, COUNT(*) as count FROM trades
        WHERE created_at >= datetime('now', '${dateFilter}')
        GROUP BY currency
      `) as any[];

      // Daily counts
      const dailyResults = await allAsync(`
        SELECT DATE(created_at) as date, COUNT(*) as count FROM trades
        WHERE created_at >= datetime('now', '${dateFilter}')
        GROUP BY DATE(created_at)
        ORDER BY date
      `) as any[];

      return {
        period,
        total: totalResult.count,
        by_status: statusResults.reduce((acc, row) => {
          acc[row.status] = row.count;
          return acc;
        }, {}),
        by_product_type: productResults.reduce((acc, row) => {
          acc[row.product_type] = row.count;
          return acc;
        }, {}),
        by_currency: currencyResults.reduce((acc, row) => {
          acc[row.currency] = row.count;
          return acc;
        }, {}),
        daily_counts: dailyResults.map(row => ({
          date: row.date,
          count: row.count,
        })),
      };
    } catch (error) {
      logger.error('Failed to get trade statistics', { error: error instanceof Error ? error.message : 'Unknown error', period });
      throw error;
    }
  }

  async getConfirmationStatistics(period: string): Promise<ConfirmationStatistics> {
    const allAsync = promisify(this.db.all.bind(this.db));
    const getAsync = promisify(this.db.get.bind(this.db));

    try {
      const dateFilter = this.getDateFilter(period);

      // Total confirmations
      const totalResult = await getAsync(`
        SELECT COUNT(*) as count FROM confirmations
        WHERE created_at >= datetime('now', '${dateFilter}')
      `) as any;

      // By status
      const statusResults = await allAsync(`
        SELECT delivery_status, COUNT(*) as count FROM confirmations
        WHERE created_at >= datetime('now', '${dateFilter}')
        GROUP BY delivery_status
      `) as any[];

      // By channel
      const channelResults = await allAsync(`
        SELECT channel, COUNT(*) as count FROM confirmations
        WHERE created_at >= datetime('now', '${dateFilter}')
        GROUP BY channel
      `) as any[];

      // By format
      const formatResults = await allAsync(`
        SELECT format, COUNT(*) as count FROM confirmations
        WHERE created_at >= datetime('now', '${dateFilter}')
        GROUP BY format
      `) as any[];

      // Delivery performance
      const deliveryStats = await getAsync(`
        SELECT
          AVG(CASE
            WHEN delivered_at IS NOT NULL AND generated_at IS NOT NULL
            THEN (julianday(delivered_at) - julianday(generated_at)) * 24 * 60
            ELSE NULL
          END) as avg_delivery_time,
          (COUNT(CASE WHEN delivery_status = 'Delivered' THEN 1 END) * 100.0 / COUNT(*)) as success_rate
        FROM confirmations
        WHERE created_at >= datetime('now', '${dateFilter}')
      `) as any;

      return {
        period,
        total: totalResult.count,
        by_status: statusResults.reduce((acc, row) => {
          acc[row.delivery_status] = row.count;
          return acc;
        }, {}),
        by_channel: channelResults.reduce((acc, row) => {
          acc[row.channel] = row.count;
          return acc;
        }, {}),
        by_format: formatResults.reduce((acc, row) => {
          acc[row.format] = row.count;
          return acc;
        }, {}),
        delivery_performance: {
          avg_delivery_time: deliveryStats.avg_delivery_time || 0,
          success_rate: deliveryStats.success_rate || 0,
        },
      };
    } catch (error) {
      logger.error('Failed to get confirmation statistics', { error: error instanceof Error ? error.message : 'Unknown error', period });
      throw error;
    }
  }

  async getSLAPerformance(period: string): Promise<SLAPerformance> {
    const allAsync = promisify(this.db.all.bind(this.db));
    const getAsync = promisify(this.db.get.bind(this.db));

    try {
      const dateFilter = this.getDateFilter(period);

      // SLA performance metrics
      const slaStats = await getAsync(`
        SELECT
          COUNT(*) as total,
          COUNT(CASE WHEN delivered_at <= sla_deadline THEN 1 END) as on_time,
          COUNT(CASE WHEN delivered_at > sla_deadline OR (delivered_at IS NULL AND datetime('now') > sla_deadline) THEN 1 END) as breached,
          AVG(CASE
            WHEN generated_at IS NOT NULL
            THEN (julianday(generated_at) - julianday(created_at)) * 24 * 60
            ELSE NULL
          END) as avg_generation_time
        FROM confirmations
        WHERE created_at >= datetime('now', '${dateFilter}')
      `) as any;

      // Worst performers
      const worstPerformers = await allAsync(`
        SELECT
          conf_id,
          trade_id,
          (julianday(COALESCE(delivered_at, datetime('now'))) - julianday(sla_deadline)) * 24 * 60 as delay_minutes,
          CASE
            WHEN delivery_status = 'Failed' THEN 'Delivery failed'
            WHEN delivered_at IS NULL THEN 'Not delivered yet'
            ELSE 'Late delivery'
          END as reason
        FROM confirmations
        WHERE created_at >= datetime('now', '${dateFilter}')
          AND (delivered_at > sla_deadline OR (delivered_at IS NULL AND datetime('now') > sla_deadline))
        ORDER BY delay_minutes DESC
        LIMIT 10
      `) as any[];

      const percentage = slaStats.total > 0 ? (slaStats.on_time / slaStats.total) * 100 : 0;

      return {
        period,
        total_confirmations: slaStats.total,
        on_time: slaStats.on_time,
        breached: slaStats.breached,
        percentage,
        avg_generation_time: slaStats.avg_generation_time || 0,
        worst_performers: worstPerformers.map(row => ({
          conf_id: row.conf_id,
          trade_id: row.trade_id,
          delay_minutes: Math.max(0, row.delay_minutes),
          reason: row.reason,
        })),
      };
    } catch (error) {
      logger.error('Failed to get SLA performance', { error: error instanceof Error ? error.message : 'Unknown error', period });
      throw error;
    }
  }

  async getRecentActivities(limit: number): Promise<Activity[]> {
    const allAsync = promisify(this.db.all.bind(this.db));

    try {
      // Get recent activities from audit events
      const activities = await allAsync(`
        SELECT
          event_id as id,
          event_type as type,
          event_data,
          event_timestamp as timestamp
        FROM audit_events
        ORDER BY event_timestamp DESC
        LIMIT ?
      `, [limit]) as any[];

      return activities.map(activity => ({
        id: activity.id,
        type: this.mapEventTypeToActivityType(activity.type),
        title: this.generateActivityTitle(activity.type, JSON.parse(activity.event_data || '{}')),
        description: this.generateActivityDescription(activity.type, JSON.parse(activity.event_data || '{}')),
        severity: this.getActivitySeverity(activity.type),
        timestamp: new Date(activity.timestamp),
        metadata: JSON.parse(activity.event_data || '{}'),
      }));
    } catch (error) {
      logger.error('Failed to get recent activities', { error: error instanceof Error ? error.message : 'Unknown error' });
      throw error;
    }
  }

  async getAlerts(filters: { status?: string; type?: string }): Promise<Alert[]> {
    // This would typically come from a dedicated alerts table
    // For now, return mock alerts based on current system state
    const allAsync = promisify(this.db.all.bind(this.db));

    try {
      // Get SLA breaches as alerts
      const slaBreaches = await allAsync(`
        SELECT
          conf_id,
          trade_id,
          sla_deadline,
          delivery_status,
          created_at
        FROM confirmations
        WHERE (delivered_at > sla_deadline OR (delivered_at IS NULL AND datetime('now') > sla_deadline))
          AND created_at >= datetime('now', '-7 days')
        ORDER BY created_at DESC
        LIMIT 20
      `) as any[];

      const alerts: Alert[] = slaBreaches.map(breach => ({
        id: `sla_${breach.conf_id}`,
        type: 'sla_breach',
        title: 'SLA Breach',
        description: `Confirmation ${breach.conf_id} for trade ${breach.trade_id} has breached SLA deadline`,
        severity: 'warning' as const,
        status: 'active' as const,
        created_at: new Date(breach.created_at),
      }));

      return alerts.filter(alert => {
        if (filters.status && alert.status !== filters.status) return false;
        if (filters.type && alert.type !== filters.type) return false;
        return true;
      });
    } catch (error) {
      logger.error('Failed to get alerts', { error: error instanceof Error ? error.message : 'Unknown error' });
      throw error;
    }
  }

  async acknowledgeAlert(alertId: string, userId: string): Promise<void> {
    // In a real implementation, this would update an alerts table
    logger.info('Alert acknowledged', { alertId, userId });
  }

  private async calculateSLAMetrics(): Promise<{ onTime: number; breached: number; percentage: number }> {
    const getAsync = promisify(this.db.get.bind(this.db));

    try {
      const result = await getAsync(`
        SELECT
          COUNT(CASE WHEN delivered_at <= sla_deadline THEN 1 END) as on_time,
          COUNT(CASE WHEN delivered_at > sla_deadline OR (delivered_at IS NULL AND datetime('now') > sla_deadline) THEN 1 END) as breached,
          COUNT(*) as total
        FROM confirmations
        WHERE created_at >= datetime('now', '-7 days')
      `) as any;

      const percentage = result.total > 0 ? (result.on_time / result.total) * 100 : 0;

      return {
        onTime: result.on_time,
        breached: result.breached,
        percentage,
      };
    } catch (error) {
      logger.error('Failed to calculate SLA metrics', { error: error instanceof Error ? error.message : 'Unknown error' });
      return { onTime: 0, breached: 0, percentage: 0 };
    }
  }

  private async getSystemHealth(): Promise<{ health: 'healthy' | 'warning' | 'critical'; uptime: number; services: ServiceStatus[] }> {
    const services = await this.getServiceStatuses();
    const uptime = Math.floor(process.uptime());

    const healthStatuses = services.map(s => s.status);
    const overallHealth = healthStatuses.includes('critical') ? 'critical' :
                         healthStatuses.includes('warning') ? 'warning' : 'healthy';

    return {
      health: overallHealth,
      uptime,
      services,
    };
  }

  private async getServiceStatuses(): Promise<ServiceStatus[]> {
    // In a real implementation, this would check actual service health endpoints
    return [
      {
        name: 'Ingestion API',
        status: 'healthy',
        lastCheck: new Date(),
        response_time: 45,
      },
      {
        name: 'Confirmation Generator',
        status: 'healthy',
        lastCheck: new Date(),
        response_time: 120,
      },
      {
        name: 'Delivery Orchestrator',
        status: 'warning',
        lastCheck: new Date(),
        response_time: 250,
      },
      {
        name: 'Database',
        status: 'healthy',
        lastCheck: new Date(),
        response_time: 15,
      },
    ];
  }

  private getDateFilter(period: string): string {
    switch (period) {
      case 'today':
        return '0 days';
      case '7days':
        return '-7 days';
      case '30days':
        return '-30 days';
      case '90days':
        return '-90 days';
      default:
        return '-7 days';
    }
  }

  private mapEventTypeToActivityType(eventType: string): Activity['type'] {
    const mapping: Record<string, Activity['type']> = {
      'TradeCreated': 'trade_created',
      'ConfirmationGenerated': 'confirmation_generated',
      'ConfirmationDelivered': 'confirmation_delivered',
      'SLABreach': 'sla_breach',
      'SystemError': 'system_error',
    };

    return mapping[eventType] || 'system_error';
  }

  private generateActivityTitle(eventType: string, data: any): string {
    switch (eventType) {
      case 'TradeCreated':
        return `New trade created: ${data.trade_id}`;
      case 'ConfirmationGenerated':
        return `Confirmation generated: ${data.conf_id}`;
      case 'ConfirmationDelivered':
        return `Confirmation delivered: ${data.conf_id}`;
      default:
        return eventType;
    }
  }

  private generateActivityDescription(eventType: string, data: any): string {
    switch (eventType) {
      case 'TradeCreated':
        return `Trade ${data.trade_id} for ${data.product_type} created`;
      case 'ConfirmationGenerated':
        return `${data.format} confirmation generated for trade ${data.trade_id}`;
      case 'ConfirmationDelivered':
        return `Confirmation delivered via ${data.channel}`;
      default:
        return JSON.stringify(data);
    }
  }

  private getActivitySeverity(eventType: string): Activity['severity'] {
    const severityMap: Record<string, Activity['severity']> = {
      'TradeCreated': 'info',
      'ConfirmationGenerated': 'info',
      'ConfirmationDelivered': 'info',
      'SLABreach': 'warning',
      'SystemError': 'error',
    };

    return severityMap[eventType] || 'info';
  }

  async close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) {
          logger.error('Failed to close dashboard database', { error: err.message });
          reject(err);
        } else {
          logger.info('Dashboard database connection closed');
          resolve();
        }
      });
    });
  }
}