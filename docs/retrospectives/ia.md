# Rétrospective : l'IA

- Équipe : G18 « Road to CDI »
- Auteurs : Erica Diffo Dedzo

## Ce que j'ai appris sur l'IA du produit

- L'IA ne décide pas seule. Le pipeline de la Data croise six signaux (Google Trends, GDELT, YouTube). Le code calcule le verdict et le score. L'IA (qwen3:8b, modèle libre) lit les textes et rédige les explications.
- Le score d'opportunité est une moyenne pondérée de quatre critères (30, 20, 25, 25 %). Il est calculé par le code, pas par l'IA. C'est plus facile à expliquer et à vérifier.
- Une IA en ligne coûte et peut tomber en panne. Nous avons figé ses réponses à l'avance, dans `cache/opportunities/`. Le site n'appelle aucun modèle.
- Un bon résultat sur les cas qui ont servi à régler les règles ne prouve pas la fiabilité. Il faudra tester sur de nouvelles tendances.

## Ce que j'ai construit pour la Data/IA ou avec elle

- L'export du pipeline vers l'interface : les fichiers JSON lus par le front (#98, ADR 0007).
- L'indicateur du cache sur la fiche produit : le modèle et la date du calcul sont affichés (#100).
- Un schéma de données proposé à la Data le 02/12 : les tables, leurs relations et le format lu par l'interface.
- Le schéma de la base et le chargement des résultats au démarrage (#105, ADR 0008).
- La base sur laquelle la Data a écrit les routes `/api/trends` (#113).

## Mes nouvelles compétences en IA

- Lire un pipeline de données et expliquer d'où vient un score.
- Penser une IA « en cache » : calculer avant, afficher après.
- Écrire des consignes précises pour un agent de code, et vérifier ce qu'il fait.

## L'IA dans de futurs projets

Je la garderai, mais pas pour décider. Elle est utile pour lire beaucoup de texte et rédiger. Les calculs et les décisions doivent rester dans du code qu'on peut relire. Pour un produit, je préfère des réponses pré-calculées et vérifiées : c'est moins cher, plus rapide et plus fiable.

## L'IA pour coder

**Les outils** : Claude Code dans le dev container, et Claude pour préparer mes prompts, relire mes PR et préparer la démo.

**AGENTS.md** : les règles du dépôt pour les agents.

- Pas de `--no-verify`, pas de `eslint-disable`.
- Pas de `npm install` hors du conteneur, pas de clé dans le code.
- Le code produit avec une IA est relu et compris. La ligne `Co-Authored-By` reste dans le commit.

Et ma règle à moi : il me demande avant chaque commande, et il ne fusionne jamais.

**Des exemples**

- **30/11** : Claude Code m'annonce qu'une PR (#62) est prête. Elle n'existait pas. Je l'ai vu avec `gh pr list`.
- Une autre fois, une erreur EIO pendant `gh pr create` : la PR n'était pas créée. J'ai vérifié dans le navigateur.
- **03/12** : pendant une reprise de commits, il enchaîne le commit suivant sans vérifier que le précédent est passé. Le hook pre-commit l'a arrêté. Il s'est aussi trompé sur le fonctionnement de ce hook.

Ma leçon : vérifier avant de croire.

## Les risques à surveiller, en tant que tech-lead

- **Croire l'agent sur parole** : il annonce des choses qui n'ont pas eu lieu (#62). Je vérifie sur GitHub, pas dans sa réponse.
- **Les dépendances** : une faille est arrivée par une dépendance de drei (`cross-spawn`). Et `npm audit fix --omit=dev` a supprimé 179 paquets de développement. Je relis chaque changement du `package-lock.json`.
- **Les secrets dans un prompt** : je n'ai jamais collé la chaîne de connexion Neon dans une conversation. Elle reste dans `.env` et dans Render.
- **La charge de relecture** : le 03/12, j'ai relu de gros changements d'interface en peu de temps. Un bug est passé en production.
- **Le code non compris** : je demande toujours une explication avant d'accepter une correction. Si je ne peux pas l'expliquer au jury, je ne la garde pas.
