-- Migration: 001_create_trades_table.sql
-- Description: Create trades table for storing canonical trade data
-- Created: 2025-09-27

CREATE TABLE IF NOT EXISTS trades (
    trade_id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL,
    source_message_id TEXT NOT NULL,
    deal_id TEXT,
    product_type TEXT NOT NULL CHECK (product_type IN ('FX', 'Equity', 'FixedIncome', 'Derivatives', 'Commodity')),
    direction TEXT NOT NULL CHECK (direction IN ('Buy', 'Sell')),
    quantity REAL,
    notional REAL,
    price REAL,
    currency TEXT NOT NULL,
    trade_date DATE NOT NULL,
    value_date DATE,

    -- Parties (JSON stored as TEXT)
    counterparty_lei TEXT,
    counterparty_name TEXT NOT NULL,
    executing_party_lei TEXT,

    -- Accounts (JSON stored as TEXT)
    client_account TEXT,
    house_account TEXT,

    venue TEXT,
    trader TEXT,
    booking_system TEXT,

    -- Instrument (JSON stored as TEXT)
    isin TEXT,
    symbol TEXT,
    instrument_description TEXT,

    -- Timestamps
    executed_at DATETIME NOT NULL,
    received_at DATETIME NOT NULL,
    processed_at DATETIME,

    -- Status and version
    status TEXT DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Rejected', 'Cancelled', 'Amended')),
    version INTEGER DEFAULT 1,

    -- Audit fields
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

    -- Unique constraint on source system and message
    UNIQUE(source_id, source_message_id)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_trades_source ON trades(source_id, source_message_id);
CREATE INDEX IF NOT EXISTS idx_trades_trade_date ON trades(trade_date);
CREATE INDEX IF NOT EXISTS idx_trades_status ON trades(status);
CREATE INDEX IF NOT EXISTS idx_trades_counterparty ON trades(counterparty_lei);
CREATE INDEX IF NOT EXISTS idx_trades_product_type ON trades(product_type);
CREATE INDEX IF NOT EXISTS idx_trades_received_at ON trades(received_at);

-- Update trigger for updated_at
CREATE TRIGGER IF NOT EXISTS trades_updated_at
    AFTER UPDATE ON trades
BEGIN
    UPDATE trades SET updated_at = CURRENT_TIMESTAMP WHERE trade_id = NEW.trade_id;
END;