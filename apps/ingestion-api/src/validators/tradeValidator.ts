import Ajv, { JSONSchemaType } from 'ajv';
import addFormats from 'ajv-formats';
import { CreateTradeRequest } from '@tcp/types';
import { ValidationError } from '../middleware/errorHandler';

const ajv = new Ajv({ allErrors: true });
addFormats(ajv);

const createTradeSchema: JSONSchemaType<CreateTradeRequest> = {
  type: 'object',
  properties: {
    source_id: { type: 'string', minLength: 1 },
    source_message_id: { type: 'string', minLength: 1 },
    deal_id: { type: 'string', nullable: true },
    product_type: {
      type: 'string',
      enum: ['FX', 'Equity', 'FixedIncome', 'Derivatives', 'Commodity']
    },
    direction: { type: 'string', enum: ['Buy', 'Sell'] },
    quantity: { type: 'number', nullable: true, minimum: 0 },
    notional: { type: 'number', nullable: true, minimum: 0 },
    price: { type: 'number', nullable: true, minimum: 0 },
    currency: { type: 'string', pattern: '^[A-Z]{3}$' },
    trade_date: { type: 'string', format: 'date' },
    value_date: { type: 'string', format: 'date', nullable: true },
    parties: {
      type: 'object',
      properties: {
        counterparty_lei: { type: 'string', minLength: 1 },
        counterparty_name: { type: 'string', minLength: 1 },
        executing_party_lei: { type: 'string', nullable: true },
      },
      required: ['counterparty_lei', 'counterparty_name'],
      additionalProperties: false,
    },
    accounts: {
      type: 'object',
      properties: {
        client_account: { type: 'string', nullable: true },
        house_account: { type: 'string', nullable: true },
      },
      additionalProperties: false,
      nullable: true,
    },
    venue: { type: 'string', nullable: true },
    executed_at: { type: 'string', format: 'date-time' },
    trader: { type: 'string', nullable: true },
    booking_system: { type: 'string', nullable: true },
    instrument: {
      type: 'object',
      properties: {
        isin: { type: 'string', nullable: true },
        symbol: { type: 'string', nullable: true },
        description: { type: 'string', nullable: true },
      },
      additionalProperties: false,
      nullable: true,
    },
  },
  required: [
    'source_id',
    'source_message_id',
    'product_type',
    'direction',
    'currency',
    'trade_date',
    'parties',
    'executed_at',
  ],
  additionalProperties: false,
};

const validateCreateTrade = ajv.compile(createTradeSchema);

export function validateTradeRequest(tradeData: unknown): CreateTradeRequest {
  if (!validateCreateTrade(tradeData)) {
    const errors = validateCreateTrade.errors || [];
    const validationDetails = errors.map(error => ({
      field: error.instancePath || error.schemaPath,
      message: error.message || 'Validation failed',
      value: error.data,
      allowed_values: error.schema,
    }));

    throw new ValidationError('Trade validation failed', {
      validation_errors: validationDetails,
    });
  }

  return tradeData as CreateTradeRequest;
}

export function validateBusinessRules(trade: CreateTradeRequest): void {
  const errors: string[] = [];

  // Business rule: Trade date cannot be in the future
  const tradeDate = new Date(trade.trade_date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (tradeDate > today) {
    errors.push('Trade date cannot be in the future');
  }

  // Business rule: Value date must be >= trade date
  if (trade.value_date) {
    const valueDate = new Date(trade.value_date);
    if (valueDate < tradeDate) {
      errors.push('Value date must be on or after trade date');
    }
  }

  // Business rule: Quantity or notional must be provided
  if (!trade.quantity && !trade.notional) {
    errors.push('Either quantity or notional amount must be provided');
  }

  // Business rule: Price validation for certain product types
  if (['Equity', 'FixedIncome'].includes(trade.product_type) && !trade.price) {
    errors.push(`Price is required for ${trade.product_type} trades`);
  }

  // Business rule: ISIN validation for certain products
  if (['Equity', 'FixedIncome'].includes(trade.product_type) &&
      (!trade.instrument?.isin || trade.instrument.isin.length !== 12)) {
    errors.push(`Valid ISIN is required for ${trade.product_type} trades`);
  }

  if (errors.length > 0) {
    throw new ValidationError('Business rule validation failed', {
      business_rule_errors: errors,
    });
  }
}