export type CaseCategory = 'Break' | 'Stale' | 'MissingField' | 'Routing' | 'SLA' | 'Technical' | 'Other';

export type CaseSeverity = 'Low' | 'Medium' | 'High' | 'Critical';

export type CasePriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type CaseStatus = 'Open' | 'InProgress' | 'Resolved' | 'Closed' | 'Escalated';

export type ResolutionType = 'Resend' | 'Amend' | 'Cancel' | 'ManualConfirm' | 'ClientContact' | 'Other';

export interface CaseSLA {
  deadline?: Date;
  escalation_deadline?: Date;
  breached: boolean;
}

export interface CaseAssignment {
  assigned_to?: string;
  assigned_team?: string;
  assigned_at?: Date;
}

export interface CaseTimelineEntry {
  timestamp: Date;
  action: string;
  actor: string;
  details?: string;
  automated: boolean;
}

export interface CaseResolution {
  resolution_type?: ResolutionType;
  resolution_details?: string;
  resolved_by?: string;
  resolved_at?: Date;
  verification_required: boolean;
}

export interface CaseEscalation {
  escalated_to?: string;
  escalated_at?: Date;
  escalation_reason?: string;
}

export interface CaseRelatedData {
  client_id?: string;
  product_type?: string;
  channel?: string;
  error_codes?: string[];
}

export interface Case {
  case_id: string;
  trade_id?: string;
  conf_id?: string;
  ack_id?: string;
  category: CaseCategory;
  subcategory?: string;
  severity: CaseSeverity;
  priority: CasePriority;
  status: CaseStatus;
  title: string;
  description: string;
  sla?: CaseSLA;
  assignment?: CaseAssignment;
  timeline: CaseTimelineEntry[];
  resolution?: CaseResolution;
  escalation?: CaseEscalation;
  related_data?: CaseRelatedData;
  created_at: Date;
  updated_at: Date;
}

export interface CreateCaseRequest {
  trade_id?: string;
  conf_id?: string;
  ack_id?: string;
  category: CaseCategory;
  subcategory?: string;
  severity: CaseSeverity;
  priority: CasePriority;
  title: string;
  description: string;
  sla_deadline?: string;
  escalation_deadline?: string;
  assigned_to?: string;
  assigned_team?: string;
  related_data?: CaseRelatedData;
}

export interface UpdateCaseRequest {
  case_id: string;
  status?: CaseStatus;
  severity?: CaseSeverity;
  priority?: CasePriority;
  assigned_to?: string;
  assigned_team?: string;
  description?: string;
  resolution?: Partial<CaseResolution>;
  escalation?: Partial<CaseEscalation>;
  timeline_entry?: Omit<CaseTimelineEntry, 'timestamp'>;
}

export interface CaseSearchFilters {
  status?: CaseStatus[];
  category?: CaseCategory[];
  severity?: CaseSeverity[];
  priority?: CasePriority[];
  assigned_to?: string;
  assigned_team?: string;
  client_id?: string;
  product_type?: string;
  channel?: string;
  created_from?: Date;
  created_to?: Date;
  sla_breached?: boolean;
}