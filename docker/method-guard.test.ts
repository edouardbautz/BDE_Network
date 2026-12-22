// @vitest-environment node
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The guard runs in the real server's process, so it is played in one: a child process loads it with `--require` and starts an
 * ordinary HTTP server, as Next.js does (`http.createServer(listener)`), that answers "reached" to anything that gets through.
 */
const GUARD = join(process.cwd(), 'docker', 'method-guard.cjs');
const SERVER = `
  const http = require('node:http');
  const server = http.createServer((request, response) => { response.end('reached ' + request.method); });
  server.listen(0, '127.0.0.1', () => console.log('port ' + server.address().port));
`;

let port = 0;
let child: ReturnType<typeof spawn> | undefined;

beforeAll(async () => {
  child = spawn(process.execPath, ['--require', GUARD, '-e', SERVER], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  port = await new Promise<number>((resolve, reject) => {
    child!.stdout!.on('data', (chunk: Buffer) => {
      const match = /port (\d+)/.exec(String(chunk));
      if (match) resolve(Number(match[1]));
    });
    child!.on('error', reject);
    child!.on('exit', (code) => reject(new Error(`the server stopped (${code})`)));
  });
});

afterAll(() => {
  child?.removeAllListeners('exit');
  child?.kill();
});

function send(
  method: string,
): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((resolve, reject) => {
    const call = request({ host: '127.0.0.1', port, method, path: '/x' }, (response) => {
      let body = '';
      response.on('data', (chunk) => (body += chunk));
      response.on('end', () =>
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body }),
      );
    });
    call.on('error', reject);
    call.end();
  });
}

describe('the method guard', () => {
  it.each(['TRACE', 'PROPFIND', 'MKCOL'])(
    'answers %s with a 405 that says what is allowed, and the server never sees it',
    async (method) => {
      const answer = await send(method);
      expect(answer.status).toBe(405);
      expect(answer.headers.allow).toBe('GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
      expect(answer.headers['x-content-type-options']).toBe('nosniff');
      expect(answer.headers['cache-control']).toBe('no-store');
      expect(answer.body).not.toContain('reached');
    },
  );

  it.each(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])(
    'leaves %s to the server',
    async (method) => {
      const answer = await send(method);
      expect(answer.status).toBe(200);
      expect(answer.body).toBe(`reached ${method}`);
    },
  );

  it('leaves HEAD to the server', async () => {
    expect((await send('HEAD')).status).toBe(200);
  });
});

describe('where the guard is wired', () => {
  it('is copied into the image and loaded by the command that starts the application', () => {
    const dockerfile = readFileSync(join(process.cwd(), 'Dockerfile'), 'utf8')
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n');
    expect(dockerfile).toMatch(/COPY [^\n]*docker\/method-guard\.cjs[^\n]* \/opt\/start\//);
    const start = readFileSync(join(process.cwd(), 'docker', 'start.mjs'), 'utf8');
    expect(start).toContain("args: ['--require', '/opt/start/method-guard.cjs', 'server.js']");
  });
});
