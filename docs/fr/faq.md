🇫🇷 Français · [🇬🇧 English](../en/faq.md)

# Foire aux questions

- [Pour commencer](#pour-commencer)
- [Les membres et les rôles](#les-membres-et-les-rôles)
- [Les événements et les agendas](#les-événements-et-les-agendas)
- [Les notifications](#les-notifications)
- [Les données et la sécurité](#les-données-et-la-sécurité)
- [L'exploitation](#lexploitation)

## Pour commencer

### À quoi sert BDE_Network ?

C'est une plateforme pour gérer un BDE d'une école 42 : les membres se connectent avec leur compte 42, le bureau leur
donne des rôles, et le calendrier des événements est partagé et synchronisable avec Google Agenda, Outlook ou Apple
Calendar. Voir le [guide utilisateur](user-guide.md).

### Faut-il savoir programmer pour l'installer ?

Non. Il faut installer Docker, lancer une commande, puis suivre une page dans le navigateur. Voir
[Installation](installation.md). Aucun fichier à modifier.

### Est-ce gratuit ?

Oui. Le projet est libre (licence MIT) et chaque BDE l'héberge lui-même : il n'y a ni abonnement, ni service à payer.
Seul l'éventuel serveur et le nom de domaine ont un coût.

### Faut-il un serveur et un nom de domaine ?

- **Pour essayer**, non : votre ordinateur suffit (`http://localhost:3000`).
- **Pour que les membres s'en servent**, oui : un serveur qui reste allumé, un nom de domaine et un proxy HTTPS. Voir
  [Déploiement](deployment.md).

### Peut-on utiliser un autre compte que 42 ?

Non. La connexion se fait uniquement avec les comptes 42, de façon à ne gérer aucun mot de passe.

### Peut-on installer plusieurs BDE sur la même plateforme ?

Non. Chaque BDE a **sa propre plateforme** : sa base de données, ses réglages, son application 42. Rien n'est
partagé entre deux BDE.

### Où sont les autres fonctionnalités (finances, réunions) ?

Elles sont prévues mais n'existent pas encore. Seuls les **événements** sont disponibles.

## Les membres et les rôles

### Qui peut se connecter ?

Les personnes qui ont un compte 42 dans un des **campus autorisés** (tous les campus si la liste est vide). La
première fois, leur compte est **en attente** : un membre du bureau l'approuve et choisit son rôle.

### Comment devient-on propriétaire ?

Un propriétaire ajoute le login 42 de la personne dans **Réglages**, ligne Propriétaires. Un rôle, même « Tous
les droits », ne rend jamais propriétaire. Voir [Rôles et droits](roles.md).

### Quelle différence entre propriétaire et Admin ?

Le **propriétaire** a tous les droits, y compris l'historique et les Réglages, et ne dépend d'aucun rôle.
**Admin** est un rôle comme un autre, avec « Tous les droits » : il ne voit ni les Réglages ni l'historique.

### Un membre peut-il avoir plusieurs rôles ?

Non, un seul. Pour cumuler des droits, créez un rôle qui les réunit.

### Pourquoi ne puis-je pas donner ce rôle à quelqu'un ?

On ne peut donner que ce que l'on possède : pour attribuer un rôle, il faut avoir tous les droits qu'il accorde. C'est
voulu, pour que personne ne puisse s'accorder plus de droits. Voir
[les règles de sécurité](roles.md#les-règles-de-sécurité).

### Que se passe-t-il quand je retire un membre ?

Son compte est **supprimé** (pas seulement désactivé). Il peut redemander l'accès en se reconnectant. Son lien
d'agenda personnel cesse de fonctionner tout de suite. Si un lien d'agenda du BDE est actif, la plateforme vous
propose d'en générer un nouveau.

### Comment changer le nom, la couleur ou le logo du BDE ?

Dans **Réglages** : la ligne **Nom, logo et couleur**. C'est
immédiat.

### Comment changer la langue ?

Chaque personne choisit la langue de l'interface dans le menu de son compte (sa photo ronde, au pied du menu). La langue des
**messages envoyés** (e-mail, Discord, Slack) est la même pour tout le BDE : ligne **Nom, logo et couleur** de Réglages.

## Les événements et les agendas

### Les événements sont-ils publics ?

Non. C'est le calendrier **interne** du bureau. Les inscriptions des étudiants restent sur l'intra 42.

### La plateforme publie-t-elle mes événements sur l'intra toute seule ?

Non, et elle ne peut pas : l'intra ne lui offre aucune porte d'entrée. Quand un propriétaire active **Publier les événements sur l'intra 42** (Réglages, Événements ; désactivé par défaut), chaque événement confirmé devient une **demande** que le staff de l'école lit, recopie sur l'intra et à laquelle il répond. Si l'événement change ensuite, le staff est prévenu de ce qui a changé. Voir
[Publier sur l'intra](events.md#publier-sur-lintra).

### Notre staff demande les événements par un formulaire. La plateforme peut-elle le remplir ?

Oui, si le formulaire accepte une adresse préremplie (Airtable et Google Forms le font). La plateforme l'ouvre rempli, vous le vérifiez et vous l'envoyez. Voir
[Quand le staff a son propre formulaire](events.md#quand-le-staff-a-son-propre-formulaire).

### Quelle différence entre un brouillon et un événement confirmé ?

Un **brouillon** n'est visible que de son auteur et de ceux qui peuvent valider les événements. Une **proposition**
est un brouillon envoyé aux validateurs, qui la valident ou la refusent. Un événement **confirmé** est visible de
tous les membres, et le confirmer les prévient. Voir [Événements](events.md).

### Pourquoi ne puis-je plus modifier mon événement ?

Une fois un événement **publié**, seul un validateur peut le modifier, même si vous l'avez créé : un événement publié
ne disparaît jamais du calendrier sans l'action d'un validateur. Demandez à l'un d'eux, il modifie librement. Voir
[Événements](events.md#proposer-et-valider-des-événements).

### Pourquoi Google Agenda met-il des heures à afficher un événement ?

Un agenda auquel on s'abonne par lien n'est pas instantané : Google le rafraîchit seulement toutes les quelques
heures, parfois jusqu'à une journée. Ce n'est pas un défaut de la plateforme.

### Que faire si le lien d'agenda a fuité ?

Régénérez-le : l'ancien lien cesse de fonctionner immédiatement. Chaque membre le fait depuis **Mon profil** ; le lien
du BDE se régénère depuis **Événements** → **Agenda partagé**.

### Comment annuler un seul cours d'une série ?

Sur la page de l'événement, choisissez la date dans la liste, puis **Supprimer** et **Seulement celui-ci**. La date est
annulée, le reste de la série n'est pas touché, et la date peut être rétablie (bouton **Rétablir**).

### Comment modifier un seul cours d'une série, ou tous les suivants ?

Choisissez la date, **Modifier**, changez ce qu'il faut, puis **Enregistrer** : une fenêtre demande **Seulement
celui-ci** ou **Celui-ci et les suivants**. Voir [Les événements qui se répètent](events.md#les-événements-qui-se-répètent).

### Comment faire un événement qui se répète toutes les 2 semaines, le lundi et le mercredi ?

Dans le formulaire, choisissez **Personnalisée…** dans **Répétition**, puis _toutes les 2 semaines_, cochez **lundi** et
**mercredi**, et dites comment elle se termine : à une date, ou après un nombre de fois. L'aperçu sous les champs dit la
règle en une phrase et liste les prochaines dates avant tout enregistrement. Voir
[Les événements qui se répètent](events.md#les-événements-qui-se-répètent).

## Les notifications

### Faut-il Discord ou Slack ?

Non. Sans canal, la plateforme n'envoie rien. **Discord** est le plus simple à mettre en place : un webhook se crée en
deux clics. Voir [Notifications](notifications.md).

### Une notification peut-elle passer par plusieurs canaux, ou par un canal différent selon le type ?

Oui, les deux. Sur la page **Notifications**, chaque notification a un bouton par canal relié : allumez ceux que vous voulez (Discord
**et** e-mail pour les demandes d'accès, seulement Slack pour les rappels…). Une notification sans bouton allumé n'est pas envoyée. Voir
[Notifications](notifications.md#une-notification-plusieurs-canaux).

### Pourquoi la personne retirée ne reçoit-elle pas d'e-mail ?

C'est voulu : un retrait n'envoie **jamais** d'e-mail à la personne retirée. Seul le salon Discord ou Slack est
prévenu.

## Les données et la sécurité

### Où sont mes données ?

Sur **votre** serveur, dans votre base de données. Elles ne quittent la plateforme que pour quelques raisons : la
connexion avec 42, l'envoi des notifications que vous avez choisies (Discord, Slack, serveur e-mail), avec le
logo du BDE, et, sauf si vous le désactivez dans Réglages, une requête vers GitHub qui demande la
dernière version publiée (elle ne transporte rien de votre BDE ; voir
[Nouvelles versions](configuration.md#nouvelles-versions)).

### Quelles données sont collectées ?

Pour chaque membre : son login, son nom, son e-mail, son campus et sa photo 42, resynchronisés à chaque connexion.
La page **Confidentialité** de la plateforme le détaille, et chaque membre peut y **télécharger une copie** de ses
données. Voir le [guide utilisateur](user-guide.md#vos-données-personnelles).

### Comment supprimer les données d'une personne ?

**Retirer du BDE** supprime son compte pour de bon. L'historique garde seulement son login, en texte, sans lien
vers un compte.

### Qui voit l'historique ?

Les propriétaires seulement, en lecture seule. Il ne peut être ni modifié ni supprimé depuis l'interface.

### Comment signaler une faille de sécurité ?

**Pas** dans une issue publique. Utilisez le signalement privé de GitHub : voir [SECURITY.md](../../SECURITY.md).

## L'exploitation

### Comment sauvegarder ?

`./scripts/backup.sh` crée deux fichiers : la base de données et les clés (volume `secrets`). **Les deux comptent.**
Voir [Sauvegardes](deployment.md#sauvegardes-et-restauration).

### Comment mettre à jour ?

Sauvegardez, puis deux commandes : `git pull` et `docker compose up -d`. Voir [Mettre à jour](upgrading.md).

### Que faire si la clé de l'application 42 expire ?

Un propriétaire en crée une nouvelle sur l'intra et la colle dans **Réglages**, ligne Adresse et connexion avec 42. Si plus
personne ne peut se connecter, il existe un moyen de secours : voir
[Problèmes fréquents](troubleshooting.md#à-la-connexion).

### Pourquoi `localhost` et pas `127.0.0.1` ou `0.0.0.0` ?

Pour 42, une adresse est une chaîne exacte. La plateforme écrit toujours `localhost` pour votre ordinateur, et refuse
`0.0.0.0`, qui est l'adresse sur laquelle le serveur écoute et non une adresse de site. Ouvrez la plateforme à
l'adresse enregistrée.

### Peut-on la faire tourner sans Docker ?

Le déploiement documenté utilise Docker, et c'est le seul qui est testé. Pour développer, voir le
[guide contributeur](contributing.md).

### Où trouver de l'aide ?

Dans [Problèmes fréquents](troubleshooting.md), puis dans les [issues](https://github.com/edouardbautz/BDE_Network/issues).
Les mots du projet sont dans le [glossaire](glossary.md).
