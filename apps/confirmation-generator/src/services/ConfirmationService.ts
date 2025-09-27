import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs/promises';
import {
  Trade,
  Confirmation,
  CreateConfirmationRequest,
  ConfirmationChannel,
  ConfirmationFormat,
  DeliveryStatus
} from '@tcp/types';
import { DatabaseService } from './DatabaseService';
import { PDFGenerator, PDFGenerationResult } from '../generators/PDFGenerator';
import { logger } from '../utils/logger';
import { ValidationError, GenerationError, DatabaseError } from '../middleware/errorHandler';

export interface GenerationResult {
  confirmation: Confirmation;
  artifacts: {
    pdf?: PDFGenerationResult;
    xml?: string;
    metadata: {
      generated_at: string;
      generator_version: string;
      checksum: string;
    };
  };
}

export class ConfirmationService {
  private db: DatabaseService;
  private pdfGenerator: PDFGenerator;
  private artifactsPath: string;

  constructor() {
    this.db = DatabaseService.getInstance();
    this.pdfGenerator = new PDFGenerator();
    this.artifactsPath = process.env.ARTIFACTS_PATH || path.join(process.cwd(), '../../data/artifacts/confirmations');
  }

  public async initialize(): Promise<void> {
    await this.pdfGenerator.initialize();

    // Ensure artifacts directory exists
    try {
      await fs.access(this.artifactsPath);
    } catch {
      await fs.mkdir(this.artifactsPath, { recursive: true });
      logger.info('Created artifacts directory', { path: this.artifactsPath });
    }
  }

  public async createConfirmation(
    tradeId: string,
    request: CreateConfirmationRequest,
    sourceSystem?: string
  ): Promise<GenerationResult> {
    logger.info('Creating confirmation', {
      trade_id: tradeId,
      channel: request.channel,
      format: request.format,
      source_system: sourceSystem,
    });

    // Fetch trade data
    const trade = await this.fetchTrade(tradeId);
    if (!trade) {
      throw new ValidationError(`Trade not found: ${tradeId}`, { trade_id: tradeId });
    }

    // Generate confirmation ID
    const confId = uuidv4();
    const now = new Date().toISOString();

    // Calculate SLA deadline
    const slaDeadline = request.sla_deadline
      ? new Date(request.sla_deadline)
      : this.calculateSLADeadline(trade);

    // Create confirmation record
    const confirmation: Partial<Confirmation> = {
      conf_id: confId,
      trade_id: tradeId,
      version: 1,
      channel: request.channel,
      format: request.format,
      template_id: request.template_id || this.getDefaultTemplate(trade.product_type, request.format),
      recipient: request.recipient,
      delivery_status: 'Pending' as DeliveryStatus,
      delivery_attempts: 0,
      delivery_timestamps: {
        generated_at: new Date(now),
      },
      sla: {
        deadline: slaDeadline,
        reminder_sent: false,
        escalated: false,
      },
      metadata: request.metadata || {
        correlation_id: uuidv4(),
        business_date: trade.trade_date,
        regulatory_flags: this.determineRegulatoryFlags(trade),
      },
    };

    try {
      await this.db.beginTransaction();

      // Generate artifacts based on format
      const artifacts = await this.generateArtifacts(trade, confirmation);

      // Store artifacts and update confirmation with URIs
      const artifactURIs = await this.storeArtifacts(confId, artifacts);
      confirmation.payload_uri = artifactURIs.primary;
      confirmation.payload_hash = artifacts.metadata.checksum;

      // Insert confirmation record
      await this.insertConfirmation(confirmation as Confirmation);

      // Insert audit event
      await this.insertAuditEvent(confId, 'ConfirmationGenerated', {
        conf_id: confId,
        trade_id: tradeId,
        channel: request.channel,
        format: request.format,
        client_id: request.recipient.client_id,
        template_id: confirmation.template_id,
        payload_uri: confirmation.payload_uri,
        sla_deadline: slaDeadline.toISOString(),
      }, {
        source_system: sourceSystem,
        user_id: 'system',
        correlation_id: confirmation.metadata?.correlation_id,
      });

      await this.db.commit();

      logger.info('Confirmation created successfully', {
        conf_id: confId,
        trade_id: tradeId,
        channel: request.channel,
        format: request.format,
        payload_uri: confirmation.payload_uri,
      });

      return {
        confirmation: confirmation as Confirmation,
        artifacts,
      };
    } catch (error) {
      await this.db.rollback();
      logger.error('Failed to create confirmation', {
        error: error instanceof Error ? error.message : 'Unknown error',
        trade_id: tradeId,
        conf_id: confId,
      });
      throw error;
    }
  }

  public async findConfirmationById(confId: string): Promise<Confirmation | null> {
    const sql = `SELECT * FROM confirmations WHERE conf_id = ?`;
    const row = await this.db.get<any>(sql, [confId]);
    return row ? this.mapRowToConfirmation(row) : null;
  }

  public async findConfirmationsByTradeId(tradeId: string): Promise<Confirmation[]> {
    const sql = `
      SELECT * FROM confirmations
      WHERE trade_id = ?
      ORDER BY version DESC, created_at DESC
    `;
    const rows = await this.db.query<any>(sql, [tradeId]);
    return rows.map(row => this.mapRowToConfirmation(row));
  }

  public async updateDeliveryStatus(
    confId: string,
    status: DeliveryStatus,
    deliveryTimestamp?: Date,
    errorMessage?: string
  ): Promise<void> {
    const sql = `
      UPDATE confirmations
      SET delivery_status = ?,
          delivery_attempts = delivery_attempts + 1,
          ${status === 'Delivered' ? 'delivered_at = ?' : status === 'Failed' ? 'failed_at = ?' : ''}
          updated_at = CURRENT_TIMESTAMP
      WHERE conf_id = ?
    `;

    const params = [status];
    if (deliveryTimestamp && (status === 'Delivered' || status === 'Failed')) {
      params.push(deliveryTimestamp.toISOString());
    }
    params.push(confId);

    await this.db.run(sql, params);

    // Insert audit event
    await this.insertAuditEvent(confId, 'ConfirmationDeliveryStatusChanged', {
      conf_id: confId,
      new_status: status,
      delivery_timestamp: deliveryTimestamp?.toISOString(),
      error_message: errorMessage,
    });

    logger.info('Confirmation delivery status updated', {
      conf_id: confId,
      status,
      delivery_timestamp: deliveryTimestamp?.toISOString(),
    });
  }

  private async fetchTrade(tradeId: string): Promise<Trade | null> {
    const sql = `SELECT * FROM trades WHERE trade_id = ?`;
    const row = await this.db.get<any>(sql, [tradeId]);

    if (!row) return null;

    return {
      trade_id: row.trade_id,
      source_id: row.source_id,
      source_message_id: row.source_message_id,
      deal_id: row.deal_id,
      product_type: row.product_type,
      direction: row.direction,
      quantity: row.quantity,
      notional: row.notional,
      price: row.price,
      currency: row.currency,
      trade_date: new Date(row.trade_date),
      value_date: row.value_date ? new Date(row.value_date) : undefined,
      parties: {
        counterparty_lei: row.counterparty_lei,
        counterparty_name: row.counterparty_name,
        executing_party_lei: row.executing_party_lei,
      },
      accounts: {
        client_account: row.client_account,
        house_account: row.house_account,
      },
      venue: row.venue,
      execution_timestamps: {
        executed_at: new Date(row.executed_at),
        received_at: new Date(row.received_at),
        processed_at: row.processed_at ? new Date(row.processed_at) : undefined,
      },
      trader: row.trader,
      booking_system: row.booking_system,
      instrument: {
        isin: row.isin,
        symbol: row.symbol,
        description: row.instrument_description,
      },
      status: row.status,
      version: row.version,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }

  private async generateArtifacts(
    trade: Trade,
    confirmation: Partial<Confirmation>
  ): Promise<GenerationResult['artifacts']> {
    const artifacts: GenerationResult['artifacts'] = {
      metadata: {
        generated_at: new Date().toISOString(),
        generator_version: '1.0.0',
        checksum: '',
      },
    };

    switch (confirmation.format) {
      case 'PDF':
        artifacts.pdf = await this.pdfGenerator.generateTradeConfirmation(
          trade,
          confirmation
        );
        artifacts.metadata.checksum = artifacts.pdf.checksum;
        break;

      case 'XML':
        // TODO: Implement XML generation
        artifacts.xml = await this.generateXMLConfirmation(trade, confirmation);
        artifacts.metadata.checksum = this.calculateChecksum(artifacts.xml);
        break;

      default:
        throw new ValidationError(`Unsupported format: ${confirmation.format}`);
    }

    return artifacts;
  }

  private async generateXMLConfirmation(
    trade: Trade,
    confirmation: Partial<Confirmation>
  ): Promise<string> {
    // Simple XML generation for MVP - in production, use proper XML library
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<TradeConfirmation>
  <ConfirmationID>${confirmation.conf_id}</ConfirmationID>
  <TradeID>${trade.trade_id}</TradeID>
  <ProductType>${trade.product_type}</ProductType>
  <Direction>${trade.direction}</Direction>
  <Quantity>${trade.quantity || 0}</Quantity>
  <Price>${trade.price || 0}</Price>
  <Currency>${trade.currency}</Currency>
  <TradeDate>${trade.trade_date.toISOString().split('T')[0]}</TradeDate>
  <Counterparty>
    <Name>${trade.parties.counterparty_name}</Name>
    <LEI>${trade.parties.counterparty_lei}</LEI>
  </Counterparty>
  <GeneratedAt>${new Date().toISOString()}</GeneratedAt>
</TradeConfirmation>`;

    return xml;
  }

  private calculateChecksum(content: string): string {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  private async storeArtifacts(
    confId: string,
    artifacts: GenerationResult['artifacts']
  ): Promise<{ primary: string; secondary?: string }> {
    const result: { primary: string; secondary?: string } = { primary: '' };

    if (artifacts.pdf) {
      const pdfPath = path.join(this.artifactsPath, artifacts.pdf.filename);
      await fs.writeFile(pdfPath, artifacts.pdf.buffer);
      result.primary = `/artifacts/confirmations/${artifacts.pdf.filename}`;
    }

    if (artifacts.xml) {
      const xmlFilename = `confirmation-${confId}-${Date.now()}.xml`;
      const xmlPath = path.join(this.artifactsPath, xmlFilename);
      await fs.writeFile(xmlPath, artifacts.xml);
      result.secondary = `/artifacts/confirmations/${xmlFilename}`;
    }

    return result;
  }

  private calculateSLADeadline(trade: Trade): Date {
    // Default SLA: T+0 by 21:00 CET
    const deadline = new Date(trade.trade_date);
    deadline.setHours(21, 0, 0, 0);

    // If past deadline, set to next business day
    if (deadline < new Date()) {
      deadline.setDate(deadline.getDate() + 1);
    }

    return deadline;
  }

  private getDefaultTemplate(productType: string, format: ConfirmationFormat): string {
    return `${productType.toLowerCase()}_${format.toLowerCase()}_template`;
  }

  private determineRegulatoryFlags(trade: Trade): string[] {
    const flags: string[] = [];

    // European regulations
    if (['EUR', 'GBP'].includes(trade.currency)) {
      flags.push('EMIR', 'MiFID_II');
    }

    // US regulations
    if (trade.currency === 'USD') {
      flags.push('CFTC');
    }

    // Swiss regulations
    if (trade.currency === 'CHF') {
      flags.push('FINMA');
    }

    return flags;
  }

  private async insertConfirmation(confirmation: Confirmation): Promise<void> {
    const sql = `
      INSERT INTO confirmations (
        conf_id, trade_id, version, channel, format, payload_uri, payload_hash,
        template_id, client_id, contact_email, preferred_channel, backup_channel,
        delivery_status, delivery_attempts, generated_at, sla_deadline,
        reminder_sent, escalated, correlation_id, business_date, regulatory_flags,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      confirmation.conf_id,
      confirmation.trade_id,
      confirmation.version,
      confirmation.channel,
      confirmation.format,
      confirmation.payload_uri,
      confirmation.payload_hash,
      confirmation.template_id,
      confirmation.recipient.client_id,
      confirmation.recipient.contact_info?.email,
      confirmation.recipient.preferences?.preferred_channel,
      confirmation.recipient.preferences?.backup_channel,
      confirmation.delivery_status,
      confirmation.delivery_attempts,
      confirmation.delivery_timestamps.generated_at?.toISOString(),
      confirmation.sla?.deadline?.toISOString(),
      confirmation.sla?.reminder_sent || false,
      confirmation.sla?.escalated || false,
      confirmation.metadata?.correlation_id,
      confirmation.metadata?.business_date?.toISOString().split('T')[0],
      JSON.stringify(confirmation.metadata?.regulatory_flags || []),
      new Date().toISOString(),
      new Date().toISOString(),
    ];

    await this.db.run(sql, params);
  }

  private async insertAuditEvent(
    aggregateId: string,
    eventType: string,
    eventData: Record<string, any>,
    metadata: Record<string, any> = {}
  ): Promise<void> {
    const eventId = uuidv4();
    const now = new Date().toISOString();

    const sql = `
      INSERT INTO audit_events (
        event_id, aggregate_id, aggregate_type, event_type, event_version,
        event_data, metadata, correlation_id, user_id, source_system,
        event_timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      eventId,
      aggregateId,
      'Confirmation',
      eventType,
      1,
      JSON.stringify(eventData),
      JSON.stringify(metadata),
      metadata.correlation_id || null,
      metadata.user_id || null,
      metadata.source_system || null,
      now,
      now,
    ];

    await this.db.run(sql, params);
  }

  private mapRowToConfirmation(row: any): Confirmation {
    return {
      conf_id: row.conf_id,
      trade_id: row.trade_id,
      version: row.version,
      channel: row.channel,
      format: row.format,
      payload_uri: row.payload_uri,
      payload_hash: row.payload_hash,
      template_id: row.template_id,
      recipient: {
        client_id: row.client_id,
        contact_info: {
          email: row.contact_email,
        },
        preferences: {
          preferred_channel: row.preferred_channel,
          backup_channel: row.backup_channel,
        },
      },
      delivery_status: row.delivery_status,
      delivery_attempts: row.delivery_attempts,
      delivery_timestamps: {
        generated_at: row.generated_at ? new Date(row.generated_at) : undefined,
        sent_at: row.sent_at ? new Date(row.sent_at) : undefined,
        delivered_at: row.delivered_at ? new Date(row.delivered_at) : undefined,
        failed_at: row.failed_at ? new Date(row.failed_at) : undefined,
      },
      sla: {
        deadline: row.sla_deadline ? new Date(row.sla_deadline) : undefined,
        reminder_sent: row.reminder_sent,
        escalated: row.escalated,
      },
      metadata: {
        correlation_id: row.correlation_id,
        business_date: row.business_date ? new Date(row.business_date) : undefined,
        regulatory_flags: row.regulatory_flags ? JSON.parse(row.regulatory_flags) : [],
      },
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }

  public async close(): Promise<void> {
    await this.pdfGenerator.close();
  }

  public async healthCheck(): Promise<{
    status: 'healthy' | 'unhealthy';
    checks: Record<string, any>
  }> {
    const checks: Record<string, any> = {};

    // Check PDF generator
    checks.pdf_generator = await this.pdfGenerator.healthCheck();

    // Check artifacts directory
    try {
      await fs.access(this.artifactsPath);
      checks.artifacts_directory = { status: 'healthy' };
    } catch {
      checks.artifacts_directory = { status: 'unhealthy', message: 'Directory not accessible' };
    }

    const overallStatus = Object.values(checks).every(
      (check: any) => check.status === 'healthy'
    ) ? 'healthy' : 'unhealthy';

    return { status: overallStatus, checks };
  }
}