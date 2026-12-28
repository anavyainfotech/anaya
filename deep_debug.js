// Deep debug test — simulates exact browser widget payload
const https = require('https');

function testChat(label, payload) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const req = https.request('https://anaya-six.vercel.app/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        'Origin': 'https://www.anavyainfotech.com',
        'Referer': 'https://www.anavyainfotech.com/',
      }
    }, (res) => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          console.log(`\n=== ${label} ===`);
          console.log('Status:', res.statusCode);
          console.log('session_id:', json.session_id);
          console.log('_dbDebug:', JSON.stringify(json._dbDebug, null, 2));
          resolve(json);
        } catch(e) {
          console.log(`\n=== ${label} ===`);
          console.log('Status:', res.statusCode);
          console.log('RAW body:', body.slice(0, 500));
          resolve(null);
        }
      });
    });
    req.on('error', e => { console.error(label, 'ERROR:', e.message); reject(e); });
    req.write(data);
    req.end();
  });
}

async function run() {
  const sessionId = 'sess_deepdebug_' + Date.now();

  // Test 1: First message (INSERT path)
  const r1 = await testChat('TEST 1: First message (INSERT)', {
    messages: [{ role: 'user', content: 'deep debug test message' }],
    message: 'deep debug test message',
    session_id: sessionId,
    domain: 'anavyainfotech.com',
    page_visited: 'https://www.anavyainfotech.com/'
  });

  // Test 2: Follow-up message (UPDATE path) — same session_id
  if (r1) {
    const r2 = await testChat('TEST 2: Follow-up message (UPDATE)', {
      messages: [
        { role: 'user', content: 'deep debug test message' },
        { role: 'assistant', content: r1.reply },
        { role: 'user', content: 'second message for update test' }
      ],
      message: 'second message for update test',
      session_id: sessionId,
      domain: 'anavyainfotech.com',
      page_visited: 'https://www.anavyainfotech.com/'
    });
  }

  // Test 3: No session_id (server generates one)
  await testChat('TEST 3: No session_id sent', {
    messages: [{ role: 'user', content: 'test without session id' }],
    domain: 'anavyainfotech.com'
  });

  // Test 4: Via www.anavyainfotech.com rewrite proxy
  await new Promise((resolve, reject) => {
    const data = JSON.stringify({
      messages: [{ role: 'user', content: 'rewrite proxy test' }],
      domain: 'anavyainfotech.com',
      session_id: 'sess_proxy_test_' + Date.now()
    });
    const req = https.request('https://www.anavyainfotech.com/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      }
    }, (res) => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          console.log('\n=== TEST 4: Via anavyainfotech.com rewrite proxy ===');
          console.log('Status:', res.statusCode);
          console.log('session_id:', json.session_id);
          console.log('_dbDebug:', JSON.stringify(json._dbDebug, null, 2));
        } catch(e) {
          console.log('\n=== TEST 4: Via proxy ===');
          console.log('Status:', res.statusCode);
          console.log('RAW body:', body.slice(0, 500));
        }
        resolve();
      });
    });
    req.on('error', e => { console.error('TEST 4 ERROR:', e.message); resolve(); });
    req.write(data);
    req.end();
  });
}

run().catch(console.error);
