export type ProductType = 'FX' | 'Equity' | 'FixedIncome' | 'Derivatives' | 'Commodity';

export type TradeDirection = 'Buy' | 'Sell';

export type TradeStatus = 'Pending' | 'Confirmed' | 'Rejected' | 'Cancelled' | 'Amended';

export interface TradeParties {
  counterparty_lei: string;
  counterparty_name: string;
  executing_party_lei?: string;
}

export interface TradeAccounts {
  client_account?: string;
  house_account?: string;
}

export interface TradeInstrument {
  isin?: string;
  symbol?: string;
  description?: string;
}

export interface TradeTimestamps {
  executed_at: Date;
  received_at: Date;
  processed_at?: Date;
}

export interface Trade {
  trade_id: string;
  source_id: string;
  source_message_id: string;
  deal_id?: string;
  product_type: ProductType;
  direction: TradeDirection;
  quantity?: number;
  notional?: number;
  price?: number;
  currency: string;
  trade_date: Date;
  value_date?: Date;
  parties: TradeParties;
  accounts?: TradeAccounts;
  venue?: string;
  execution_timestamps: TradeTimestamps;
  trader?: string;
  booking_system?: string;
  instrument?: TradeInstrument;
  status: TradeStatus;
  version: number;
  created_at: Date;
  updated_at: Date;
}

export interface CreateTradeRequest {
  source_id: string;
  source_message_id: string;
  deal_id?: string;
  product_type: ProductType;
  direction: TradeDirection;
  quantity?: number;
  notional?: number;
  price?: number;
  currency: string;
  trade_date: string;
  value_date?: string;
  parties: TradeParties;
  accounts?: TradeAccounts;
  venue?: string;
  executed_at: string;
  trader?: string;
  booking_system?: string;
  instrument?: TradeInstrument;
}

export interface UpdateTradeRequest {
  trade_id: string;
  version: number;
  updates: Partial<Omit<Trade, 'trade_id' | 'created_at' | 'updated_at'>>;
  reason?: string;
  amended_by?: string;
}