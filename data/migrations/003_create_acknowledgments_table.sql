-- Migration: 003_create_acknowledgments_table.sql
-- Description: Create acknowledgments table for storing client responses
-- Created: 2025-09-27

CREATE TABLE IF NOT EXISTS acknowledgments (
    ack_id TEXT PRIMARY KEY,
    conf_id TEXT NOT NULL,
    trade_id TEXT NOT NULL,
    client_id TEXT NOT NULL,

    -- Acknowledgment details
    method TEXT NOT NULL CHECK (method IN ('Portal', 'FIX', 'ISO20022', 'Email', 'API')),
    status TEXT NOT NULL CHECK (status IN ('Affirm', 'Reject', 'Qualified', 'Pending')),
    comments TEXT,

    -- Reason codes (JSON stored as TEXT)
    reason_codes TEXT, -- JSON array of {code, description, category}

    -- 3-way matching results
    quantity_match BOOLEAN,
    price_match BOOLEAN,
    date_match BOOLEAN,
    currency_match BOOLEAN,
    account_match BOOLEAN,
    value_date_match BOOLEAN,
    overall_match BOOLEAN,

    -- Processing flags
    auto_processed BOOLEAN DEFAULT TRUE,
    requires_manual_review BOOLEAN DEFAULT FALSE,
    case_id TEXT,

    -- Timestamps
    ack_at DATETIME NOT NULL,
    received_at DATETIME NOT NULL,
    processed_at DATETIME,

    -- Source message information
    source_message_id TEXT,
    source_message_type TEXT,
    raw_payload TEXT,

    -- Audit fields
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (conf_id) REFERENCES confirmations(conf_id) ON DELETE CASCADE,
    FOREIGN KEY (trade_id) REFERENCES trades(trade_id) ON DELETE CASCADE
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_acknowledgments_conf_id ON acknowledgments(conf_id);
CREATE INDEX IF NOT EXISTS idx_acknowledgments_trade_id ON acknowledgments(trade_id);
CREATE INDEX IF NOT EXISTS idx_acknowledgments_client_id ON acknowledgments(client_id);
CREATE INDEX IF NOT EXISTS idx_acknowledgments_status ON acknowledgments(status);
CREATE INDEX IF NOT EXISTS idx_acknowledgments_method ON acknowledgments(method);
CREATE INDEX IF NOT EXISTS idx_acknowledgments_ack_at ON acknowledgments(ack_at);
CREATE INDEX IF NOT EXISTS idx_acknowledgments_requires_review ON acknowledgments(requires_manual_review);
CREATE INDEX IF NOT EXISTS idx_acknowledgments_case_id ON acknowledgments(case_id) WHERE case_id IS NOT NULL;

-- Update trigger for updated_at
CREATE TRIGGER IF NOT EXISTS acknowledgments_updated_at
    AFTER UPDATE ON acknowledgments
BEGIN
    UPDATE acknowledgments SET updated_at = CURRENT_TIMESTAMP WHERE ack_id = NEW.ack_id;
END;