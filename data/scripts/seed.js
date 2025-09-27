const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { format, addDays, addHours } = require('date-fns');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'trade_confirmation.db');

class DatabaseSeeder {
  constructor() {
    this.db = new sqlite3.Database(DB_PATH, (err) => {
      if (err) {
        console.error('Error opening database:', err.message);
        process.exit(1);
      }
      console.log('Connected to SQLite database for seeding:', DB_PATH);
    });
  }

  async clearData() {
    const tables = ['acknowledgments', 'confirmations', 'trades', 'cases', 'audit_events'];

    for (const table of tables) {
      await new Promise((resolve, reject) => {
        this.db.run(`DELETE FROM ${table}`, (err) => {
          if (err) {
            reject(err);
          } else {
            console.log(`✓ Cleared ${table} table`);
            resolve();
          }
        });
      });
    }
  }

  async seedTrades() {
    const trades = [
      {
        trade_id: uuidv4(),
        source_id: 'MUREX_PROD',
        source_message_id: 'MX_001_20250927_001',
        deal_id: 'DEAL_FX_001',
        product_type: 'FX',
        direction: 'Buy',
        quantity: 1000000,
        notional: 1000000,
        price: 1.0850,
        currency: 'EUR',
        trade_date: '2025-09-27',
        value_date: '2025-09-29',
        counterparty_lei: '549300ABCD1234567890',
        counterparty_name: 'Global Bank AG',
        executing_party_lei: '549300EFGH1234567890',
        client_account: 'CLI_001_EUR',
        house_account: 'HSE_FX_EUR',
        venue: 'EBS',
        trader: 'john.doe',
        booking_system: 'MUREX',
        isin: null,
        symbol: 'EURUSD',
        instrument_description: 'EUR/USD Spot',
        executed_at: new Date().toISOString(),
        received_at: new Date().toISOString(),
        processed_at: new Date().toISOString(),
        status: 'Pending'
      },
      {
        trade_id: uuidv4(),
        source_id: 'CALYPSO_PROD',
        source_message_id: 'CAL_002_20250927_001',
        deal_id: 'DEAL_EQ_002',
        product_type: 'Equity',
        direction: 'Sell',
        quantity: 5000,
        notional: 750000,
        price: 150.00,
        currency: 'USD',
        trade_date: '2025-09-27',
        value_date: '2025-10-01',
        counterparty_lei: '549300WXYZ1234567890',
        counterparty_name: 'Investment Fund LLC',
        executing_party_lei: '549300EFGH1234567890',
        client_account: 'CLI_002_USD',
        house_account: 'HSE_EQ_USD',
        venue: 'NYSE',
        trader: 'jane.smith',
        booking_system: 'CALYPSO',
        isin: 'US0378331005',
        symbol: 'AAPL',
        instrument_description: 'Apple Inc. Common Stock',
        executed_at: addHours(new Date(), -2).toISOString(),
        received_at: addHours(new Date(), -2).toISOString(),
        processed_at: addHours(new Date(), -1).toISOString(),
        status: 'Pending'
      },
      {
        trade_id: uuidv4(),
        source_id: 'OMS_PROD',
        source_message_id: 'OMS_003_20250927_001',
        deal_id: 'DEAL_FI_003',
        product_type: 'FixedIncome',
        direction: 'Buy',
        quantity: 10000000,
        notional: 10000000,
        price: 98.50,
        currency: 'USD',
        trade_date: '2025-09-27',
        value_date: '2025-10-02',
        counterparty_lei: '549300QRST1234567890',
        counterparty_name: 'Pension Fund Corp',
        executing_party_lei: '549300EFGH1234567890',
        client_account: 'CLI_003_USD',
        house_account: 'HSE_FI_USD',
        venue: 'BONDDESK',
        trader: 'bob.wilson',
        booking_system: 'OMS',
        isin: 'US912828XY12',
        symbol: 'UST_10Y',
        instrument_description: 'US Treasury 10Y Bond',
        executed_at: addHours(new Date(), -4).toISOString(),
        received_at: addHours(new Date(), -4).toISOString(),
        processed_at: addHours(new Date(), -3).toISOString(),
        status: 'Confirmed'
      }
    ];

    for (const trade of trades) {
      await new Promise((resolve, reject) => {
        const sql = `
          INSERT INTO trades (
            trade_id, source_id, source_message_id, deal_id, product_type, direction,
            quantity, notional, price, currency, trade_date, value_date,
            counterparty_lei, counterparty_name, executing_party_lei,
            client_account, house_account, venue, trader, booking_system,
            isin, symbol, instrument_description, executed_at, received_at, processed_at, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        this.db.run(sql, [
          trade.trade_id, trade.source_id, trade.source_message_id, trade.deal_id,
          trade.product_type, trade.direction, trade.quantity, trade.notional,
          trade.price, trade.currency, trade.trade_date, trade.value_date,
          trade.counterparty_lei, trade.counterparty_name, trade.executing_party_lei,
          trade.client_account, trade.house_account, trade.venue, trade.trader,
          trade.booking_system, trade.isin, trade.symbol, trade.instrument_description,
          trade.executed_at, trade.received_at, trade.processed_at, trade.status
        ], (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    }

    console.log(`✓ Seeded ${trades.length} trades`);
    return trades;
  }

  async seedConfirmations(trades) {
    const confirmations = [];

    for (const trade of trades) {
      const confirmation = {
        conf_id: uuidv4(),
        trade_id: trade.trade_id,
        version: 1,
        channel: trade.product_type === 'FX' ? 'FIX' : 'Portal',
        format: trade.product_type === 'FX' ? 'FIX' : 'PDF',
        payload_uri: `/artifacts/confirmations/${trade.trade_id}.pdf`,
        payload_hash: 'sha256:' + uuidv4().replace(/-/g, ''),
        template_id: `template_${trade.product_type.toLowerCase()}`,
        client_id: trade.counterparty_lei,
        contact_email: `${trade.counterparty_name.toLowerCase().replace(/\s+/g, '')}@example.com`,
        preferred_channel: trade.product_type === 'FX' ? 'FIX' : 'Portal',
        backup_channel: 'Email',
        delivery_status: trade.status === 'Confirmed' ? 'Delivered' : 'Sent',
        delivery_attempts: 1,
        generated_at: addHours(new Date(), -1).toISOString(),
        sent_at: new Date().toISOString(),
        delivered_at: trade.status === 'Confirmed' ? new Date().toISOString() : null,
        sla_deadline: addHours(new Date(), 4).toISOString(),
        reminder_sent: false,
        escalated: false,
        correlation_id: `corr_${trade.trade_id}`,
        business_date: trade.trade_date,
        regulatory_flags: JSON.stringify(['EMIR', 'MiFID_II'])
      };

      confirmations.push(confirmation);

      await new Promise((resolve, reject) => {
        const sql = `
          INSERT INTO confirmations (
            conf_id, trade_id, version, channel, format, payload_uri, payload_hash,
            template_id, client_id, contact_email, preferred_channel, backup_channel,
            delivery_status, delivery_attempts, generated_at, sent_at, delivered_at,
            sla_deadline, reminder_sent, escalated, correlation_id, business_date, regulatory_flags
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        this.db.run(sql, [
          confirmation.conf_id, confirmation.trade_id, confirmation.version,
          confirmation.channel, confirmation.format, confirmation.payload_uri,
          confirmation.payload_hash, confirmation.template_id, confirmation.client_id,
          confirmation.contact_email, confirmation.preferred_channel, confirmation.backup_channel,
          confirmation.delivery_status, confirmation.delivery_attempts, confirmation.generated_at,
          confirmation.sent_at, confirmation.delivered_at, confirmation.sla_deadline,
          confirmation.reminder_sent, confirmation.escalated, confirmation.correlation_id,
          confirmation.business_date, confirmation.regulatory_flags
        ], (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    }

    console.log(`✓ Seeded ${confirmations.length} confirmations`);
    return confirmations;
  }

  async seedAcknowledgments(confirmations) {
    // Seed acknowledgment for the confirmed trade
    const confirmedConf = confirmations.find(c => c.delivery_status === 'Delivered');

    if (confirmedConf) {
      const acknowledgment = {
        ack_id: uuidv4(),
        conf_id: confirmedConf.conf_id,
        trade_id: confirmedConf.trade_id,
        client_id: confirmedConf.client_id,
        method: 'Portal',
        status: 'Affirm',
        comments: 'Trade details confirmed and accepted',
        reason_codes: null,
        quantity_match: true,
        price_match: true,
        date_match: true,
        currency_match: true,
        account_match: true,
        value_date_match: true,
        overall_match: true,
        auto_processed: true,
        requires_manual_review: false,
        case_id: null,
        ack_at: addHours(new Date(), -0.5).toISOString(),
        received_at: addHours(new Date(), -0.5).toISOString(),
        processed_at: new Date().toISOString(),
        source_message_id: `ack_${confirmedConf.conf_id}`,
        source_message_type: 'PORTAL_AFFIRM',
        raw_payload: JSON.stringify({ action: 'affirm', confirmation_id: confirmedConf.conf_id })
      };

      await new Promise((resolve, reject) => {
        const sql = `
          INSERT INTO acknowledgments (
            ack_id, conf_id, trade_id, client_id, method, status, comments,
            quantity_match, price_match, date_match, currency_match,
            account_match, value_date_match, overall_match, auto_processed,
            requires_manual_review, case_id, ack_at, received_at, processed_at,
            source_message_id, source_message_type, raw_payload
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        this.db.run(sql, [
          acknowledgment.ack_id, acknowledgment.conf_id, acknowledgment.trade_id,
          acknowledgment.client_id, acknowledgment.method, acknowledgment.status,
          acknowledgment.comments, acknowledgment.quantity_match, acknowledgment.price_match,
          acknowledgment.date_match, acknowledgment.currency_match, acknowledgment.account_match,
          acknowledgment.value_date_match, acknowledgment.overall_match, acknowledgment.auto_processed,
          acknowledgment.requires_manual_review, acknowledgment.case_id, acknowledgment.ack_at,
          acknowledgment.received_at, acknowledgment.processed_at, acknowledgment.source_message_id,
          acknowledgment.source_message_type, acknowledgment.raw_payload
        ], (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });

      console.log('✓ Seeded 1 acknowledgment');
    }
  }

  async seed() {
    try {
      console.log('🌱 Starting database seeding...');

      await this.clearData();
      const trades = await this.seedTrades();
      const confirmations = await this.seedConfirmations(trades);
      await this.seedAcknowledgments(confirmations);

      console.log('\n✅ Database seeding completed successfully!');
      console.log('You can now test the application with sample data.');
    } catch (error) {
      console.error('❌ Seeding failed:', error.message);
      process.exit(1);
    }
  }

  close() {
    this.db.close((err) => {
      if (err) {
        console.error('Error closing database:', err.message);
      } else {
        console.log('Database connection closed.');
      }
    });
  }
}

// Run seeding if this script is executed directly
if (require.main === module) {
  const seeder = new DatabaseSeeder();

  seeder.seed().finally(() => {
    seeder.close();
  });
}

module.exports = DatabaseSeeder;