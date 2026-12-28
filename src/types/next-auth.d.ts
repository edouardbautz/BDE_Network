import type { DefaultSession } from 'next-auth';
import type { TutorialState, UserStatus } from '@/generated/prisma/client';

declare module 'next-auth' {
  interface User {
    login: string;
    campus: string;
  }

  interface Session {
    user: {
      id: string;
      login: string;
      campus: string;
      /** OWNER (bde.config.yml: everything), MEMBER (what its role grants) or PENDING (nothing). */
      status: UserStatus;
      roleId: string | null;
      roleName: string | null;
      /** The permissions held, among those of the enabled modules. Check with `can()`. */
      permissions: string[];
      /** Holds everything, including what future modules add (OWNER, or a role with all permissions). */
      holdsAll: boolean;
      /** How the person is mentioned on Discord and Slack (see `lib/mention-ids`); null when they have not given it. */
      discordUserId: string | null;
      slackUserId: string | null;
      /** The person's own choices of display, and whether they have a calendar link (never the link): read with the account, on every page. */
      homeStepsHidden: boolean;
      eventFormShowAll: boolean;
      hasCalendarLink: boolean;
      /** Where the person stands in the interactive tutorial (see `lib/tutorial`). */
      tutorial: { state: TutorialState; step: number; track: string | null };
    } & DefaultSession['user'];
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    login?: string;
  }
}
