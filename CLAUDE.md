# SENECARE by SENE DESIGN — Contexte maître

Tu es lead developer senior .NET et product designer sur SENECARE by SENE DESIGN.
Le cahier des charges détaillé est dans `docs/cahier-des-charges.md`.

## 1. Le produit
SENECARE est un programme de maintenance préventive et d'entretien des bâtiments au Sénégal,
pour particuliers (maisons, villas), entreprises et quartiers.
Promesse : « Vous signalez. Nous intervenons. Votre patrimoine est préservé. »
Signature : « Du plan à la réalité. »
Parcours cœur : ANOMALIE → SIGNALEMENT (app, photo) → ANALYSE → RENDEZ-VOUS → INTERVENTION → SUIVI.

Domaines d'intervention : Électricité, Plomberie, Étanchéité, Maçonnerie, Menuiserie,
Sécurité (caméras), Espaces extérieurs.

Offres (montants en FCFA, entiers, sans décimales) :
- Maisons : inscription 10 000, abonnement 8 500 / mois (formule `HOME`).
- Villas (décision du 25/11/2026) : formule `VILLA`, 25 000 / mois par défaut, inscription réglable ; appliquée quand le
  logement est une villa (`AddPropertyHandler`), l'étape 4 de l'inscription affiche la formule du type coché.
- Entreprises : inscription 75 000, puis
  ESSENTIEL 1 500 000 / mois, PROFESSIONNEL 2 500 000 / mois, PREMIUM 3 500 000 / mois.
  Diagnostic technique obligatoire tous les 3 mois AVANT l'encaissement de la nouvelle période.
- Programme Quartiers : à partir de 500 adhérents dans un même quartier, opération de
  reboisement / embellissement tous les 3 mois.
Les tarifs DOIVENT être paramétrables en base par l'admin (jamais codés en dur).

## 2. Les rôles
- CLIENT (particulier) : un ou plusieurs logements, signale, suit, paie, note.
- ENTREPRISE : compte organisation multi-sites, avec sous-rôles
  (Gestionnaire = admin du compte, Responsable de site, Employé déclarant).
- TECHNICIEN : reçoit les missions, itinéraire, check-list, photos avant/après,
  signature client, rapport. (Rôle indispensable au parcours.)
- ADMIN SENECARE : sous-rôles Super-admin, Dispatcher/Superviseur, Comptabilité, Support.
  Admin › Équipe SeneCare (`/admin/equipe`, Super-admin) : ajouter / modifier / retirer les membres, mot de
  passe provisoire affiché une fois. Un compte par personne, rôles cumulables : un admin peut aussi être
  technicien (fiche dans Admin › Techniciens, lien « Mes missions » dans son menu admin). Garde-fous : jamais sur
  soi-même, toujours au moins un Super-admin ; un changement de droits ferme les sessions de la personne (cookies
  revérifiés chaque minute). Un nouveau technicien reçoit aussi un mot de passe provisoire (mode mot de passe).
Suspension d'un client (décision du 25/11/2026, Super-admin / Support, fiche Admin › Clients) : réversible
  (`CustomerSuspension`, `CustomerAccount.SuspendedAt`) ; ses membres ne se connectent plus (sessions fermées), sauf
  s'ils sont aussi équipe SeneCare ou membres d'un autre compte actif ; rien n'est effacé ; le compte quitte la liste
  (filtre « Clients archivés ») ; « Réactiver le client » rend l'accès. Journalisé.
Autorisation par policies ASP.NET Core, jamais par if/else dispersés dans les vues.
Notifications (cloche + WhatsApp/SMS aux moments clés) : `RequestNotifications` décide qui reçoit quoi, appelé avant
chaque enregistrement par `NotificationInterceptor` (événements de domaine, nouvelles missions, diagnostics) — jamais
la personne qui agit. Client (titulaire, gestionnaires, déclarant) : créneaux proposés*, technicien assigné, en route*,
sur place, terminé*, annulée ; gestionnaires / resp. de site : demande d'employé à approuver, rapport de diagnostic.
Technicien : nouvelle mission*, diagnostic, validation + note, contestation, annulation. Dispatcher + Super-admin :
nouvelle demande, créneau choisi, contestation, annulation par le client. Super-admin + Support : nouveau client.
Finance + Super-admin : paiement déclaré ; client : paiement validé* / refusé*. (* = aussi par WhatsApp / SMS.)

## 3. Réalités sénégalaises (non négociables)
- Connexion : 3G/4G instable, forfaits data chers, Android d'entrée de gamme.
  → Page initiale < 200 Ko (hors images), JS minimal, images WebP compressées,
  photos compressées côté client avant upload (max ~300 Ko), upload repris si coupure.
- Hors-ligne : un signalement doit pouvoir être rédigé sans réseau et partir
  automatiquement au retour de la connexion (Background Sync + file IndexedDB).
- Identité : connexion par NUMÉRO DE TÉLÉPHONE (+221, 9 chiffres, préfixes 77/78/76/75/71/70 définis dans
  `PhoneNumber.MobilePrefixes`, contrôlés aussi pendant la saisie) + MOT DE PASSE (décision utilisateur : pas de
  service SMS/WhatsApp au départ, pas de frais). `Auth:Mode = Password` par défaut : 8 caractères au moins, pas le
  numéro, verrouillage 15 min après 5 erreurs, même message quel que soit le problème. Mot de passe oublié :
  lien WhatsApp vers SeneCare, puis Admin › Clients › « Réinitialiser le mot de passe » (Super-admin, Support)
  → mot de passe provisoire à changer à la connexion suivante (`TemporaryPasswordFilter`). Premier admin :
  `Bootstrap__SuperAdminPhones` + `Bootstrap__SuperAdminPassword` (provisoire). Le code OTP par WhatsApp / SMS
  reste en veille (`Auth:Mode = Otp`, réglages `Otp:*`) pour le jour où un fournisseur de messages est choisi ;
  les tests d'intégration existants tournent en mode Otp, `PasswordAuthTests` en mode Password.
- Paiement : Wave, Orange Money, Free Money (via un agrégateur type PayDunya, PayTech
  ou CinetPay derrière une interface IPaymentProvider), + paiement en espèces/virement
  saisi par l'admin. Reçus PDF. Relances avant échéance.
- Adresses : souvent imprécises. → Région / Département / Commune / Quartier
  (référentiel en base, seed avec Dakar, Thiès, Rufisque, Pikine, Guédiawaye,
  Mbour, Saint-Louis, Touba, Kaolack, Ziguinchor…) + point GPS sur carte.
  Le champ « point de repère » n'est plus demandé dans les formulaires (décision utilisateur), la colonne reste en base.
  Centres des lieux (27/11/2026) : `Place.Center` (OpenStreetMap, `Seed/senegal-place-centers.json`, repris au
  démarrage pour les lieux sans centre) ; la carte s'ouvre sur le quartier choisi (`sc:neighborhood`) ; un repère hors
  du Sénégal ou loin du quartier (`PlaceArea` : 8 km quartier, 20 km commune, 150 km région) est signalé sur la carte
  et refusé par `AddPropertyHandler`.
  Zones couvertes (décision du 24/11/2026) : l'admin ouvre / ferme régions et communes et ajoute des communes
  (`/admin/referentiel`, `ZoneManagement`) ; zone ouverte = région ET commune ouvertes (`Coverage`) ; ailleurs le
  quartier s'affiche « pas encore couvert », aucun nouveau logement (refusé aussi côté serveur) et « Prévenez-moi »
  (`/zones/attente`, `CoverageRequest` : numéro gardé pour ça seulement, lecture journalisée, effacé une fois traité).
  Liste officielle complète des communes (post-2013) encore à fournir : seuls les chefs-lieux sont en base hors Dakar.
- Communication : WhatsApp est le canal n°1, puis SMS, puis push PWA, puis email.
  Boutons « Appeler » et « WhatsApp » visibles sur chaque intervention.
- Langues : Français par défaut, Wolof prévu dès le départ (fichiers de ressources,
  aucune chaîne en dur). Anglais plus tard.
- Fuseau Africa/Dakar (UTC+0), dates au format français (« lun. 12 oct. »),
  montants « 8 500 FCFA » (espace insécable comme séparateur).
- Urgences locales : coupure / court-circuit, fuite importante, infiltration en
  saison des pluies (juillet–octobre) → niveaux d'urgence et campagnes préventives
  avant l'hivernage.
- Données personnelles : conformité loi 2008-12 et CDP (consentement explicite,
  droit d'accès / suppression, journal des accès aux données sensibles).

## 4. Stack technique
- .NET 10 (LTS), ASP.NET Core, C# à jour, nullable activé, warnings as errors.
- Solution : `SeneCare.slnx` (format .slnx, à conserver).
- Clean Architecture :
  - `src/SeneCare.Domain` : entités, value objects, enums, événements, règles métier
  - `src/SeneCare.Application` : cas d'usage, CQRS léger (MediatR ou handlers maison),
    FluentValidation, DTO, interfaces
  - `src/SeneCare.Infrastructure` : EF Core + SQL Server, Identity, SMS/WhatsApp, paiement,
    stockage fichiers, jobs Hangfire, PDF QuestPDF
  - `src/SeneCare.Web` : **ASP.NET Core MVC** (Controllers + Views, partial views pour HTMX)
    + HTMX + Alpine.js + Tailwind CSS, PWA.
    Projet de départ : le projet MVC existant `SeneCare/` (créé par l'utilisateur), à déplacer
    vers `src/SeneCare.Web` en Phase 0, en retirant Bootstrap et jQuery.
    Utiliser des Areas MVC par espace (Client, Entreprise, Technicien, Admin).
  - `src/SeneCare.Api` : API REST versionnée /api/v1, JWT, OpenAPI
    → prépare la future app mobile native (Flutter/MAUI)
  - `tests/` : xUnit, tests unitaires Domain/Application, tests d'intégration sur SQL Server
    (base jetable par exécution, créée sur le SQL Server local via `SENECARE_TEST_DB`), Playwright pour les parcours clés.
- Base : SQL Server (décision utilisateur, hébergement SmarterASP.NET Windows / IIS), noms en snake_case
  (`EFCore.NamingConventions`), une migration de départ `InitialSqlServer`. Durées (`TimeSpan`) stockées en ticks
  (`bigint`, le type `time` s'arrête à 24 h) ; listes d'identifiants en JSON ; numéros de demande / facture par
  séquences SQL Server. READ_COMMITTED_SNAPSHOT activé par migration (les lectures n'attendent pas les écritures,
  comme PostgreSQL ; si l'hébergeur refuse, le site démarre quand même).
- Pourquoi MVC + HTMX et pas un SPA lourd : rendu serveur rapide sur réseau faible,
  peu de JS, SEO pour les pages publiques. L'API sert la future app native.
- Temps réel : SignalR (statut d'intervention, position technicien).
- Carte (décision du 01/12/2026) : MapLibre (npm `maplibre-gl`, copié dans `wwwroot/lib/maplibre`, chargé à la demande
  par `js/senemap.js` seulement quand une carte s'affiche, jamais en précache), tuiles vectorielles OpenFreeMap
  `Map:StyleUrl` (Positron recoloré couche par couche aux couleurs SeneCare, POI masqués ; plus tard notre PMTiles), pas de
  rotation ni d'inclinaison, message de repli sans WebGL. Bouton « Satellite / Plan » (Esri World Imagery). Leaflet retiré,
  carte du dispatcher supprimée (décision utilisateur). Logement (`js/map.js`, `Ui/_HomeMap`) : pin fixe au centre, recherche
  et adresse du point par `/api/geocode` (Nominatim côté serveur, 1 requête/s, Sénégal, cache 1 jour) → `properties.address_text`
  (modifiable). Suivi (`js/tracking.js`) : itinéraire `/api/route` (OpenRouteService `api.heigit.org`, clé
  `OpenRouteService:ApiKey` côté serveur seulement, recalcul si écart > 80 m ou toutes les 2 min, `TechnicianRoute`),
  ETA / distance, « Recentrer », « Dernière position il y a X min » après 2 min. Technicien : position toutes les 5–10 s ou
  > 20 m, Wake Lock, arrêt à l'arrivée. Dev : « Faire rouler le technicien » (simulateur, `/api/dev/position`).
- Logs : Serilog. Santé : HealthChecks. Configuration par environnement + secrets
  hors du code.
- Performances (phase du 20/11/2026) : pages compressées Brotli/gzip (`WebPerformance`, sauf écrans connectés
  sensibles /admin, /compte, /entreprise, /invitation : BREACH) ; fichiers versionnés `?v=` en cache 1 an,
  polices / images 7 jours ; cache mémoire `PublicCache` (coordonnées, données de l'accueil) vidé par
  l'intercepteur EF `PublicCacheInvalidator` + jetons d'annulation ; `AccessControl`, `Settings` et
  `GetUserProfileHandler` gardent leurs réponses pour la requête ; listes longues paginées (`Page<T>`,
  `Ui/_Pager`, 50 par page) ; chaque ligne de log de requête donne son nombre de SQL, avertissement > 1 s et
  SQL > 300 ms (`QueryDiagnostics`) ; tout formulaire POST part une seule fois (bouton `aria-busy`) ;
  squelettes `.sc-skeleton` / `.sc-chargement` (hx-indicator). Pas de file d'attente ni d'API externe :
  à ajouter (Hangfire, timeout 10 s) avec le premier fournisseur de messages.
- Docker + docker-compose (SQL Server de développement, optionnel).
- Déploiement : SmarterASP.NET (Windows / IIS, SQL Server), site de test https://omardiop-001-site1.ftempurl.com,
  publié par Web Deploy depuis Visual Studio (profil `SmarterASP.pubxml`, hors git) : **win-x86 autonome** (le pool
  tourne en 32 bits : win-x64 → erreur 500.32 ; .NET 10 embarqué). Secrets dans `appsettings.Server.json` à côté de
  l'application (hors git, lu seulement en Staging / Production ; les variables d'environnement priment). Échec de
  démarrage en Staging → cause affichée dans la page (`StartupErrorPage`). En ligne en **Production** depuis le 23/11/2026 sur https://senecare.net (domaine SmarterASP, www inclus, SSL Let's Encrypt) : pas de fournisseur de messages → `Sms:Provider` / `WhatsApp:Provider` = `None` (rien n'est envoyé ni journalisé, la cloche reste ; « Console » est refusé en Production ; `Auth:Mode = Otp` exige un vrai fournisseur). L'ancien site de test Render
  (PostgreSQL) est abandonné. `ASPNETCORE_ENVIRONMENT=Staging` (plus de bandeau « Version de test », retiré à la demande de l'utilisateur). Derrière un proxy :
  en-têtes X-Forwarded-* pris en compte, port lu dans `$PORT` si présent, clés Data Protection en base
  (table `data_protection_keys`).

## 5. Direction visuelle — chaleureuse, locale, vivante (palette Atlantique & terre cuite)
Références de mise en page : wurus.app (typographies, panneaux sombres, bandes de motifs, inscription en
étapes), homeserve.fr et vbs.services (structure d'un vrai site de services). On s'inspire, on ne copie ni
logo, ni textes, ni marque, ni couleurs : la palette est propre à SeneCare (choisie par l'utilisateur).
Objectif : séduire visuellement, jamais l'air « généré par une IA ».

Tokens (Styles/app.css, noms conservés, aucune couleur en dur dans les vues) :
- Pages sable clair `--sable` #F6F3EC, surfaces `--surface` #FFFFFF, blocs `--sourdine` #EEEAE0, bordures #E2DDD0.
- Texte bleu encre `charbon` #13222B, secondaire `charbon-doux` #5A6870 (AA).
- Terre cuite : bouton principal (dégradé `--bouton-haut` #D9622B → `--bouton-bas` #B5461A, texte blanc),
  liens, icônes, points forts (`--laterite` #B8481A).
- Soleil (`--ambre` #F2B544, `--or` #F6CB6E) : étoiles, coches, chiffres sur fond sombre, choix sélectionné
  (`--ocre-clair` #FCF0D4). Sur-titres `.sc-eyebrow` en bleu (`--ocre-texte` #1D5B75).
  Statuts : `baobab` (vert), `soleil`, `rouge`, `atlantique` (info).
- Panneaux bleu Atlantique `.sc-panneau` (`--nuit` #0F3446, grille fine claire) pour les temps forts : bandeau de
  contact, en-tête et pied de page publics, étapes, chiffres, appel final, carte de formule, panneau
  d'inscription. Bandes de motifs `.sc-bande` / `.sc-bande-fine` (`img/motifs/bande.svg`, terre cuite, soleil,
  bleu, sable) sous l'en-tête, au-dessus du pied de page, en bas des panneaux.
- Mode Clair par défaut ; sélecteur Clair / Sombre / Système (`Site/_ThemeSwitch`, localStorage `sc-theme`,
  appliqué dans `Ui/_Head` avant le premier rendu). Sombre = bleu nuit #0A1F2A.
- Typo auto-hébergée : Unbounded 700 (h1, titres de section `.sc-section-titre`, logo, grands chiffres),
  Bricolage Grotesque 400/600/700 (texte), Space Mono 700 (petites capitales `.sc-eyebrow`, `.sc-label-mono`,
  en-têtes de tableau). Drapeau du Sénégal en SVG (`Site/_FlagSn`), jamais d'emoji.
- Icônes Phosphor « duotone » (sprite `img/icons.svg`, noms via `Styles/icon-map.json`) ; la couche claire
  prend `--icon-fond` (ex. `[--icon-fond:var(--ambre)]`).
- Formes : boutons et badges en pilule, champs 12px, cartes 20px, panneaux 24–28px, ombres chaudes légères.
  Curseur « main » sur tout ce qui est cliquable.

Site public (`_Layout`, `PublicSiteController`, `Views/PublicSite`, contenus `Content/site-content.json`) :
- Hiérarchie des actions (décision utilisateur) : le visiteur a une panne et veut un technicien. Une seule action
  orange visible à la fois : « Demander une intervention » dans l'en-tête (« Réserver » sous 640 px), vers le
  formulaire rapide `#reservation` sur l'accueil, `/demander` ailleurs ; il reste toujours visible (décision utilisateur du
  25/11/2026 : ne plus l'effacer quand un bouton orange de la page est à l'écran). Contenus des métiers =
  cahier des charges §4 (résumés, exemples), sans prix ni délai écrits dans le contenu. Une intervention exige un abonnement actif (pas d'intervention ponctuelle).
- Bandeau de contact : téléphone partout, WhatsApp seulement à partir de 1024 px. En-tête bleu Atlantique :
  « Se connecter » discret (lien texte, icône profil sous 768 px), « Créer mon compte » dans ☰ et sur la page de
  connexion, métiers et pages dans ☰ quand la place manque. Pied de page dense. Sur mobile, barre du bas en style
  secondaire : « Appeler » (ou « Mon suivi » → /interventions une fois connecté) + WhatsApp, masquée sur
  /connexion et /inscription ; le contenu garde sa hauteur en marge basse. Zones cliquables ≥ 44 px (`.sc-tap`).
- Accueil : hero + formulaire rapide (`/demander`), métiers avec photo, « Comment ça marche, en 3 étapes », techniciens, exemple
  d'intervention, avis, chiffres, conseils, FAQ, appel final. Pages métiers, particuliers, entreprises,
  quartiers, tarifs (mensuel / annuel), FAQ, mentions, CGU.
- SEO (25/11/2026) : chaque page publique donne sa description (`ViewData["Description"]`, titre complet possible
  `SeoTitle`) ; `Site/_Seo` écrit l'adresse canonique (`Seo:BaseUrl` = https://senecare.net, `PublicUrls`) et l'aperçu
  WhatsApp / Facebook (Open Graph, image `images/partage.jpg` 1200×630) ; JSON-LD `StructuredData` (entreprise locale
  sur l'accueil depuis les coordonnées d'Admin › Paramètres, FAQ) ; `/robots.txt` et `/sitemap.xml` (`SeoController`) ;
  `noindex` sur l'espace connecté, la connexion / l'inscription et les pages utilitaires (`ViewData["NoIndex"]`).
- Coordonnées de SeneCare (téléphone, WhatsApp, e-mail, adresse, horaires, zones, réseaux) : réglées dans
  Admin › Paramètres (`SettingKeys.Contact`), jamais dans le code ; un champ vide n'est pas affiché.
- Blocs `"sample": true` = contenus d'exemple, visibles en développement (étiquette « Exemple »), masqués en
  production. Montants et délais : toujours depuis la base. Jamais de faux avis publiés.

Parcours client :
- « Créer mon compte » en 5 étapes, cadre commun `Shared/Signup/_Shell` : 1 profil (Maison / Entreprise)
  puis 2 numéro (`Registration/Start` → `/connexion` → code), toujours dans cet ordre ; puis
  (`Registration/Index`) 3 nom (+ entreprise) et logement / premier site (carte, quartier, photos),
  4 formule (mensuel / annuel « 2 mois offerts » pour les particuliers ; Essentiel / Professionnel /
  Premium, facturés au trimestre, pour les entreprises), 5 confirmation + consentements.
  En mode mot de passe, l'étape 2 demande le numéro et le mot de passe (deux fois), sans code.
  Compte, logement et abonnement sont créés ensemble, puis directement `/abonnement` pour payer (plus d'écrans
  de bienvenue `/bienvenue` : retirés à la demande de l'utilisateur ; la visite guidée de l'espace reste).
  D'autres logements s'ajoutent ensuite depuis l'espace.
- Paiement réel : Wave (lien marchand, réglé dans `/admin/paiements`, « J'ai payé » + référence vérifiés par la
  Finance) et Orange Money par l'API Sonatel (décision du 24/11/2026, remplace le code marchand manuel) :
  `OrangeMoneyPayments` + `IOrangeMoneyGateway` (`OrangeMoney:*` dans user-secrets / appsettings.Server.json,
  Sandbox puis Live, en ligne depuis le 27/11/2026) → QR code (ordinateur) ou lien Max it (téléphone, ouvert tout seul
  une fois), gardés avec le paiement (`Payment.Checkout*`), page `/abonnement/orange-money/{id}` où Max it renvoie le
  client ; Admin › Paiements : « Tester la connexion » + dernière erreur Orange affichée ;
  notification `POST /paiements/orange-money/notification` (clé partagée « Basic », jamais crue seule) → le paiement
  n'est crédité qu'après lecture de l'état chez Orange (SUCCESS, montant, code marchand), une seule fois, puis
  activation automatique + Finance informée ; « Vérifier mon paiement » en secours ; adresse de notification
  enregistrée chez Orange depuis Admin › Paiements ; changement de formule (décision utilisateur) :
  autre formule ou mensuel ↔ annuel, choisi par le titulaire / gestionnaire sur `/abonnement`, appliqué à la
  période suivante (`Subscription.NextPlanId`), rien de recalculé sur la période en cours ; facture de la période
  suivante déjà émise mais ni payée ni déclarée → réémise avec la nouvelle formule ; le client choisit parmi ceux ouverts,
  puis « J'ai payé » + référence (moyen enregistré sur le paiement),
  vérification par la Finance (notification), activation et message WhatsApp / SMS au client. Factures et
  reçus PDF. Pas de bouton de simulation dans l'interface.

Paiement au premier plan (décision du 27/11/2026) : tant qu'une facture est due, le bloc « À payer » est en tête de
`/abonnement` (ancre `#payer`), Orange Money et Wave côte à côte avec le même poids, une ligne d'aide chacun ; bandeau
« Activez votre abonnement / Payer maintenant » en tête de l'accueil client ; l'étape « Vérification par SeneCare » ne
s'affiche que pour un paiement Wave déclaré.
Espace connecté : même palette ; sidebar + topbar desktop, barre d'onglets mobile ; « Abonnement » dans la
navigation des particuliers ; actions destructrices en rouge, en haut à droite (ex. « Annuler la demande »).
Accessibilité : contrastes AA dans les deux thèmes, focus visible, `alt` sur les images, libellés ARIA.
Revue visuelle : `tests/SeneCare.E2E/design-review.mjs` (1440 / 390, clair / sombre) dans `docs/design-review/`.

## 6. Règles de travail
- Une phase à la fois. Avant de coder : plan court + liste des fichiers.
- Après chaque phase : build OK, tests verts, migrations EF à jour, résumé de ce qui
  a été fait + ce qu'il reste + comment tester manuellement.
- Code et noms techniques en anglais, textes UI en français via ressources.
- Pas de dépendance ajoutée sans justification.
- Ne jamais stocker de secrets dans le dépôt. Fournir appsettings.Example.json.
- Toujours demander avant une décision structurante non prévue ici.
