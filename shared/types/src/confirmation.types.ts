export type ConfirmationChannel = 'SWIFT' | 'FIX' | 'Email' | 'Portal';

export type ConfirmationFormat = 'PDF' | 'XML' | 'ISO20022' | 'FIX' | 'JSON';

export type DeliveryStatus = 'Pending' | 'Sent' | 'Delivered' | 'Failed' | 'Rejected';

export interface ConfirmationRecipient {
  client_id: string;
  contact_info?: {
    email?: string;
    swift_address?: string;
    fix_session?: string;
  };
  preferences?: {
    preferred_channel?: ConfirmationChannel;
    backup_channel?: ConfirmationChannel;
  };
}

export interface ConfirmationTimestamps {
  generated_at?: Date;
  sent_at?: Date;
  delivered_at?: Date;
  failed_at?: Date;
}

export interface ConfirmationSLA {
  deadline?: Date;
  reminder_sent: boolean;
  escalated: boolean;
}

export interface ConfirmationMetadata {
  correlation_id?: string;
  business_date?: Date;
  regulatory_flags?: string[];
}

export interface Confirmation {
  conf_id: string;
  trade_id: string;
  version: number;
  channel: ConfirmationChannel;
  format: ConfirmationFormat;
  payload_uri?: string;
  payload_hash?: string;
  template_id?: string;
  recipient: ConfirmationRecipient;
  delivery_status: DeliveryStatus;
  delivery_attempts: number;
  delivery_timestamps: ConfirmationTimestamps;
  sla?: ConfirmationSLA;
  metadata?: ConfirmationMetadata;
  created_at: Date;
  updated_at: Date;
}

export interface CreateConfirmationRequest {
  trade_id: string;
  channel: ConfirmationChannel;
  format: ConfirmationFormat;
  template_id?: string;
  recipient: ConfirmationRecipient;
  sla_deadline?: string;
  metadata?: ConfirmationMetadata;
}

export interface UpdateConfirmationRequest {
  conf_id: string;
  delivery_status?: DeliveryStatus;
  delivery_attempts?: number;
  payload_uri?: string;
  payload_hash?: string;
  delivery_timestamp?: Date;
  error_message?: string;
}

export interface ConfirmationDeliveryResult {
  conf_id: string;
  success: boolean;
  delivery_status: DeliveryStatus;
  delivery_timestamp: Date;
  message_id?: string;
  error_message?: string;
  retry_after?: number;
}