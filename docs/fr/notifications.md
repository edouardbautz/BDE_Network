🇫🇷 Français · [🇬🇧 English](../en/notifications.md)

# Notifications

La plateforme peut prévenir le BDE par **e-mail**, par un salon **Discord**, par un salon **Slack**, ou pas du
tout, et **chaque type de notification peut passer par plusieurs de ces canaux à la fois** (par exemple Discord et
e-mail). **Discord est le plus simple à mettre en place.**

Tout se règle sur une seule page, **Notifications** (une ligne des **Réglages** pour un propriétaire, une entrée du menu pour qui en a seulement le droit) : [relier un canal](#relier-un-canal), [choisir le style du
BDE](#le-style-du-bde), et, si vous le voulez, [où part chaque notification](#une-notification-plusieurs-canaux) et [ce qu'elle
dit](#personnaliser-les-messages). L'installateur demande aussi les canaux, à l'étape 7.

![La page Notifications : les canaux, le style du BDE, puis chaque notification](../images/fr/notifications.webp)

## En cinq minutes

1. Ouvrez **Notifications** et cliquez sur **Relier** pour Discord (ou Slack, ou l'e-mail). Collez l'adresse, puis **Tester et
   relier** : un message d'exemple arrive dans le salon.
2. Cliquez sur **Utiliser la configuration recommandée** : chaque notification part sur les canaux reliés, à la couleur du BDE, en
   mentionnant les personnes qu'elle concerne.
3. **Enregistrer**, dans la barre en bas de la page.

C'est tout. Le reste de ce guide sert à aller plus loin.

## Qui est prévenu, et quand

| Notification                              | Quand                             | Qui est prévenu                                                                                                                                                                     |
| ----------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Demande d'accès** (`memberPending`)     | un nouveau membre demande l'accès | E-mail : les propriétaires et ceux qui ont le droit « Gérer les membres ». Discord ou Slack : le salon.                                                                             |
| **Membre approuvé** (`memberApproved`)    | une demande est approuvée         | E-mail : le membre approuvé (son rôle, un lien de connexion). Discord ou Slack : le salon.                                                                                          |
| **Membre retiré** (`memberRemoved`)       | un membre est retiré du BDE       | Discord ou Slack : le salon. **Jamais d'e-mail** : la personne retirée ne reçoit rien.                                                                                              |
| **Événement confirmé** (`eventConfirmed`) | un événement est confirmé         | Tous les membres approuvés (e-mail : un message par personne), ou le salon. **Le seul message du salon pour une proposition validée** : il dit qui l'a proposée et qui l'a validée. |
| **Rappel** (`eventReminder`)              | la veille d'un événement          | Les membres en charge (e-mail), sinon ceux qui valident les événements ; ou le salon.                                                                                               |
| **Événement proposé** (`eventProposed`)   | un événement est proposé          | E-mail : les propriétaires et ceux qui ont le droit « Valider les événements ». Discord ou Slack : le salon.                                                                        |
| **Proposition validée** (`eventApproved`) | une proposition est validée       | E-mail : **son auteur**, personnellement. Jamais le salon : le salon a l'annonce de l'événement.                                                                                    |
| **Proposition refusée** (`eventRefused`)  | une proposition est refusée       | E-mail : **son auteur**, avec le commentaire du validateur. Jamais le salon : le motif n'est pas pour tout le bureau.                                                               |

Sur chaque canal choisi, la notification part comme le tableau ci-dessus le dit : un e-mail aux personnes
concernées, un message dans le salon pour Discord ou Slack.

**Un seul message par fait.** Quand un validateur valide une proposition, le salon (Discord, Slack) reçoit **un** message :
l'annonce de l'événement, qui affiche **Proposé par** et **Validé par**. La réponse à la proposition (« Proposition
validée », « Proposition refusée ») est **personnelle** : un e-mail à son auteur, jamais un message dans le salon. Ces deux
notifications ne peuvent donc aller que par **e-mail**. Un membre qui est aussi l'auteur ne reçoit pas deux e-mails : l'annonce saute
l'auteur qui reçoit l'e-mail personnel.

**Mentionner l'auteur.** Dans l'annonce d'un événement venu d'une proposition, l'auteur est mentionné **par défaut** : « @auteur, votre
proposition a été validée. », au-dessus de la carte, quand il a donné son identifiant pour cette plateforme et n'a pas validé lui-même sa
proposition. Le [style du BDE](#le-style-du-bde) et les cases de [Qui mentionner ?](#les-mentions) permettent d'en décider autrement. Un BDE qui
avait déjà écrit sa propre annonce la garde telle quelle.

Les messages sont envoyés **après** l'action. **Chaque canal part de son côté** : un salon Discord en panne ne retient
jamais les e-mails ni le message Slack, et n'annule rien de ce qui est déjà parti. Un envoi qui échoue n'empêche pas
non plus l'action : il est écrit dans les journaux du serveur (`docker compose logs app`), avec le nom du canal.

## Relier un canal

En haut de la page, **1. Où envoyer** montre Discord, l'e-mail et Slack, chacun **Relié** ou à **relier**. Relier ou retirer un canal est
**réservé aux propriétaires** : son adresse et ses mots de passe sont des secrets.

- La fenêtre d'un canal demande ce qu'il lui faut (le lien du salon Discord ou du canal Slack, le serveur e-mail) et, si vous ne l'avez pas encore donné, **votre
  propre identifiant** sur cette plateforme (voir [Les identifiants](#les-identifiants-discord-et-slack-des-membres)).
- **Tester et relier** envoie d'abord un vrai message, avec un événement inventé marqué « Message de test ». **Un canal n'est relié que si
  ce message est parti** : si le test échoue, la fenêtre dit pourquoi et rien n'est enregistré.
- **Retirer ce canal** demande confirmation : plus aucune notification n'y part et son adresse est oubliée.

Le pas à pas est plus bas : [Discord](#configurer-discord), [Slack](#configurer-slack-pas-à-pas), [e-mail](#configurer-le-mail).

## Le style du BDE

**2. Le style du BDE** se règle une fois et s'applique à toutes les notifications, sur tous les canaux. L'aperçu à côté change à mesure.

| Réglage                                 | Ce qu'il change                                                                                                                                                         |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ton**                                 | **Sobre** : quoi, quand, où, rien de plus. **Détaillé** : toutes les informations. **Fun** : un mot chaleureux en plus (jamais sur une mauvaise nouvelle).              |
| **Couleur**                             | Celle du BDE, celle de la catégorie de l'événement, ou une autre.                                                                                                       |
| **Emoji du titre**                      | Selon le message, toujours le vôtre, ou aucun.                                                                                                                          |
| **Signature**                           | Une ligne en bas de chaque message, par exemple « Le bureau du BDE ».                                                                                                   |
| **Mentionner les personnes concernées** | Rappel : les membres en charge. Proposition : ceux qui valident. Demande d'accès : ceux qui gèrent les membres. Annonce : l'auteur. Voir [Les mentions](#les-mentions). |

Un BDE qui ne règle rien garde les messages de la plateforme, tels quels.

## Une notification, plusieurs canaux

**3. Chaque notification** a une ligne par notification, avec un bouton par canal : allumé, elle part sur ce canal ; allumez-en plusieurs
pour l'envoyer à plusieurs endroits. **Aucun bouton allumé : rien n'est envoyé.**

- Seuls les **canaux reliés** peuvent être choisis.
- **Proposition validée** et **Proposition refusée** sont personnelles : elles vont droit à leur auteur, par e-mail seulement.
- **Membre retiré** n'a pas d'e-mail : la personne retirée ne reçoit jamais rien.
- Les notifications des événements ne s'affichent que si les événements sont activés (ce que vous aviez choisi est conservé).
- **Tester** envoie la notification telle qu'elle est, sur ses canaux, avec un événement inventé, et ne mentionne que vous.

Une configuration écrite avant la version 1.5.0, avec **un canal par notification**, est lue comme elle était voulue. Rien ne se perd, et
rien ne change tant que vous n'enregistrez pas (voir [Configuration](configuration.md#notifications)).

Les textes sont écrits dans la langue des messages choisie dans **Réglages**, ligne Nom, logo et couleur.

### Enregistrer

Rien ne change avant que vous enregistriez. **Une barre en bas de la page** dit combien de modifications ne sont pas enregistrées :
**Enregistrer** les écrit toutes, **Annuler** remet ce qui était enregistré. Quitter la page avec des modifications en attente demande
d'abord confirmation. Un changement enregistré s'applique au prochain message envoyé.

### Qui peut faire quoi

|                                                                 | Propriétaires | Droit « Personnaliser les notifications » |
| --------------------------------------------------------------- | ------------- | ----------------------------------------- |
| Relier ou retirer un canal, salon du staff                      | Oui           | Non                                       |
| Activer ou couper une notification sur un canal déjà relié      | Oui           | Oui                                       |
| Le style du BDE, les textes, les mentions, les messages de test | Oui           | Oui                                       |

## Messages sur la publication sur l'intra

Quand la plateforme **publie les événements sur l'intra** (un propriétaire l'active dans Réglages, Événements ; voir
[Événements](events.md#publier-sur-lintra)), cinq notifications de plus apparaissent sur la page **Notifications**, sous
**Publication sur l'intra**. Elles sont éteintes tant que vous ne leur choisissez pas de canal.

| Notification                                       | Quand                                                                                     | Qui est prévenu                                                                              |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Publication demandée** (`intraRequested`)        | un événement est confirmé (ou quelqu'un redemande sa publication)                         | **Le staff** : e-mail à ceux qui ont le droit de publier sur l'intra ; le salon du staff.    |
| **Événement modifié sur l'intra** (`intraChanged`) | un événement qui est sur l'intra change                                                   | **Le staff**, avec ce que contient l'intra et ce que l'événement est devenu.                 |
| **Événement retiré** (`intraCancelled`)            | un événement qui était sur l'intra repasse en brouillon, est supprimé ou n'a plus de date | **Le staff**, avec la raison. Rien n'est envoyé pour un événement qui n'a jamais été publié. |
| **Publié sur l'intra** (`intraPublished`)          | le staff répond « J'ai publié l'événement sur l'intra »                                   | E-mail : **l'auteur**. Discord ou Slack : **le salon du BDE**.                               |
| **Publication refusée** (`intraRefused`)           | le staff refuse une demande                                                               | E-mail : **l'auteur**, avec la raison. Discord ou Slack : **le salon du BDE**.               |

- **Qui est « le staff ».** Les membres dont le rôle **liste** le droit **Publier sur l'intra** (un rôle qui détient tous
  les droits, comme Admin, n'est pas le staff : il recevrait toutes les demandes). Quand personne n'a reçu ce droit, ce
  sont les **propriétaires** qui reçoivent les messages par e-mail.
- **Le salon du staff.** Le staff n'est pas forcément sur le Discord ou le Slack du BDE : en bas de la page **Notifications**,
  **Salon du staff**, les propriétaires peuvent lui donner un webhook à lui (Discord et/ou Slack, chacun avec un message de
  test). Les trois messages pour le staff y vont ; sans webhook, ils vont dans le salon du BDE. Les messages pour l'auteur
  vont toujours dans le salon du BDE.
- **Mentionner le staff.** Dans la personnalisation des trois messages pour le staff, cochez **Staff de l'intra** sous
  **Qui mentionner ?** : cela notifie les membres du staff qui ont donné leur **identifiant Discord et/ou Slack** dans leur profil,
  et personne d'autre (Discord reçoit exactement cette liste). Un message de
  test vous mentionne à leur place, sauf si vous demandez des mentions réelles.
- Comme toute notification, elles partent **après** l'action, ne la bloquent jamais, et se personnalisent dans **Notifications**. La **date** affichée est la prochaine à venir ; une
  série dit combien elle a de dates, et la page du staff les liste.

### Quand le staff a son propre formulaire

Quand le staff [reçoit les événements par son propre formulaire](events.md#quand-le-staff-a-son-propre-formulaire), il ne lit rien sur la plateforme : les
cinq messages ci-dessus et le salon du staff ne servent pas, et une seule notification les remplace, sous **Envoi au staff**.

**Envoi au staff oublié** (`intraReminder`) part quand un événement approche et n'a pas été envoyé, ou a changé depuis : par e-mail à ceux qui peuvent
l'envoyer, et dans le salon du BDE sur Discord ou Slack. Elle dit ce qui a changé et ouvre la page de l'événement. Elle part **une fois** par date, et jamais
dans la journée qui suit un changement, quand personne n'a encore rien oublié. Un propriétaire choisit combien de jours avant l'événement, ou jamais, avec le formulaire.

## Messages sur les sauvegardes

Deux notifications pour les propriétaires, **éteintes tant que vous ne leur choisissez pas de canal** (page **Notifications**,
groupe « Sauvegardes » ; la section [Sauvegardes](backups.md) des Réglages le dit tant qu'aucun n'est choisi) :

| Notification                                         | Quand                                          | Qui est prévenu                                                                          |
| ---------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Sauvegarde échouée** (`backupFailed`)              | la sauvegarde de la nuit échoue                | E-mail : **chaque propriétaire**. Discord ou Slack : le salon. Le premier échec du jour. |
| **Aucune sauvegarde depuis 2 jours** (`backupStale`) | aucune sauvegarde n'a réussi depuis deux jours | Les mêmes, une fois par jour tant que cela dure.                                         |

Chacune dit pourquoi, quand la dernière bonne sauvegarde a été faite et sa taille, et porte un bouton vers la section Sauvegardes de la
page Réglages. Elles se personnalisent comme les autres, depuis la page **Notifications**. Au plus un message de chaque sorte par
jour : la plateforme réessaie 30 minutes après un échec (trois fois par jour au plus) et ne se répète pas. Une sauvegarde que vous
demandez avec **Sauvegarder maintenant** et qui échoue est montrée sur la page, pas envoyée.

## Les identifiants Discord et Slack des membres

Pour mentionner quelqu'un, la plateforme a besoin de son **identifiant Discord** et de son **identifiant Slack** : elle les **demande à chaque
membre**, pour chaque plateforme sur laquelle le BDE publie. La règle est la même pour tous, propriétaires et staff compris :

- **Un webhook du BDE** est enregistré (Discord et/ou Slack, sur la page **Notifications**) : l'identifiant de cette plateforme est **obligatoire** pour tout le monde.
- **Un webhook pour le salon du staff** est enregistré (et la publication sur l'intra est activée) : l'identifiant de cette plateforme est aussi obligatoire pour
  les membres qui ont un droit de publier sur l'intra, pour que `{@staff}` puisse les notifier.
- Une plateforme qui n'est pas configurée **n'est pas demandée** ; quand aucune ne l'est, rien n'est demandé.

**À la première connexion**, après 42 et avant la page d'attente, une étape demande les identifiants ; elle ne peut pas être passée. **Quand une plateforme
est ajoutée plus tard**, chaque membre, avec une session déjà ouverte, trouve à sa prochaine page une fenêtre qui demande l'identifiant manquant et qui **ne
peut pas être fermée** (ni avec Échap, ni en cliquant à l'extérieur, ni en allant ailleurs) : la seule autre issue est **Se déconnecter**. Elle s'affiche sur
toutes les pages, pour un propriétaire aussi (celui qui vient d'ajouter la plateforme), mais jamais pendant l'installation, sur la page de connexion ni sur une
page d'erreur. Tant qu'un identifiant manque, la plateforme n'envoie rien d'autre : retirer la fenêtre du navigateur laisse une page vide, et toute action est
refusée jusqu'à ce que l'identifiant soit donné.

**Un propriétaire n'est jamais enfermé dehors.** Un propriétaire qui n'a pas de compte sur une plateforme où le BDE publie ne peut pas donner d'identifiant pour elle : il garde donc deux pages : **Notifications**, où il peut retirer ou modifier le canal (et rien d'autre), et les **Réglages**. Un bandeau au-dessus, impossible à masquer, lui rappelle l'identifiant manquant et renvoie vers la fenêtre qui le demande ; la fenêtre a elle-même un lien vers les canaux. Partout ailleurs la fenêtre s'applique comme pour tout le monde, et les membres, le staff et tous les rôles (le rôle Admin compris) n'ont aucune exception. Dès que le propriétaire retire le canal, plus personne n'a cet identifiant à donner, dès sa page suivante.

Les deux donnent un petit guide, avec des schémas, pour trouver l'identifiant (Discord : _Paramètres → Avancés → Mode développeur_, puis clic droit, ou appui
long sur téléphone, sur votre nom → _Copier l'identifiant de l'utilisateur_ ; Slack : votre profil → ⋮ → _Copier l'ID du membre_), et disent pourquoi : être
mentionné dans les notifications du BDE. Un identifiant est vérifié (Discord : un nombre de 17 à 20 chiffres ; Slack : un U ou un W suivi de lettres et de
chiffres) ; une mention comme `@everyone` est refusée. Il se modifie dans **Mon profil**, avec les mêmes règles (un identifiant obligatoire n'est jamais vidé).
**Un identifiant déjà donné par un autre membre est refusé** : vérifiez-le et, s'il est bien le vôtre, contactez un propriétaire, qui trouve dans l'historique quel
compte le porte. Si votre BDE avait déjà deux fois le même identifiant, personne n'est bloqué : les propriétaires voient de qui il s'agit sur la page Réglages.
La copie de vos données que vous pouvez télécharger le contient, et il est supprimé avec le compte.

## Personnaliser les messages

C'est facultatif : le style du BDE suffit. Pour changer **une** notification, cliquez sur **Modifier** sur sa ligne. Pas de code, rien à
redémarrer.

![Modifier une notification : on clique sur un texte de l'aperçu pour le changer](../images/fr/notification-editor.webp)

### Changer un texte

L'aperçu est **le vrai message**, dessiné par la plateforme avec un événement inventé. **Cliquez sur un texte pour le changer**, là où il
est : le titre, le petit mot avant les informations, la signature. Le sélecteur au-dessus montre le même message sur Discord, sur Slack et
par e-mail.

- **Un seul texte pour tous les canaux.** Chaque canal l'affiche à sa façon, et l'**objet de l'e-mail** suit le titre. Seul l'e-mail d'un
  membre approuvé a son propre texte : il s'adresse à la personne.
- **Insérer une information** ajoute au texte ce qui change d'un message à l'autre : le titre de l'événement, la date, le lieu… Elle
  s'affiche en pastille.
- **Informations affichées** : cochez ce que le message montre.
- **Plus d'options** : le bouton (le montrer ou non, son texte, une adresse `https://` à vous), les mentions pendant les tests, et les
  versions précédentes.
- **Revenir au style du BDE** retire tout ce qui est propre à cette notification.

![La même page sur téléphone](../images/fr/notification-editor-mobile.webp)

Un BDE qui avait écrit, avant cette version, un texte **propre à un canal** le garde : la page dit ce que ce canal a gardé, et **Utiliser le
texte commun** l'abandonne. On ne peut plus en créer de nouveau.

Seul ce que vous avez changé est enregistré : le reste continue de suivre le style du BDE, puis la plateforme (voir
[Quand la plateforme améliore un message](#quand-la-plateforme-améliore-un-message)).

| Information                                                                         | Dans quelles notifications |
| ----------------------------------------------------------------------------------- | -------------------------- |
| Titre, lieu, catégorie et description de l'événement, répétition, membres en charge | Celles des événements      |
| Jour en toutes lettres, heure de début, heure de fin, date et heures ensemble       | Celles des événements      |
| « aujourd'hui » ou « demain »                                                       | Le rappel                  |
| Qui a proposé, qui a répondu, le motif d'un refus                                   | Les propositions           |
| Nom, login 42, campus et rôle de la personne, et qui l'a approuvée ou retirée       | Celles des membres         |
| Qui a demandé, qui a modifié, pourquoi, qui a répondu, l'adresse sur l'intra        | La publication sur l'intra |
| La raison d'un échec, la dernière sauvegarde réussie, le nombre de jours            | Les sauvegardes            |
| L'adresse de la page sur la plateforme, le nom du BDE                               | Toutes                     |

### Les mentions

Cochez sous **Qui mentionner ?** les personnes que le message doit prévenir. Chaque notification ne propose que les groupes
qu'elle concerne :

| Groupe                                    | Qui est prévenu                                                                    | Où                                                           |
| ----------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Membres en charge**                     | Ceux de la date dont parle le message                                              | Annonce, rappel, proposition                                 |
| **Auteur de l'événement**                 | La personne qui l'a créé (dans l'annonce : seulement s'il vient d'une proposition) | Annonce, rappel, réponses du staff                           |
| **Personnes qui valident les événements** | Tous ceux qui en ont le droit, propriétaires compris                               | Annonce, rappel, proposition                                 |
| **Personnes qui gèrent les membres**      | Tous ceux qui en ont le droit, propriétaires compris                               | Demande d'accès, membre approuvé, membre retiré              |
| **Staff de l'intra**                      | Les membres dont le rôle liste ce droit (les propriétaires s'il n'y en a pas)      | Les trois messages pour le staff                             |
| **Propriétaires**                         | Tous les propriétaires de la plateforme                                            | Sauvegardes, demande d'accès, membre approuvé, membre retiré |

- Chaque personne est prévenue par **l'identifiant Discord ou Slack de son profil**. Qui n'en a pas donné n'est pas
  mentionné, et personne d'autre ne l'est à sa place.
- `@everyone` et `@here` (Discord et Slack) et `@channel` (Slack uniquement) préviennent tout le salon.
- Pour un **rôle Discord** ou un **groupe Slack**, ouvrez **Rôles et personnes Discord…** (ou **Groupes et personnes
  Slack…**) et donnez un nom lisible (« Le Bureau ») et l'identifiant de la plateforme. Sur Discord, activez le mode
  développeur (Paramètres, Avancés), puis faites un clic droit sur le rôle et choisissez _Copier l'identifiant_. Sur
  Slack, l'identifiant d'un groupe commence par `S`. Il devient une case comme les autres. Un rôle Discord n'est
  mentionné que sur Discord.

La mention s'écrit dans **le message au-dessus de la carte**, le seul endroit qui prévient quelqu'un. L'e-mail n'a pas de mention : il va
déjà droit aux personnes. Tant que vous ne changez rien ici, c'est le style du BDE qui dit s'il faut mentionner les personnes concernées.

Une **information insérée** (un titre, un lieu, un nom saisi par un membre) **ne mentionne jamais personne**,
quoi qu'elle contienne : seules les cases cochées le peuvent. Un nom encore utilisé par une notification ne peut pas
être retiré de la liste.

### L'essayer

**Tester** envoie la notification **telle qu'elle est à l'écran, enregistrée ou non**, par la vraie connexion de chacun de ses canaux,
marquée « Message de test », avec un événement inventé. L'e-mail part vers **votre propre adresse**.

- Un test est limité à **un toutes les dix secondes par canal**.
- Un test **ne mentionne que vous**, à la place de chaque mention, et dit qui le message mentionnera en vrai (« En vrai, ce message
  mentionnera les personnes qui valident les événements »). Il lui faut l'identifiant Discord ou Slack de votre profil : sans lui,
  personne n'est mentionné et le message le dit. Pour prévenir pour de vrai, activez **Prévenir vraiment
  les personnes mentionnées pendant ce test** dans **Plus d'options**, et confirmez.

### Historique, revenir en arrière

- La même **barre** que sur la page principale enregistre ou annule. Un message avec une erreur (un texte trop long, une adresse qui n'est
  pas en `https://`) est refusé avec l'endroit du problème. Si quelqu'un d'autre a enregistré la même notification avant vous, la page
  vous le dit plutôt que d'écraser son travail.
- **Versions précédentes**, dans **Plus d'options**, garde les 50 dernières. **Restaurer** une version en crée une nouvelle : rien n'est
  perdu, et elle est revérifiée comme n'importe quelle autre.
- Chaque changement est écrit dans l'**historique** (qui, quoi, quelle version), jamais le texte lui-même.

Si un message enregistré ne peut pas être utilisé au moment d'un envoi (par exemple parce qu'il ne correspond plus à ce que la plateforme
accepte), **le message de la plateforme part à sa place** : une notification n'est donc jamais perdue, et la page de cette notification le
dit, avec la date et la raison, jusqu'à ce que vous corrigiez.

### Si vous aviez déjà personnalisé vos messages

Au premier démarrage après la mise à jour, la plateforme **range** les modèles écrits avant le style du BDE : ce que toutes vos notifications
avaient en commun (la couleur, l'emoji, la signature) devient le style, ce qui était écrit à l'identique pour chaque canal n'est gardé qu'une
fois, et ce qui était propre à un canal reste sur ce canal. **Les messages envoyés ne changent pas** : la plateforme dessine chacun avant et
après, et ne range que si les deux sont identiques. La page Notifications dit une fois ce qui a été repris, et les anciens modèles restent
dans les versions précédentes.

### Quand la plateforme améliore un message

Une notification ne garde que ce que vous avez changé : une version plus récente de la plateforme qui améliore ses
messages améliore donc tout ce que vous n'avez pas touché. **Ce que vous avez écrit n'est jamais remplacé.** Quand un
message que vous avez modifié a été amélioré, la page vous dit ce qui a changé, et vous décidez : adapter votre
message, ou le marquer comme vu. Les informations à insérer ne sont jamais retirées dans une version mineure.

### Limites

| Élément                            | Au plus            |
| ---------------------------------- | ------------------ |
| Titre, signature                   | 200 caractères     |
| Petit mot                          | 500 caractères     |
| Texte du bouton, adresse du bouton | 60, 500 caractères |

Discord et Slack ont leurs propres limites : la plateforme coupe ce qui les dépasse, comme elle l'a toujours fait.

### À savoir

- Le style et vos textes sont dans **la base de données** : la sauvegarde de `scripts/backup.sh` les contient, et `restore.sh` les
  remet (voir [Mise à jour](upgrading.md) et [Déploiement](deployment.md)).
- Un message modifié garde le **login** de celui qui l'a écrit (et de celui qui a ajouté une personne à la liste des
  mentions), en texte, même après la suppression de ce compte. Voir la politique de confidentialité.
- Rien de ce qui est tapé dans un message ne peut injecter de code dans un message : chaque texte est échappé pour le
  canal où il part, les liens du bouton doivent être en `https://`, et l'aperçu de l'e-mail s'affiche dans un cadre
  qui n'exécute rien.

## Configurer Discord

1. Dans Discord, ouvrez les paramètres du salon : **Intégrations** → **Webhooks** → **Nouveau webhook**.
2. Choisissez le salon, puis **Copier l'URL du webhook**.
3. Dans la plateforme : **Notifications** → **Discord** → **Relier**, collez l'adresse, puis **Tester et relier**.

Le lien du salon (l'adresse de son webhook) est un secret : ne le publiez jamais. La plateforme le garde chiffré et ne le montre plus.

> **Nom du BDE.** Discord refuse un nom d'expéditeur qui contient « discord » ou « clyde ». Dans ce cas, le
> message part sous le nom du webhook (celui défini dans les paramètres du salon).

## Le rendu sur Discord

Sur Discord, chaque notification est une **carte** (un _embed_), construite de la même façon pour les événements,
les rappels et les membres : **l'essentiel en grands titres, le secondaire en petits champs**.

![Une carte d'événement dans un salon Discord](../images/fr/discord-card.webp)

![Une demande d'accès dans un salon Discord](../images/fr/discord-card-member.webp)

_Illustrations dessinées à partir des vraies cartes envoyées par la plateforme. Discord les affiche avec sa propre
police, selon le thème de chaque lecteur._

- **L'essentiel, en titres, avec une icône devant chacun et une ligne vide entre eux** : le type de carte en petites
  capitales (« NOUVEL ÉVÉNEMENT CONFIRMÉ »), puis 📅 _quand_ (la date, l'heure de début et de fin, le compte à
  rebours), 📍 _où_, et la description de l'événement en citation. Pour un membre : 🪪 le login 42, 🏫 le campus, et
  ce qui s'est passé en citation.
- **Le secondaire, en champs côte à côte** : 🏷️ _Catégorie_ et 👥 _Membres en charge_ (une série ajoute une ligne
  🔁 _Répétition_). Pour un membre approuvé ou retiré : 🎭 _Rôle_ et **qui** a fait l'action (🤝 « Approuvé par … »,
  🚪 « Retiré par … »).
- **Les cartes de proposition** (📝 événement proposé, ✅ validée, ⛔ refusée) disent **qui a proposé** l'événement et, pour une réponse, **qui l'a donnée** ; un refus s'ouvre sur 💬 le **commentaire** du validateur, en citation. Un salon est lu par toute l'équipe : écrivez le commentaire en le sachant.
- **Une icône dans le titre** selon le type : 🎉 événement confirmé, ⏰ rappel de demain, 🔔 rappel du jour, 🙋 demande
  d'accès, ✅ membre approuvé, 👋 membre retiré.
- **Une barre de couleur** : celle de la catégorie pour un événement ; ambre, vert ou rouge pour une demande, une
  approbation, un retrait. Ces trois teintes restent lisibles sur les thèmes clair et sombre de Discord.
- **Un titre cliquable** vers la page concernée (l'événement, ou la page _Membres_), sans carte d'aperçu en double.
  Sans adresse de la plateforme, le titre n'est simplement pas un lien.
- **Une demande d'accès se termine par « 👉 Approuver ou refuser »**, un lien vers la page _Membres_ (seulement quand
  l'adresse de la plateforme est renseignée).
- **Des dates au format Discord** : chaque lecteur les voit **dans son fuseau horaire et sa langue**, avec un compte à
  rebours (« dans 3 jours ») qui se met à jour tout seul.
- **La signature du BDE** : le message arrive au nom du BDE, et la carte porte son nom et son logo au-dessus du titre.
  Le logo sert aussi de **vignette** aux événements ; pour un membre, c'est sa **photo 42** (le logo à défaut). Le logo
  voyage avec le message : il s'affiche même quand la plateforme n'est accessible que depuis le réseau de votre école.
- **Un pied de carte** discret : `BDE_Network`.
- **Le rappel** dit « Rappel · demain » en temps normal, et « Rappel · aujourd'hui » quand il part le jour même de
  l'événement (voir [le rappel de la veille](events.md#comment-fonctionne-le-rappel-de-la-veille)).

La description d'un événement est reprise **sur 350 caractères au plus**, coupée proprement avec « … » : la carte
est un avis, la page de l'événement a le détail. Plus généralement, tout texte trop long pour Discord est coupé
plutôt que de faire refuser le message.

### Sécurité des textes

Un titre, un lieu ou un nom viennent de membres : `@everyone`, `@here`, `<@123…>` ou `<!channel>` y sont rendus
**inoffensifs**. Ils s'affichent comme du texte et personne n'est notifié, dans la carte (la ligne du BDE comprise)
comme dans le nom de l'expéditeur. Chaque envoi interdit en plus toute mention. Un lieu ou un login tient sur
**une seule ligne** : il ne peut pas ouvrir un faux titre.

## Le logo de l'expéditeur

La plateforme **envoie le logo avec le message** : Discord n'a rien à aller chercher, et la carte l'affiche même quand
l'adresse de la plateforme est locale ou n'est accessible que depuis le réseau de votre école.

|                       |                                                                               |
| --------------------- | ----------------------------------------------------------------------------- |
| **Formats acceptés**  | PNG, JPEG, GIF, WebP. **Pas de SVG.**                                         |
| **Taille conseillée** | Un carré de 512 × 512 pixels (128 au minimum), moins de 2 Mo.                 |
| **Forme**             | Discord l'affiche **en rond** : gardez l'essentiel au centre, loin des coins. |

Pour mettre le logo de votre BDE : **Réglages** → **Nom, logo et couleur**. La plateforme choisit l'image ainsi :

1. le logo que vous avez envoyé dans Réglages, s'il y en a un ;
2. sinon, le logo fourni avec la plateforme (un monogramme « BDE » neutre).

**L'image ronde à côté du nom de l'expéditeur** est celle du webhook, que vous choisissez dans Discord : paramètres du salon,
**Intégrations** → **Webhooks**, cliquez sur le webhook, puis sur son image. La plateforme ne peut pas envoyer celle-là avec un
message.

Le **même logo** est dans les e-mails, pour la même raison : il s'affiche dans toutes les messageries, où que soit la personne.
Un logo de plus de 256 Ko envoyé avant que la plateforme ne dessine ses petites tailles est laissé hors des e-mails :
envoyez-le de nouveau et il revient.

**Slack** n'accepte aucune image d'un webhook, donc ses messages portent le nom du BDE seul : mettez votre logo comme icône de
l'application Slack (voir plus bas).

## Slack

> **Discord est plus simple** : un webhook se crée en deux clics, sans application. Slack demande de créer une petite
> application, que le pas à pas ci-dessous pré-remplit. Choisissez-le si votre BDE vit déjà sur Slack.

### Configurer Slack, pas à pas

1. Ouvrez ce lien, connecté à votre espace de travail Slack :
   **[Créer l'application BDE_Network](<https://api.slack.com/apps?new_app=1&manifest_yaml=display_information%3A%0A%20%20name%3A%20BDE_Network%0A%20%20description%3A%20Notifications%20du%20BDE%20(%C3%A9v%C3%A9nements%2C%20rappels%2C%20nouveaux%20membres)%0A%20%20background_color%3A%20'%231e293b'%0Afeatures%3A%0A%20%20bot_user%3A%0A%20%20%20%20display_name%3A%20BDE_Network%0A%20%20%20%20always_online%3A%20false%0Aoauth_config%3A%0A%20%20scopes%3A%0A%20%20%20%20bot%3A%0A%20%20%20%20%20%20-%20incoming-webhook%0Asettings%3A%0A%20%20org_deploy_enabled%3A%20false%0A%20%20socket_mode_enabled%3A%20false%0A%20%20token_rotation_enabled%3A%20false%0A>)**
   Il pré-remplit tout (nom `BDE_Network`, webhooks entrants activés, **aucune autre permission**) à partir de
   [`slack-app-manifest.yml`](../slack-app-manifest.yml). Choisissez votre espace de travail, vérifiez le résumé,
   cliquez sur **Create**.
2. Dans le menu de gauche, ouvrez **Incoming Webhooks**, puis **Add New Webhook to Workspace**, choisissez le salon
   où les messages doivent arriver, et **Allow**.
3. Copiez l'**URL du webhook** (elle commence par `https://hooks.slack.com/services/`). Dans la plateforme :
   **Notifications** → **Slack** → **Relier**, collez-la, puis **Tester et relier**. Cette adresse est un
   secret : ne la publiez jamais.

Conseillé : dans **Basic Information** de l'application Slack, vous pouvez déposer le logo de votre BDE comme
icône.

Le lien est le même pour tous les BDE : le manifeste ne contient rien de personnel. S'il ne s'ouvre pas, allez sur
<https://api.slack.com/apps>, **Create New App**, **From a manifest**, et collez le contenu de
[`slack-app-manifest.yml`](../slack-app-manifest.yml).

### Le rendu sur Slack

Comme sur Discord, chaque notification est une **carte** (Block Kit).

- **Une barre de couleur** : celle de la catégorie pour un événement ; ambre, vert ou rouge pour une demande, une
  approbation, un retrait (comme sur Discord).
- **Un titre en en-tête**, puis la description (350 caractères au plus), _Quand_ sur toute la largeur, et _Lieu_,
  _Catégorie_, _Membres en charge_, _Répétition_ en colonnes.
- **Des dates au format Slack** : chaque lecteur les voit dans son fuseau horaire, avec « aujourd'hui » ou « demain »
  quand c'est le cas. Slack n'a pas de compte à rebours.
- **Un bouton** « Voir l'événement » (ou « Approuver ou refuser » pour une demande d'accès).
- **Un pied** avec le nom du BDE et `BDE_Network`.
- **Pour un membre** : la photo 42 à côté du message, le rôle, et **qui** a approuvé ou retiré.
- **Une notification lisible sur téléphone** : un résumé (« Nouvel événement confirmé : Soirée de rentrée — samedi
  10 octobre 2026 à 20:00 · Foyer du campus »). Il n'apparaît jamais dans le salon, au-dessus de la carte.

Les mentions sont rendues inoffensives dans tous les textes, et chaque message respecte les limites de taille de
Slack. Le nom et l'icône de l'expéditeur sont ceux de **l'application Slack** (`BDE_Network`) : un webhook ne peut
pas les changer message par message.

## Les e-mails

Un e-mail est une vraie page mise en forme, avec une **version texte** pour les messageries qui n'affichent pas le
HTML.

![Une confirmation d'événement par e-mail, en clair et en sombre](../images/fr/email-event.webp)

_Confirmation d'un événement. À gauche en mode clair, à droite le même e-mail en mode sombre._

- **L'en-tête** : le logo du BDE, porté par l'e-mail lui-même, et son nom.
- **Une barre de la couleur de la catégorie** (ambre, vert ou rouge pour une demande, une approbation, un retrait) et **un
  bouton arrondi de la couleur de votre BDE**, comme sur la plateforme ; le texte du bouton est noir ou blanc selon la
  couleur, pour rester lisible. La page, la carte et le texte suivent la palette claire ou sombre de la plateforme.
- **Les lignes** _Quand_, _Répétition_, _Lieu_, _Catégorie_ (avec sa pastille de couleur) et _Membres en charge_, puis
  **un bouton** vers la page concernée (l'événement, ou la page _Membres_). Sans adresse de la plateforme, il n'y a
  pas de bouton.
- **Le texte d'aperçu**, que la boîte de réception montre à côté de l'objet.
- **Un pied discret** : pourquoi la personne reçoit ce message, et `BDE_Network`.
- **La confirmation d'un événement joint un fichier `.ics`** : les messageries proposent « Ajouter à l'agenda ». Il
  contient toutes les dates à venir d'une série, avec les mêmes identifiants que les agendas à abonnement : rien
  n'est ajouté en double. Le rappel n'en joint pas.
- **Pour un membre** : la demande d'accès (avec la photo 42) et l'approbation (un message de bienvenue avec son rôle
  et un bouton pour se connecter). Un retrait **n'envoie jamais d'e-mail**.

Tout ce qu'un membre a saisi est **échappé** avant d'entrer dans la page : il s'affiche comme du texte, jamais comme
du code. La mise en page est faite pour les messageries les plus difficiles : tableaux, styles écrits dans chaque
élément, bouton adapté à Outlook sur Windows, mode sombre pour Apple Mail, Gmail et Outlook, et affichage sur petit
écran.

### Configurer l'e-mail

Dans **Notifications** → **E-mail** → **Relier**, indiquez l'adresse d'expéditeur et le serveur SMTP (serveur, port, identifiant et mot de
passe si besoin). Le serveur est un nom ou une adresse seulement, sans `smtp://` ni port (le port a son propre champ) :
`smtp.mon-ecole.fr`, un nom sans point comme `mailpit`, `localhost`, ou une adresse IPv4 ou IPv6. Le mot de passe est chiffré et ne reparaît jamais. **Tester et relier** envoie un e-mail à
votre adresse avant d'enregistrer.

## Un problème ?

Un message n'arrive pas, une mauvaise image, un titre qui n'est pas un lien : voir
[Problèmes fréquents](troubleshooting.md#les-notifications).
