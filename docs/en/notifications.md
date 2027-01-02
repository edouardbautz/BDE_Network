🇬🇧 English · [🇫🇷 Français](../fr/notifications.md)

# Notifications

The platform can notify the BDE by **email**, through a **Discord** channel, through a **Slack** channel, or not at
all, and **each type of notification can go through several of them at once** (for example Discord and email).
**Discord is the easiest to set up.**

Everything is set on one page, **Notifications** (a line of the **Settings** for an owner, an entry of the menu for somebody who only holds that right): [link a channel](#linking-a-channel), [choose the BDE's
style](#the-bdes-style) and, if you want, [where each notification goes](#one-notification-several-channels) and [what it
says](#customising-the-messages). The installer asks for the channels too, at step 7.

![The Notifications page: the channels, the BDE's style, then each notification](../images/en/notifications.webp)

## In five minutes

1. Open **Notifications** and click **Link** for Discord (or Slack, or email). Paste the address, then **Test and link**: an example
   message arrives in the channel.
2. Click **Use the recommended setup**: each notification goes to the linked channels, in the BDE's colour, mentioning the people it
   concerns.
3. **Save**, in the bar at the bottom of the page.

That is all. The rest of this guide is for going further.

## Who is told, and when

| Notification                             | When                             | Who is notified                                                                                                                                                                 |
| ---------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Access request** (`memberPending`)     | a new member asks for access     | Email: the owners and those with the "Manage members" right. Discord or Slack: the channel.                                                                                     |
| **Member approved** (`memberApproved`)   | a request is approved            | Email: the approved member (their role, a sign-in link). Discord or Slack: the channel.                                                                                         |
| **Member removed** (`memberRemoved`)     | a member is removed from the BDE | Discord or Slack: the channel. **Never an email**: the removed person receives nothing.                                                                                         |
| **Event confirmed** (`eventConfirmed`)   | an event is confirmed            | Every approved member (email: one message per person), or the channel. **The only message of the channel for a validated proposal**: it says who proposed and who validated it. |
| **Reminder** (`eventReminder`)           | the day before an event          | The members in charge (email), otherwise those who validate events; or the channel.                                                                                             |
| **Event proposed** (`eventProposed`)     | an event is proposed             | Email: the owners and those with the "Validate events" right. Discord or Slack: the channel.                                                                                    |
| **Proposal validated** (`eventApproved`) | a proposal is validated          | Email: **its author**, personally. Never the channel: the channel has the event announcement.                                                                                   |
| **Proposal refused** (`eventRefused`)    | a proposal is refused            | Email: **its author**, with the validator's comment. Never the channel: the reason is not for the whole board.                                                                  |

On every channel chosen, the notification goes out the way the table above says: email to the people concerned,
Discord or Slack as one message in the channel.

**One message per fact.** When a validator validates a proposal, the channel (Discord, Slack) gets **one** message: the
announcement of the event, which shows **Proposed by** and **Validated by**. The answer to the proposal ("Proposal
validated", "Proposal refused") is **personal**: an email to its author, never a message in the channel. So these two
notifications can only go by **email**. A member who is also the author does not get two emails: the announcement skips an author who
receives the personal one.

**Mentioning the author.** In the announcement of an event that came from a proposal, the author is mentioned **by default**: "@author, your
proposal was validated.", above the card, when they gave their id for that platform and did not validate their own proposal. The [BDE's
style](#the-bdes-style) and the boxes of [Whom to mention?](#mentions) let you decide otherwise. A BDE that had already written its own
announcement keeps it as it is.

Messages are sent **after** the action. **Each channel is sent on its own**: a Discord channel that is down never
holds back the emails or the Slack message, and cancels nothing that already went. A send that fails never prevents
the action either: it is written to the server's logs (`docker compose logs app`), with the name of the channel.

## Linking a channel

At the top of the page, **1. Where to send** shows Discord, email and Slack, each **Linked** or to be linked. Linking or removing a channel
is **for the owners only**: its address and passwords are secrets.

- The window of a channel asks for what it needs (the link of the Discord or Slack channel, the mail server) and, if you have not given it yet, **your own id** on
  that platform (see [The ids](#the-discord-and-slack-ids-of-the-members)).
- **Test and link** first sends a real message, with an invented event marked "Test message". **A channel is linked only if that message went
  out**: when the test fails, the window says why and nothing is saved.
- **Remove this channel** asks first: no notification goes there any more and its address is forgotten.

The step by step is below: [Discord](#setting-up-discord), [Slack](#setting-up-slack-step-by-step), [email](#setting-up-email).

## The BDE's style

**2. The BDE's style** is set once and applies to every notification, on every channel. The preview next to it changes as you go.

| Setting                          | What it changes                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tone**                         | **Sober**: what, when, where, nothing more. **Detailed**: all the information. **Fun**: a warm word on top (never on bad news).                               |
| **Colour**                       | The BDE's, the one of the event's category, or another.                                                                                                       |
| **Title emoji**                  | According to the message, always yours, or none.                                                                                                              |
| **Signature**                    | A line at the bottom of every message, for example "The board of the BDE".                                                                                    |
| **Mention the people concerned** | Reminder: the members in charge. Proposal: those who validate. Access request: those who manage members. Announcement: the author. See [Mentions](#mentions). |

A BDE that sets nothing keeps the platform's own messages, as they are.

## One notification, several channels

**3. Each notification** has a row per notification, with a button per channel: when it is on, the notification goes to that channel; turn
several on to send it to several places. **No button on: nothing is sent.**

- Only **linked channels** can be chosen.
- **Proposal validated** and **Proposal refused** are personal: they go straight to their author, by email only.
- **Member removed** has no email: the removed person never receives anything.
- The notifications of events only show when events are on (what you had chosen is kept).
- **Test** sends the notification as it is, on its channels, with an invented event, and mentions only you.

A configuration written before version 1.5.0, with **one channel per notification**, is read as it was meant. Nothing is lost, and nothing
changes until you save (see [Configuration](configuration.md#notifications-1)).

Texts are written in the language of the messages chosen in **Settings**, Name, logo and colour line.

### Saving

Nothing changes before you save. **A bar at the bottom of the page** says how many changes are not saved: **Save** writes them all,
**Cancel** gives back what was saved. Leaving the page with changes waiting asks first. A saved change applies to the next message sent.

### Who can do what

|                                                           | Owners | "Customise notifications" right |
| --------------------------------------------------------- | ------ | ------------------------------- |
| Link or remove a channel, the staff's room                | Yes    | No                              |
| Turn a notification on or off on a channel already linked | Yes    | Yes                             |
| The BDE's style, the texts, the mentions, test messages   | Yes    | Yes                             |

## Messages about publishing on the intra

When the platform **publishes the events on the intra** (an owner turns it on in Settings, Events; see
[Events](events.md#publishing-on-the-intra)), five more notifications appear on the **Notifications** page, under
**Publication on the intra**. They are off until you choose a channel for them.

| Notification                                    | When                                                                              | Who is notified                                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Publication requested** (`intraRequested`)    | an event is confirmed (or someone asks for its publication again)                 | **The staff**: email to those who hold the right to publish on the intra; the staff's room.  |
| **Event changed on the intra** (`intraChanged`) | an event that is on the intra changes                                             | **The staff**, with what the intra holds and what the event is now.                          |
| **Event taken back** (`intraCancelled`)         | an event that was on the intra goes back to draft, is deleted or has no date left | **The staff**, with the reason. Nothing is sent for an event that was never published there. |
| **Published on the intra** (`intraPublished`)   | the staff answers "I published the event on the intra"                            | Email: **the author**. Discord or Slack: **the BDE's room**.                                 |
| **Publication refused** (`intraRefused`)        | the staff refuses a request                                                       | Email: **the author**, with the reason. Discord or Slack: **the BDE's room**.                |

- **Who "the staff" is.** The members whose role **lists** the right **Publish on the intra** (a role that holds every
  right, such as Admin, is not the staff: it would receive every request). When nobody was given the right, the
  **owners** receive the messages by email instead.
- **The staff's room.** The staff is not necessarily on the BDE's Discord or Slack: at the bottom of the **Notifications** page, **Staff room**, the
  owners can give it a webhook of its own (Discord and/or Slack, each with a test message). The three messages for the
  staff go there; without a webhook, they go to the BDE's room. The messages for the author always go to the BDE's room.
- **Mentioning the staff.** In the customisation of the three messages for the staff, tick **Intra staff** under
  **Whom to mention?**: it pings the staff members who gave their **Discord id and/or Slack id** on their profile, and nobody
  else (Discord is told exactly those people). A test message mentions you in their place unless you ask for
  the mentions to be live.
- Like every notification, these are sent **after** the action, never block it, and can be customised in **Notifications**. The **date** shown is the next one still to come; a series says how many
  dates it has and the staff's page lists them.

### When the staff has its own form

When the staff [receives the events by its own form](events.md#when-the-staff-has-its-own-form), it reads nothing on the platform: the five messages above
and the staff's room are not used, and one notification replaces them, under **Sending to the staff**.

**Sending to the staff forgotten** (`intraReminder`) goes out when an event comes close and was not sent, or changed since it was: by email to those who can send it, and
in the BDE's room on Discord or Slack. It says what changed and opens the page of the event. It is sent **once** for each date, and never within a day of a
change, when nobody has forgotten anything yet. An owner chooses how many days before the event, or never, with the form.

## Messages about the backups

Two notifications for the owners, **off until you choose a channel for them** (**Notifications** page, group
"Backups"; the [Backups](backups.md) section of the Settings says so while none is chosen):

| Notification                             | When                                 | Who is notified                                                                      |
| ---------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------ |
| **Backup failed** (`backupFailed`)       | the nightly backup fails             | Email: **every owner**. Discord or Slack: the channel. The first failure of the day. |
| **No backup for 2 days** (`backupStale`) | no backup has succeeded for two days | The same, once a day for as long as it lasts.                                        |

Each says why, when the last good backup was made and how big it was, and has a button to the Backups section of the Settings page.
They are customised like the others, from the **Notifications** page. At most one message of each kind a day: the platform tries
again 30 minutes after a failure (three times a day at most) and does not repeat itself. A backup that you ask for with **Back up
now** and that fails is shown on the page, not sent.

## The Discord and Slack ids of the members

To mention somebody, the platform needs their **Discord id** and **Slack id**, so it **asks them of every member** for each platform the BDE
posts on. The rule is the same for everyone, owners and staff included:

- **A webhook of the BDE** is saved (Discord and/or Slack, on the **Notifications** page): the id of that platform is **required** of everybody.
- **A webhook for the staff's room** is saved (and the publication on the intra is on): the id of that platform is also required of the members who
  hold a right to publish on the intra, so that `{@staff}` can ping them.
- A platform that is not set up is **not asked**; when none is, nothing is asked.

**At the first sign-in**, after 42 and before the waiting page, a step asks the ids; it cannot be skipped. **When a platform is added later**, every
member, with a session already open, finds on their next page a window that asks the missing id and **cannot be closed** (not with Escape, not by clicking
outside, not by going elsewhere): the only other way out is **Sign out**. It shows on every page, for an owner too (the one who has just added the
platform), but never during the installation, on the sign-in page or on an error page. While an id is missing the platform sends nothing else: taking the
window out of the browser leaves an empty page, and every action is refused until the id is given.

**An owner is never locked out.** An owner who has no account on a platform the BDE posts on cannot give an id for it, so they keep two pages: **Notifications**, where they can remove or change the channel (and nothing else), and the **Settings**. A notice above it, which cannot be dismissed, reminds them of the missing id and links to the window that asks for it; the window itself has a link to the channels. Everywhere else the window applies as for everybody, and members, staff and every role (the Admin role included) have no such exception. Once the owner removes the channel, nobody is asked for that id any more, at their very next page.

Both give a short guide, with diagrams, to find the id (Discord: _Settings → Advanced → Developer mode_, then right-click, or long-press on a phone, your
name → _Copy User ID_; Slack: your profile → ⋮ → _Copy member ID_), and say why: to be mentioned in the BDE's notifications. An id is checked (Discord: a
number of 17 to 20 digits; Slack: a U or W followed by letters and digits); a mention such as `@everyone` is refused. It can be changed in **My profile**, with
the same rules (an id that is required is never emptied). **An id another member already gave is refused**: check it, and if it is really yours, contact an
owner, who finds in the history whose account holds it. If your BDE already had the same id twice, nobody is locked out: the owners see who on the Settings page. The copy of your data you can download holds it, and it is deleted with the account.

## Customising the messages

This is optional: the BDE's style is enough. To change **one** notification, click **Edit** on its row. No code, nothing to restart.

![Changing a notification: a click on a text of the preview changes it](../images/en/notification-editor.webp)

### Changing a text

The preview is **the real message**, drawn by the platform with an invented event. **Click a text to change it**, where it is: the title, the
short note before the information, the signature. The switch above shows the same message on Discord, on Slack and by email.

- **One text for every channel.** Each channel shows it in its own way, and the **subject of the email** follows the title. Only the email of
  an approved member has a text of its own: it speaks to that person.
- **Insert information** adds to the text what changes from one message to the next: the event's title, the date, the place… It shows as a
  pill.
- **Information shown**: tick what the message shows.
- **More options**: the button (show it or not, its text, an `https://` address of yours), the mentions during tests, and the earlier
  versions.
- **Back to the BDE's style** takes out everything that is specific to this notification.

![The same page on a phone](../images/en/notification-editor-mobile.webp)

A BDE that had written, before this version, a text **specific to one channel** keeps it: the page says what that channel kept, and **Use the
common text** lets it go. New ones can no longer be made.

Only what you changed is stored: the rest keeps following the BDE's style, then the platform (see
[When the platform improves a message](#when-the-platform-improves-a-message)).

| Information                                                                        | In which notifications   |
| ---------------------------------------------------------------------------------- | ------------------------ |
| Title, place, category and description of the event, repetition, members in charge | Those of the events      |
| The day written out, start time, end time, date and times together                 | Those of the events      |
| "today" or "tomorrow"                                                              | The reminder             |
| Who proposed, who answered, the reason for a refusal                               | The proposals            |
| Name, 42 login, campus and role of the person, and who approved or removed them    | Those of the members     |
| Who asked, who changed it, why, who answered, the address on the intra             | Publication on the intra |
| The reason of a failure, the last good backup, the number of days                  | The backups              |
| The address of the page on the platform, the BDE's name                            | All                      |

### Mentions

Tick under **Whom to mention?** the people the message must notify. Each notification only offers the groups it concerns:

| Group                          | Who is notified                                                             | Where                                                    |
| ------------------------------ | --------------------------------------------------------------------------- | -------------------------------------------------------- |
| **Members in charge**          | Those of the date the message is about                                      | Announcement, reminder, proposal                         |
| **Author of the event**        | Whoever created it (in the announcement: only when it came from a proposal) | Announcement, reminder, answers of the staff             |
| **People who validate events** | Everybody who holds the right, owners included                              | Announcement, reminder, proposal                         |
| **People who manage members**  | Everybody who holds the right, owners included                              | Access request, member approved, member removed          |
| **Intra staff**                | The members whose role lists that right (the owners when there are none)    | The three messages for the staff                         |
| **Owners**                     | All the owners of the platform                                              | Backups, access request, member approved, member removed |

- Each person is notified by **the Discord or Slack id of their profile**. Whoever gave none is not mentioned, and nobody
  else is in their place.
- `@everyone` and `@here` (Discord and Slack) and `@channel` (Slack only) notify the whole room.
- For a **Discord role** or a **Slack group**, open **Discord roles and people…** (or **Slack groups and people…**) and
  give a readable name ("The board") and the identifier of the platform. On Discord, turn on developer mode (Settings,
  Advanced), then right-click the role and choose _Copy ID_. On Slack, a group's identifier starts with `S`. It becomes a
  box like the others. A Discord role is only mentioned on Discord.

The mention is written in **the message above the card**, the only place that notifies anybody. An email has no mention: it already goes
straight to the people. As long as you change nothing here, the BDE's style says whether the people concerned are mentioned.

**Inserted information** (a title, a place, a name typed by a member) **never mentions anybody**, whatever it
contains: only the ticked boxes can. A name still used by a notification cannot be removed from the list.

### Trying it

**Test** sends the notification **as it is on screen, saved or not**, through the real connection of each of its channels, marked "Test
message", with an invented event. The email goes to **your own address**.

- A test is limited to **one every ten seconds per channel**.
- A test **mentions only you**, in the place of every mention, and says whom the message will mention for real ("For real, this
  message will mention the people who validate events"). It needs the Discord or Slack id of your profile: without it, nobody is
  mentioned and the message says so. To notify for real, turn on **Really notify the people mentioned during this test** in **More options**, and
  confirm.

### History, going back

- The same **bar** as on the main page saves or cancels. A message with an error (a text too long, an address that is not `https://`) is
  refused with the place of the problem. When somebody else saved the same notification before you, the page says so rather than overwrite
  their work.
- **Earlier versions**, in **More options**, keeps the last 50. **Restoring** a version creates a new one: nothing is lost, and it is checked
  again like any other.
- Every change is written in the **history** (who, what, which version), never the text itself.

If a saved message cannot be used when it has to go out (for example it no longer matches what the platform accepts), **the platform's own
message is sent instead**: a notification is never lost, and the page of that notification says so, with the date and the reason, until you
fix it.

### If you had already customised your messages

At the first start after the update, the platform **tidies up** the templates written before the BDE had a style: what all your notifications had
in common (the colour, the emoji, the signature) becomes the style, what was written the same way for each channel is kept once, and what was
specific to a channel stays on that channel. **The messages sent do not change**: the platform draws each one before and after, and tidies up only
if both are identical. The Notifications page says once what was carried over, and the earlier templates stay in the earlier versions.

### When the platform improves a message

A notification only keeps what you changed, so a later version of the platform that improves its messages improves
everything you did not touch. **What you wrote is never replaced.** When a message you modified has been improved,
the page tells you what changed, and you decide: adapt your message, or mark it as seen. The information to insert is
never removed in a minor version.

### Limits

| Part                        | At most            |
| --------------------------- | ------------------ |
| Title, signature            | 200 characters     |
| Short note                  | 500 characters     |
| Button text, button address | 60, 500 characters |

Discord and Slack have their own limits: the platform cuts what goes over them, as it always did.

### Good to know

- The style and your texts live in **the database**: the backup of `scripts/backup.sh` holds them, and `restore.sh` puts them back
  (see [Upgrading](upgrading.md) and [Deployment](deployment.md)).
- A changed message keeps the **login** of whoever wrote it (and of whoever added a person to the list of mentions), as
  plain text, even after that account is removed. See the privacy policy.
- Nothing typed in a message can inject code into a message: every text is escaped for the channel it goes to, links
  in the button must be `https://`, and the e-mail preview is shown in a frame that runs nothing.

## Setting up Discord

1. In Discord, open the channel's settings: **Integrations** → **Webhooks** → **New webhook**.
2. Choose the channel, then **Copy webhook URL**.
3. In the platform: **Notifications** → **Discord** → **Link**, paste the address, then **Test and link**.

The channel link (its webhook address) is a secret: never publish it. The platform keeps it encrypted and does not show it again.

> **The BDE's name.** Discord refuses a sender name that contains "discord" or "clyde". In that case the message goes
> out under the webhook's name (the one set in the channel's settings).

## How Discord looks

On Discord, each notification is a **card** (an _embed_), built the same way for events, reminders and members:
**the essentials as large headings, the secondary details as small fields**.

![An event card in a Discord channel](../images/en/discord-card.webp)

![An access request in a Discord channel](../images/en/discord-card-member.webp)

_Illustrations drawn from the real cards the platform sends. Discord shows them with its own font, according to each
reader's theme._

- **The essentials, as headings, with an icon in front of each and a blank line between them**: the type of card in
  small capitals ("NEW EVENT CONFIRMED"), then 📅 _when_ (the date, the start and end times, the countdown), 📍
  _where_, and the event's description as a quote. For a member: 🪪 the 42 login, 🏫 the campus, and what happened as
  a quote.
- **The secondary details, as fields side by side**: 🏷️ _Category_ and 👥 _Members in charge_ (a series adds a 🔁
  _Repeats_ line). For an approved or removed member: 🎭 _Role_ and **who** did the action (🤝 "Approved by…", 🚪
  "Removed by…").
- **The proposal cards** (📝 event proposed, ✅ validated, ⛔ refused) say **who proposed** the event and, for an answer, **who gave it**; a refusal opens with 💬 the validator's **comment**, as a quote. A channel is read by the whole team: write the comment knowing so.
- **An icon in the title** by type: 🎉 event confirmed, ⏰ reminder for tomorrow, 🔔 reminder for today, 🙋 access
  request, ✅ member approved, 👋 member removed.
- **A color bar**: the category's for an event; amber, green or red for a request, an approval, a removal. These
  three shades stay readable on Discord's light and dark themes.
- **A clickable title** to the page concerned (the event, or the _Members_ page), with no duplicate preview card.
  Without the address of the platform, the title is simply not a link.
- **An access request ends with "👉 Approve or refuse"**, a link to the _Members_ page (only when the address of the
  platform is set).
- **Discord-format dates**: each reader sees them **in their own time zone and language**, with a countdown ("in 3
  days") that updates by itself.
- **The BDE's signature**: the message arrives under the BDE's name, and the card carries its name and logo above the
  title. The logo is also the **thumbnail** of events; for a member, it is their **42 photo** (the logo if there is
  none). The logo travels with the message: it shows even when the platform can only be reached from your school's
  network.
- **A discreet card footer**: `BDE_Network`.
- **The reminder** says "Reminder · tomorrow" normally, and "Reminder · today" when it goes out on the day of the
  event (see [the day-before reminder](events.md#how-the-day-before-reminder-works)).

An event's description is taken **up to 350 characters**, cut cleanly with "…": the card is a notice, the event's
page has the detail. More generally, any text too long for Discord is cut rather than making the message refused.

### Text safety

A title, a location or a name come from members: `@everyone`, `@here`, `<@123…>` or `<!channel>` in them are made
**harmless**. They show as text and nobody is notified, in the card (the BDE line included) as in the sender's name.
Every send also forbids any mention. A location or a login fits on **one line**: it cannot open a fake heading.

## The sender's logo

The platform **sends the logo with the message**: Discord has nothing to fetch, so the card shows it even when the address
of the platform is local or can only be reached from your school's network.

|                      |                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------- |
| **Accepted formats** | PNG, JPEG, GIF, WebP. **No SVG.**                                                     |
| **Advised size**     | A square of 512 × 512 pixels (128 at least), under 2 MB.                              |
| **Shape**            | Discord shows it **round**: keep the essentials in the center, away from the corners. |

To set your BDE's logo: **Settings** → **Name, logo and colour**. The platform picks the image like this:

1. the logo you uploaded in Settings, if there is one;
2. otherwise, the logo that ships with the platform (a neutral "BDE" monogram).

**The round picture beside the sender's name** is the one of the webhook, which you choose in Discord: the channel's settings,
**Integrations** → **Webhooks**, click the webhook, then its picture. The platform cannot send that one with a message.

The **same logo** is inside emails, for the same reason: it shows in every mail app, wherever the reader is. A logo over 256 KB
that was uploaded before the platform drew its smaller sizes is left out of emails: upload it again and it comes back.

**Slack** takes no picture from a webhook, so its messages carry the BDE's name alone: put your logo as the icon of the Slack
application (see below).

## Slack

> **Discord is simpler**: a webhook takes two clicks, with no application. Slack asks you to create a small
> application, which the step by step below pre-fills. Choose it if your BDE already lives on Slack.

### Setting up Slack, step by step

1. Open this link, signed in to your Slack workspace:
   **[Create the BDE_Network application](<https://api.slack.com/apps?new_app=1&manifest_yaml=display_information%3A%0A%20%20name%3A%20BDE_Network%0A%20%20description%3A%20Notifications%20du%20BDE%20(%C3%A9v%C3%A9nements%2C%20rappels%2C%20nouveaux%20membres)%0A%20%20background_color%3A%20'%231e293b'%0Afeatures%3A%0A%20%20bot_user%3A%0A%20%20%20%20display_name%3A%20BDE_Network%0A%20%20%20%20always_online%3A%20false%0Aoauth_config%3A%0A%20%20scopes%3A%0A%20%20%20%20bot%3A%0A%20%20%20%20%20%20-%20incoming-webhook%0Asettings%3A%0A%20%20org_deploy_enabled%3A%20false%0A%20%20socket_mode_enabled%3A%20false%0A%20%20token_rotation_enabled%3A%20false%0A>)**
   It pre-fills everything (name `BDE_Network`, incoming webhooks on, **no other permission**) from
   [`slack-app-manifest.yml`](../slack-app-manifest.yml). Choose your workspace, check the summary, click **Create**.
2. In the left menu, open **Incoming Webhooks**, then **Add New Webhook to Workspace**, choose the channel where
   messages should arrive, and **Allow**.
3. Copy the **webhook URL** (it starts with `https://hooks.slack.com/services/`). In the platform: **Notifications** →
   **Slack** → **Link**, paste it, then **Test and link**. This address is a secret: never publish it.

Advised: in the Slack application's **Basic Information**, you can upload your BDE's logo as its icon.

The link is the same for every BDE: the manifest contains nothing personal. If it does not open, go to
<https://api.slack.com/apps>, **Create New App**, **From a manifest**, and paste the content of
[`slack-app-manifest.yml`](../slack-app-manifest.yml).

### How Slack looks

Like Discord, each notification is a **card** (Block Kit).

- **A color bar**: the category's for an event; amber, green or red for a request, an approval, a removal (as on
  Discord).
- **A header title**, then the description (350 characters at most), _When_ on the full width, and _Where_,
  _Category_, _Members in charge_, _Repeats_ in columns.
- **Slack-format dates**: each reader sees them in their own time zone, with "today" or "tomorrow" when it applies.
  Slack has no countdown.
- **A button** "View the event" (or "Approve or refuse" for an access request).
- **A footer** with the BDE's name and `BDE_Network`.
- **For a member**: the 42 photo next to the message, the role, and **who** approved or removed.
- **A readable phone notification**: a summary ("New event confirmed: Back-to-school party — Saturday, October 10,
  2026 at 8:00 PM · Student lounge"). It never appears in the channel, above the card.

Mentions are made harmless in every text, and each message respects Slack's size limits. The sender's name and icon
are those of **the Slack application** (`BDE_Network`): a webhook cannot change them message by message.

## Emails

An email is a real formatted page, with a **text version** for mail apps that do not show HTML.

![An event confirmation by email, in light and in dark](../images/en/email-event.webp)

_An event confirmation. On the left in light mode, on the right the same email in dark mode._

- **The header**: the BDE's logo, carried by the email itself, and its name.
- **A bar in the category's color** (amber, green or red for a request, an approval, a removal) and **a rounded button in your
  BDE's color**, as on the platform; the button's text is black or white depending on the color, to stay readable. The page,
  the card and the text follow the light or the dark palette of the platform.
- **The lines** _When_, _Repeats_, _Where_, _Category_ (with its color dot) and _Members in charge_, then **a
  button** to the page concerned (the event, or the _Members_ page). Without the address of the platform, there is no
  button.
- **The preview text**, which the inbox shows next to the subject.
- **A discreet footer**: why the person receives this message, and `BDE_Network`.
- **An event confirmation attaches an `.ics` file**: mail apps then offer "Add to calendar". It contains every
  upcoming date of a series, with the same identifiers as the subscription calendars: nothing is added twice. The
  reminder attaches none.
- **For a member**: the access request (with the 42 photo) and the approval (a welcome message with their role and a
  button to sign in). A removal **never sends an email**.

Everything a member typed is **escaped** before it enters the page: it shows as text, never as code. The layout is
made for the most difficult mail apps: tables, styles written into each element, a button adapted to Outlook on
Windows, dark mode for Apple Mail, Gmail and Outlook, and a small-screen layout.

### Setting up email

In **Notifications** → **E-mail** → **Link**, enter the sender address and the SMTP server (server, port, username and password if
needed). The server is a name or an address only, without `smtp://` or a port (the port has its own field):
`smtp.my-school.org`, a name with no dot such as `mailpit`, `localhost`, or an IPv4 or IPv6 address. The password is encrypted and never shown again. **Test and link** sends an email to your
address before anything is saved.

## A problem?

A message does not arrive, a wrong picture, a title that is not a link: see
[Troubleshooting](troubleshooting.md#notifications).
