import { staffTemplateSection } from '@/config/schema';
import type { StaffTemplate } from '@/lib/events/staff-template';
import { prisma } from '@/lib/prisma';

export interface PreviousForm {
  /** When it was replaced, and by whom. */
  at: string;
  login: string;
  template: StaffTemplate;
}

const SHOWN = 10;

/** The forms the owners replaced, read in the history of the settings. One that is no longer a form (written by another version) is left out. */
export async function readPreviousForms(): Promise<PreviousForm[]> {
  const rows = await prisma.auditLog.findMany({
    where: { action: 'settings.staff_form.update' },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: { createdAt: true, actorLogin: true, metadata: true },
  });
  return rows
    .flatMap(({ createdAt, actorLogin, metadata }): PreviousForm[] => {
      const replaced = (metadata as { replaced?: unknown } | null)?.replaced;
      const template = staffTemplateSection.safeParse(replaced);
      return template.success
        ? [{ at: createdAt.toISOString(), login: actorLogin, template: template.data }]
        : [];
    })
    .slice(0, SHOWN);
}
