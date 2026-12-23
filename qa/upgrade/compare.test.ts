import { describe, expect, it } from 'vitest';
import {
  archiveProblems,
  diffCounts,
  diffBoxes,
  diffFeeds,
  diffRoles,
  migratedPermissions,
  parseFeed,
  rewriteProblems,
  sameCounts,
  tickedBoxes,
  type ArchiveFacts,
} from './compare';

const ics = (...events: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR', ''].join('\r\n');
const event = (uid: string, start: string, summary: string, extra: string[] = []) =>
  [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    'DTSTAMP:20261021T100000Z',
    `DTSTART:${start}`,
    `SUMMARY:${summary}`,
    ...extra,
    'END:VEVENT',
  ].join('\r\n');

describe('parseFeed', () => {
  it('reads the events, unfolds long lines, and ignores what the moment of the request writes', () => {
    const events = parseFeed(
      ics(
        event('a@x', '20270302T180000Z', 'Soirée', ['DESCRIPTION:une ligne très', ' longue']),
        event('b@x', '20270309T180000Z', 'Autre'),
      ),
    );
    expect(events.map((e) => e.uid)).toEqual(['a@x', 'b@x']);
    expect(events[0]?.properties.DESCRIPTION).toBe('une ligne très' + 'longue');
    expect(events[0]?.properties.DTSTAMP).toBeUndefined();
  });

  it('keeps the parameters of a property in its name', () => {
    const [first] = parseFeed(
      ics(event('a@x', '', 'S', ['DTSTART;TZID=Europe/Paris:20270302T190000'])),
    );
    expect(first?.properties['DTSTART;TZID=Europe/Paris']).toBe('20270302T190000');
  });
});

describe('diffFeeds', () => {
  const before = parseFeed(
    ics(event('a@x', '20270302T180000Z', 'A'), event('b@x', '20270309T180000Z', 'B')),
  );

  it('finds nothing between two files of the same data, whatever the stamp says', () => {
    const after = parseFeed(
      ics(event('b@x', '20270309T180000Z', 'B'), event('a@x', '20270302T180000Z', 'A')).replace(
        /20261021T100000Z/g,
        '20261022T090000Z',
      ),
    );
    expect(diffFeeds(before, after)).toEqual([]);
  });

  it('sees an event that is gone, a new one, and one that moved', () => {
    const after = parseFeed(
      ics(event('a@x', '20270302T190000Z', 'A'), event('c@x', '20270316T180000Z', 'C')),
    );
    const problems = diffFeeds(before, after);
    expect(problems.join('\n')).toMatch(/changed: a@x DTSTART/);
    expect(problems.join('\n')).toMatch(/gone: b@x/);
    expect(problems.join('\n')).toMatch(/new: c@x/);
  });
});

describe('migratedPermissions', () => {
  it('turns events.manage into validating, proposing and viewing, sorted, and touches nothing else', () => {
    expect(migratedPermissions(['members.manage', 'events.manage', 'events.view'])).toEqual([
      'events.propose',
      'events.validate',
      'events.view',
      'members.manage',
    ]);
  });

  it('leaves a role without events.manage as it is', () => {
    expect(migratedPermissions(['events.view'])).toEqual(['events.view']);
    expect(migratedPermissions([])).toEqual([]);
  });
});

describe('diffRoles', () => {
  const before = [
    { name: 'Trésorier', permissions: ['events.view', 'events.manage'] },
    { name: 'Lecteur', permissions: ['events.view'] },
  ];

  it('accepts exactly the conversion', () => {
    const after = [
      { name: 'Trésorier', permissions: ['events.view', 'events.propose', 'events.validate'] },
      { name: 'Lecteur', permissions: ['events.view'] },
    ];
    expect(diffRoles(before, after)).toEqual([]);
  });

  it('sees a role that lost a right, kept the old key, vanished or appeared', () => {
    const after = [
      { name: 'Trésorier', permissions: ['events.view', 'events.manage'] },
      { name: 'Nouveau', permissions: [] },
    ];
    const problems = diffRoles(before, after).join('\n');
    expect(problems).toMatch(/role Trésorier: expected/);
    expect(problems).toMatch(/role gone: Lecteur/);
    expect(problems).toMatch(/role appeared: Nouveau/);
  });
});

describe('diffCounts and sameCounts', () => {
  it('lets the audit log grow and nothing else', () => {
    expect(diffCounts({ User: 6, AuditLog: 3 }, { User: 6, AuditLog: 4 })).toEqual([]);
    expect(diffCounts({ User: 6 }, { User: 7 }).join()).toMatch(/rows appeared/);
  });

  it('sees a row lost and a table gone', () => {
    expect(diffCounts({ Event: 6 }, { Event: 5 }).join()).toMatch(/6 rows before, 5 after/);
    expect(diffCounts({ Event: 6 }, {}).join()).toMatch(/the table is gone/);
  });

  it('is strict after a restore', () => {
    expect(sameCounts({ AuditLog: 3 }, { AuditLog: 4 }).length).toBe(1);
    expect(sameCounts({ AuditLog: 3 }, { AuditLog: 3 })).toEqual([]);
  });
});

describe('tickedBoxes and diffBoxes: where each notification goes, as the page draws it', () => {
  const page = `
    <button aria-pressed="true">Elsewhere</button>
    <div role="group" aria-label="Where to send: Event confirmed" class="x">
      <button type="button" aria-pressed="true" class="x"><svg aria-hidden="true"><path d="M1"></path></svg>Discord</button>
      <button type="button" aria-pressed="false">Slack</button></div>
    <div aria-label="Where to send: Request &#x27;approved&#x27;" role="group"><button class="x" aria-pressed="true">E-mail</button></div>
    <div role="group" aria-label="Where to send: Member removed"><button aria-pressed="false">Discord</button></div>`;

  it('lists the channels that are on, by notification, sorted, and nothing else', () => {
    expect(tickedBoxes(page)).toEqual(['Event confirmed — Discord', "Request 'approved' — E-mail"]);
  });

  it('is empty when nothing is sent, or when there is no such page', () => {
    expect(
      tickedBoxes(
        '<div aria-label="Where to send: a"><button aria-pressed="false">b</button></div>',
      ),
    ).toEqual([]);
    expect(tickedBoxes('<p>nothing</p>')).toEqual([]);
  });

  it('says what is missing and what ticked itself', () => {
    expect(diffBoxes(['a', 'b'], ['b', 'a'])).toEqual([]);
    expect(diffBoxes(['a', 'b'], ['b', 'c'])).toEqual(['not ticked: a', 'ticked by itself: c']);
  });
});

describe('an automatic backup', () => {
  const sum = (digit: string) => digit.repeat(64);
  const files = {
    'database.sql': { bytes: 10, sha256: sum('a') },
    'logo.tar': { bytes: 20, sha256: sum('b') },
  };
  const archive = (
    members: ArchiveFacts['members'],
    listed: ArchiveFacts['members'] = files,
    secrets = false,
  ): ArchiveFacts => ({
    name: 'bde-auto-2026-12-20_02-11-00Z.tar.gz',
    file: '600 1001 1',
    members: { ...members, 'manifest.json': { bytes: 1, sha256: sum('f') } },
    manifest: JSON.stringify({
      format: 1,
      createdAt: '2026-12-20T02:11:00Z',
      secrets,
      logo: true,
      files: listed,
    }),
  });
  const keys = { 'secrets.tar': { bytes: 5, sha256: sum('c') } };

  it('is right when it holds what its manifest lists, and no key', () => {
    expect(archiveProblems(archive(files))).toEqual([]);
  });

  it('is wrong with the keys in it, in the manifest, or both', () => {
    expect(archiveProblems(archive({ ...files, ...keys }))).toEqual([
      'it holds the keys',
      'secrets.tar is not in the manifest',
    ]);
    expect(archiveProblems(archive(files, files, true))).toEqual(['its manifest lists the keys']);
    expect(archiveProblems(archive(files, { ...files, ...keys }))).toEqual([
      'its manifest lists the keys',
      'secrets.tar is missing',
    ]);
  });

  it('is wrong when a file differs from its manifest by its size or its sum, or the manifest cannot be read', () => {
    const other = (entry: { bytes: number; sha256: string }) => ({ ...files, 'logo.tar': entry });
    const said = ['logo.tar does not match the manifest'];
    expect(archiveProblems(archive(other({ bytes: 21, sha256: sum('b') })))).toEqual(said);
    expect(archiveProblems(archive(other({ bytes: 20, sha256: sum('d') })))).toEqual(said);
    expect(archiveProblems({ ...archive(files), manifest: '{' })).toHaveLength(1);
  });

  it('may lose its keys and change its manifest in a rewrite, and nothing else', () => {
    const before = archive({ ...files, ...keys }, { ...files, ...keys }, true);
    expect(rewriteProblems(before, archive(files))).toEqual([]);
    expect(rewriteProblems(before, { ...archive(files), file: '644 1001 1' })).toEqual([
      'file: 600 1001 1 → 644 1001 1',
    ]);
    expect(rewriteProblems(before, archive({ 'database.sql': files['database.sql'] }))).toEqual([
      'logo.tar changed',
    ]);
    expect(rewriteProblems(before, archive({ ...files, extra: keys['secrets.tar'] }))).toEqual([
      'extra appeared',
    ]);
  });
});
