const http = require('http');

// Test trade data
const testTrade = {
  source_id: 'TEST_SYSTEM',
  source_message_id: 'TEST_001_20250927_001',
  deal_id: 'TEST_DEAL_001',
  product_type: 'FX',
  direction: 'Buy',
  quantity: 1000000,
  notional: 1000000,
  price: 1.0850,
  currency: 'EUR',
  trade_date: '2025-09-26',
  value_date: '2025-09-29',
  parties: {
    counterparty_lei: '549300TEST1234567890',
    counterparty_name: 'Test Bank AG',
    executing_party_lei: '549300EFGH1234567890'
  },
  accounts: {
    client_account: 'CLI_TEST_EUR',
    house_account: 'HSE_FX_EUR'
  },
  venue: 'TEST_VENUE',
  trader: 'test.trader',
  booking_system: 'TEST_SYSTEM',
  instrument: {
    symbol: 'EURUSD',
    description: 'EUR/USD Spot Test'
  },
  executed_at: new Date().toISOString()
};

async function testIngestionAPI() {
  console.log('🧪 Testing Trade Confirmation Platform - Ingestion API');
  console.log('='.repeat(60));

  try {
    // Test 1: Health Check
    console.log('\n1. Testing health endpoint...');
    const healthResponse = await makeRequest('GET', '/health');
    console.log('✅ Health check:', healthResponse.status);

    // Test 2: Create Trade
    console.log('\n2. Testing trade creation...');
    const createResponse = await makeRequest('POST', '/api/v1/trades', testTrade, {
      'x-api-key': 'test_key_000',
      'Content-Type': 'application/json'
    });

    if (createResponse.success) {
      console.log('✅ Trade created successfully!');
      console.log('   Trade ID:', createResponse.data.trade_id);
      console.log('   Status:', createResponse.data.status);

      // Test 3: Get Trade
      console.log('\n3. Testing trade retrieval...');
      const getResponse = await makeRequest('GET', `/api/v1/trades/${createResponse.data.trade_id}`, null, {
        'x-api-key': 'test_key_000'
      });

      if (getResponse.success) {
        console.log('✅ Trade retrieved successfully!');
        console.log('   Product Type:', getResponse.data.product_type);
        console.log('   Direction:', getResponse.data.direction);
        console.log('   Currency:', getResponse.data.currency);
        console.log('   Counterparty:', getResponse.data.parties.counterparty_name);
      } else {
        console.log('❌ Trade retrieval failed:', getResponse.error);
      }
    } else {
      console.log('❌ Trade creation failed:', createResponse.error);
    }

    console.log('\n🎉 Testing completed successfully!');
    console.log('='.repeat(60));

  } catch (error) {
    console.error('\n❌ Test failed with error:', error.message);
    console.log('Make sure the ingestion API is running on port 3001');
    console.log('You can start it with: cd apps/ingestion-api && npm run dev');
  }
}

function makeRequest(method, path, data = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: 3001,
      path: path,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        ...headers
      }
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });

      res.on('end', () => {
        try {
          const jsonResponse = JSON.parse(body);
          resolve(jsonResponse);
        } catch (e) {
          resolve({ success: false, error: 'Invalid JSON response' });
        }
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    if (data) {
      req.write(JSON.stringify(data));
    }

    req.end();
  });
}

// Run the test
testIngestionAPI();