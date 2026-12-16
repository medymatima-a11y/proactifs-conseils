'use strict';
/* Contrôle en ligne de l'URL permanente de rendez-vous (lecture seule).
   Usage : node scripts/verifier-rendez-vous.js https://proactifsconseils.fr
   Vérifie : redirection temporaire, destination autorisée, UTM conservés,
   et page de réservation réellement disponible. Code de sortie 1 si écart. */

const path = require('path');
const fs = require('fs');

const UTM = {
  utm_source: 'controle',
  utm_medium: 'email',
  utm_campaign: 'rendez_vous',
  utm_content: 'apres_livraison',
};

function destinationConfiguree() {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  return config.redirects.find((r) => r.source === '/rendez-vous').destination;
}

/** Liste des écarts entre la réponse observée et la redirection attendue. */
function ecarts(statut, location, attendue, utm = UTM) {
  if (![302, 307].includes(statut)) return [`statut ${statut} au lieu de 302 ou 307`];
  if (!location) return ['en-tête Location absent'];
  const base = 'https://proactifsconseils.fr'; // pour le repli interne (chemin relatif)
  const u = new URL(location, base);
  const a = new URL(attendue, base);
  const problemes = [];
  if (u.origin !== a.origin || u.pathname !== a.pathname) {
    problemes.push(`destination ${u.origin}${u.pathname} au lieu de ${attendue}`);
  }
  for (const [cle, valeur] of Object.entries(utm)) {
    if (u.searchParams.get(cle) !== valeur) problemes.push(`paramètre ${cle} perdu`);
  }
  return problemes;
}

async function main(base) {
  if (!base) throw new Error('Indiquer l’adresse du site à contrôler.');
  const attendue = destinationConfiguree();
  const url = new URL('/rendez-vous', base);
  for (const [cle, valeur] of Object.entries(UTM)) url.searchParams.set(cle, valeur);
  const reponse = await fetch(url, { redirect: 'manual' });
  const location = reponse.headers.get('location');
  const problemes = ecarts(reponse.status, location, attendue);
  if (problemes.length === 0) {
    const page = await fetch(new URL(location, url));
    if (page.status !== 200) problemes.push(`page de réservation en erreur (${page.status})`);
  }
  console.log(`${url} -> ${reponse.status} ${location || ''}`);
  if (problemes.length) {
    for (const p of problemes) console.error(`ECART : ${p}`);
    process.exitCode = 1;
  } else {
    console.log('OK : redirection temporaire, UTM conservés, page de réservation disponible.');
  }
}

module.exports = { ecarts, UTM };

if (require.main === module) {
  main(process.argv[2]).catch((e) => { console.error(e.message); process.exitCode = 1; });
}
