🇬🇧 English · [🇫🇷 Français](../fr/user-guide.md)

# User guide

This guide is for the board members who use the platform. No technical knowledge is needed.

## Signing in

Go to your platform's address (given by your board) and click **Sign in with 42**. You land on the 42 intra:
authorize the access, and you come back to the platform automatically.

There is no password to remember: signing in goes through your 42 account only.

![The sign-in page](../images/en/login.webp)

## First sign-in: the waiting page

The first time you sign in, your account is **awaiting approval**. A board member who has the "Manage members" right
(an owner, or a role such as President or Secretary) must approve your access and give you a role.

There is nothing else for you to do. The page says whether you will get an e-mail (when the BDE chose to send one), gives the BDE's address if
it entered one, and its button **See if it is approved** lets you in as soon as your request is accepted.

## Once your account is approved

You land on the **home page**: it starts with what concerns you, then come the next event and the ones after it.

- **Getting started**, when you arrive: a few steps that tick themselves (for a member, the last one puts the BDE's events on their phone; for an owner, the logo, a first role, a first member, the messages, a first event). The list goes away with the last step, or with **Hide**, on all your devices.
- **To do**, if you answer requests: the events to validate, the people who ask for access, the events to announce on the intra. A line opens the page where you answer.
- **My proposals**, if you propose events: what waits, what was validated, and what was refused, with the reason and a **Correct** button.

![The home page](../images/en/dashboard.webp)

### The tutorial

On your first visit, the platform offers to show you around: five to seven steps, about two minutes. Each step circles a real button, says
in one sentence what it is for, and waits for you to click it. The steps depend on what your role allows: see the events, propose, validate,
publish on the intra, or set the platform up for an owner.

- **It is a training.** The events, the requests and the roles you handle there are made up: nothing is created, nobody is notified, and neither
  the calendar nor the history changes. A sentence says so at the top of each training page.
- **You are never stuck.** **Skip this step** goes to the next one, **Quit the tutorial** closes it. The platform remembers where you were.
- **To resume it or play it again**: open the menu of your picture, then **Tutorial**.

### Finding your way around

On a computer or a tablet, the menu is a **column of icons on the left**, each with its name under it. On a phone it
is a **bar at the bottom of the screen**, with the same entries and, if you can create events, a round **+** button that opens the form.
It only shows what **your role** allows, in four entries at most:

| Entry        | What is there                                                                                                                                                                              | Who sees it                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| **Home**     | What concerns you today.                                                                                                                                                                   | Everyone.                                        |
| **Events**   | The calendar. Under the title, **To validate** for those who validate, and **To publish on the intra** for those who follow it (**Sending to the staff** when the staff has its own form). | Those who can view events, if the BDE uses them. |
| **Members**  | The people and their access requests. Under the title, the **Roles**.                                                                                                                      | Those who have the "Manage members" right.       |
| **Settings** | A [short list](configuration.md#the-settings-page), with the **Notifications** and the **History**.                                                                                        | Owners.                                          |

A **number** on an entry says how many things wait for your answer. If your role opens only one of these pages (the roles, the notifications,
the publication on the intra), that page is in the menu.

At the foot of the column, your **round picture or initials** open the menu of your account: your name and role,
**My profile**, the **Tutorial**, the theme, the language and **Sign out**. On a phone the same picture is at the top right of the page.
The **Privacy** link is at the bottom of the page.

### Changing the language

The interface exists in French and in English. Open the menu of your account (and use the language icon on public
pages, such as the sign-in page), then choose **Français** or **English**. You stay on the same page, and your choice
is remembered for your next visit.

### Changing the theme

The menu of your account chooses between the **light** theme, the **dark** theme, or your device's setting.

### Confirmation dialogs

Anything that cannot be undone (removing a member, rejecting a request, deleting a role or an event, canceling a
date, replacing a calendar link) first opens **a dialog in the middle of the screen** that explains what is going to
happen. The **Cancel** button is selected by default: `Esc`, a click outside or **Cancel** close the dialog without
doing anything. Changing a member's role and confirming an event also ask for confirmation, but the button is not
red: it is reversible.

## My profile

In the menu of your name, **My profile** shows your account information and your **personal calendar link**, to add
to Google Calendar, Outlook or Apple Calendar. See [Events](events.md#adding-it-to-your-calendar).

The BDE asks your **Discord id** and/or **Slack id** (for each platform it posts on) when you first sign in, and the profile lets you change them:
they are used only to mention you in the messages that concern you (the announcement of an event you proposed that a
validator validated, and the messages for the school's staff when the platform publishes on the intra). The page says where
to find them. A mention, a name or anything that is not an id is refused, and nobody else sees what you enter.

## For those who run the board

### Managing members

You need the **Manage members** right. The **Members** page shows two lists.

![The Members page](../images/en/members.webp)

- **Access requests to approve**: new accounts. Next to each request, a menu offers the **role to give** (the default role
  is picked in advance), then **Approve** or **Reject**.
- **Active members**: all the members. The menu in the **Role** column changes a member's role, after a
  confirmation that recalls the old and the new role.

**Approve** gives access with the chosen role. **Reject** deletes the request. **Remove from BDE** deletes a
member's account, and they can ask for access again by signing in. These actions ask for confirmation. If someone
else has already handled the request, a message explains it and the list updates.

Owners have no role menu: they are managed in **Settings**.

You only act within your own rights. A role that gives a right you do not have is greyed out, and you cannot change
your own role, nor that of a member who has more rights than you. The message shown says why. See
[Roles and rights](roles.md).

### Managing roles

You need the **Manage roles** right. The **Roles** page lists the BDE's roles.

![The Roles page](../images/en/roles.webp)

**Create a role**: give it a name (Treasurer, Secretary…) and tick what its members will be able to do. Each box has
a sentence of explanation. Two roles exist from the installation, and you can edit them: **Admin** (all rights,
except the history and Settings, which are for owners only) and **Membre** (view events).

A role that is still given to members cannot be deleted: give those members another role first.

### Being told about new requests

The BDE can receive an alert when someone asks for access, when a request is approved (the member then receives an
email) and when a member is removed (a message in the Discord or Slack channel, never an email). Everything is set
on the **Notifications** page: an owner links the channel or the email, then they and the members whose role allows it choose the style of the
messages, where each goes and what it says. See [Notifications](notifications.md#in-five-minutes).

### The history (owners)

**History** lists, read-only, the sensitive actions: who approved whom, who was removed, which role changed,
which setting was modified… Each line says when, who, what and on what, in words ("Validated a
proposal"). It cannot be edited or
deleted from the interface.

### The platform's settings (owners)

**Settings** gathers everything the installer asked, plus the logo, the event categories and the reminder hour. A
bar says what is not saved yet; once saved, a change applies at once. See [Configuration](configuration.md#the-settings-page).

## Events

If the BDE uses events, **Events** shows the board's calendar, as a calendar or a list, with filters. You can add an
event to your calendar or subscribe to a feed that updates by itself. If your role allows proposing or validating
events, you create and edit them here (a proposal waits for a validator). See [Events](events.md).

![The events calendar](../images/en/calendar.webp)

## On a phone

The platform works on a phone. The menu is the bar at the bottom of the screen. Events open as a list; **See the
month** shows a colored dot for each day.

<img src="../images/en/mobile.webp" alt="The home page on a phone" width="260">

## Your personal data

The **Privacy** page (a link at the bottom of the sign-in page and of the platform's pages) explains what data is
collected and why. Once signed in, you can **download a copy of all your data** there, as JSON.

## Signing out

Open the menu of your account, then click **Sign out**.

## If something does not work

- **"Page not found"**: the address does not exist, or the item was deleted. The _Back to the home page_ button takes
  you home.
- **"Something went wrong"**: an error occurred on the server. Your data is not lost. Try _Try again_. If it
  continues, give the person who runs the server the **error reference** shown under the message: it helps find the
  cause in the logs.
- For everything else, see the [FAQ](faq.md).
