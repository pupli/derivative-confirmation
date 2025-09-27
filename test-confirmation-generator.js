const http = require('http');

// Test confirmation generation request
const testConfirmationRequest = {
  trade_id: 'd283c980-9992-406b-9d10-62340fb8f967', // Use the trade ID from our previous test
  channel: 'Portal',
  format: 'PDF',
  recipient: {
    client_id: 'CLI_TEST_001',
    contact_info: {
      email: 'test@testbank.com'
    },
    preferences: {
      preferred_channel: 'Portal',
      backup_channel: 'Email'
    }
  },
  metadata: {
    correlation_id: 'test_correlation_001',
    regulatory_flags: ['EMIR', 'MiFID_II']
  }
};

async function testConfirmationGenerator() {
  console.log('🧪 Testing Trade Confirmation Platform - Confirmation Generator');
  console.log('='.repeat(70));

  try {
    // Test 1: Health Check
    console.log('\n1. Testing health endpoint...');
    const healthResponse = await makeRequest('GET', '/health', null, {}, 3002);
    console.log('✅ Health check:', healthResponse.status);

    // Test 2: Generate Confirmation
    console.log('\n2. Testing confirmation generation...');
    const generateResponse = await makeRequest('POST', '/api/v1/confirmations', testConfirmationRequest, {
      'x-api-key': 'test_key_000',
      'Content-Type': 'application/json'
    }, 3002);

    if (generateResponse.success) {
      console.log('✅ Confirmation generated successfully!');
      console.log('   Confirmation ID:', generateResponse.data.conf_id);
      console.log('   Trade ID:', generateResponse.data.trade_id);
      console.log('   Channel:', generateResponse.data.channel);
      console.log('   Format:', generateResponse.data.format);
      console.log('   Status:', generateResponse.data.delivery_status);
      console.log('   Payload URI:', generateResponse.data.payload_uri);

      // Test 3: Get Confirmation
      console.log('\n3. Testing confirmation retrieval...');
      const getResponse = await makeRequest('GET', `/api/v1/confirmations/${generateResponse.data.conf_id}`, null, {
        'x-api-key': 'test_key_000'
      }, 3002);

      if (getResponse.success) {
        console.log('✅ Confirmation retrieved successfully!');
        console.log('   Channel:', getResponse.data.channel);
        console.log('   Format:', getResponse.data.format);
        console.log('   Template:', getResponse.data.template_id);
        console.log('   Client ID:', getResponse.data.recipient.client_id);
      } else {
        console.log('❌ Confirmation retrieval failed:', getResponse.error);
      }

      // Test 4: Get Confirmations by Trade ID
      console.log('\n4. Testing confirmations by trade ID...');
      const tradeConfirmationsResponse = await makeRequest('GET', `/api/v1/confirmations/trade/${generateResponse.data.trade_id}`, null, {
        'x-api-key': 'test_key_000'
      }, 3002);

      if (tradeConfirmationsResponse.success) {
        console.log('✅ Trade confirmations retrieved successfully!');
        console.log('   Count:', tradeConfirmationsResponse.data.count);
        console.log('   Trade ID:', tradeConfirmationsResponse.data.trade_id);
      } else {
        console.log('❌ Trade confirmations retrieval failed:', tradeConfirmationsResponse.error);
      }

    } else {
      console.log('❌ Confirmation generation failed:', generateResponse.error);
    }

    console.log('\n🎉 Testing completed successfully!');
    console.log('='.repeat(70));

  } catch (error) {
    console.error('\n❌ Test failed with error:', error.message);
    console.log('Make sure the confirmation generator is running on port 3002');
    console.log('You can start it with: cd apps/confirmation-generator && npm run dev');
  }
}

function makeRequest(method, path, data = null, headers = {}, port = 3002) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: port,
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
          resolve({ success: false, error: 'Invalid JSON response', raw_body: body });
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
testConfirmationGenerator();