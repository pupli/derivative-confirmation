-- Migration: 005_create_audit_events_table.sql
-- Description: Create audit events table for immutable event store
-- Created: 2025-09-27

CREATE TABLE IF NOT EXISTS audit_events (
    event_id TEXT PRIMARY KEY,
    aggregate_id TEXT NOT NULL, -- trade_id, conf_id, etc.
    aggregate_type TEXT NOT NULL CHECK (aggregate_type IN ('Trade', 'Confirmation', 'Acknowledgment', 'Case')),
    event_type TEXT NOT NULL,
    event_version INTEGER NOT NULL DEFAULT 1,

    -- Event data
    event_data TEXT NOT NULL, -- JSON payload
    metadata TEXT, -- JSON metadata

    -- Correlation and causation
    correlation_id TEXT,
    causation_id TEXT,

    -- User context
    user_id TEXT,
    user_role TEXT,
    source_system TEXT,

    -- Lineage tracking
    source_message_id TEXT,
    transformation_steps TEXT, -- JSON array
    checksum TEXT,
    digital_signature TEXT,

    -- Timestamps
    event_timestamp DATETIME NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

    -- Immutability - no updates allowed, only inserts
    UNIQUE(aggregate_id, event_type, event_timestamp)
);

-- Indexes for performance and querying
CREATE INDEX IF NOT EXISTS idx_audit_events_aggregate ON audit_events(aggregate_id, aggregate_type);
CREATE INDEX IF NOT EXISTS idx_audit_events_event_type ON audit_events(event_type);
CREATE INDEX IF NOT EXISTS idx_audit_events_timestamp ON audit_events(event_timestamp);
CREATE INDEX IF NOT EXISTS idx_audit_events_correlation ON audit_events(correlation_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_source_system ON audit_events(source_system);
CREATE INDEX IF NOT EXISTS idx_audit_events_user_id ON audit_events(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_created_at ON audit_events(created_at);

-- Prevent updates to maintain immutability
CREATE TRIGGER IF NOT EXISTS prevent_audit_events_update
    BEFORE UPDATE ON audit_events
BEGIN
    SELECT RAISE(ABORT, 'Updates not allowed on audit_events table - immutable event store');
END;