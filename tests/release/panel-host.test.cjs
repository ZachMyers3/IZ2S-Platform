'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const panelHost = require('../../core/panel-host.cjs');
const moduleProxy = require('../../core/module-proxy.cjs');

test('resolvePanelHost defaults to loopback', () => {
  const host = panelHost.resolvePanelHost({}, {});
  assert.deepEqual(host, {bindHost: '127.0.0.1', publicHost: '127.0.0.1'});
});

test('resolvePanelHost accepts LAN bind and public host', () => {
  const host = panelHost.resolvePanelHost({
    panelBindHost: '0.0.0.0',
    panelPublicHost: '192.168.1.50',
  }, {});
  assert.deepEqual(host, {bindHost: '0.0.0.0', publicHost: '192.168.1.50'});
});

test('resolvePanelHost prefers environment overrides', () => {
  const host = panelHost.resolvePanelHost({
    panelBindHost: '127.0.0.1',
    panelPublicHost: '',
  }, {
    IZ2S_PANEL_BIND: '192.168.1.50',
    IZ2S_PANEL_PUBLIC_HOST: '192.168.1.50',
  });
  assert.deepEqual(host, {bindHost: '192.168.1.50', publicHost: '192.168.1.50'});
});

test('allowedHosts always includes 127.0.0.1 and the public host', () => {
  const host = {bindHost: '192.168.1.50', publicHost: '192.168.1.50'};
  const hosts = panelHost.allowedHosts(host, 39540);
  assert.equal(hosts.has('127.0.0.1:39540'), true);
  assert.equal(hosts.has('192.168.1.50:39540'), true);
  assert.equal(hosts.has('10.0.0.1:39540'), false);
});

test('rewriteModuleUrl keeps the module fragment and uses the public origin', () => {
  const rewritten = panelHost.rewriteModuleUrl({
    id: 'ftp-files',
    title: 'Super File Bros.',
    url: 'http://127.0.0.1:41234/#abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
  }, {publicHost: '192.168.1.50'}, 39540);
  assert.equal(
    rewritten.url,
    'http://192.168.1.50:39540/modules/ftp-files/#abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
  );
  assert.match(rewritten.loopbackUrl, /^http:\/\/127\.0\.0\.1:41234\//);
});

test('panelAuthorized accepts the header or cookie', () => {
  const token = 'a'.repeat(48);
  assert.equal(panelHost.panelAuthorized({headers: {'x-iz-key': token}}, token), true);
  assert.equal(panelHost.panelAuthorized({headers: {cookie: 'iz-panel-key=' + token}}, token), true);
  assert.equal(panelHost.panelAuthorized({headers: {}}, token), false);
});

test('module proxy requires a matching workspace tab and forwards the path', async () => {
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, {'content-type': 'text/plain'});
    res.end(req.url);
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const port = upstream.address().port;
  const workspace = {
    list: async () => [{id: 'demo', url: 'http://127.0.0.1:' + port + '/#token'}],
  };
  const req = new http.IncomingMessage();
  req.method = 'GET';
  req.url = '/modules/demo/api/status?x=1';
  req.headers = {host: '192.168.1.50:39540', 'x-iz-key': 'a'.repeat(48)};
  let statusCode = 0;
  let body = '';
  const res = {
    writeHead(code) { statusCode = code; },
    end(chunk) { body += chunk || ''; },
    destroyed: false,
    writableEnded: false,
  };
  // Use the real proxy against the temporary upstream.
  await new Promise((resolve, reject) => {
    const server = http.createServer(async (incoming, outgoing) => {
      try {
        const url = new URL(incoming.url, 'http://192.168.1.50:39540');
        const handled = await moduleProxy.handleModuleProxy(incoming, outgoing, {
          root: process.cwd(),
          url,
          workspace,
        });
        assert.equal(handled, true);
      } catch (error) {
        reject(error);
      }
    });
    server.listen(0, '127.0.0.1', async () => {
      try {
        const proxyPort = server.address().port;
        const response = await fetch('http://127.0.0.1:' + proxyPort + '/modules/demo/api/status?x=1');
        assert.equal(response.status, 200);
        assert.equal(await response.text(), '/api/status?x=1');
        server.close();
        upstream.close();
        resolve();
      } catch (error) {
        server.close();
        upstream.close();
        reject(error);
      }
    });
  });
  assert.equal(statusCode, 0);
  assert.equal(body, '');
});

function request(port, {method = 'GET', path = '/', headers = {}, body} = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({hostname: '127.0.0.1', port, method, path, headers}, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({status: res.statusCode, body: Buffer.concat(chunks).toString()}));
    });
    req.on('error', reject);
    if (body !== undefined) req.end(body);
    else req.end();
  });
}

test('createWindowServer rejects an unknown Host header and accepts LAN plus loopback', async () => {
  const {createWindowServer} = require('../../panel/http.cjs');
  const manager = {
    preview: true,
    refresh: async () => {},
    snapshot: async () => ({history: [], connected: false}),
    hardStop: async () => ({ok: true}),
    stop: async () => ({ok: true}),
    setupReport: async () => '',
    historyLog: async () => [],
    configureLaunch: async () => ({ok: true}),
    configureBootMode: async () => ({ok: true}),
    prepareBootModes: async () => ({ok: true}),
    installOfficialKaihen: async () => ({ok: true}),
    configureConnection: async () => ({ok: true}),
    iz2scivAction: async () => ({ok: true}),
    loadPackages: async () => {},
    unloadPackages: async () => {},
    refreshSdInventory: async () => ({ok: true}),
    remove: async () => {},
    dismiss() {},
  };
  const host = {bindHost: '127.0.0.1', publicHost: '192.168.1.50'};
  const window = await createWindowServer({
    root: require('node:path').resolve(__dirname, '../..'),
    manager,
    port: 0,
    token: 'b'.repeat(48),
    host,
    workspace: {visible: async () => [], list: async () => [], register: async () => ({}), stop: async () => ({ok: true})},
  });
  try {
    const port = window.server.address().port;
    const denied = await request(port, {path: '/health', headers: {Host: 'evil.example:' + port}});
    assert.equal(denied.status, 403);

    const loopback = await request(port, {path: '/health', headers: {Host: '127.0.0.1:' + port}});
    assert.equal(loopback.status, 200);

    const lan = await request(port, {path: '/health', headers: {Host: '192.168.1.50:' + port}});
    assert.equal(lan.status, 200);

    const badOrigin = await request(port, {
      method: 'POST',
      path: '/api/check',
      headers: {
        Host: '192.168.1.50:' + port,
        Origin: 'http://evil.example:' + port,
        'content-type': 'application/json',
        'x-iz-key': 'b'.repeat(48),
      },
      body: '{}',
    });
    assert.equal(badOrigin.status, 403);

    const proxyDenied = await request(port, {
      path: '/modules/demo/',
      headers: {Host: '192.168.1.50:' + port},
    });
    assert.equal(proxyDenied.status, 403);
  } finally {
    await window.close();
  }
});
