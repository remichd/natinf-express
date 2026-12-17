# NATINF Express

Application web mobile installable (PWA) de recherche NATINF. Les recherches sont locales et restent disponibles hors ligne après le téléchargement initial des données.

## Données officielles et génération

`data/liste-natinf-octobre2026.csv` est la « Liste des infractions en vigueur de la nomenclature NATINF » publiée par le ministère de la Justice sur data.gouv.fr. Le fichier reçu est encodé en Windows-1252 et séparé par des points-virgules. Ses colonnes sont : numéro NATINF, nature, qualification, articles qui définissent l'infraction et articles qui la répriment.

`npm run build` convertit les 17 239 lignes en `natinf-data.json`, construit l'index normalisé `natinf-search-index.json`, puis exécute les tests de recherche. Il tente aussi d'actualiser les synonymes et acronymes publics de NATINFo avec les ETag/Last-Modified enregistrés dans `data/taxonomy-cache.json`; en cas d'indisponibilité, il reprend les dernières données en cache et poursuit le build avec le dictionnaire local. `npm run build:offline` ne tente aucun appel réseau. Vercel exécute automatiquement la même commande de build.

Le CSV ne contient pas les peines détaillées, les points, ni les catégories de classement. Ces champs ne sont donc pas inventés; les articles définissant et réprimant sont affichés comme fournis par la source. L'application indique : **Données : ministère de la Justice (data.gouv.fr), Licence Ouverte 2.0**.

## Déployer et installer

- **Vercel :** importe le dépôt `remichd/natinf-express`; `vercel.json` lance le build de données avant de servir le site. Aucune variable d'environnement n'est requise.
- **GitHub Pages :** lance d'abord `npm run build`, puis publie la racine du dépôt.
- **iPhone/iPad :** dans Safari, touche **Partager**, puis **Sur l'écran d'accueil**.
- **Android :** dans Chrome, choisis **Installer l'application** ou **Ajouter à l'écran d'accueil**.

L'installation nécessite une adresse HTTPS. Les données JSON et l'index sont précachés par le service worker pour une utilisation ultérieure hors ligne.

## Recherche et enrichissement

La recherche indexée couvre le numéro NATINF, la qualification, les synonymes, les articles définissant/réprimant, les préfixes et les fautes de frappe. Elle normalise les accents, utilise des concepts explicites dans `data/search-concepts.json`, ignore les termes sans correspondance dans les libellés et classe les résultats par pertinence. Les faits saisis restent sur l'appareil.

Modifie `search-synonyms.js` pour ajouter des expressions familières associées à des numéros NATINF vérifiés. Les synonymes/acronymes publics téléchargés au build enrichissent l'expansion de requête sans rendre l'app dépendante du réseau.

Les circonstances et mappings aggravés sont dans `data/aggravantes.json`. Ajoute les circonstances et NATINF uniquement après vérification d'une source officielle. Pour une combinaison sans mapping, l'app conserve le NATINF de base et signale clairement l'absence de correspondance locale. Le CSV source identifie les infractions mais ne fournit pas une table explicite et complète de circonstances aggravantes; ces associations doivent donc être documentées manuellement plutôt que déduites automatiquement.

## Fichiers principaux

- `data/liste-natinf-octobre2026.csv` : source officielle.
- `scripts/build-data.js` : import CSV, cache conditionnel de taxonomie, données et index de recherche.
- `natinf-data.json`, `natinf-search-index.json`, `natinf-taxonomy.json` : artefacts générés au build.
- `local-search.js`, `search-synonyms.js`, `data/search-concepts.json` : moteur, synonymes et concepts locaux.
- `data/aggravantes.json` : circonstances aggravantes et correspondances NATINF documentées.
- `app.js`, `index.html`, `sw.js` : interface et mode PWA hors ligne.
- `node --test tests/*.test.js` : tests du moteur et des données.

Outil d'aide uniquement : vérifie les résultats dans les sources officielles; il ne constitue pas un avis juridique.
