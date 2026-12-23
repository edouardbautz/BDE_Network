'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { SaveBar } from '@/components/save-bar';
import { Badge } from '@/components/ui/badge';

/** Saves a section. `false`: it was refused (the section shows why) or the person changed their mind. */
type Save = () => Promise<boolean>;

interface Unsaved {
  report: (title: string, changes: number) => void;
  register: (title: string, save: Save | null) => void;
  saveAll: () => void;
  saving: boolean;
}

const UnsavedContext = createContext<Unsaved | null>(null);

/**
 * A section of a page saved as a whole: says how many things it holds that are not saved, and how to save them. Outside such a page (the
 * installer shows the same forms, one at a time) it does nothing and answers null.
 */
export function useUnsavedSection(title: string, changes: number, save?: Save): Unsaved | null {
  const page = useContext(UnsavedContext);
  const report = page?.report;
  const register = page?.register;

  // the save of the last drawing: it holds what is typed now
  useEffect(() => {
    if (save) register?.(title, save);
  });
  useEffect(() => () => register?.(title, null), [register, title]);
  useEffect(() => {
    report?.(title, changes);
    return () => report?.(title, 0);
  }, [report, title, changes]);

  return page;
}

/** Next to the title of a section that holds something that is not saved. */
export function UnsavedBadge({ changes }: { changes: number }) {
  const t = useTranslations('saveBar');
  const page = useContext(UnsavedContext);
  if (!page || changes === 0) return null;
  return <Badge variant="warning">{t('badge')}</Badge>;
}

/**
 * The sections of a page and the one bar that saves them (docs/design.md, "Unsaved changes"). Each section is still saved on its own, by its
 * own action: only those that changed are sent, and one that is refused holds back none of the others; it stays in the bar, with its error.
 */
export function UnsavedSections({ children }: { children: ReactNode }) {
  const t = useTranslations('saveBar');
  const root = useRef<HTMLDivElement>(null);
  const saves = useRef(new Map<string, Save>());
  const busy = useRef(false);
  const [changes, setChanges] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState(0);
  // drawing the sections again gives them back what is saved
  const [generation, setGeneration] = useState(0);

  const report = useCallback((title: string, count: number) => {
    setChanges((all) => {
      if ((all[title] ?? 0) === count) return all;
      const next = { ...all, [title]: count };
      if (count === 0) delete next[title];
      return next;
    });
  }, []);
  const register = useCallback((title: string, save: Save | null) => {
    if (save) saves.current.set(title, save);
    else saves.current.delete(title);
  }, []);

  const titles = Object.keys(changes);

  async function saveAll() {
    if (busy.current || titles.length === 0) return;
    busy.current = true;
    setSaving(true);
    let saved = 0;
    let failed = 0;
    try {
      for (const title of titles) {
        // asked for at its turn: saving a section can take another away (a module turned off)
        const save = saves.current.get(title);
        if (!save) continue;
        if (await save()) saved += 1;
        else failed += 1;
      }
      if (failed > 0) setRefused((count) => count + 1);
      else if (saved > 0) toast.success(t('saved'));
    } catch {
      // the server could not be reached: what is typed stays, and so does the bar
      toast.error(t('failed'));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  // The section that was refused may be far from the bar: the person is taken to what it says.
  useEffect(() => {
    if (refused === 0) return;
    const field = root.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (field) field.focus();
    else root.current?.querySelector('form [role="alert"]')?.scrollIntoView({ block: 'center' });
  }, [refused]);

  const saveRef = useRef(saveAll);
  useEffect(() => {
    saveRef.current = saveAll;
  });
  const context = useMemo<Unsaved>(
    () => ({ report, register, saveAll: () => void saveRef.current(), saving }),
    [report, register, saving],
  );

  return (
    <UnsavedContext.Provider value={context}>
      <div ref={root} key={generation} className="flex flex-col gap-6">
        {children}
      </div>
      <SaveBar
        count={Object.values(changes).reduce((sum, count) => sum + count, 0)}
        detail={titles.join(', ')}
        saving={saving}
        onSave={() => void saveAll()}
        onDiscard={() => setGeneration((value) => value + 1)}
      />
    </UnsavedContext.Provider>
  );
}
