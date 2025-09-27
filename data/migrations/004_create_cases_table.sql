-- Migration: 004_create_cases_table.sql
-- Description: Create cases table for exception management
-- Created: 2025-09-27

CREATE TABLE IF NOT EXISTS cases (
    case_id TEXT PRIMARY KEY,
    trade_id TEXT,
    conf_id TEXT,
    ack_id TEXT,

    -- Case classification
    category TEXT NOT NULL CHECK (category IN ('Break', 'Stale', 'MissingField', 'Routing', 'SLA', 'Technical', 'Other')),
    subcategory TEXT,
    severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
    priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
    status TEXT DEFAULT 'Open' CHECK (status IN ('Open', 'InProgress', 'Resolved', 'Closed', 'Escalated')),

    -- Case details
    title TEXT NOT NULL,
    description TEXT NOT NULL,

    -- SLA management
    sla_deadline DATETIME,
    escalation_deadline DATETIME,
    sla_breached BOOLEAN DEFAULT FALSE,

    -- Assignment
    assigned_to TEXT,
    assigned_team TEXT,
    assigned_at DATETIME,

    -- Resolution
    resolution_type TEXT CHECK (resolution_type IN ('Resend', 'Amend', 'Cancel', 'ManualConfirm', 'ClientContact', 'Other')),
    resolution_details TEXT,
    resolved_by TEXT,
    resolved_at DATETIME,
    verification_required BOOLEAN DEFAULT FALSE,

    -- Escalation
    escalated_to TEXT,
    escalated_at DATETIME,
    escalation_reason TEXT,

    -- Related data
    client_id TEXT,
    product_type TEXT,
    channel TEXT,
    error_codes TEXT, -- JSON array as TEXT

    -- Audit fields
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (trade_id) REFERENCES trades(trade_id) ON DELETE SET NULL,
    FOREIGN KEY (conf_id) REFERENCES confirmations(conf_id) ON DELETE SET NULL,
    FOREIGN KEY (ack_id) REFERENCES acknowledgments(ack_id) ON DELETE SET NULL
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_cases_trade_id ON cases(trade_id);
CREATE INDEX IF NOT EXISTS idx_cases_conf_id ON cases(conf_id);
CREATE INDEX IF NOT EXISTS idx_cases_ack_id ON cases(ack_id);
CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
CREATE INDEX IF NOT EXISTS idx_cases_category ON cases(category);
CREATE INDEX IF NOT EXISTS idx_cases_severity ON cases(severity);
CREATE INDEX IF NOT EXISTS idx_cases_priority ON cases(priority);
CREATE INDEX IF NOT EXISTS idx_cases_assigned_to ON cases(assigned_to);
CREATE INDEX IF NOT EXISTS idx_cases_client_id ON cases(client_id);
CREATE INDEX IF NOT EXISTS idx_cases_sla_deadline ON cases(sla_deadline);
CREATE INDEX IF NOT EXISTS idx_cases_created_at ON cases(created_at);

-- Update trigger for updated_at
CREATE TRIGGER IF NOT EXISTS cases_updated_at
    AFTER UPDATE ON cases
BEGIN
    UPDATE cases SET updated_at = CURRENT_TIMESTAMP WHERE case_id = NEW.case_id;
END;