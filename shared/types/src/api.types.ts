export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, any>;
  };
  metadata?: {
    timestamp: string;
    request_id: string;
    processing_time_ms?: number;
  };
}

export interface PaginationParams {
  page?: number;
  limit?: number;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
}

export interface PaginationResponse<T> {
  items: T[];
  total_count: number;
  page: number;
  limit: number;
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
  value?: any;
}

export interface HealthCheckResponse {
  status: 'healthy' | 'unhealthy' | 'degraded';
  service: string;
  version: string;
  timestamp: string;
  checks: {
    [component: string]: {
      status: 'healthy' | 'unhealthy';
      message?: string;
      response_time_ms?: number;
    };
  };
}

export interface MetricsResponse {
  service: string;
  timestamp: string;
  metrics: {
    [metric_name: string]: {
      value: number;
      unit?: string;
      labels?: Record<string, string>;
    };
  };
}

// FIX Protocol types for channel adapters
export interface FIXMessage {
  msg_type: string;
  sender_comp_id: string;
  target_comp_id: string;
  msg_seq_num: number;
  sending_time: string;
  body_length: number;
  checksum: string;
  fields: Record<string, string>;
}

export interface FIXConfirmation extends FIXMessage {
  msg_type: 'AK'; // Confirmation
  fields: {
    '55': string; // Symbol
    '54': string; // Side (1=Buy, 2=Sell)
    '38': string; // OrderQty
    '44': string; // Price
    '15': string; // Currency
    '75': string; // TradeDate
    '64': string; // FutSettDate (value date)
    '17': string; // ExecID
    [tag: string]: string;
  };
}

// SWIFT/ISO 20022 types
export interface SWIFTMessage {
  block1?: {
    application_id: string;
    service_id: string;
    lt_address: string;
    session_number: string;
    sequence_number: string;
  };
  block2?: {
    message_type: string;
    input_time: string;
    mir: string;
    output_date: string;
    output_time: string;
    priority: string;
  };
  block3?: Record<string, string>;
  block4: Record<string, string>;
  block5?: Record<string, string>;
}

export interface ISO20022Message {
  message_id: string;
  message_type: string;
  creation_date_time: string;
  instruction_id?: string;
  end_to_end_id?: string;
  party_identification?: {
    name?: string;
    lei?: string;
    bic?: string;
  };
  trade_details: Record<string, any>;
}

// Email delivery types
export interface EmailMessage {
  to: string[];
  cc?: string[];
  bcc?: string[];
  from: string;
  subject: string;
  html_body?: string;
  text_body?: string;
  attachments?: EmailAttachment[];
  headers?: Record<string, string>;
  priority?: 'low' | 'normal' | 'high';
}

export interface EmailAttachment {
  filename: string;
  content_type: string;
  content: Buffer | string;
  content_id?: string;
  inline?: boolean;
}

export interface SMIMEOptions {
  sign: boolean;
  encrypt: boolean;
  certificate_path?: string;
  private_key_path?: string;
  ca_certificates?: string[];
}

// Workflow and SLA types
export interface SLADefinition {
  confirmation_deadline_hours: number;
  reminder_before_deadline_hours: number;
  escalation_after_deadline_hours: number;
  business_hours_only: boolean;
  holidays_calendar?: string;
}

export interface WorkflowContext {
  trade_id: string;
  conf_id?: string;
  ack_id?: string;
  case_id?: string;
  client_id: string;
  product_type: string;
  channel: string;
  business_date: string;
  sla: SLADefinition;
  retry_count: number;
  max_retries: number;
  last_error?: string;
}

export interface WorkflowTask {
  task_id: string;
  task_type: string;
  context: WorkflowContext;
  scheduled_at: Date;
  timeout_at?: Date;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  result?: any;
  error?: string;
}