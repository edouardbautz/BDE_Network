'use client';

import { useEffect, useRef, useState } from 'react';
import { previewTemplate } from '@/app/[locale]/(app)/notifications/actions';
import type { Preview } from '@/lib/notifications/templates/preview';
import type { TemplateIssue } from '@/lib/notifications/templates/schema';

export interface PreviewState {
  status: 'loading' | 'ok' | 'invalid' | 'failed';
  /** The last picture that could be drawn. */
  preview: Preview | null;
  issues: Array<TemplateIssue & { scope?: string }>;
}

/** The picture of what is on the screen, drawn by the server a moment after the last change; an answer that is late is dropped. */
export function usePreview(input: Parameters<typeof previewTemplate>[0]): PreviewState {
  const [state, setState] = useState<PreviewState>({
    status: 'loading',
    preview: null,
    issues: [],
  });
  const asked = useRef(0);
  const key = JSON.stringify(input);

  useEffect(() => {
    const id = ++asked.current;
    const timer = setTimeout(async () => {
      setState((current) => ({ ...current, status: 'loading' }));
      try {
        const result = await previewTemplate(JSON.parse(key));
        if (id !== asked.current) return;
        if (result.ok) setState({ status: 'ok', preview: result.preview, issues: [] });
        else {
          setState((current) => ({
            ...current,
            status: 'invalid',
            issues: result.issues ?? [],
          }));
        }
      } catch {
        if (id === asked.current) setState((current) => ({ ...current, status: 'failed' }));
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [key]);

  return state;
}
