# Manual Testing Commands for Trade Confirmation Platform

## Prerequisites
The ingestion API should be running on port 3001. Start it with:
```bash
cd apps/ingestion-api && npm run dev
```

## 1. Health Check
```bash
curl -X GET http://localhost:3001/health
```

## 2. Create a New Trade
```bash
curl -X POST http://localhost:3001/api/v1/trades \
  -H "Content-Type: application/json" \
  -H "x-api-key: test_key_000" \
  -d '{
    "source_id": "MANUAL_TEST",
    "source_message_id": "MANUAL_001_20250927_001",
    "deal_id": "MANUAL_DEAL_001",
    "product_type": "FX",
    "direction": "Buy",
    "quantity": 1000000,
    "notional": 1000000,
    "price": 1.0850,
    "currency": "EUR",
    "trade_date": "2025-09-26",
    "value_date": "2025-09-29",
    "parties": {
      "counterparty_lei": "549300MANUAL123456789",
      "counterparty_name": "Manual Test Bank",
      "executing_party_lei": "549300EFGH1234567890"
    },
    "accounts": {
      "client_account": "CLI_MANUAL_EUR",
      "house_account": "HSE_FX_EUR"
    },
    "venue": "MANUAL_VENUE",
    "trader": "manual.tester",
    "booking_system": "MANUAL_SYSTEM",
    "instrument": {
      "symbol": "EURUSD",
      "description": "EUR/USD Spot Manual Test"
    },
    "executed_at": "2025-09-27T10:00:00.000Z"
  }'
```

## 3. Get Trade by ID (replace TRADE_ID with actual ID from step 2)
```bash
curl -X GET http://localhost:3001/api/v1/trades/YOUR_TRADE_ID_HERE \
  -H "x-api-key: test_key_000"
```

## 4. Update Trade Status
```bash
curl -X PUT http://localhost:3001/api/v1/trades/YOUR_TRADE_ID_HERE/status \
  -H "Content-Type: application/json" \
  -H "x-api-key: test_key_000" \
  -d '{
    "status": "Confirmed",
    "reason": "Manual confirmation for testing"
  }'
```

## 5. Test Invalid API Key (should fail)
```bash
curl -X GET http://localhost:3001/api/v1/trades/any-id \
  -H "x-api-key: invalid_key"
```

## 6. Test Validation Error (future trade date)
```bash
curl -X POST http://localhost:3001/api/v1/trades \
  -H "Content-Type: application/json" \
  -H "x-api-key: test_key_000" \
  -d '{
    "source_id": "VALIDATION_TEST",
    "source_message_id": "VAL_001",
    "product_type": "FX",
    "direction": "Buy",
    "currency": "EUR",
    "trade_date": "2025-12-31",
    "parties": {
      "counterparty_lei": "549300TEST1234567890",
      "counterparty_name": "Test Bank"
    },
    "executed_at": "2025-09-27T10:00:00.000Z"
  }'
```

## 7. Batch Trade Creation
```bash
curl -X POST http://localhost:3001/api/v1/trades/batch \
  -H "Content-Type: application/json" \
  -H "x-api-key: test_key_000" \
  -d '{
    "trades": [
      {
        "source_id": "BATCH_TEST",
        "source_message_id": "BATCH_001",
        "product_type": "Equity",
        "direction": "Buy",
        "quantity": 1000,
        "price": 150.50,
        "currency": "USD",
        "trade_date": "2025-09-26",
        "parties": {
          "counterparty_lei": "549300BATCH123456789",
          "counterparty_name": "Batch Test Client"
        },
        "instrument": {
          "isin": "US0378331005",
          "symbol": "AAPL",
          "description": "Apple Inc."
        },
        "executed_at": "2025-09-27T10:00:00.000Z"
      },
      {
        "source_id": "BATCH_TEST",
        "source_message_id": "BATCH_002",
        "product_type": "FX",
        "direction": "Sell",
        "quantity": 500000,
        "price": 1.0820,
        "currency": "EUR",
        "trade_date": "2025-09-26",
        "parties": {
          "counterparty_lei": "549300BATCH123456789",
          "counterparty_name": "Batch Test Client"
        },
        "executed_at": "2025-09-27T10:00:00.000Z"
      }
    ]
  }'
```

## Available API Keys for Testing
- `test_key_000` - Test System
- `murex_prod_key_123` - Murex Production
- `calypso_prod_key_456` - Calypso Production
- `oms_prod_key_789` - OMS Production

## Expected Responses

### Successful Trade Creation:
```json
{
  "success": true,
  "data": {
    "trade_id": "uuid-here",
    "status": "Pending",
    "version": 1,
    "created_at": "2025-09-27T..."
  }
}
```

### Health Check:
```json
{
  "status": "healthy",
  "service": "ingestion-api",
  "checks": {
    "database": {"status": "healthy"},
    "memory": {"status": "healthy"},
    "uptime": {"status": "healthy"}
  }
}
```

### Error Response:
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Business rule validation failed",
    "details": {...}
  }
}
```