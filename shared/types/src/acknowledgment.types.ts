export type AcknowledmentMethod = 'Portal' | 'FIX' | 'ISO20022' | 'Email' | 'API';

export type AcknowledmentStatus = 'Affirm' | 'Reject' | 'Qualified' | 'Pending';

export type ReasonCategory = 'Price' | 'Quantity' | 'Date' | 'Settlement' | 'Other';

export interface ReasonCode {
  code: string;
  description: string;
  category?: ReasonCategory;
}

export interface MatchedFields {
  trade_details?: {
    quantity_match?: boolean;
    price_match?: boolean;
    date_match?: boolean;
    currency_match?: boolean;
  };
  settlement_details?: {
    account_match?: boolean;
    value_date_match?: boolean;
  };
  overall_match?: boolean;
}

export interface AcknowledmentProcessing {
  auto_processed: boolean;
  requires_manual_review: boolean;
  case_id?: string;
}

export interface AcknowledmentTimestamps {
  ack_at: Date;
  received_at: Date;
  processed_at?: Date;
}

export interface AcknowledmentSourceMessage {
  message_id?: string;
  message_type?: string;
  raw_payload?: string;
}

export interface Acknowledgment {
  ack_id: string;
  conf_id: string;
  trade_id: string;
  client_id: string;
  method: AcknowledmentMethod;
  status: AcknowledmentStatus;
  reason_codes?: ReasonCode[];
  comments?: string;
  matched_fields?: MatchedFields;
  processing: AcknowledmentProcessing;
  timestamps: AcknowledmentTimestamps;
  source_message?: AcknowledmentSourceMessage;
  created_at: Date;
  updated_at: Date;
}

export interface CreateAcknowledmentRequest {
  conf_id: string;
  trade_id: string;
  client_id: string;
  method: AcknowledmentMethod;
  status: AcknowledmentStatus;
  reason_codes?: ReasonCode[];
  comments?: string;
  ack_timestamp: string;
  source_message?: AcknowledmentSourceMessage;
}

export interface ProcessAcknowledmentRequest {
  ack_id: string;
  matched_fields: MatchedFields;
  auto_processed: boolean;
  requires_manual_review: boolean;
  case_id?: string;
}

export interface AcknowledmentProcessingResult {
  ack_id: string;
  success: boolean;
  trade_status_updated: boolean;
  case_created: boolean;
  case_id?: string;
  error_message?: string;
}