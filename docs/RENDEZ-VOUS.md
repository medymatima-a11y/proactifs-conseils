# Prise de rendez-vous : URL permanente

`https://proactifsconseils.fr/rendez-vous` est la seule adresse à diffuser.
Sa destination est la règle `/rendez-vous` de `vercel.json` (redirection
temporaire 307, paramètres de requête transmis). Ne jamais mettre d'e-mail ni de
nom dans ces liens : tout paramètre part chez le prestataire.

## Changer de prestataire
1. Remplacer `destination`. Acceptés par les tests :
   `calendly.com/gestionnairedepatrimoine/…`, `meet.brevo.com/…` (adresse à
   vérifier, puis restreindre le test au compte du cabinet) et le repli interne.
2. `node --test tests/rendez-vous.test.js`, livrer, puis
   `node scripts/verifier-rendez-vous.js https://proactifsconseils.fr`.

## Livraison
Le site d'abord ; les e-mails ne visent `/rendez-vous` qu'une fois la règle en
ligne et contrôlée.

## Retour arrière, sans ramener le lien mort
| Panne | Action |
|---|---|
| Page de réservation indisponible | `destination` = `/bilan-patrimonial`, livrer |
| Règle `/rendez-vous` défaillante | corriger par un nouveau commit |
| Autre régression du site | corriger en avant |

Ne pas revenir à un déploiement antérieur à l'ajout de la règle : `/rendez-vous`
répondrait 404 alors que des liens déjà diffusés pointent dessus.
