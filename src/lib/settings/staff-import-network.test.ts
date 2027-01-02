// @vitest-environment node
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createGzip } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import type { FetchLike } from '@/lib/setup/fortytwo';
import { importFetch, importGoogleForm } from './staff-import';

/** The reading of a form against a real server that does not play fair: the sockets, the clock and the decompression are the real ones. */

const FORM = `https://docs.google.com/forms/d/e/${'a'.repeat(40)}/viewform`;
let server: Server | undefined;

/** The platform's own request, sent to the server of the test in the place of Google's. */
async function against(listener: RequestListener): Promise<FetchLike> {
  server = createServer(listener);
  await new Promise<void>((ready) => server!.listen(0, '127.0.0.1', ready));
  const { port } = server.address() as AddressInfo;
  return (_url, init) => importFetch(`http://127.0.0.1:${port}/`, init);
}

afterEach(() => {
  server?.closeAllConnections();
  server?.close();
});

describe('a site that does not play fair', () => {
  it('that answers and never ends is given up within seconds', async () => {
    const fetchFn = await against((_request, response) => {
      response.writeHead(200);
      const drip = setInterval(() => response.write('x'), 100);
      response.on('close', () => clearInterval(drip));
    });
    const started = Date.now();
    expect(await importGoogleForm(FORM, fetchFn)).toBe('unreachable');
    expect(Date.now() - started).toBeLessThan(8000);
  }, 15_000);

  it('that never stops sending is cut at two megabytes, and its line with it', async () => {
    let sent = 0;
    let closed = false;
    const fetchFn = await against((_request, response) => {
      response.writeHead(200);
      const piece = Buffer.alloc(65_536, 'x');
      const push = () => {
        while (!closed && response.write(piece)) sent += piece.length;
      };
      response.on('drain', push);
      response.on('close', () => (closed = true));
      push();
    });
    expect(await importGoogleForm(FORM, fetchFn)).toBe('tooBig');
    await expect.poll(() => closed).toBe(true);
    expect(sent).toBeLessThan(50_000_000);
  }, 15_000);

  it('that sends a small file that unfolds into a gigabyte is cut there too', async () => {
    let closed = false;
    const fetchFn = await against((_request, response) => {
      response.writeHead(200, { 'Content-Encoding': 'gzip' });
      const gzip = createGzip();
      gzip.on('error', () => undefined);
      gzip.pipe(response);
      const zeros = Buffer.alloc(1_048_576);
      let left = 1024;
      const push = () => {
        while (!closed && left > 0 && gzip.write(zeros)) left -= 1;
        if (left === 0) gzip.end();
      };
      gzip.on('drain', push);
      response.on('close', () => (closed = true));
      push();
    });
    const before = process.memoryUsage().rss;
    expect(await importGoogleForm(FORM, fetchFn)).toBe('tooBig');
    expect(process.memoryUsage().rss - before).toBeLessThan(200_000_000);
  }, 15_000);

  it('that sends us to the inside of the network is not followed', async () => {
    let asked = 0;
    const fetchFn = await against((_request, response) => {
      asked += 1;
      response.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' }).end();
    });
    expect(await importGoogleForm(FORM, fetchFn)).toBe('format');
    expect(asked).toBe(1);
  });
});
