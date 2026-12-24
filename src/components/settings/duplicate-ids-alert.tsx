import { UsersRound } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { DuplicateId } from '@/lib/mention-ids/taken';

/** Says to the owners which accounts gave the same Discord or Slack id (possible until the platform refused it): one of them is mentioned for the other. */
export async function DuplicateIdsAlert({ duplicates }: { duplicates: readonly DuplicateId[] }) {
  const t = await getTranslations('settings.duplicateIds');
  const and = new Intl.ListFormat(await getLocale(), { type: 'conjunction' });
  return (
    <Alert>
      <UsersRound aria-hidden="true" />
      <AlertTitle>{t('title')}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <ul className="flex flex-col gap-1">
          {duplicates.map(({ platform, people }) => (
            <li key={`${platform}-${people[0]?.login}`} className="wrap-anywhere">
              {t(platform, {
                people: and.format(people.map(({ login, fullName }) => `${fullName} (${login})`)),
              })}
            </li>
          ))}
        </ul>
        <p>{t('body')}</p>
      </AlertDescription>
    </Alert>
  );
}
