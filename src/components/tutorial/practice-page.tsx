import { GraduationCap } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';

/** The frame of a training page: the title of the real one, and the sentence that says it is not. */
export async function PracticePage({ title, children }: { title: string; children: ReactNode }) {
  const t = await getTranslations('tutorial');
  return (
    <>
      <PageHeader title={title} />
      <div className="flex flex-col gap-3 sm:gap-4">
        <Alert>
          <GraduationCap />
          <AlertDescription>{t('practice')}</AlertDescription>
        </Alert>
        {children}
      </div>
    </>
  );
}
