// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'js-yaml';
import { describe, expect, it } from 'vitest';

/** What a copy of `.env.example` and the development compose file give to somebody who changed nothing (audit of v1.6.0). */
const read = (name: string) => readFileSync(join(process.cwd(), name), 'utf8');

describe('.env.example', () => {
  it('leaves the database password empty, so that the platform makes a strong one (a placeholder was accepted as a real password)', () => {
    expect(read('.env.example')).toMatch(/^POSTGRES_PASSWORD=$/m);
    expect(read('.env.example')).not.toMatch(/change-me/);
  });
});

describe('docker-compose.dev.yml', () => {
  const compose = load(read('docker-compose.dev.yml')) as {
    services: Record<
      string,
      { image?: string; ports?: string[]; environment?: Record<string, string> }
    >;
  };

  it('publishes nothing on every interface: the development server and its database are for this computer only', () => {
    for (const [name, service] of Object.entries(compose.services)) {
      for (const port of service.ports ?? []) {
        expect(port, `${name}: ${port}`).toMatch(/^127\.0\.0\.1:/);
      }
    }
  });

  it('names the version of every image: a tag that floats changes what a developer runs without a commit', () => {
    for (const [name, service] of Object.entries(compose.services)) {
      expect(service.image, name).toMatch(/:v?\d/);
    }
  });

  it('still starts with an empty password in .env (the database of the developer has its own)', () => {
    expect(compose.services.postgres!.environment!.POSTGRES_PASSWORD).toMatch(/:-bde-dev\}/);
    expect(compose.services.app!.environment!.DATABASE_URL).toMatch(/:-bde-dev\}/);
  });
});
