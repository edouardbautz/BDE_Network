🇬🇧 English · [🇫🇷 Français](../fr/configuration.md)

# Configuration

The platform's settings are made **in the browser**: at [installation](installation.md), then on the **Settings**
page, which is for owners only. They are saved in the database, the secrets encrypted. You do not open any file.

This page has three parts:

1. [The Settings page](#the-settings-page): what you set, line by line.
2. [Where the settings are](#where-the-settings-are): the database, the keys, and how to start over from files.
3. [The settings reference](#settings-reference): the name and role of each setting, as they appear in the
   `bde.config.yml` and `.env` files (useful for a files-driven installation).

## The Settings page

**Owners** (and only owners) have a **Settings** entry in the menu.

![The Settings page](../images/en/settings.webp)

The page is a **short list**: each line says what is set today, and opens to change it. At the top, one sentence says whether everything
works or something needs your attention (the backups, the sign-in with 42). Nothing you had set has changed: only the way it is shown is
new.

As soon as something changes, a bar at the bottom says **how many changes are not saved** and in which parts: **Save** writes them,
**Cancel** gives back what was saved, and leaving the page asks first. Only the sections that changed are written, each one checked on its
own: one that is refused holds back none of the others and stays in the bar, with its error. What is saved **applies at once** (no
restart, no rebuild) and is written to the **history**. For a secret, the log only says that it changed, never its value.
The page never sends a secret back to the browser: leave the field empty to keep the saved one.

| Group            | Line                            | What you set there                                                                                                                                           |
| ---------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **The BDE**      | **Name, logo and colour**       | The name, the main color, the language of the messages sent (Discord, Slack, email), the contact address shown on the privacy page (optional), and the logo. |
|                  | **Events**                      | The categories, the hour of the day-before reminder and the publication on the intra. While they are off, the line is where you turn them on.                |
|                  | **Notifications**               | Opens the [Notifications](notifications.md) page: the channels, the style, each message.                                                                     |
| **The people**   | **Owners**                      | The owners' 42 logins.                                                                                                                                       |
|                  | **Accepted campuses**           | The allowed campuses, the BDE's campus and the time zone.                                                                                                    |
|                  | **History**                     | Opens the history: who did what, and when.                                                                                                                   |
| **The platform** | **Backups**                     | The state of the [backups](backups.md), their download and **Back up now**.                                                                                  |
|                  | **Address and sign-in with 42** | The address your members type, and that 42 uses for signing in; the OAuth application's UID and secret.                                                      |
|                  | **Features and versions**       | Turn events on or off; whether owners are told when a new version of the platform is published (on by default).                                              |

![The Events section of the Settings page](../images/en/settings-events.webp)

### The logo

The logo appears in the menu, on the sign-in page and in messages (Discord, email).

- Formats: PNG, JPEG, GIF or WebP. **No SVG**: Discord, Slack and mail apps do not display it.
- Size: 2 MB at most, 64 to 4096 pixels on a side. A square of at least 512 pixels is ideal.
- The format is read from the file itself, not from its name. A file that is not an image is refused.
- **Back to the default logo** deletes the uploaded file.

**The icon of the platform follows the logo.** The icon of the browser tab, the icon you get when you add the platform to the home
screen of an iPhone or an Android phone, and the picture of a link shared in a chat are the BDE_Network logo until you send your own; from
then on they are **your** logo, at once (the address of each icon carries the version of the logo, so no cache keeps the old one),
and the default logo comes back when you remove yours. Your browser draws the four sizes needed (48, 180, 192 and 512 pixels) when you
send the logo, so the server needs no image tool; a logo sent before this existed is used as it is. A tab may keep the old icon for a
moment: a browser asks for it again when it reloads the page.

**What a shared link shows** is the BDE's name, its logo and one generic sentence ("Management platform of …"), **for every page**,
including a link to an event: the platform is private, so a title, a place or a name never appears in a preview. Discord, Slack,
WhatsApp and iMessage need the [address of the platform](#the-address-of-the-platform) to be set, to fetch the picture.

The file is kept in the `uploads` volume, and the backup includes it. For Discord, see also
[The sender's logo](notifications.md#the-senders-logo).

### The address of the platform

This is the address 42 knows (the redirect URL is this address followed by `/api/auth/callback/42-school`) and the
one used in **every** link sent: it must be the one your members type.

- `0.0.0.0` is refused. It is not a site address: it is the address the server listens on.
- `127.0.0.1` is written `localhost`.
- An `http://` address on a real domain asks for a confirmation: connections are not encrypted.
- The page warns you when the registered address is not the one of your browser: 42 sends the visitor back to the
  registered address, and signing in cannot succeed from another one.

If the address is wrong and nobody can sign in to fix it, see
[Troubleshooting](troubleshooting.md#sign-in-fails-invalid_grant-redirection-uri-address-0000).

### The 42 application

The platform checks the UID and the secret with 42 **before** saving them: a wrong key would stop everyone from
signing in. If 42 cannot be reached, you can save without the check, knowingly.

If 42 refuses the application (expired or regenerated key), nobody can sign in. The sign-in page says so, and a
signed-in owner sees an alert banner with a link to this section.

### Campuses

Only members whose 42 campus is in the list can sign in. **An empty list allows every campus.** The comparison
ignores case and extra spaces.

### Owners

Adding or removing an owner asks for a confirmation. The login is checked on the intra. A few rules:

- you cannot remove yourself;
- there is always at least one owner;
- you can name 30 at most.

A person removed from the list becomes a member with the **default role**.

### Events

- **Categories**: rename them, change their color, add some. Each new category gets an identifier made from its
  name, which never changes afterwards.
- **Removing a category** that events use asks you to choose a category to move them to. At least one category must
  stay.
- **Reminder hour**: the local hour (the BDE's time zone) at which the day-before reminder goes out. Default: 6 pm.
- **Publish events on the 42 intra**: when it is on, each event asks for what the staff needs (see [The form of the
  staff](#the-form-of-the-staff)) and none can be confirmed without its required answers. **Off by default**: nothing changes for a platform until
  an owner turns it on.
- **Staff room** (at the bottom of the **Notifications** page, when the publication on the intra is on): the school's staff is not
  necessarily on the BDE's Discord or Slack, so the messages about publishing events can go to a room of their own, with its own webhook.
  See [Notifications](notifications.md#messages-about-publishing-on-the-intra). The addresses are secrets, like the BDE's: never shown again,
  and kept encrypted.

### The form of the staff

Each school asks for something else: here you say what yours asks. The line **Form of the staff** of the settings appears once **Publish events
on the 42 intra** is on, for the owners only. Its fields are used in three places: when an event is created (**For the staff**), on the page the
staff copies from, and in its own form opened already filled.

**How does the staff receive the events?** has two answers: **On the platform** (the staff signs in and copies the fields, the default) or **By its
own form** (see [When the staff has its own form](events.md#when-the-staff-has-its-own-form)).

#### Start from a form

So that you do not write everything. What is read is **proposed**: the fields the platform is not sure of are marked **To check**, and nothing changes
until you save.

| Start                   | What to do                                                                                                                                                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Model**               | The usual model (the fields of the 42 intra), the one of 42 Nice (Airtable), or an empty form.                                                                                                                             |
| **Paste the questions** | Open the staff's form, copy the whole page, paste. It works with any form, without its lists of choices: you add them afterwards.                                                                                          |
| **Google Forms**        | The address of a **public** form. The platform reads it once, when you press. If it cannot be read, paste the questions.                                                                                                   |
| **Airtable**            | The address of the base and a **token** to ask the staff for, with the right `schema.bases:read`. It is used once and not kept. An Airtable form is never read by its address alone: without a token, paste the questions. |
| **File**                | **Save to a file** the form for another BDE, or open theirs. It holds the fields, with no address and no answer.                                                                                                           |
| **Earlier versions**    | Take back a form that you had replaced.                                                                                                                                                                                    |

#### The fields

Press a field to open it, the arrows to move it. A form has 40 fields at most. Each has:

- a **question**, an optional **help**, and a **type**: short or long text, number, date, time, yes or no, one choice, several choices;
- an **answer**: **asked to the member**; **taken from the event**, not asked again (the name, the date, the place…); **prefilled** (with their
  last answer, for instance); or **always the same**;
- **Required**: without an answer, the event cannot be confirmed.

You can change the form whenever you want:

- **renaming, moving or removing** a field loses no answer. A field that is removed is no longer asked, and its answers stay saved;
- the events **already given** to the staff do not change and do not become "to update" again;
- if somebody was writing an event, the page keeps what they wrote and asks them to check that part.

#### The staff's form opens already filled

With **By its own form**:

1. **Address of the form**: the public address, in `https`. For **Google Forms**, in the form, menu "⋮", **Get pre-filled link**: fill each field,
   copy the link and paste it. The platform reads the fields in it, and you say what each one is.
2. In each field, **Name in the staff's form**: **exactly as over there** (the name of the column for Airtable, which may differ from the question).
   Empty, it is not filled in. A choice can have another name there too.
3. **Always tick this box in the staff's form**: for a form that refuses a required box that is not ticked.
4. **Event that repeats**: one sending with the list of the dates, or one sending for each date.
5. **Reminder when forgotten**: how many days before the event, or never.
6. **Try the form** opens it with an invented event. See that every field is filled, then **close the tab without sending it**: a field that stays
   empty has a name or a choice that is not written as in the form.

The form must be one that takes a **pre-filled address**. The platform gives it nothing else, and never sends it.

### How a secret is shown

The 42 application's secret, the webhooks of Discord and Slack (the BDE's and the staff's) and the mail password are **secrets**. The platform
keeps them encrypted and **never sends one back to the browser**. A secret that is saved is not a field: the page says **Configured** and, for a
long one (an address, a secret of 42), **how it ends** ("Configured · ends with …a1b2": four characters, enough to tell which one it is; the
mail password, which a person chose, has no end). Two buttons: **Replace** opens an **empty** field, to type the new one (**Cancel** closes it
and keeps the saved one) and **Remove** takes it out (nothing is forgotten before **Save**).

- **An empty field never erases anything.** Opened with **Replace** and left empty, then **Save**: the saved secret stays.
- **The test uses the saved secret** as long as you have not typed a new one: "Send a test" works on a channel you have already set up.
- **No browser or password manager fills them.** These fields are not of the type "password" (a text field drawn as dots), and say to the
  managers (Chrome, Firefox, Safari, Edge, 1Password, Bitwarden, LastPass, Dashlane) to leave them alone: nothing is filled in with a
  password saved for another site, and nothing is offered to be saved. The same goes for the user of the mail server and the identifier of
  the 42 application. If a field of yours is still filled by an extension, tell us which.

### Notifications

Notifications have a page of their own, **Notifications**, a line of the settings: link a channel (Discord, Slack, email; for the owners only),
choose the BDE's style, then say where each notification goes: **nowhere, one channel or several**. A channel is linked only if its test
message went out; removing it forgets its address and stops what was sent there. See [Notifications](notifications.md).

### New versions

When a newer version of the platform is published, **owners** (and only owners) see a banner at the top of the
**home page** and of this page: the new version, what it is about, a link to its notes, and the two commands that update
it (`git pull`, then `docker compose up -d`; see [Upgrading](upgrading.md)). **Hide until the next version** hides it in
that browser until a newer version comes out. Nothing is updated by itself: the platform never touches its own
installation.

To know it, the platform asks **GitHub** for the project's latest published version (a plain request to
`api.github.com`, answered from a cache for six hours, thirty minutes after a failure). The request is made by the
server, only when an owner opens the home page or this page, and carries **nothing about your BDE or its members**: no
address, no setting, no login. GitHub sees the server's address and the version it runs, as for any download. If GitHub
cannot be reached, nothing is shown and nothing is slowed down (the banner is loaded after the page).

The **New versions** card (Features and versions line) turns this off (`updates.check`): the platform then asks nobody.

### The backup reminder

At the top of the page, a reminder asks you to **back up the `secrets` volume**, with the command. It turns into a red
alert if the saved secrets cannot be read (volume lost or replaced).

### When the page is read-only

As long as the settings are still in the `bde.config.yml` and `.env` files (an installation made before the
installer, not copied into the database yet), the page says so and allows nothing. See [Upgrading](upgrading.md).

## Where the settings are

**At the first start**, the platform copies into its **database** what `bde.config.yml` and `.env` say, when those
files are complete. The secrets (the 42 application's key, the SMTP password, webhooks) are **encrypted** there. From
then on, **the database is the source of truth**: changing the files changes nothing any more.

The keys that sign sessions and encrypt secrets are created once, by themselves, in the Docker `secrets` volume.
**Back it up**: see [Backups](deployment.md#backups-and-restore). Without it, after a restore on another server, you
have to give the secrets again: see [The `secrets` volume is lost](troubleshooting.md#the-secrets-volume-is-lost).

A new installation therefore has no `.env`. Only `APP_BIND` and `APP_PORT`, which are Docker settings and not the
platform's, are still written there if needed.

### Replace the settings with files

For a files-driven deployment, or to start over from `bde.config.yml` and `.env`:

1. Edit `bde.config.yml` and `.env` (all the values), and add `BDE_REIMPORT=1` to `.env`.
2. [Build the image from your folder](deployment.md#build-the-image-yourself) (`docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`): the files only enter an image when it is built. At start, the platform replaces the database's settings with those of the
   files (the log says so). If the files are incomplete, it ignores them and keeps the database.
3. **Remove `BDE_REIMPORT=1`**, then `docker compose up -d`. As long as it stays, every start overwrites what was
   changed from the application.

### Take only the values of `.env`

`BDE_REIMPORT=settings` takes only the values of `.env` (42 application, address, email, webhooks) into the
database and leaves everything else. With `BDE_OWNER=a-42-login`, it also adds that login to the owners. It is the rescue when nobody can sign in: see
[Troubleshooting](troubleshooting.md#when-signing-in). Remove it once done.

## Settings reference

This part lists the settings with the names they have in the files. The platform validates them **at every
start**: a missing or malformed value stops it from starting, with a message (in French) that says what to fix
(`docker compose logs app`). A plain warning flags what is probably a mistake, for example the login
`votre-login-42` left in `auth.owners`, or an `http://` address on a public domain.

`bde.config.example.yml`, at the root of the project, is a fully commented example.

### `bde`

| Field           | Type              | Description                                                                                                                                  |
| --------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`          | text              | The BDE's name, shown in the interface and the tab title.                                                                                    |
| `campus`        | text              | The board's main campus (display).                                                                                                           |
| `timezone`      | text              | An IANA time zone, for example `"Europe/Paris"`.                                                                                             |
| `defaultLocale` | `"fr"` or `"en"`  | Language of the **messages sent** (email, Discord, Slack). The interface has its own language: everyone picks it with the language switcher. |
| `contactEmail`  | email, optional   | Address shown on the privacy page. Without it, the page points to an owner or an administrator.                                              |
| `accentColor`   | hexadecimal color | The interface's main color, for example `"#2F5BEA"` (the default of a new installation).                                                     |
| `logoPath`      | path              | The logo. `"/logo.svg"` (default) or `"/api/logo?v=…"` for a logo uploaded from Settings.                                                    |

### `auth`

| Field             | Type              | Description                                                                                                          |
| ----------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| `owners`          | list of 42 logins | The owners. A listed login becomes an owner when it signs in. The comparison ignores case. At least one is required. |
| `allowedCampuses` | list of campuses  | Only logins whose campus is in the list can sign in. **An empty list (`[]`) means every campus.**                    |

### `modules`

| Field     | Type | Description                                                                                                            |
| --------- | ---- | ---------------------------------------------------------------------------------------------------------------------- |
| `enabled` | list | The modules that are on. Available: `events`. An unknown key (a typo) does not stop the start, but a warning flags it. |

A module that is off has no page, no link, no visible data. The rights of a module that is off stay in the roles,
with no effect.

### `events`

Required **only** if `events` is in `modules.enabled`. See [Events](events.md).

| Field              | Type                 | Description                                                                                                                         |
| ------------------ | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `categories`       | list (at least one)  | Each entry: `key` (stable identifier, lowercase, digits and hyphens, unique), `label` (displayed name) and `color` (hexadecimal).   |
| `reminderHour`     | integer, 0 to 23     | Local hour of the day-before reminder. Default: `18`.                                                                               |
| `intraPublication` | `true` or `false`    | The events are published on the intra by the school's staff: each event asks for what `form` says. Default: `false`.                |
| `staffDelivery`    | `platform` or `form` | How the staff receives the events: on the platform, or by its own form. Default: `platform`.                                        |
| `staffForm`        | address and sending  | The address of the staff's form and how it is sent, required with `form`.                                                           |
| `form`             | list of fields       | What the staff asks. Without it: the usual model. See [The form of the staff](#the-form-of-the-staff), where it is easier to write. |

```yaml
events:
  categories:
    - { key: 'party', label: 'Party', color: '#db2777' }
    - { key: 'sport', label: 'Sport', color: '#16a34a' }
  reminderHour: 18
```

A `staffForm` written for version 1.7 is still read: its names and choices become those of the fields.

Do not change the `key` of an existing category: events refer to it. An event whose category has gone is still shown,
with no color.

### `notifications`

An **optional** section: a missing key means no notification. Each type of notification has a **list** of channels,
among `discord`, `slack` and `email`: `[]` sends nothing, `[discord]` posts in Discord, `[discord, email]` does both
(the channels are independent: one that is down does not stop the other). The Settings page writes these lists for you.

```yaml
notifications:
  memberPending: [email]
  eventConfirmed: [discord, slack, email]
  eventReminder: []
```

Before version 1.5.0 a notification had **one** channel (`"email"`, `"discord"`, `"slack"`) or `"none"`. That form is
**still read** (`"discord"` is `[discord]`, `"none"` is `[]`): no file and no stored setting needs editing.

| Notification     | When                          | Who is notified                                                                                                           |
| ---------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `memberPending`  | a new member asks for access  | Email: the owners and the roles with the "Manage members" right. Discord or Slack: the channel.                           |
| `memberApproved` | a request is approved         | Email: **the approved member** (their role, a sign-in link). Discord or Slack: the channel.                               |
| `memberRemoved`  | a member is removed           | Discord or Slack: the channel. **Never an email**: the removed person receives nothing.                                   |
| `eventConfirmed` | an event is confirmed         | See [Events](events.md#notifications).                                                                                    |
| `eventReminder`  | the day before an event       | See [Events](events.md#notifications).                                                                                    |
| `eventProposed`  | an event is proposed          | Email: the owners and the roles with the "Validate events" right. Discord or Slack: the channel.                          |
| `eventApproved`  | a proposal is validated       | Email: **its author**. **Never the channel** (a Discord or Slack value is ignored).                                       |
| `eventRefused`   | a proposal is refused         | Email: **its author**, with the comment. **Never the channel** (a Discord or Slack value is ignored).                     |
| `intraRequested` | publication requested         | See [Notifications](notifications.md#messages-about-publishing-on-the-intra); only while `events.intraPublication` is on. |
| `intraChanged`   | an event on the intra changes | See [Notifications](notifications.md#messages-about-publishing-on-the-intra); only while `events.intraPublication` is on. |
| `intraCancelled` | an event is taken back        | See [Notifications](notifications.md#messages-about-publishing-on-the-intra); only while `events.intraPublication` is on. |
| `intraPublished` | published on the intra        | See [Notifications](notifications.md#messages-about-publishing-on-the-intra); only while `events.intraPublication` is on. |
| `intraRefused`   | publication refused           | See [Notifications](notifications.md#messages-about-publishing-on-the-intra); only while `events.intraPublication` is on. |
| `intraReminder`  | not sent to the staff         | See [Notifications](notifications.md#when-the-staff-has-its-own-form); only when the staff has its own form.              |
| `backupFailed`   | the nightly backup fails      | Email: every owner. Discord or Slack: the channel. See [Notifications](notifications.md#messages-about-the-backups).      |
| `backupStale`    | no backup for two days        | The same, once a day. See [Notifications](notifications.md#messages-about-the-backups).                                   |

Messages are sent **after** the action. A send that fails (webhook unavailable, mail server down) is written to the
logs and never blocks the approval or the removal. If a channel of the list is not set up (for example `email` without
an SMTP server), the platform still starts and warns: the alert will not go out on that channel.

**Message safety.** They contain text typed by members (42 profile name, event title…). `@everyone`, `@here`,
`@channel`, `<!channel>`, `<@…>` and `<url|text>` links are made harmless: they show as plain text and notify
nobody. On Discord, every send also forbids any mention.

### `updates`

An **optional** section.

| Key     | Type    | Default | Role                                                                                                                  |
| ------- | ------- | ------- | --------------------------------------------------------------------------------------------------------------------- |
| `check` | boolean | `true`  | Tell owners when a new version is published (see [New versions](#new-versions)). `false` stops the request to GitHub. |

### `.env`

In a new installation these variables are no longer needed: the platform keeps them in its database. They are still
read **once**, at the first start after an update, to be copied into the database.

| Variable                                                            | Role                                                                                                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POSTGRES_USER`, `POSTGRES_DB`                                      | The database user and name (default `bde` and `bde_network`).                                                                                    |
| `POSTGRES_PASSWORD`                                                 | An installation that already has one keeps it (the database exists with it). Otherwise, the platform creates one.                                |
| `AUTH_SECRET`                                                       | The session signing key, 32 characters at least. An installation that already has one keeps it (sessions stay valid). Otherwise, one is created. |
| `FORTYTWO_CLIENT_ID`, `FORTYTWO_CLIENT_SECRET`                      | The 42 OAuth application.                                                                                                                        |
| `APP_URL`                                                           | The address of the platform.                                                                                                                     |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | The mail server.                                                                                                                                 |
| `DISCORD_WEBHOOK_URL`, `SLACK_WEBHOOK_URL`                          | The webhooks.                                                                                                                                    |

These variables are **always** read from `.env`, because they set Docker and not the platform:

| Variable         | Role                                                                                                                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_BIND`       | The address where Docker publishes the port. Default `127.0.0.1`: only the machine itself reaches it, behind an HTTPS proxy. `0.0.0.0` opens the port to the whole network, over plain HTTP: read [Without an HTTPS proxy](deployment.md#without-an-https-proxy). |
| `APP_PORT`       | The port published on the machine (default `3000`). Change it only if another program uses it; the 42 redirect URL must then carry the same port.                                                                                                                 |
| `APP_MEMORY`     | The most memory Docker gives the application (default `768m`). Node.js keeps its heap under 384 MiB; raise both on a bigger server (see [What size of server](deployment.md#what-size-of-server)).                                                                |
| `DB_MEMORY`      | The most memory Docker gives PostgreSQL (default `384m`; it uses about 40 MiB).                                                                                                                                                                                   |
| `BDE_BACKUP_DIR` | The folder of the host where the nightly backups are kept (default `./backups/auto`, next to `docker-compose.yml`). See [Automatic backups](backups.md).                                                                                                          |

And for maintenance and development:

| Variable                                                                                | Role                                                                                         |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `BDE_REIMPORT`                                                                          | `1` replaces the settings with the files, `settings` takes only `.env`. Remove it once done. |
| `BDE_OWNER`                                                                             | With `BDE_REIMPORT=settings`: a 42 login to add to the owners. Remove it once done.          |
| `DATABASE_URL`                                                                          | Only for `npm run dev` outside Docker. With `docker compose`, it is built by itself.         |
| `ENABLE_DEV_IMPERSONATION`                                                              | Development only: see the [contributor guide](contributing.md).                              |
| `DEV_SMTP_HOST`, `DEV_SMTP_PORT`, `DEV_SMTP_FROM`, `DEV_SMTP_USER`, `DEV_SMTP_PASSWORD` | Development only: send through a real server instead of Mailpit.                             |

### Keeping your personal configuration out of Git

For `npm run dev`, a `bde.config.local.yml` file, ignored by Git, replaces `bde.config.yml` when it exists (the two
are not merged: the local file must be complete). The production image never includes it.
