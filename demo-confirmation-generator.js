const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const DB_PATH = path.join(__dirname, 'data/trade_confirmation.db');
const ARTIFACTS_PATH = path.join(__dirname, 'data/artifacts/confirmations');

class ConfirmationGeneratorDemo {
  constructor() {
    this.db = new sqlite3.Database(DB_PATH);
    // Ensure artifacts directory exists
    if (!fs.existsSync(ARTIFACTS_PATH)) {
      fs.mkdirSync(ARTIFACTS_PATH, { recursive: true });
    }
  }

  async generateConfirmation(tradeId, options = {}) {
    return new Promise((resolve, reject) => {
      // First, fetch the trade
      this.db.get('SELECT * FROM trades WHERE trade_id = ?', [tradeId], (err, trade) => {
        if (err) {
          reject(err);
          return;
        }

        if (!trade) {
          reject(new Error(`Trade not found: ${tradeId}`));
          return;
        }

        console.log('📊 Generating confirmation for trade:', {
          trade_id: trade.trade_id,
          product_type: trade.product_type,
          direction: trade.direction,
          currency: trade.currency,
          counterparty: trade.counterparty_name
        });

        // Generate confirmation
        const confirmationId = uuidv4();
        const now = new Date().toISOString();

        // Create HTML content for the confirmation
        const htmlContent = this.generateHTMLConfirmation(trade, confirmationId);

        // Generate PDF filename
        const pdfFilename = `confirmation-${confirmationId}.html`; // Using HTML for demo
        const pdfPath = path.join(ARTIFACTS_PATH, pdfFilename);

        // Write HTML file (simulating PDF generation)
        fs.writeFileSync(pdfPath, htmlContent);

        // Calculate checksum
        const crypto = require('crypto');
        const checksum = crypto.createHash('sha256').update(htmlContent).digest('hex');

        // Insert confirmation record
        const confirmationData = {
          conf_id: confirmationId,
          trade_id: tradeId,
          version: 1,
          channel: options.channel || 'Portal',
          format: options.format || 'PDF',
          payload_uri: `/artifacts/confirmations/${pdfFilename}`,
          payload_hash: checksum,
          template_id: `${trade.product_type.toLowerCase()}_confirmation`,
          client_id: options.client_id || trade.counterparty_lei,
          contact_email: options.email || `${trade.counterparty_name.toLowerCase().replace(/\\s+/g, '')}@example.com`,
          preferred_channel: options.channel || 'Portal',
          delivery_status: 'Pending',
          delivery_attempts: 0,
          generated_at: now,
          sla_deadline: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(), // 4 hours from now
          reminder_sent: false,
          escalated: false,
          correlation_id: uuidv4(),
          business_date: trade.trade_date,
          regulatory_flags: JSON.stringify(['EMIR', 'MiFID_II'])
        };

        const sql = `
          INSERT INTO confirmations (
            conf_id, trade_id, version, channel, format, payload_uri, payload_hash,
            template_id, client_id, contact_email, preferred_channel, delivery_status,
            delivery_attempts, generated_at, sla_deadline, reminder_sent, escalated,
            correlation_id, business_date, regulatory_flags, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        this.db.run(sql, [
          confirmationData.conf_id, confirmationData.trade_id, confirmationData.version,
          confirmationData.channel, confirmationData.format, confirmationData.payload_uri,
          confirmationData.payload_hash, confirmationData.template_id, confirmationData.client_id,
          confirmationData.contact_email, confirmationData.preferred_channel, confirmationData.delivery_status,
          confirmationData.delivery_attempts, confirmationData.generated_at, confirmationData.sla_deadline,
          confirmationData.reminder_sent, confirmationData.escalated, confirmationData.correlation_id,
          confirmationData.business_date, confirmationData.regulatory_flags, now, now
        ], (err) => {
          if (err) {
            reject(err);
            return;
          }

          console.log('✅ Confirmation generated successfully:', {
            conf_id: confirmationId,
            trade_id: tradeId,
            channel: confirmationData.channel,
            format: confirmationData.format,
            payload_uri: confirmationData.payload_uri,
            file_path: pdfPath,
            checksum: checksum.substring(0, 16) + '...'
          });

          resolve({
            confirmation: confirmationData,
            file_path: pdfPath,
            trade: trade
          });
        });
      });
    });
  }

  generateHTMLConfirmation(trade, confirmationId) {
    const formatDate = (date) => new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit'
    });

    const formatNumber = (num) => {
      if (num === null || num === undefined) return 'N/A';
      return num.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 8
      });
    };

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Trade Confirmation - ${trade.trade_id}</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            font-size: 12px;
            line-height: 1.4;
            margin: 20px;
            color: #333;
        }
        .header {
            border-bottom: 2px solid #004080;
            padding-bottom: 20px;
            margin-bottom: 30px;
        }
        .company-logo {
            font-size: 24px;
            font-weight: bold;
            color: #004080;
            margin-bottom: 10px;
        }
        .document-title {
            font-size: 18px;
            font-weight: bold;
            text-align: center;
            margin: 20px 0;
            color: #004080;
        }
        .section {
            margin-bottom: 25px;
        }
        .section-title {
            font-size: 14px;
            font-weight: bold;
            color: #004080;
            border-bottom: 1px solid #ddd;
            padding-bottom: 5px;
            margin-bottom: 15px;
        }
        .detail-item {
            margin-bottom: 8px;
        }
        .detail-label {
            font-weight: bold;
            display: inline-block;
            min-width: 120px;
        }
        .trade-summary {
            background-color: #e8f4fd;
            padding: 20px;
            border-radius: 5px;
            margin: 20px 0;
            border-left: 4px solid #004080;
        }
        .amount {
            font-size: 16px;
            font-weight: bold;
            color: #004080;
        }
        .status-pending {
            background-color: #fff3cd;
            color: #856404;
            padding: 5px 10px;
            border-radius: 3px;
            font-weight: bold;
            text-transform: uppercase;
            font-size: 11px;
        }
    </style>
</head>
<body>
    <div class="header">
        <div class="company-logo">Trade Confirmation Platform</div>
        <div style="font-size: 12px; color: #666;">
            Financial Services Division<br>
            Trade Processing Department
        </div>
    </div>

    <div class="document-title">TRADE CONFIRMATION</div>

    <div class="section">
        <div class="detail-item">
            <span class="detail-label">Confirmation ID:</span>
            <span>${confirmationId}</span>
        </div>
        <div class="detail-item">
            <span class="detail-label">Trade ID:</span>
            <span>${trade.trade_id}</span>
        </div>
        <div class="detail-item">
            <span class="detail-label">Status:</span>
            <span class="status-pending">${trade.status}</span>
        </div>
        <div class="detail-item">
            <span class="detail-label">Generated:</span>
            <span>${new Date().toLocaleString()}</span>
        </div>
    </div>

    <div class="trade-summary">
        <div style="font-size: 14px; font-weight: bold; margin-bottom: 10px;">Trade Summary</div>
        <div class="detail-item">
            <span class="detail-label">Product:</span>
            <span class="amount">${trade.product_type}</span>
        </div>
        <div class="detail-item">
            <span class="detail-label">Direction:</span>
            <span class="amount">${trade.direction}</span>
        </div>
        <div class="detail-item">
            <span class="detail-label">Currency:</span>
            <span class="amount">${trade.currency}</span>
        </div>
        ${trade.quantity ? `
        <div class="detail-item">
            <span class="detail-label">Quantity:</span>
            <span class="amount">${formatNumber(trade.quantity)}</span>
        </div>
        ` : ''}
        ${trade.price ? `
        <div class="detail-item">
            <span class="detail-label">Price:</span>
            <span class="amount">${formatNumber(trade.price)}</span>
        </div>
        ` : ''}
    </div>

    <div class="section">
        <div class="section-title">Trade Details</div>
        <div class="detail-item">
            <span class="detail-label">Trade Date:</span>
            <span>${formatDate(trade.trade_date)}</span>
        </div>
        ${trade.value_date ? `
        <div class="detail-item">
            <span class="detail-label">Value Date:</span>
            <span>${formatDate(trade.value_date)}</span>
        </div>
        ` : ''}
        ${trade.venue ? `
        <div class="detail-item">
            <span class="detail-label">Venue:</span>
            <span>${trade.venue}</span>
        </div>
        ` : ''}
        <div class="detail-item">
            <span class="detail-label">Executed:</span>
            <span>${new Date(trade.executed_at).toLocaleString()}</span>
        </div>
    </div>

    <div class="section">
        <div class="section-title">Counterparty Information</div>
        <div class="detail-item">
            <span class="detail-label">Name:</span>
            <span>${trade.counterparty_name}</span>
        </div>
        <div class="detail-item">
            <span class="detail-label">LEI:</span>
            <span>${trade.counterparty_lei}</span>
        </div>
    </div>

    ${trade.symbol ? `
    <div class="section">
        <div class="section-title">Instrument Details</div>
        ${trade.symbol ? `
        <div class="detail-item">
            <span class="detail-label">Symbol:</span>
            <span>${trade.symbol}</span>
        </div>
        ` : ''}
        ${trade.isin ? `
        <div class="detail-item">
            <span class="detail-label">ISIN:</span>
            <span>${trade.isin}</span>
        </div>
        ` : ''}
        ${trade.instrument_description ? `
        <div class="detail-item">
            <span class="detail-label">Description:</span>
            <span>${trade.instrument_description}</span>
        </div>
        ` : ''}
    </div>
    ` : ''}

    <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 10px; color: #666;">
        <div style="margin-bottom: 10px;">
            <strong>Generated by:</strong> Trade Confirmation Platform v1.0<br>
            <strong>Generated at:</strong> ${new Date().toISOString()}<br>
            <strong>Confirmation ID:</strong> ${confirmationId}
        </div>
        <div>
            This document is confidential and intended solely for the use of the addressee.
        </div>
    </div>
</body>
</html>
    `;
  }

  async listConfirmations() {
    return new Promise((resolve, reject) => {
      this.db.all(`
        SELECT c.*, t.product_type, t.direction, t.currency, t.counterparty_name
        FROM confirmations c
        JOIN trades t ON c.trade_id = t.trade_id
        ORDER BY c.created_at DESC
        LIMIT 10
      `, (err, rows) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(rows);
      });
    });
  }

  close() {
    this.db.close();
  }
}

async function demonstrateConfirmationGenerator() {
  console.log('🏭 Trade Confirmation Generator - Demonstration');
  console.log('='.repeat(60));

  const generator = new ConfirmationGeneratorDemo();

  try {
    // Get a trade to generate confirmation for
    const trades = await new Promise((resolve, reject) => {
      generator.db.all('SELECT trade_id, product_type, direction, currency, counterparty_name FROM trades ORDER BY created_at DESC LIMIT 3', (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    if (trades.length === 0) {
      console.log('❌ No trades found in database. Please run the ingestion API first to create some trades.');
      return;
    }

    console.log('\\n📋 Available trades:');
    trades.forEach((trade, index) => {
      console.log(`   ${index + 1}. ${trade.trade_id} (${trade.product_type} ${trade.direction} ${trade.currency})`);
    });

    // Generate confirmation for the first trade
    const selectedTrade = trades[0];
    console.log(`\\n🎯 Generating confirmation for trade: ${selectedTrade.trade_id}`);

    const result = await generator.generateConfirmation(selectedTrade.trade_id, {
      channel: 'Portal',
      format: 'PDF',
      client_id: selectedTrade.counterparty_name,
      email: `${selectedTrade.counterparty_name.toLowerCase().replace(/\\s+/g, '')}@example.com`
    });

    console.log('\\n📄 Confirmation file generated:', result.file_path);

    // List all confirmations
    console.log('\\n📊 Recent confirmations:');
    const confirmations = await generator.listConfirmations();

    confirmations.forEach((conf, index) => {
      console.log(`   ${index + 1}. ${conf.conf_id.substring(0, 8)}... - ${conf.product_type} (${conf.delivery_status})`);
    });

    console.log('\\n✅ Demonstration completed successfully!');
    console.log(`\\n💡 You can view the generated confirmation at: ${result.file_path}`);

  } catch (error) {
    console.error('❌ Demonstration failed:', error.message);
  } finally {
    generator.close();
  }
}

// Run demonstration if executed directly
if (require.main === module) {
  demonstrateConfirmationGenerator();
}

module.exports = ConfirmationGeneratorDemo;