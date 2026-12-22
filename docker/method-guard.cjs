'use strict';

/**
 * Loaded before the application's server (`node --require /opt/start/method-guard.cjs server.js`, docker/start.mjs).
 *
 * Next.js cannot build a request for a method such as TRACE: it fails with a 500, a stack trace in the logs and none of the platform's
 * headers, for anybody who asks, signed in or not (audit of v1.6.0). That happens before the proxy of the application (src/proxy.ts) is
 * given the request, so it can only be answered below it: here, on the HTTP server itself, before any listener sees the request.
 * A method the platform does not answer is a 405 that says which ones it does.
 */

// A preload that Node.js loads as CommonJS: it is the way a file is loaded before the server's own code.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const http = require('node:http');

const ALLOWED = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

function answer(response) {
  const body = 'Method Not Allowed';
  response.writeHead(405, {
    Allow: ALLOWED.join(', '),
    'Cache-Control': 'no-store',
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(Buffer.byteLength(body)),
    'X-Content-Type-Options': 'nosniff',
    Connection: 'close',
  });
  response.end(body);
}

const emit = http.Server.prototype.emit;

http.Server.prototype.emit = function guarded(event, request, response, ...rest) {
  if (event === 'request' && request && !ALLOWED.includes(request.method)) {
    answer(response);
    return true;
  }
  return emit.call(this, event, request, response, ...rest);
};

module.exports = { ALLOWED };
