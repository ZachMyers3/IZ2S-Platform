'use strict';
const http = require('node:http');
const {localUrl} = require('./workspace.cjs');

const HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailers', 'transfer-encoding', 'upgrade', 'host', 'content-length',
]);

function modulePath(reqUrl) {
  const match = /^\/modules\/([a-z0-9][a-z0-9-]{0,79})(\/.*)?$/i.exec(reqUrl.pathname);
  if (!match) return null;
  return {id: match[1], path: match[2] || '/'};
}

async function resolveTarget(root, id, workspace) {
  const tabs = await workspace.list(root);
  const tab = tabs.find(entry => entry.id === id);
  if (!tab) throw Object.assign(Error('Unknown module tab'), {statusCode: 404});
  const target = localUrl(tab.url);
  return {tab, target};
}

function forwardHeaders(req) {
  const headers = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (!value || HOP.has(name.toLowerCase())) continue;
    if (name.toLowerCase() === 'cookie') continue;
    headers[name] = value;
  }
  return headers;
}

function proxyRequest(req, res, {target, path, search}) {
  return new Promise((resolve, reject) => {
    const headers = forwardHeaders(req);
    headers.host = target.host;
    const upstream = http.request({
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || 80,
      method: req.method,
      path: path + (search || ''),
      headers,
    }, upstreamRes => {
      const out = {...upstreamRes.headers};
      delete out['transfer-encoding'];
      res.writeHead(upstreamRes.statusCode || 502, out);
      upstreamRes.pipe(res);
      upstreamRes.on('end', resolve);
      upstreamRes.on('error', reject);
    });
    upstream.on('error', reject);
    req.pipe(upstream);
  });
}

async function handleModuleProxy(req, res, {root, url, workspace = require('./workspace.cjs')}) {
  const route = modulePath(url);
  if (!route) return false;
  const {target} = await resolveTarget(root, route.id, workspace);
  await proxyRequest(req, res, {target, path: route.path, search: url.search});
  return true;
}

module.exports = {modulePath, resolveTarget, handleModuleProxy};
