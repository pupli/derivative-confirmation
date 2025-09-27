import { v4 as uuidv4 } from 'uuid';
import { CreateTradeRequest, Trade, TradeStatus } from '@tcp/types';
import { DatabaseService } from '../database/DatabaseService';
import { DuplicateTradeError, DatabaseError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

export class TradeService {
  private db: DatabaseService;

  constructor() {
    this.db = DatabaseService.getInstance();
  }

  public async createTrade(
    tradeRequest: CreateTradeRequest,
    sourceSystem?: string
  ): Promise<Trade> {
    logger.info('Creating new trade', {
      source_id: tradeRequest.source_id,
      source_message_id: tradeRequest.source_message_id,
      product_type: tradeRequest.product_type,
      direction: tradeRequest.direction,
      currency: tradeRequest.currency,
      source_system: sourceSystem,
    });

    // Check for duplicate trade
    const existingTrade = await this.findBySourceMessage(
      tradeRequest.source_id,
      tradeRequest.source_message_id
    );

    if (existingTrade) {
      throw new DuplicateTradeError(existingTrade.trade_id, {
        source_id: tradeRequest.source_id,
        source_message_id: tradeRequest.source_message_id,
        existing_trade_id: existingTrade.trade_id,
      });
    }

    const tradeId = uuidv4();
    const now = new Date().toISOString();

    try {
      await this.db.beginTransaction();

      // Insert trade
      const sql = `
        INSERT INTO trades (
          trade_id, source_id, source_message_id, deal_id, product_type, direction,
          quantity, notional, price, currency, trade_date, value_date,
          counterparty_lei, counterparty_name, executing_party_lei,
          client_account, house_account, venue, trader, booking_system,
          isin, symbol, instrument_description, executed_at, received_at, processed_at,
          status, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const params = [
        tradeId,
        tradeRequest.source_id,
        tradeRequest.source_message_id,
        tradeRequest.deal_id || null,
        tradeRequest.product_type,
        tradeRequest.direction,
        tradeRequest.quantity || null,
        tradeRequest.notional || null,
        tradeRequest.price || null,
        tradeRequest.currency,
        tradeRequest.trade_date,
        tradeRequest.value_date || null,
        tradeRequest.parties.counterparty_lei,
        tradeRequest.parties.counterparty_name,
        tradeRequest.parties.executing_party_lei || null,
        tradeRequest.accounts?.client_account || null,
        tradeRequest.accounts?.house_account || null,
        tradeRequest.venue || null,
        tradeRequest.trader || null,
        tradeRequest.booking_system || null,
        tradeRequest.instrument?.isin || null,
        tradeRequest.instrument?.symbol || null,
        tradeRequest.instrument?.description || null,
        tradeRequest.executed_at,
        now, // received_at
        now, // processed_at
        'Pending' as TradeStatus,
        1, // version
        now, // created_at
        now, // updated_at
      ];

      await this.db.run(sql, params);

      // Insert audit event
      await this.insertAuditEvent(tradeId, 'TradeCreated', {
        trade_id: tradeId,
        source_id: tradeRequest.source_id,
        source_message_id: tradeRequest.source_message_id,
        product_type: tradeRequest.product_type,
        direction: tradeRequest.direction,
        currency: tradeRequest.currency,
        counterparty_lei: tradeRequest.parties.counterparty_lei,
        counterparty_name: tradeRequest.parties.counterparty_name,
      }, {
        source_system: sourceSystem,
        user_id: 'system',
        correlation_id: uuidv4(),
      });

      await this.db.commit();

      logger.info('Trade created successfully', {
        trade_id: tradeId,
        source_id: tradeRequest.source_id,
        source_message_id: tradeRequest.source_message_id,
      });

      // Fetch and return the created trade
      const createdTrade = await this.findById(tradeId);
      if (!createdTrade) {
        throw new DatabaseError('Failed to retrieve created trade');
      }

      return createdTrade;
    } catch (error) {
      await this.db.rollback();
      logger.error('Failed to create trade', {
        error: error instanceof Error ? error.message : 'Unknown error',
        trade_request: tradeRequest,
      });
      throw error;
    }
  }

  public async findById(tradeId: string): Promise<Trade | null> {
    const sql = `
      SELECT * FROM trades WHERE trade_id = ?
    `;

    const row = await this.db.get<any>(sql, [tradeId]);
    return row ? this.mapRowToTrade(row) : null;
  }

  public async findBySourceMessage(
    sourceId: string,
    sourceMessageId: string
  ): Promise<Trade | null> {
    const sql = `
      SELECT * FROM trades WHERE source_id = ? AND source_message_id = ?
    `;

    const row = await this.db.get<any>(sql, [sourceId, sourceMessageId]);
    return row ? this.mapRowToTrade(row) : null;
  }

  public async updateTradeStatus(
    tradeId: string,
    status: TradeStatus,
    updatedBy?: string,
    reason?: string
  ): Promise<void> {
    const sql = `
      UPDATE trades
      SET status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE trade_id = ?
    `;

    await this.db.run(sql, [status, tradeId]);

    // Insert audit event
    await this.insertAuditEvent(tradeId, 'TradeStatusChanged', {
      trade_id: tradeId,
      new_status: status,
      updated_by: updatedBy || 'system',
      reason,
    });

    logger.info('Trade status updated', {
      trade_id: tradeId,
      new_status: status,
      updated_by: updatedBy,
      reason,
    });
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
      'Trade',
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

  private mapRowToTrade(row: any): Trade {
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
}