/**
 * The command that builds the image from this folder, which is what copies `bde.config.yml` into it. Only a platform
 * driven by files (before the installer) needs it: the published image carries the template, not somebody's settings.
 */
export const REBUILD_COMMAND =
  'docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build';

/** The command that starts the published image, the one of docker-compose.yml. */
export const START_COMMAND = 'docker compose up -d';

/**
 * The command that starts THIS platform again, from what the compose files told its container; null when neither did (`docker run`,
 * `npm run dev`). The two are not interchangeable: `docker compose up -d` on a platform built from the folder starts the published
 * image instead, which can be older than the database and then refuses it.
 */
export function startCommand(env: Record<string, string | undefined> = process.env): string | null {
  if (env.BDE_IMAGE_SOURCE === 'local') return REBUILD_COMMAND;
  return env.BDE_STACK ? START_COMMAND : null;
}
