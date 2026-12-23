import type { ChannelDefaults } from './defaults-shape';
import type { TemplateContent } from './types';

/**
 * The button of a template, and what a template that says nothing is (the texts and the facts are in `edit.ts`). Pure, and tested without a
 * browser. One rule runs through it: **a field that says what the platform says is not stored**, so what the BDE did not change
 * keeps following the platform, and the editor shows the platform's own words in the field until the BDE writes its own.
 */

/** The template without what says nothing: empty objects, and a button or a list that only repeats the platform. */
export function tidy(content: TemplateContent): TemplateContent {
  const out: TemplateContent = { ...content };
  if (out.button) {
    const button = { ...out.button };
    for (const key of Object.keys(button) as Array<keyof typeof button>) {
      if (button[key] === undefined) delete button[key];
    }
    if (Object.keys(button).length === 0) delete out.button;
    else out.button = button;
  }
  for (const key of Object.keys(out) as Array<keyof TemplateContent>) {
    if (out[key] === undefined) delete out[key];
  }
  return out;
}

/** Whether the notification has a button on this channel: the channel's own way, or the BDE's choice. */
export function buttonShown(
  content: TemplateContent | null | undefined,
  defaults: ChannelDefaults,
) {
  return content?.button?.enabled ?? defaults.button.native;
}

export function withButton(
  content: TemplateContent,
  patch: { enabled?: boolean; label?: string; url?: string | null },
  defaults: ChannelDefaults,
): TemplateContent {
  const button = { ...content.button };
  if (patch.enabled !== undefined) {
    if (patch.enabled === defaults.button.native) delete button.enabled;
    else button.enabled = patch.enabled;
  }
  if (patch.label !== undefined) {
    if (patch.label.trim() === '' || patch.label === defaults.button.label) delete button.label;
    else button.label = patch.label;
  }
  if (patch.url !== undefined) {
    if (patch.url === null || patch.url.trim() === '') delete button.url;
    else button.url = patch.url;
    // an address is asked to lead somewhere: it implies a button
    if (button.url && button.enabled === undefined && !defaults.button.native)
      button.enabled = true;
  }
  return tidy({ ...content, button });
}

/** Whether a template says nothing: it is as if there were none. */
export const isBlank = (content: TemplateContent | null | undefined): boolean =>
  !content || Object.keys(tidy(content)).length === 0;
