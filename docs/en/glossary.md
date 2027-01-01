🇬🇧 English · [🇫🇷 Français](../fr/glossary.md)

# Glossary

The words of the platform, as they appear in the interface. One word always means one thing in this documentation.

## People

| Word             | Meaning                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **BDE**          | _Bureau Des Étudiants_: the student association of a school. "The board" means the members who run it.                                     |
| **Platform**     | The site a BDE runs with BDE_Network. A platform belongs to one BDE alone (an _instance_).                                                 |
| **Owner**        | An account with **every right**, including the history and Settings. The list of owners is managed in **Settings**, Owners line.           |
| **Member**       | An approved account. Its rights are those of its **role**.                                                                                 |
| **Pending**      | An account that has just signed in and that nobody has approved yet. It can only see the waiting page.                                     |
| **Approve**      | What is done to an **access request**: it is approved (the account becomes a member) or rejected. One word for requests: never "validate". |
| **Role**         | A named set of rights (President, Treasurer…). Each member has **one** role.                                                               |
| **Default role** | The role offered first when an access request is approved. There is always one.                                                            |
| **Right**        | What a role allows ("Manage members", "View events"…). The code calls it a _permission_.                                                   |
| **All rights**   | An option of a role: it gets every right, including those added later.                                                                     |

## Signing in

| Word                        | Meaning                                                                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **42 intra**                | The 42 students' website, where the BDE's OAuth application is created.                                                                                   |
| **42 application**          | The "application" the BDE registers on the intra so that its members can sign in with their 42 account. It gives a **UID** and a **secret** (the SECRET). |
| **Redirect URL**            | The address 42 sends the person back to after signing in: the platform's address followed by `/api/auth/callback/42-school`. It must be **exact**.        |
| **Allowed campuses**        | The 42 campuses whose members may sign in. An empty list means every campus.                                                                              |
| **Address of the platform** | The address your members type (`https://bde.example.org`). It is used for signing in with 42 and for the links in messages. Never `0.0.0.0`.              |

## Events

| Word                       | Meaning                                                                                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Feature**                | What the BDE chooses to turn on for its platform: for now, **events**.                                                                             |
| **Event**                  | An activity of the BDE, with a title, a start, an end, a location, a description and a category.                                                   |
| **Draft**                  | An event not published yet: only its author and those who validate events see it.                                                                  |
| **Proposal**               | An event proposed by somebody who cannot publish it, **awaiting validation** until a validator answers.                                            |
| **Validate**               | What is done to a **proposal** of an event: a validator validates it (the event is published) or refuses it. One word for events: never "approve". |
| **Validator**              | Somebody whose role has the right to validate events: they validate or refuse proposals.                                                           |
| **Confirmed**              | An event visible to every member. Confirming it notifies the members.                                                                              |
| **Series**                 | An event that repeats (every day, week, month or year, on the days you choose) until a date or a number of times.                                  |
| **Date of a series**       | One of the days of a repeating event. You can edit, confirm, cancel it alone, or act on it and the following dates.                                |
| **Category**               | A type of event, with a name and a color (Party, Sport…). Each BDE has its own.                                                                    |
| **School year**            | From September to August (`2025-2026`), computed from the start date.                                                                              |
| **Personal calendar link** | A member's secret link, to add to Google Calendar, Outlook or Apple Calendar. See **My profile**.                                                  |
| **Staff**                  | The school's staff who publish the BDE's events on the 42 intra. They have an account like any member, with a role that allows it.                 |
| **Request to publish**     | What the platform sends to the staff for a confirmed event: the fields to copy onto the intra. One per event, a series being one event.            |
| **To update**              | A published event that changed since: the staff has to change it on the intra too, then confirm.                                                   |
| **Sending to the staff**   | For a staff that has its own form: a member opens the form already filled, checks it and sends it, then says so on the platform.                   |
| **BDE calendar link**      | One link for the whole BDE, to paste once into a shared calendar. It is managed under **Shared calendar**.                                         |

## Messages

| Word                     | Meaning                                                                                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Notification**         | A message the platform sends: event confirmed, reminder, access request, member approved or removed.                                                           |
| **Channel**              | Where the notification goes: email, Discord or Slack (none, one or several, **for each type**).                                                                |
| **Webhook**              | The secret address of a Discord or Slack channel, which lets the platform write in it.                                                                         |
| **Card**                 | The formatted message the platform posts on Discord or Slack.                                                                                                  |
| **Reminder**             | The notification sent the day before an event, at the **reminder hour** set in Settings.                                                                       |
| **BDE's style**          | The look shared by every notification: tone, colour, emoji, signature, mentions.                                                                               |
| **Template**             | What a BDE changed of **one** notification, on top of its style: only what is changed is kept.                                                                 |
| **Inserted information** | A pill in a text (the event's title, the date…), replaced in each message by what is specific to it.                                                           |
| **Mention**              | A group (members in charge, author…), a role, a person or `@everyone` chosen for a notification: the only way a message notifies somebody on Discord or Slack. |

## Running it

| Word                 | Meaning                                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Installer**        | The page that guides the installation in the browser. It disappears for good once the platform is installed.                  |
| **Setup code**       | The 8-character code (`K7QM-4XPD`) shown in the terminal, which stops anyone else from installing the platform in your place. |
| **Tutorial**         | The guided visit of the first sign-in: you click the real buttons, with made-up information.                                  |
| **Settings**         | The page where owners change the settings: a short list, one line per subject.                                                |
| **History**          | The read-only list of sensitive actions (who did what, when). Owners only.                                                    |
| **"secrets" volume** | The Docker volume that holds the platform's keys. You must **back it up** along with the database.                            |
| **Backup**           | Two files created by `./scripts/backup.sh`: the database and the keys.                                                        |
| **HTTPS proxy**      | The program (Caddy, Nginx…) that receives visitors over HTTPS and passes them to the platform.                                |
| **Upgrade**          | Moving to a new version of the code: see [Upgrading](upgrading.md).                                                           |
