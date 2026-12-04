'use strict';
const net = require('node:net');

function normalizeHost(value, label) {
  const host = String(value || '').trim();
  if (!host) throw Error(label + ' is required');
  if (host.includes('/') || host.includes('\\') || host.includes(' ') || host.includes(':'))
    throw Error(label + ' must be a hostname or IPv4 address without a port');
  if (host === '0.0.0.0' || host === '127.0.0.1' || host === 'localhost') return host === 'localhost' ? '127.0.0.1' : host;
  if (net.isIPv4(host)) return host;
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(host))
    return host.toLowerCase();
  throw Error(label + ' must be a hostname, IPv4 address, 127.0.0.1 or 0.0.0.0');
}

function resolvePanelHost(settings = {}, env = process.env) {
  const bindHost = normalizeHost(
    env.IZ2S_PANEL_BIND || settings.panelBindHost || '127.0.0.1',
    'panelBindHost',
  );
  const configuredPublic = String(env.IZ2S_PANEL_PUBLIC_HOST || settings.panelPublicHost || '').trim();
  const publicHost = configuredPublic
    ? normalizeHost(configuredPublic, 'panelPublicHost')
    : bindHost === '0.0.0.0'
      ? '127.0.0.1'
      : bindHost;
  if (publicHost === '0.0.0.0')
    throw Error('panelPublicHost cannot be 0.0.0.0; set a reachable LAN address');
  return {bindHost, publicHost};
}

function hostHeader(hostname, port) {
  return hostname + ':' + port;
}

function originFor(hostname, port) {
  return 'http://' + hostname + ':' + port;
}

function allowedHosts({bindHost, publicHost}, port) {
  const hosts = new Set([hostHeader('127.0.0.1', port), hostHeader(publicHost, port)]);
  if (bindHost !== '0.0.0.0' && bindHost !== '127.0.0.1')
    hosts.add(hostHeader(bindHost, port));
  return hosts;
}

function allowedOrigins(hosts, port) {
  return new Set([...hosts].map(value => 'http://' + value));
}

function isAllowedPanelHostname(hostname, {bindHost, publicHost}) {
  const host = String(hostname || '').toLowerCase();
  if (host === '127.0.0.1' || host === publicHost.toLowerCase()) return true;
  if (bindHost !== '0.0.0.0' && host === bindHost.toLowerCase()) return true;
  return false;
}

function panelUrl({publicHost}, port, token) {
  return originFor(publicHost, port) + '/#' + token;
}

function rewriteModuleUrl(tab, {publicHost}, port) {
  if (!tab?.id || !tab.url) return tab;
  const local = new URL(tab.url);
  if (local.hostname !== '127.0.0.1') return tab;
  const path = '/modules/' + encodeURIComponent(tab.id) + '/';
  return {...tab, url: originFor(publicHost, port) + path + local.search + local.hash, loopbackUrl: tab.url};
}

function rewriteModuleTabs(tabs, host, port) {
  return (tabs || []).map(tab => rewriteModuleUrl(tab, host, port));
}

function parsePanelCookie(header, name = 'iz-panel-key') {
  if (!header) return '';
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (key !== name) continue;
    return decodeURIComponent(part.slice(index + 1).trim());
  }
  return '';
}

function panelAuthorized(req, token) {
  if (req.headers['x-iz-key'] === token) return true;
  return parsePanelCookie(req.headers.cookie) === token;
}

module.exports = {
  resolvePanelHost,
  hostHeader,
  originFor,
  allowedHosts,
  allowedOrigins,
  isAllowedPanelHostname,
  panelUrl,
  rewriteModuleUrl,
  rewriteModuleTabs,
  parsePanelCookie,
  panelAuthorized,
};
