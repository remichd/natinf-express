# NATINF Express

Application web mobile de recherche d'infractions NATINF, installable sur iOS et Android. La recherche interroge NATINFo en direct et conserve un échantillon local consultable hors ligne. Les favoris et le thème sont enregistrés sur l'appareil.

## Recherche en direct avec Vercel

GitHub Pages ne peut pas appeler directement l'API NATINFo depuis le navigateur, car l'API n'autorise pas les appels CORS depuis `github.io`. Le dossier `api/` contient un proxy Vercel : il appelle NATINFo côté serveur, puis renvoie les résultats à l'application sur la même origine.

1. Crée un compte gratuit sur Vercel et choisis **Continue with GitHub**.
2. Dans Vercel, sélectionne **Add New → Project**, puis **Import** le dépôt `remichd/natinf-express`.
3. Garde le preset **Other** et les réglages par défaut, puis clique **Deploy**.
4. Ouvre l'adresse `*.vercel.app` fournie par Vercel. C'est cette adresse qu'il faut utiliser sur le téléphone pour bénéficier de la recherche en direct.

Vercel redéploiera automatiquement le site à chaque mise à jour de `main`. La recherche NATINFo simple ne demande aucune clé.

### Activer « Décrire les faits » avec Gemini

1. Crée une clé Gemini dans [Google AI Studio](https://aistudio.google.com/apikey).
2. Dans Vercel, ouvre le projet, puis **Settings → Environment Variables**.
3. Ajoute `GEMINI_API_KEY` avec la clé, coche **Production**, puis enregistre.
4. Dans **Deployments**, redéploie le dernier déploiement.

Le modèle par défaut est `gemini-3-flash-preview`. `GEMINI_MODEL` peut le remplacer si nécessaire. L'analyse produit des mots-clés courts, collecte et dédoublonne les fiches NATINFo, puis demande à Gemini de les reclasser selon les faits. Si le reclassement échoue, l'application conserve un classement lexical de secours. L'ensemble du traitement peut prendre plus longtemps qu'une fonction serverless standard; le dépôt configure une durée maximale Vercel de 60 secondes.

Ne mets jamais la clé dans le code ni dans GitHub. Les faits saisis et les fiches candidates compactes sont envoyés à Google Gemini pour générer des mots-clés puis reclasser les résultats. NATINFo fournit les fiches candidates. Les résultats restent des pistes à vérifier, pas un avis juridique.

## Mise en ligne sur GitHub Pages

GitHub Pages peut toujours servir l'application statique : dans les paramètres du dépôt, ouvrez **Pages → Build and deployment**, choisissez **Deploy from a branch**, puis sélectionnez la branche `main` et le dossier `/ (root)`. La recherche en direct nécessite cependant la version Vercel ci-dessus.

## Installation sur smartphone

- **iPhone/iPad :** ouvrez le site dans Safari, touchez **Partager**, puis **Sur l'écran d'accueil**.
- **Android :** ouvrez le site dans Chrome et choisissez **Installer l'application** ou **Ajouter à l'écran d'accueil**.

L'installation nécessite le site publié en HTTPS. Les fichiers PWA (`manifest.webmanifest`, `sw.js` et les icônes PNG) sont servis depuis la racine du site, ce qui convient à ce projet HTML statique sur Vercel. Après une première visite, l'interface et l'échantillon embarqué restent accessibles hors ligne; les recherches en direct nécessitent une connexion.

Les données locales sont un échantillon indicatif et ne remplacent pas la consultation des textes officiels. La description des faits utilise Gemini et NATINFo pour retrouver et classer des fiches candidates.
