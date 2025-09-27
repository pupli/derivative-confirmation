-- Migration: 002_create_confirmations_table.sql
-- Description: Create confirmations table for storing confirmation data
-- Created: 2025-09-27

CREATE TABLE IF NOT EXISTS confirmations (
    conf_id TEXT PRIMARY KEY,
    trade_id TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    channel TEXT NOT NULL CHECK (channel IN ('SWIFT', 'FIX', 'Email', 'Portal')),
    format TEXT NOT NULL CHECK (format IN ('PDF', 'XML', 'ISO20022', 'FIX', 'JSON')),

    -- Payload information
    payload_uri TEXT,
    payload_hash TEXT,
    template_id TEXT,

    -- Recipient information
    client_id TEXT NOT NULL,
    contact_email TEXT,
    swift_address TEXT,
    fix_session TEXT,
    preferred_channel TEXT CHECK (preferred_channel IN ('SWIFT', 'FIX', 'Email', 'Portal')),
    backup_channel TEXT CHECK (backup_channel IN ('SWIFT', 'FIX', 'Email', 'Portal')),

    -- Delivery status
    delivery_status TEXT DEFAULT 'Pending' CHECK (delivery_status IN ('Pending', 'Sent', 'Delivered', 'Failed', 'Rejected')),
    delivery_attempts INTEGER DEFAULT 0,

    -- Timestamps
    generated_at DATETIME,
    sent_at DATETIME,
    delivered_at DATETIME,
    failed_at DATETIME,

    -- SLA management
    sla_deadline DATETIME,
    reminder_sent BOOLEAN DEFAULT FALSE,
    escalated BOOLEAN DEFAULT FALSE,

    -- Metadata
    correlation_id TEXT,
    business_date DATE,
    regulatory_flags TEXT, -- JSON array as TEXT

    -- Audit fields
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (trade_id) REFERENCES trades(trade_id) ON DELETE CASCADE
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_confirmations_trade_id ON confirmations(trade_id);
CREATE INDEX IF NOT EXISTS idx_confirmations_client_id ON confirmations(client_id);
CREATE INDEX IF NOT EXISTS idx_confirmations_channel ON confirmations(channel);
CREATE INDEX IF NOT EXISTS idx_confirmations_status ON confirmations(delivery_status);
CREATE INDEX IF NOT EXISTS idx_confirmations_sla_deadline ON confirmations(sla_deadline);
CREATE INDEX IF NOT EXISTS idx_confirmations_business_date ON confirmations(business_date);
CREATE INDEX IF NOT EXISTS idx_confirmations_sent_at ON confirmations(sent_at);

-- Update trigger for updated_at
CREATE TRIGGER IF NOT EXISTS confirmations_updated_at
    AFTER UPDATE ON confirmations
BEGIN
    UPDATE confirmations SET updated_at = CURRENT_TIMESTAMP WHERE conf_id = NEW.conf_id;
END;