export type AggregateType = 'Trade' | 'Confirmation' | 'Acknowledgment' | 'Case';

export interface EventMetadata {
  user_id?: string;
  user_role?: string;
  source_system?: string;
  correlation_id?: string;
  causation_id?: string;
  [key: string]: any;
}

export interface EventLineage {
  source_message_id?: string;
  transformation_steps?: string[];
  checksum?: string;
  digital_signature?: string;
}

export interface DomainEvent {
  event_id: string;
  aggregate_id: string;
  aggregate_type: AggregateType;
  event_type: string;
  event_version: number;
  event_data: Record<string, any>;
  metadata?: EventMetadata;
  lineage?: EventLineage;
  event_timestamp: Date;
  created_at: Date;
}

// Trade Events
export interface TradeCreatedEvent extends DomainEvent {
  event_type: 'TradeCreated';
  aggregate_type: 'Trade';
  event_data: {
    trade_id: string;
    source_id: string;
    source_message_id: string;
    product_type: string;
    direction: string;
    currency: string;
    trade_date: string;
    counterparty_lei: string;
    counterparty_name: string;
  };
}

export interface TradeUpdatedEvent extends DomainEvent {
  event_type: 'TradeUpdated';
  aggregate_type: 'Trade';
  event_data: {
    trade_id: string;
    previous_version: number;
    new_version: number;
    changes: Record<string, any>;
    updated_by?: string;
    reason?: string;
  };
}

export interface TradeStatusChangedEvent extends DomainEvent {
  event_type: 'TradeStatusChanged';
  aggregate_type: 'Trade';
  event_data: {
    trade_id: string;
    previous_status: string;
    new_status: string;
    changed_by?: string;
    reason?: string;
  };
}

// Confirmation Events
export interface ConfirmationGeneratedEvent extends DomainEvent {
  event_type: 'ConfirmationGenerated';
  aggregate_type: 'Confirmation';
  event_data: {
    conf_id: string;
    trade_id: string;
    channel: string;
    format: string;
    client_id: string;
    template_id?: string;
    payload_uri?: string;
    sla_deadline?: string;
  };
}

export interface ConfirmationSentEvent extends DomainEvent {
  event_type: 'ConfirmationSent';
  aggregate_type: 'Confirmation';
  event_data: {
    conf_id: string;
    trade_id: string;
    channel: string;
    delivery_attempt: number;
    sent_at: string;
    message_id?: string;
  };
}

export interface ConfirmationDeliveredEvent extends DomainEvent {
  event_type: 'ConfirmationDelivered';
  aggregate_type: 'Confirmation';
  event_data: {
    conf_id: string;
    trade_id: string;
    channel: string;
    delivered_at: string;
    delivery_receipt?: string;
  };
}

export interface ConfirmationFailedEvent extends DomainEvent {
  event_type: 'ConfirmationFailed';
  aggregate_type: 'Confirmation';
  event_data: {
    conf_id: string;
    trade_id: string;
    channel: string;
    delivery_attempt: number;
    failed_at: string;
    error_code?: string;
    error_message?: string;
    retry_after?: number;
  };
}

// Acknowledgment Events
export interface AcknowledmentReceivedEvent extends DomainEvent {
  event_type: 'AcknowledmentReceived';
  aggregate_type: 'Acknowledgment';
  event_data: {
    ack_id: string;
    conf_id: string;
    trade_id: string;
    client_id: string;
    method: string;
    status: string;
    ack_at: string;
    received_at: string;
  };
}

export interface AcknowledmentProcessedEvent extends DomainEvent {
  event_type: 'AcknowledmentProcessed';
  aggregate_type: 'Acknowledgment';
  event_data: {
    ack_id: string;
    conf_id: string;
    trade_id: string;
    status: string;
    overall_match: boolean;
    auto_processed: boolean;
    case_created: boolean;
    case_id?: string;
    processed_at: string;
  };
}

// Case Events
export interface CaseCreatedEvent extends DomainEvent {
  event_type: 'CaseCreated';
  aggregate_type: 'Case';
  event_data: {
    case_id: string;
    trade_id?: string;
    conf_id?: string;
    ack_id?: string;
    category: string;
    severity: string;
    priority: string;
    title: string;
    assigned_to?: string;
    sla_deadline?: string;
  };
}

export interface CaseStatusChangedEvent extends DomainEvent {
  event_type: 'CaseStatusChanged';
  aggregate_type: 'Case';
  event_data: {
    case_id: string;
    previous_status: string;
    new_status: string;
    changed_by?: string;
    reason?: string;
  };
}

export interface CaseResolvedEvent extends DomainEvent {
  event_type: 'CaseResolved';
  aggregate_type: 'Case';
  event_data: {
    case_id: string;
    resolution_type: string;
    resolution_details?: string;
    resolved_by: string;
    resolved_at: string;
    verification_required: boolean;
  };
}

export type AllDomainEvents =
  | TradeCreatedEvent
  | TradeUpdatedEvent
  | TradeStatusChangedEvent
  | ConfirmationGeneratedEvent
  | ConfirmationSentEvent
  | ConfirmationDeliveredEvent
  | ConfirmationFailedEvent
  | AcknowledmentReceivedEvent
  | AcknowledmentProcessedEvent
  | CaseCreatedEvent
  | CaseStatusChangedEvent
  | CaseResolvedEvent;