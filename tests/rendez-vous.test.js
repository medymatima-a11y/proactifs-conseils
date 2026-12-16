'use strict';
/* URL permanente de rendez-vous — https://proactifsconseils.fr/rendez-vous
   La destination vit à un seul endroit (vercel.json). Changer de prestataire =
   changer « destination » ; ces tests refusent une destination dangereuse.
   Aucun appel réseau : la conservation réelle des UTM par Vercel se contrôle
   après livraison avec scripts/verifier-rendez-vous.js. */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const { ecarts, UTM } = require('../scripts/verifier-rendez-vous.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const config = JSON.parse(read('vercel.json'));
const regle = config.redirects.find((r) => r.source === '/rendez-vous');

// Prestataires de réservation autorisés, avec le chemin attendu.
const PRESTATAIRES = {
  'calendly.com': /^\/gestionnairedepatrimoine\/[a-z0-9-]+$/,
  'meet.brevo.com': /^\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)?$/,
};

// Repli d'urgence, sur notre propre site, si le prestataire est en panne.
const REPLI = '/bilan-patrimonial';

function destinationSure(destination) {
  if (destination === REPLI) return true;
  let u;
  try { u = new URL(destination); } catch { return false; }
  return (
    u.protocol === 'https:' &&
    !u.username && !u.password && !u.port &&
    !u.search && !u.hash &&
    Object.prototype.hasOwnProperty.call(PRESTATAIRES, u.hostname) &&
    PRESTATAIRES[u.hostname].test(u.pathname) &&
    !destination.includes('$')
  );
}

test('une seule règle, temporaire, sans condition', () => {
  assert.strictEqual(config.redirects.filter((r) => /^\/rendez-vous/.test(r.source)).length, 1);
  assert.deepStrictEqual(Object.keys(regle).sort(), ['destination', 'permanent', 'source']);
  assert.strictEqual(regle.permanent, false, '307 : la destination pourra changer');
});

test('rien ne masque la règle : ni fichier, ni réécriture, ni règle générale avant elle', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'rendez-vous.html')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'rendez-vous')));
  assert.ok(!config.rewrites.some((r) => r.source.startsWith('/rendez-vous')));
  const avant = config.redirects.slice(0, config.redirects.indexOf(regle));
  assert.ok(!avant.some((r) => r.source.includes(':') && !r.has));
});

test('la destination configurée est sûre', () => {
  assert.ok(destinationSure(regle.destination), regle.destination);
});

test('les destinations dangereuses sont refusées', () => {
  for (const d of [
    'http://calendly.com/gestionnairedepatrimoine/decouverte',
    'https://calendly.com.exemple.test/gestionnairedepatrimoine/decouverte',
    'https://calendly.com@exemple.test/gestionnairedepatrimoine/decouverte',
    'https://calendly.com/quelquun-d-autre/rdv',
    'https://calendly.com/gestionnairedepatrimoine/decouverte?utm_source=fige',
    'https://exemple.test/rdv',
    'https://:hote/rdv',
    '/rendez-vous',
  ]) assert.ok(!destinationSure(d), d);
});

test('la destination n’impose aucun paramètre qui écraserait les UTM entrants', () => {
  assert.ok(!regle.destination.includes('?'));
});

test('repli d’urgence : interne, existant, et seul chemin relatif accepté', () => {
  assert.ok(destinationSure(REPLI));
  assert.ok(fs.existsSync(path.join(ROOT, 'bilan-patrimonial.html')));
  for (const d of ['//exemple.test', '/\\exemple.test', '/bilan-patrimonial/../x', '/']) {
    assert.ok(!destinationSure(d), d);
  }
  assert.deepStrictEqual(ecarts(307, `${REPLI}?${new URLSearchParams(UTM)}`, REPLI), []);
});

test('contrôle après livraison : accepte la redirection attendue, signale les écarts', () => {
  const q = new URLSearchParams(UTM).toString();
  const d = regle.destination;
  assert.deepStrictEqual(ecarts(307, `${d}?${q}`, d), []);
  assert.strictEqual(ecarts(308, `${d}?${q}`, d).length, 1, 'redirection permanente refusée');
  assert.strictEqual(ecarts(404, null, d).length, 1);
  assert.strictEqual(ecarts(307, d, d).length, Object.keys(UTM).length, 'UTM perdus');
  assert.ok(ecarts(307, `https://exemple.test/x?${q}`, d).length > 0);
});

test('page estimation : le bouton pointe vers /rendez-vous', () => {
  assert.match(read('estimation.html'), /<a class="btn-primary" href="\/rendez-vous"[^>]*>Prendre rendez-vous<\/a>/);
});

test('résultat d’estimation : le bouton généré pointe vers /rendez-vous', () => {
  const window = {};
  const faux = { appendChild() {}, set textContent(v) {} };
  const document = { createElement: () => faux, head: faux, getElementById: () => null };
  vm.runInNewContext(read('assets/js/estimation-immo.js'), { window, document, Intl });
  const el = { innerHTML: '', querySelector: () => null };
  window.ProactifsEstim.render(el, { basse: 200000, mediane: 220000, haute: 240000, confiance: 'moyenne' });
  assert.match(el.innerHTML, /<a class="btn-primary" href="\/rendez-vous"[^>]*>Prendre rendez-vous<\/a>/);
});

test('aucun lien de réservation en dur hors de la configuration centrale', () => {
  const ignores = new Set(['node_modules', '.git', '.worktrees', '.claude', 'tests', 'docs', 'prototypes']);
  const autorises = new Set(['vercel.json', 'scripts/verifier-rendez-vous.js']);
  const fautifs = [];
  (function parcourir(dossier) {
    for (const e of fs.readdirSync(path.join(ROOT, dossier), { withFileTypes: true })) {
      const rel = dossier ? `${dossier}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!ignores.has(e.name)) parcourir(rel); continue; }
      if (!/\.(html|js|json)$/.test(e.name)) continue;
      const contenu = read(rel);
      if (contenu.includes('point-conseils-web')) fautifs.push(`${rel} (lien mort)`);
      if (!autorises.has(rel) && /(calendly\.com|meet\.brevo\.com)\/[a-z0-9]/i.test(contenu)) fautifs.push(rel);
    }
  })('');
  assert.deepStrictEqual(fautifs, []);
});

const merci = () => read('merci-guide.html');
const PAR_DEFAUT = '/rendez-vous?utm_source=proactifsconseils&utm_medium=site&utm_campaign=guide-5-erreurs';

/** Exécute le script de suivi avec la requête donnée ; renvoie le lien obtenu. */
function lienApresArrivee(search) {
  const code = merci().match(/<script id="rdv-suivi">([\s\S]*?)<\/script>/)[1];
  let href = PAR_DEFAUT;
  vm.runInNewContext(code, {
    window: { location: { search } },
    document: { getElementById: () => ({ setAttribute: (_, v) => { href = v; } }) },
    URLSearchParams,
  });
  return href;
}

test('parcours guide : un bouton vers /rendez-vous remplace le calendrier', () => {
  assert.match(merci(), /<a class="btn-rdv" id="btnRdv" href="\/rendez-vous\?utm_source=proactifsconseils&amp;utm_medium=site&amp;utm_campaign=guide-5-erreurs">Prendre rendez-vous<\/a>/);
  assert.ok(!/calendly/i.test(merci()));
});

test('parcours guide : sans campagne entrante, le suivi par défaut reste', () => {
  assert.strictEqual(lienApresArrivee(''), PAR_DEFAUT);
  assert.strictEqual(lienApresArrivee('?gclid=abc'), PAR_DEFAUT);
});

test('parcours guide : la campagne entrante est transmise, rien d’autre', () => {
  assert.strictEqual(
    lienApresArrivee('?utm_source=brevo&utm_campaign=juin&email=a%40b.fr&redirect=https://exemple.test'),
    '/rendez-vous?utm_source=brevo&utm_campaign=juin',
  );
  assert.strictEqual(lienApresArrivee('?utm_source=a%40b.fr'), PAR_DEFAUT, 'adresse e-mail refusée');
});

test('page du guide : seuls les utm_* suivent jusqu’à la page de remerciement', () => {
  const html = read('guide-5-erreurs-patrimoniaux.html');
  const code = html.split('/* campagne:debut */')[1].split('/* campagne:fin */')[0];
  const suite = (search) => {
    const bac = { window: { location: { search } }, URLSearchParams, campagne: '' };
    vm.runInNewContext(code, bac);
    return bac.campagne;
  };
  assert.strictEqual(suite(''), '');
  assert.strictEqual(suite('?email=a%40b.fr&gclid=x'), '');
  assert.strictEqual(suite('?utm_source=brevo&email=a%40b.fr&utm_term=c%40d.fr'), '?utm_source=brevo');
  // Les cinq utm_* passent ; une autre clé est refusée même avec une valeur anodine.
  const cinq = '?utm_source=a&utm_medium=b&utm_campaign=c&utm_content=d&utm_term=e';
  assert.strictEqual(suite(cinq), cinq);
  assert.strictEqual(suite('?email=jean&nom=dupont'), '');
  assert.strictEqual(lienApresArrivee(cinq), '/rendez-vous' + cinq);
  assert.strictEqual(lienApresArrivee('?utm_source=a&email=jean&nom=dupont'), '/rendez-vous?utm_source=a');
  assert.ok(html.includes("window.location.href = '/merci-guide' + campagne;"));
});

// frame-src garde calendly.com (hérité, devenu inutile) : son retrait est à décider à part.
test('la CSP n’ouvre rien de plus au prestataire', () => {
  const csp = config.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
  const directives = csp.split(';').filter((d) => /calendly|brevo\.com\/|meet\.brevo/i.test(d)).map((d) => d.trim());
  assert.deepStrictEqual(directives, ['frame-src https://calendly.com https://challenges.cloudflare.com']);
});
