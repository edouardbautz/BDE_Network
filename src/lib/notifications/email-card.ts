import { getConfig } from '@/config';
import type { NotificationEvent } from '@/config/names';
import { channelsFor } from '@/config/schema';
import { mailLogo } from '@/lib/branding/message-logo';
import { LOGO_IN_MAIL, type EmailModel } from './email-layout';
import type { EmailContent, NotificationMessage } from './types';

/**
 * An e-mail as the BDE signs it: built with its name, its colour and its logo, which the mail carries (a webmail loads pictures from its
 * own servers, which may not reach the platform). Without a logo that can be shown, the header has the name alone.
 */
export async function signedEmail(
  build: (brand: EmailModel['brand']) => EmailContent,
): Promise<EmailContent> {
  const { bde } = getConfig();
  const logo = await mailLogo(bde.logoPath);
  const brand = { name: bde.name, accent: bde.accentColor, ...(logo && { logoUrl: LOGO_IN_MAIL }) };
  return { ...build(brand), ...(logo && { logo }) };
}

/**
 * Adds the designed e-mail to a notification, when (and only when) its channel is e-mail: the
 * e-mail, and the reading of the BDE's logo that goes with it, cost nothing for Discord or Slack. The
 * plain `subject` and `body` stay, as what every other channel sends.
 */
export async function withEmailContent(
  event: NotificationEvent,
  message: Omit<NotificationMessage, 'to'>,
  build: (brand: EmailModel['brand']) => EmailContent,
): Promise<Omit<NotificationMessage, 'to'>> {
  if (!channelsFor(getConfig(), event).includes('email')) {
    return message;
  }

  return { ...message, email: await signedEmail(build) };
}
