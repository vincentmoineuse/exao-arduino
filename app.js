// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/* EXAO Arduino — appli unique pour les boîtiers du labo (Arduino Uno + shield Grove, 115 200 bauds)
   Lignes reçues de l'Arduino (une par mesure) :
     Température 3 sondes : "T;T1;T2;T3"              (°C, "NA" si sonde absente)
     Pression             : "P;pression_kPa;CAN"
     Intensité sonore     : "S;moyenne;max;min" (enveloppe, sketch du 01/12/2026 ; ancien "S;rms;crête;moyenne" encore accepté)
     Voltmètre-ampèremètre: "M;Umoy;Ueff;Imoy;Ieff;f;sat" et "CAL;zU;zI;gU;gI"
     Vitesse du son       : "T;médiane_µs;min;max;n"   (temps aller-retour, n = mesures valides)
     Mouvement            : "X;temps_ms;echo_µs"        (même boîtier ultrasons, après la commande MV1 ; MV0 pour revenir)
     Tachymètre           : "R;f_impulsions_Hz;n"
     pH-mètre             : "H;pH;tension_mV;n_points" et "CALH;pH1;mV1;pH2;mV2;pH3;mV3" (commandes CA<pH>, CB<pH>, CC<pH>, RAZ, CAL)
     Spectrophotomètre    : AS7341 "SP;gain;sat;F415;F445;F480;F515;F555;F590;F630;F680;CLEAR;NIR"
                            ou AS7262 "SP;gain;sat;V450;B500;G550;Y570;O600;R650",
                            "SPI;gain;t_ms;led;mli;capteur", "SPE;erreur" (commandes AUTO, G<n>, P<mli>, L0, L1, INFO)
   Luxmètre             : "LX;lux;tension_A0_mV" (VEML7700 en I2C), "LXE;erreur"
   Photomètre           : "L;valeur_CAN;tension_mV" (Grove Light Sensor v1.2 sur A0, moyenne de 64 lectures)
   Voltmètre-ampèremètre v2 : "M;...;sat;P;phi" (puissance active en W, déphasage en degrés ou NA)
   Commandes envoyées au voltmètre-ampèremètre : ZU, ZI, GU<gain>, GI<gain>, RAZ
   Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse */
'use strict';

const $ = id => document.getElementById(id);
const pause = ms => new Promise(r => setTimeout(r, ms));
const msg = e => (e && e.message) ? e.message : String(e);
const store = {
  get(k, d) { try { const v = localStorage.getItem('exao.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('exao.' + k, JSON.stringify(v)); } catch (e) {} }
};
const fmt = (x, n) => (x == null || !isFinite(x)) ? '—' : (Math.abs(x) < 0.5 * 10 ** -n ? 0 : x).toFixed(n).replace('.', ',');
const num = s => parseFloat(String(s).replace(',', '.'));
const moyenne = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;

/* =================== navigation =================== */
// chaque onglet -> boîtier qui l'alimente (le boîtier ultrasons sert à deux onglets)
const GROUPE = { temp: 'temp', pres: 'pres', son: 'son', va: 'va', osc: 'va', vit: 'ultra', mvt: 'ultra', tach: 'tach', ph: 'ph', spec: 'spec', lux: 'lux', pho: 'pho' };
const NOM_BOITIER = { temp: 'Température', pres: 'Pression', son: 'Intensité sonore', va: 'Voltmètre-ampèremètre', ultra: 'Ultrasons (vitesse du son, mouvement)', tach: 'Tachymètre', ph: 'pH-mètre', spec: 'Spectrophotomètre', lux: 'Luxmètre', pho: 'Photomètre' };
// pages de l'appli : icône, nom, couleur, description, domaine du programme, capteur
const PAGES = {
  accueil: { ico: '🏠', nom: 'Accueil', c: '#1f4e8c' },
  va:   { ico: '⚡', nom: 'Voltmètre-ampèremètre', court: 'Volt-ampèremètre', c: '#b8860b', dom: 'Électricité', txt: 'U, I, puissance, déphasage, énergie', cap: 'boîtier V/A',
          etat: 'test', note: "boîtier monté (14/12/2026), étalonnage en cours ; la puissance active et le déphasage n'ont été vérifiés que sur des signaux simulés." },
  osc:  { ico: '📈', nom: 'Oscilloscope (boîtier V/A)', court: 'Oscilloscope', c: '#b8860b', dom: 'Électricité', txt: 'courbes u(t) et i(t), valeur crête, période, déphasage', cap: 'boîtier V/A',
          etat: 'test', note: "vérifié sur des signaux simulés ; demande le sketch voltmetre_amperemetre_v2 du 14/12/2026." },
  tach: { ico: '⚙️', nom: 'Tachymètre', c: '#37474f', dom: 'Électricité', txt: 'Fréquence de rotation d\'un moteur', cap: 'capteur IR ou Hall' },
  mvt:  { ico: '🚗', nom: 'Mouvement', c: '#00695c', dom: 'Mécanique', txt: 'Position, vitesse, accélération', cap: 'boîtier ultrasons' },
  vid:  { ico: '🎬', nom: 'Pointage vidéo', c: '#6a1b9a', dom: 'Mécanique', txt: 'x(t), y(t), v, a, énergies', cap: 'sans Arduino' },
  pres: { ico: '🎈', nom: 'Pression', c: '#1f4e8c', dom: 'Mécanique', txt: 'Suivi P(t), loi de Boyle-Mariotte', cap: 'capteur MPX5700AP' },
  temp: { ico: '🌡️', nom: 'Température', c: '#c0392b', dom: 'Thermique', txt: '1 à 3 sondes, courbes θ = f(t)', cap: 'sondes DS18B20' },
  son:  { ico: '🔊', nom: 'Intensité sonore', c: '#8c3b1f', dom: 'Signaux', txt: 'Niveau en dB, L = f(distance)', cap: 'capteur de son',
          etat: 'test', note: "le sketch intensite_sonore du 01/12 (moyenne de l'enveloppe, mesure du silence) n'a pas encore été essayé avec le boîtier." },
  vit:  { ico: '📏', nom: 'Vitesse du son', c: '#00838f', dom: 'Signaux', txt: 'Écho ultrasonore, d = f(t)', cap: 'boîtier ultrasons' },
  pho:  { ico: '🔆', nom: 'Photomètre', c: '#6a1b9a', dom: 'Signaux', txt: 'Loi de Malus I = f(θ), loi en 1/d², suivi I(t)', cap: 'capteur de lumière Grove',
          etat: 'dev', note: "le boîtier photomètre n'est pas encore monté ; le sketch photometre et cette page n'ont été vérifiés qu'en simulation." },
  lux:  { ico: '💡', nom: 'Luxmètre', c: '#f9a825', dom: 'Signaux', txt: 'Éclairement, E = f(d), f(θ), photocapteurs', cap: 'capteur VEML7700',
          etat: 'dev', note: "le capteur VEML7700 n'est pas encore au labo ; le sketch luxmetre, le boîtier et cette page n'ont été vérifiés qu'en simulation." },
  ph:   { ico: '🧪', nom: 'pH-mètre', c: '#2e7d32', dom: 'Chimie', txt: 'pH, titrage pH-métrique', cap: 'sonde pH Grove',
          etat: 'dev', note: "la sonde n'est pas encore au labo ; le sketch ph_metre et cette page n'ont été vérifiés qu'en simulation. Matériel prévu : kit Grove PH Sensor (Seeed 110020291) ou carte pH analogique sur A0." },
  spec: { ico: '🌈', nom: 'Spectrophotomètre', court: 'Spectro', c: '#5e35b1', dom: 'Chimie', txt: 'Spectre, absorbance, Beer-Lambert, cinétique', cap: 'capteur AS7341 (ou AS7262)',
          etat: 'dev', note: "le capteur AS7341 n'est pas encore au labo ; les sketchs spectro_as7341 / spectro_as7262, le boîtier et cette page n'ont été vérifiés qu'en simulation." },
  cr:   { ico: '📝', nom: 'Compte rendu', c: '#5d4037', dom: 'Outils', txt: 'Tableau, graphique et annotations, à imprimer ou en PDF', cap: 'données d\'une autre page' },
};
const ETATS = { test: ['🧪', 'en test', 'Page en test'], dev: ['🚧', 'en développement', 'Page en cours de développement'] };
(() => {                                           // construction du menu et des tuiles de l'accueil
  const cles = Object.keys(PAGES);
  $('menu').innerHTML = cles.map(k => `<button data-vue="${k}" style="--c:${PAGES[k].c}"${PAGES[k].etat ? ` data-etat="${PAGES[k].etat}"` : ''}><i>${PAGES[k].ico}</i>${PAGES[k].court || PAGES[k].nom}</button>`).join('');
  const doms = [...new Set(cles.map(k => PAGES[k].dom).filter(Boolean))];
  $('tuiles').innerHTML = doms.map(d => `<div class="domaine">${d}</div><div class="tuiles">` +
    cles.filter(k => PAGES[k].dom === d).map(k => `<button class="tuile" data-vue="${k}" style="--c:${PAGES[k].c}"><i>${PAGES[k].ico}</i><div><b>${PAGES[k].nom}</b><span>${PAGES[k].txt}</span><em>${PAGES[k].cap}</em>${PAGES[k].etat ? ` <em class="${PAGES[k].etat}">${ETATS[PAGES[k].etat][0]} ${ETATS[PAGES[k].etat][1]}</em>` : ''}</div></button>`).join('') +
    '</div>').join('');
  document.querySelector('#menu [data-vue=accueil]').classList.add('actif');
  cles.filter(k => PAGES[k].dom && k !== 'cr').forEach(k => {   // bouton « Compte rendu » sur chaque page de mesure
    const b = document.createElement('button');
    b.className = 'cr-bouton noprint'; b.textContent = '📝 Compte rendu';
    b.title = 'Préparer un compte rendu avec les mesures de cette page';
    b.onclick = () => { crSource = k; montrer('cr'); };
    $('vue-' + k).querySelector('h1').append(b);
  });
  cles.filter(k => PAGES[k].etat).forEach(k => {      // bandeau d'état en haut des pages pas encore validées
    const e = ETATS[PAGES[k].etat], d = document.createElement('div');
    d.className = 'statut ' + PAGES[k].etat;
    d.innerHTML = `<b>${e[0]} ${e[2]}</b> : ${PAGES[k].note} Les résultats sont à vérifier ; signaler tout problème au laboratoire.`;
    $('vue-' + k).querySelector('h1').after(d);
  });
})();
const ouvrirMenu = o => { $('menu').hidden = !o; $('page').setAttribute('aria-expanded', o); };
$('page').onclick = e => { e.stopPropagation(); ouvrirMenu($('menu').hidden); };
document.addEventListener('click', e => { if (!$('menu').hidden && !e.target.closest('#menu')) ouvrirMenu(false); });
let vue = 'accueil';
let crSource = null;
function montrer(v) {
  if (PAGES[v].dom && v !== 'cr' && v !== vue) crSource = v;
  vue = v;
  document.querySelectorAll('.vue').forEach(s => s.hidden = s.id !== 'vue-' + v);
  document.querySelectorAll('#menu button').forEach(b => b.classList.toggle('actif', b.dataset.vue === v));
  $('page-ico').textContent = PAGES[v].ico; $('page-nom').textContent = PAGES[v].nom;
  ouvrirMenu(false);
  if (GROUPE[v] && GROUPE[v] === boitier) $('bandeau').hidden = true;
  if (modules[v]) modules[v].redessiner();
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-vue]').forEach(b => b.addEventListener('click', () => montrer(b.dataset.vue)));

/* =================== liaison série (Web Serial, ou WebUSB sur Android) =================== */
let port = null, boitier = null, nLignes = 0, candidat = null;
const etat = (t, ok) => { $('etat').textContent = t; $('etat').classList.toggle('ok', !!ok); };
window.addEventListener('pagehide', () => { if (port) { const p = port; port = null; p.close().catch(() => {}); } });

$('conn').onclick = async () => {
  if (port) { const p = port; port = null; try { await p.close(); } catch (e) {} return; }
  // Android (avant Android 17) ne liste pas l'USB filaire dans Web Serial : on passe par WebUSB (polyfill Google)
  const android = /Android/i.test(navigator.userAgent);
  let api = navigator.serial, voie = 'Web Serial';
  if ((android || !api) && navigator.usb && window.serialPolyfill) { api = window.serialPolyfill; voie = 'WebUSB (Android)'; }
  if (!api) {
    alert(window.isSecureContext ? "Ce navigateur ne permet pas l'accès à l'Arduino : utilisez Chrome ou Edge à jour (pas d'iPhone ni d'iPad)."
                                 : "La page doit être ouverte depuis une adresse https:// ou depuis la clé USB.");
    return;
  }
  try {
    port = await api.requestPort();
    try { await port.open({ baudRate: 115200 }); }
    catch (e1) {                                       // interface encore tenue par une session précédente : on réessaie une fois
      if (!/claim/i.test(msg(e1))) throw e1;
      await pause(1000);
      await port.open({ baudRate: 115200 });
    }
  } catch (e) {
    port = null;
    if (e && e.name === 'NotFoundError' && !voie.startsWith('WebUSB')) { etat('Non connecté (aucun port choisi)'); return; }
    etat('Erreur : ' + msg(e) +
      (voie.startsWith('WebUSB') && e && e.name === 'NotFoundError'
        ? " — aucune carte détectée : vérifiez l'adaptateur OTG (la LED ON de l'Arduino doit s'allumer). Les clones à puce CH340 ne sont pas reconnus sur Android."
        : /claim/i.test(msg(e)) ? " — la carte est occupée : fermez les autres onglets de l'appli et toute application série, débranchez puis rebranchez la carte."
        : /access|in use|occup/i.test(msg(e)) ? " — le port est occupé (moniteur série de l'IDE Arduino ou autre onglet ouvert ?)." : ''));
    return;
  }
  $('conn').textContent = 'Déconnecter';
  etat('Connecté (' + voie + ') — en attente des mesures…', true);
  boitier = null; nLignes = 0; candidat = null;
  let buf = '', erreurs = 0, reprises = 0;
  while (port) {
    const rs = port.readable;
    if (!rs) { if (++erreurs > 20) break; await pause(300); continue; }
    const dec = new TextDecoderStream();
    rs.pipeTo(dec.writable).catch(() => {});
    const reader = dec.readable.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        erreurs = 0;
        buf += value;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { recevoir(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
        if (buf.length > 8000) buf = '';             // lignes « W » de l'oscilloscope : ≈ 2 000 caractères
      }
    } catch (e) {
      erreurs++; reprises++;
      if (port) etat(`Connecté (${voie}) — reprise après une erreur de lecture (${reprises}) : ${msg(e)}`, true);
    } finally { try { reader.releaseLock(); } catch (e) {} }
    buf = '';
    if (erreurs > 20) break;
    await pause(200);
  }
  if (typeof mvt !== 'undefined') mvt.arreter();
  const fin = port; port = null;
  if (fin) { try { await fin.close(); } catch (e) {} }
  $('conn').textContent = "Connecter l'Arduino";
  boitier = null; marquerBoitier();
  etat("Déconnecté — rebranchez la carte si besoin puis cliquez sur « Connecter l'Arduino »");
};

async function envoyer(txt, discret) {
  if (!port || !port.writable) { if (!discret) alert("Connectez d'abord l'Arduino."); return false; }
  const w = port.writable.getWriter();
  try { await w.write(new TextEncoder().encode(txt + '\n')); return true; }
  catch (e) { if (!discret) alert("Envoi impossible : " + msg(e)); return false; }
  finally { w.releaseLock(); }
}

function identifier(p) {
  if (p[0] === 'T' && (p.length === 4 || p.length === 3)) return 'temp';     // 3 sondes (ou ancienne sonde unique)
  if (p[0] === 'T' && p.length === 5) return 'vit';
  if (p[0] === 'P' && p.length >= 2) return 'pres';
  if (p[0] === 'S' && p.length >= 4) return 'son';
  if ((p[0] === 'M' && p.length >= 7) || (p[0] === 'CAL' && p.length >= 5)) return 'va';
  if (p[0] === 'W' && p.length >= 10) return 'osc';
  if (p[0] === 'X' && p.length >= 3) return 'mvt';
  if (p[0] === 'R' && p.length >= 3) return 'tach';
  if ((p[0] === 'H' && p.length >= 4) || (p[0] === 'CALH' && p.length >= 7)) return 'ph';
  if ((p[0] === 'SP' && p.length >= 9) || p[0] === 'SPI' || p[0] === 'SPE') return 'spec';
  if ((p[0] === 'LX' && p.length >= 3) || p[0] === 'LXE') return 'lux';
  if (p[0] === 'L' && p.length >= 3) return 'pho';
  return null;
}

function recevoir(l) {
  if (!l) return;
  nLignes++;
  $('diag').textContent = `Diagnostic : ${nLignes} ligne(s) reçue(s) — dernière : « ${l.slice(0, 48)} »`;
  if (nLignes === 1) return;                       // 1re ligne après connexion souvent tronquée : ignorée
  const p = l.split(';');
  const id = identifier(p);
  if (!id) return;
  const g = GROUPE[id];
  if (g !== boitier) {
    // un changement de boîtier n'est accepté qu'après 2 lignes consécutives du même type
    // (évite qu'une ligne coupée « T;a;b;c » du boîtier ultrasons soit prise pour la température)
    if (candidat !== g) { candidat = g; return; }
    candidat = null;
    boitier = g; marquerBoitier();
    etat('Connecté — boîtier détecté : ' + NOM_BOITIER[g], true);
    if (vue === 'accueil') montrer(id);
    else if (GROUPE[vue] !== g) bandeau(`Boîtier « ${NOM_BOITIER[g]} » détecté.`, 'Ouvrir sa page', () => montrer(id));
  }
  if (modules[id]) modules[id].ligne(p);
  if (id === 'vit') mvt.apercu(p);
}

function marquerBoitier() {
  document.querySelectorAll('#menu button, .tuile').forEach(b => b.classList.toggle('detecte', !!boitier && GROUPE[b.dataset.vue] === boitier));
}
function bandeau(texte, bouton, action) {
  const b = $('bandeau');
  b.innerHTML = '';
  b.append(texte);
  const k = document.createElement('button'); k.textContent = bouton; k.onclick = () => { b.hidden = true; action(); };
  const x = document.createElement('button'); x.textContent = '✕'; x.onclick = () => { b.hidden = true; };
  b.append(k, x); b.hidden = false;
}

/* =================== outils communs =================== */
function regression(xs, ys) {
  const n = xs.length; if (n < 2) return null;
  const mx = moyenne(xs), my = moyenne(ys);
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2; }
  if (sxx === 0) return null;
  const a = sxy / sxx, b = my - a * mx;
  return { a, b, r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) };
}

function remplirTableau(idHead, idBody, entetes, lignes, supprimer) {
  $(idHead).innerHTML = '<tr>' + entetes.map(e => `<th>${e}</th>`).join('') + '<th></th></tr>';
  const tb = $(idBody);
  if (!lignes.length) { tb.innerHTML = `<tr><td class="vide" colspan="${entetes.length + 1}">Aucun point enregistré</td></tr>`; return; }
  tb.innerHTML = lignes.map((l, i) => '<tr>' + l.map(c => `<td>${c}</td>`).join('') +
    `<td><button class="sup" data-i="${i}" title="Supprimer ce point">✕</button></td></tr>`).join('');
  tb.querySelectorAll('.sup').forEach(b => b.onclick = () => supprimer(+b.dataset.i));
}

function exporterCSV(nom, entetes, lignes) {
  if (!lignes.length) { alert('Aucun point à exporter.'); return; }
  const cell = v => typeof v === 'number' ? (isFinite(v) ? String(+v.toPrecision(8)).replace('.', ',') : '') : String(v ?? '');
  const txt = '﻿' + [entetes, ...lignes].map(l => l.map(cell).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
  const d = new Date(), z = n => String(n).padStart(2, '0');
  a.download = `${nom}_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}h${z(d.getMinutes())}.csv`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function graduations(min, max, n) {
  if (!(max > min)) { max = min + 1; min -= 1; }
  const brut = (max - min) / n, p = 10 ** Math.floor(Math.log10(brut)), r = brut / p;
  const pas = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * p;
  const d = Math.floor(min / pas) * pas, f = Math.ceil(max / pas) * pas, t = [];
  for (let k = 0, v = d; v <= f + pas / 2; k++, v = d + k * pas) t.push(Math.abs(v) < pas * 1e-6 ? 0 : +v.toPrecision(10));
  return { t, min: d, max: f, pas };
}

/* Tracé : series = [{nom, couleur, pts:[[x,y]...], ligne:true}], droite = {a,b} (optionnelle)
   Outils interactifs (v27), ajoutés automatiquement au-dessus de chaque canvas « graphe » :
   zoom par rectangle, vue entière, curseur (coordonnées du point le plus proche), tangente en un point
   (régression locale), superposition d'essais (on garde le tracé courant pour le comparer aux suivants). */
const GRAPHES = new WeakMap();
const lab = v => String(+(+v).toPrecision(6)).replace('.', ',');
function etatGraphe(canvas) {
  let e = GRAPHES.get(canvas);
  if (e) return e;
  e = { zoom: null, outil: null, essais: [], tangente: null, curseur: null, sel: null, opts: null, ech: null };
  GRAPHES.set(canvas, e);
  if (canvas.classList.contains('graphe') && canvas.parentNode) {
    const barre = document.createElement('div');
    barre.className = 'outils-graphe';
    barre.innerHTML = `<button data-o="zoom" title="Tracer un rectangle sur le graphique pour l'agrandir">Zoom</button>
      <button data-o="vue" title="Revenir au graphique entier (ou double-clic sur le graphique)">Vue entière</button>
      <button data-o="curseur" title="Lire les coordonnées du point le plus proche du pointeur">Curseur</button>
      <button data-o="tangente" title="Cliquer près d'un point pour tracer la tangente et lire sa pente">Tangente</button>
      <button data-o="garder" title="Garder le tracé actuel en pointillés pour le comparer aux essais suivants">Garder l'essai</button>
      <button data-o="effacer" title="Effacer les essais gardés">Effacer les essais</button>
      <span class="info-graphe" aria-live="polite"></span>`;
    canvas.parentNode.insertBefore(barre, canvas);
    e.barre = barre; e.info = barre.querySelector('.info-graphe');
    barre.onclick = ev => {
      const o = ev.target.dataset && ev.target.dataset.o; if (!o) return;
      if (o === 'vue') { e.zoom = null; }
      else if (o === 'garder') {
        if (!e.opts) return;
        const pts = e.opts.series.reduce((n, s) => n + s.pts.length, 0);
        if (!pts) { alert("Aucun point à garder pour l'instant."); return; }
        e.essais.push({ nom: 'Essai ' + (e.essais.length + 1),
          series: e.opts.series.map(s => ({ couleur: s.couleur, nom: s.nom, ligne: s.ligne, pts: s.pts.map(q => [q[0], q[1]]) })) });
        e.info.textContent = `Essai ${e.essais.length} gardé : il reste affiché en pointillés.`;
      }
      else if (o === 'effacer') { e.essais = []; e.info.textContent = ''; }
      else { e.outil = e.outil === o ? null : o; e.tangente = null; e.curseur = null; e.sel = null;
             e.info.textContent = e.outil === 'zoom' ? 'Faites glisser pour encadrer la zone à agrandir.'
               : e.outil === 'curseur' ? 'Déplacez le pointeur sur le graphique.'
               : e.outil === 'tangente' ? 'Cliquez près d\'un point de la courbe.' : ''; }
      barre.querySelectorAll('button[data-o]').forEach(b => b.classList.toggle('actif', b.dataset.o === e.outil));
      canvas.style.touchAction = e.outil ? 'none' : '';
      canvas.style.cursor = e.outil ? 'crosshair' : '';
      redessinerGraphe(canvas);
    };
    const pos = ev => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    canvas.addEventListener('pointerdown', ev => {
      if (!e.ech) return;
      const [px, py] = pos(ev);
      if (e.outil === 'zoom') { e.sel = { x1: px, y1: py, x2: px, y2: py }; canvas.setPointerCapture(ev.pointerId); }
      else if (e.outil === 'tangente') { tangenteEn(canvas, e, px, py); redessinerGraphe(canvas); }
      else if (e.outil === 'curseur') { e.curseur = [px, py]; redessinerGraphe(canvas); }
    });
    canvas.addEventListener('pointermove', ev => {
      if (!e.ech) return;
      const [px, py] = pos(ev);
      if (e.outil === 'zoom' && e.sel) { e.sel.x2 = px; e.sel.y2 = py; redessinerGraphe(canvas); }
      else if (e.outil === 'curseur') { e.curseur = [px, py]; redessinerGraphe(canvas); }
    });
    canvas.addEventListener('pointerup', () => {
      if (e.outil !== 'zoom' || !e.sel || !e.ech) return;
      const { x1, y1, x2, y2 } = e.sel, k = e.ech; e.sel = null;
      if (Math.abs(x2 - x1) > 8 && Math.abs(y2 - y1) > 8) {
        const xa = k.ix(Math.min(x1, x2)), xb = k.ix(Math.max(x1, x2)), ya = k.iy(Math.max(y1, y2)), yb = k.iy(Math.min(y1, y2));
        e.zoom = { xmin: xa, xmax: xb, ymin: ya, ymax: yb };
        e.info.textContent = 'Zoom actif : « Vue entière » ou double-clic pour revenir.';
      }
      redessinerGraphe(canvas);
    });
    canvas.addEventListener('pointerleave', () => { if (e.outil === 'curseur') { e.curseur = null; redessinerGraphe(canvas); } });
    canvas.addEventListener('dblclick', () => { e.zoom = null; redessinerGraphe(canvas); });
  }
  return e;
}
function redessinerGraphe(canvas) { const e = GRAPHES.get(canvas); if (e && e.opts) tracer(canvas, e.opts); }
function pointsVisibles(e) {      // toutes les séries (courantes et essais) avec leur nom, pour curseur et tangente
  const l = e.opts.series.map(s => ({ s, nom: s.nom || '' }));
  e.essais.forEach(es => es.series.forEach(s => l.push({ s, nom: es.nom + (s.nom ? ' – ' + s.nom : '') })));
  return l;
}
function plusProche(e, px, py) {
  const k = e.ech; let best = null;
  pointsVisibles(e).forEach(({ s, nom }) => s.pts.forEach((p, i) => {
    if (!isFinite(p[0]) || !isFinite(p[1])) return;
    const d = Math.hypot(k.X(p[0]) - px, k.Y(p[1]) - py);
    if (!best || d < best.d) best = { d, p, i, s, nom };
  }));
  return best;
}
function tangenteEn(canvas, e, px, py) {
  const b = plusProche(e, px, py);
  if (!b || b.d > 40) { e.tangente = null; e.info.textContent = 'Cliquez plus près d\'un point de la courbe.'; return; }
  const pts = b.s.pts.filter(p => isFinite(p[0]) && isFinite(p[1])).slice().sort((u, v) => u[0] - v[0]);
  const i = pts.findIndex(p => p[0] === b.p[0] && p[1] === b.p[1]);
  const m = Math.max(2, Math.min(6, Math.round(pts.length / 20)));      // demi-fenêtre : 2 à 6 points de chaque côté
  const f = pts.slice(Math.max(0, i - m), i + m + 1);
  const r = regression(f.map(p => p[0]), f.map(p => p[1]));
  if (!r) { e.tangente = null; e.info.textContent = 'Pas assez de points autour de ce point.'; return; }
  e.tangente = { x: b.p[0], y: b.p[1], a: r.a, couleur: b.s.couleur };
  const o = e.opts;
  e.info.textContent = `Tangente en (${lab(b.p[0])} ; ${lab(b.p[1])}) : pente = ${lab(r.a.toPrecision(4))} (${o.ylabel} par ${o.xlabel}), sur ${f.length} points.`;
}

function tracer(canvas, opts) {
  const { series, xlabel, ylabel, droite, x0, y0, traits } = opts;
  const e = etatGraphe(canvas); e.opts = opts;
  const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H) return;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const essais = e.essais.flatMap(es => es.series);
  const tous = series.concat(essais).flatMap(s => s.pts).filter(p => isFinite(p[0]) && isFinite(p[1]));
  g.font = '13px system-ui,sans-serif'; g.fillStyle = '#5b6475';
  if (!tous.length) { e.ech = null; g.textAlign = 'center'; g.fillText('Le graphique apparaîtra avec les premiers points', W / 2, H / 2); return; }
  let xmin, xmax, ymin, ymax;
  if (e.zoom) ({ xmin, xmax, ymin, ymax } = e.zoom);
  else {
    let xs = tous.map(p => p[0]), ys = tous.map(p => p[1]);
    xmin = Math.min(...xs); xmax = Math.max(...xs); ymin = Math.min(...ys); ymax = Math.max(...ys);
    if (x0) xmin = Math.min(0, xmin);
    if (y0) ymin = Math.min(0, ymin);
  }
  if (xmax - xmin < 1e-9) { xmin -= 1; xmax += 1; }
  if (ymax - ymin < 1e-9) { const d = Math.abs(ymax) * 0.05 || 1; ymin -= d; ymax += d; }
  const gx = graduations(xmin, xmax, Math.max(3, Math.floor(W / 90))), gy = graduations(ymin, ymax, Math.max(3, Math.floor(H / 55)));
  if (e.zoom) { gx.min = xmin; gx.max = xmax; gy.min = ymin; gy.max = ymax;
                gx.t = gx.t.filter(v => v >= xmin && v <= xmax); gy.t = gy.t.filter(v => v >= ymin && v <= ymax); }
  const L = 62, R = 14, T = 26, B = 44, w = W - L - R, h = H - T - B;
  const X = x => L + (x - gx.min) / (gx.max - gx.min) * w, Y = y => T + h - (y - gy.min) / (gy.max - gy.min) * h;
  e.ech = { X, Y, ix: px => gx.min + (px - L) / w * (gx.max - gx.min), iy: py => gy.min + (T + h - py) / h * (gy.max - gy.min), L, T, w, h };
  g.strokeStyle = '#e6eaf1'; g.lineWidth = 1; g.textAlign = 'right'; g.textBaseline = 'middle';
  gy.t.forEach(v => { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(L + w, Y(v)); g.stroke(); g.fillText(lab(v), L - 6, Y(v)); });
  g.textAlign = 'center'; g.textBaseline = 'top';
  gx.t.forEach(v => { g.beginPath(); g.moveTo(X(v), T); g.lineTo(X(v), T + h); g.stroke(); g.fillText(lab(v), X(v), T + h + 6); });
  g.strokeStyle = '#8a92a3'; g.strokeRect(L, T, w, h);
  g.fillStyle = '#1d2330'; g.fillText(xlabel, L + w / 2, H - 18);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(ylabel, 6, 16);
  g.save(); g.beginPath(); g.rect(L, T, w, h); g.clip();
  if (droite) {
    g.strokeStyle = '#b3261e'; g.setLineDash([6, 4]); g.lineWidth = 1.5; g.beginPath();
    g.moveTo(X(gx.min), Y(droite.a * gx.min + droite.b)); g.lineTo(X(gx.max), Y(droite.a * gx.max + droite.b)); g.stroke();
  }
  if (traits) {                                   // traits pointillés facultatifs : [{couleur, pts:[[x,y]...]}]
    g.setLineDash([4, 4]); g.lineWidth = 1.2;
    traits.forEach(t => { g.strokeStyle = t.couleur; g.beginPath(); t.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); });
  }
  // essais gardés : pointillés et couleurs atténuées
  g.globalAlpha = 0.5;
  essais.forEach(s => {
    const pts = s.pts.filter(p => isFinite(p[0]) && isFinite(p[1]));
    g.strokeStyle = g.fillStyle = s.couleur; g.lineWidth = 1.6; g.setLineDash([5, 4]);
    if (pts.length > 1) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); }
    if (pts.length < 150) pts.forEach(p => { g.beginPath(); g.arc(X(p[0]), Y(p[1]), 2.5, 0, 7); g.fill(); });
  });
  g.globalAlpha = 1;
  series.forEach(s => {
    const pts = s.pts.filter(p => isFinite(p[0]) && isFinite(p[1]));
    g.strokeStyle = g.fillStyle = s.couleur; g.lineWidth = 2; g.setLineDash([]);
    if (s.ligne && pts.length > 1) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); }
    if (pts.length < 150) pts.forEach(p => { g.beginPath(); g.arc(X(p[0]), Y(p[1]), 3.5, 0, 7); g.fill(); });
  });
  if (e.tangente) {                               // tangente : droite y = y0 + a(x − x0) sur toute la largeur
    const t = e.tangente;
    g.strokeStyle = '#7b1fa2'; g.lineWidth = 1.8; g.setLineDash([]); g.beginPath();
    g.moveTo(X(gx.min), Y(t.y + t.a * (gx.min - t.x))); g.lineTo(X(gx.max), Y(t.y + t.a * (gx.max - t.x))); g.stroke();
    g.fillStyle = '#7b1fa2'; g.beginPath(); g.arc(X(t.x), Y(t.y), 5, 0, 7); g.fill();
  }
  g.restore();
  // légende : séries courantes puis essais
  let lx = L + 8; g.textBaseline = 'top';
  const leg = series.length > 1 ? series.filter(s => s.nom).map(s => [s.couleur, s.nom, 1]) : [];
  if (e.essais.length) { if (series.length === 1) leg.push([series[0].couleur, 'Essai en cours', 1]);
                         e.essais.forEach(es => leg.push([es.series[0].couleur, es.nom, 0.5])); }
  leg.forEach(([c, n, a]) => {
    g.globalAlpha = a; g.fillStyle = c; g.fillRect(lx, T + 8, 12, 12); g.globalAlpha = 1;
    g.fillStyle = '#1d2330'; g.fillText(n, lx + 16, T + 7); lx += g.measureText(n).width + 34;
  });
  // rectangle de zoom en cours
  if (e.sel) { g.strokeStyle = '#1f4e8c'; g.setLineDash([4, 3]); g.lineWidth = 1; g.fillStyle = 'rgba(31,78,140,.08)';
               const { x1, y1, x2, y2 } = e.sel; g.fillRect(x1, y1, x2 - x1, y2 - y1); g.strokeRect(x1, y1, x2 - x1, y2 - y1); g.setLineDash([]); }
  // curseur : point le plus proche (≤ 30 px), sinon position du pointeur
  if (e.curseur) {
    const [px, py] = e.curseur, b = plusProche(e, px, py);
    let cx, cy, txt;
    if (b && b.d <= 30) { cx = X(b.p[0]); cy = Y(b.p[1]); txt = `${b.nom ? b.nom + ' : ' : ''}x = ${lab(b.p[0])} ; y = ${lab(b.p[1])}`; }
    else { cx = px; cy = py; txt = `x = ${lab(e.ech.ix(px).toPrecision(4))} ; y = ${lab(e.ech.iy(py).toPrecision(4))}`; }
    if (cx >= L && cx <= L + w && cy >= T && cy <= T + h) {
      g.strokeStyle = '#1f4e8c'; g.lineWidth = 1; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(cx, T); g.lineTo(cx, T + h); g.moveTo(L, cy); g.lineTo(L + w, cy); g.stroke(); g.setLineDash([]);
      g.font = '12px system-ui,sans-serif'; const tw = g.measureText(txt).width + 12;
      const bx = Math.min(cx + 8, L + w - tw), by = cy - 26 < T ? cy + 8 : cy - 26;
      g.fillStyle = 'rgba(255,255,255,.93)'; g.fillRect(bx, by, tw, 20); g.strokeStyle = '#1f4e8c'; g.strokeRect(bx, by, tw, 20);
      g.fillStyle = '#1d2330'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(txt, bx + 6, by + 10);
      if (e.info) e.info.textContent = txt;
    }
  }
}

/* Enregistrement automatique à intervalle régulier */
function automate(idBouton, idSelect, tick) {
  let timer = null;
  const b = $(idBouton);
  const arreter = () => { clearInterval(timer); timer = null; b.textContent = '▶ Démarrer'; b.classList.add('primaire'); };
  b.onclick = () => {
    if (timer) { arreter(); return; }
    if (!port) { alert("Connectez d'abord l'Arduino."); return; }
    tick();
    timer = setInterval(() => { if (!port) arreter(); else tick(); }, num($(idSelect).value) * 1000);
    b.textContent = '■ Arrêter'; b.classList.remove('primaire');
  };
  return { arreter, actif: () => !!timer };
}
const tempsDepuis = (liste) => { const now = Date.now(); if (!liste.length) liste.t0 = now; return (now - liste.t0) / 1000; };
function confirmerRaz(liste) { return liste.length && confirm('Effacer tous les points enregistrés ?'); }
const recent = (hist, ms) => hist.filter(h => Date.now() - h.date <= ms);

/* =================== TEMPÉRATURE =================== */
const temp = (() => {
  const COUL = ['#1f4e8c', '#c0392b', '#1b7a33'];
  const noms = store.get('temp.noms', ['Sonde T1', 'Sonde T2', 'Sonde T3']);
  let live = [null, null, null], recu = false;
  const pts = []; // {t, v:[...]}
  $('temp-cartes').innerHTML = [0, 1, 2].map(k => `
    <div class="afficheur absent" id="temp-c${k}" style="--c:${COUL[k]}">
      <div class="nom"><input id="temp-n${k}" value="${noms[k].replace(/"/g, '&quot;')}" aria-label="Nom de la sonde T${k + 1}"></div>
      <div class="valeur"><span id="temp-v${k}">—</span> <small>°C</small></div>
      <div class="detail" id="temp-d${k}">T${k + 1} : non branchée</div>
    </div>`).join('');
  [0, 1, 2].forEach(k => $('temp-n' + k).oninput = e => { noms[k] = e.target.value || 'T' + (k + 1); store.set('temp.noms', noms); dessiner(); });

  function ligne(p) {
    if (p.length === 3) live = [num(p[1]), null, null];            // ancien sketch à une sonde CTN
    else live = p.slice(1, 4).map(v => (v === 'NA' || isNaN(num(v))) ? null : num(v));
    recu = true;
    live.forEach((v, k) => {
      $('temp-v' + k).textContent = fmt(v, 2);
      $('temp-c' + k).classList.toggle('absent', v == null);
      $('temp-d' + k).textContent = v == null ? `T${k + 1} : non branchée` : `T${k + 1} : connecteur D${k + 2}`;
    });
  }
  function point() {
    if (!recu) { alert("Aucune mesure reçue : connectez le boîtier température."); return; }
    if (live.every(v => v == null)) { alert('Aucune sonde branchée.'); return; }
    const t = tempsDepuis(pts);
    pts.push({ t, v: live.slice() });
    dessiner();
  }
  const auto = automate('temp-auto', 'temp-dt', point);
  $('temp-man').onclick = point;
  $('temp-raz').onclick = () => { if (confirmerRaz(pts)) { auto.arreter(); pts.length = 0; dessiner(); } };
  const actives = () => [0, 1, 2].filter(k => pts.some(p => p.v[k] != null));
  $('temp-csv').onclick = () => {
    const a = actives();
    exporterCSV('temperature', ['t (s)', ...a.map(k => noms[k] + ' (°C)')], pts.map(p => [p.t, ...a.map(k => p.v[k] ?? '')]));
  };
  function dessiner() {
    const a = actives();
    remplirTableau('temp-thead', 'temp-tbody', ['t (s)', ...a.map(k => noms[k] + ' (°C)')],
      pts.map(p => [fmt(p.t, 1), ...a.map(k => fmt(p.v[k], 2))]), i => { pts.splice(i, 1); dessiner(); });
    tracer($('temp-graphe'), {
      xlabel: 't (s)', ylabel: 'θ (°C)',
      series: a.map(k => ({ nom: noms[k], couleur: COUL[k], ligne: true, pts: pts.filter(p => p.v[k] != null).map(p => [p.t, p.v[k]]) }))
    });
  }
  return { ligne, redessiner: dessiner };
})();

/* =================== PRESSION =================== */
const pres = (() => {
  let brut = null, offset = store.get('pres.offset', 0), unite = store.get('pres.unite', 'hPa');
  const hist = [], bm = [], tps = [];            // bm : {v, vm, p} en mL et kPa ; tps : {t, p}
  const K = { hPa: [10, 0], kPa: [1, 1], bar: [0.01, 3] };
  const enU = kpa => kpa * K[unite][0];
  const fu = kpa => fmt(enU(kpa), K[unite][1]);
  $('pres-unite').value = unite;
  $('pres-vm').value = store.get('pres.vm', 0);
  $('pres-unite').onchange = e => { unite = e.target.value; store.set('pres.unite', unite); $('pres-unite-aff').textContent = unite; afficher(); dessiner(); };
  $('pres-unite-aff').textContent = unite;
  $('pres-vm').onchange = e => { store.set('pres.vm', num(e.target.value) || 0); };
  const P = () => { const r = recent(hist, 1500); return r.length ? moyenne(r.map(h => h.p)) + offset : null; };

  function ligne(p) {
    const v = num(p[1]); if (!isFinite(v)) return;
    brut = v; hist.push({ date: Date.now(), p: v }); if (hist.length > 30) hist.shift();
    afficher();
  }
  function afficher() {
    $('pres-val').textContent = brut == null ? '—' : fu(brut + offset);
    $('pres-detail').textContent = brut == null ? '' : (offset ? `étalonné (correction ${fmt(offset * 10, 1)} hPa)` : 'non étalonné');
    $('pres-etal-info').textContent = offset ? `Correction appliquée : ${fmt(offset * 10, 1)} hPa (gardée sur cet appareil).` : 'Aucune correction appliquée.';
  }
  afficher();
  $('pres-etal').onclick = () => {
    const patm = num($('pres-patm').value), r = recent(hist, 1500);
    if (!r.length) { alert("Aucune mesure reçue : connectez le boîtier pression."); return; }
    if (!(patm > 800 && patm < 1100)) { alert('Saisissez une pression atmosphérique en hPa (entre 800 et 1100).'); return; }
    offset = patm / 10 - moyenne(r.map(h => h.p)); store.set('pres.offset', offset); afficher(); dessiner();
  };
  $('pres-etal-raz').onclick = () => { offset = 0; store.set('pres.offset', 0); afficher(); dessiner(); };

  const mode = () => $('pres-mode').value;
  $('pres-mode').onchange = () => { $('pres-zbm').hidden = mode() !== 'bm'; $('pres-ztps').hidden = mode() !== 'tps'; dessiner(); };

  $('pres-pt').onclick = () => {
    const p = P(), v = num($('pres-v').value), vm = num($('pres-vm').value) || 0;
    if (p == null) { alert("Aucune mesure reçue : connectez le boîtier pression."); return; }
    if (!(v > 0)) { alert('Saisissez le volume V de la seringue (mL).'); $('pres-v').focus(); return; }
    bm.push({ v, vm, p }); $('pres-v').value = ''; $('pres-v').focus(); dessiner();
  };
  function pointTps() {
    const p = P(); if (p == null) { alert("Aucune mesure reçue : connectez le boîtier pression."); return; }
    tps.push({ t: tempsDepuis(tps), p }); dessiner();
  }
  const auto = automate('pres-auto', 'pres-dt', pointTps);
  $('pres-man').onclick = pointTps;
  $('pres-raz-bm').onclick = () => { if (confirmerRaz(bm)) { bm.length = 0; dessiner(); } };
  $('pres-raz-tps').onclick = () => { if (confirmerRaz(tps)) { auto.arreter(); tps.length = 0; dessiner(); } };
  $('pres-csv-bm').onclick = () => exporterCSV('boyle_mariotte', ['V seringue (mL)', 'V total (mL)', `P (${unite})`, '1/V (mL^-1)', `P×V (${unite}·mL)`],
    bm.map(q => { const vt = q.v + q.vm; return [q.v, vt, enU(q.p), 1 / vt, enU(q.p) * vt]; }));
  $('pres-csv-tps').onclick = () => exporterCSV('pression', ['t (s)', `P (${unite})`], tps.map(q => [q.t, enU(q.p)]));

  function dessiner() {
    const res = $('pres-res');
    if (mode() === 'bm') {
      remplirTableau('pres-thead', 'pres-tbody', ['V (mL)', 'V total (mL)', `P (${unite})`, '1/V (mL⁻¹)', `P×V (${unite}·mL)`],
        bm.map(q => { const vt = q.v + q.vm; return [fmt(q.v, 1), fmt(vt, 1), fu(q.p), fmt(1 / vt, 4), fmt(enU(q.p) * vt, 0)]; }),
        i => { bm.splice(i, 1); dessiner(); });
      const x = bm.map(q => 1 / (q.v + q.vm)), y = bm.map(q => enU(q.p)), r = regression(x, y);
      tracer($('pres-graphe'), { xlabel: '1/V (mL⁻¹)', ylabel: `P (${unite})`, x0: true, y0: true, droite: r,
        series: [{ couleur: '#1f4e8c', pts: x.map((v, i) => [v, y[i]]) }] });
      if (r && bm.length >= 3) {
        const pv = bm.map(q => enU(q.p) * (q.v + q.vm)), m = moyenne(pv), e = (Math.max(...pv) - Math.min(...pv)) / 2 / m * 100;
        res.innerHTML = `Droite de régression : P = ${fmt(r.a, 1)} × (1/V) ${r.b < 0 ? '−' : '+'} ${fmt(Math.abs(r.b), 1)} &nbsp; (R² = ${r.r2.toFixed(4).replace('.', ',')})<br>` +
          `P×V moyen = ${fmt(m, 0)} ${unite}·mL, écart maximal ± ${fmt(e, 1)} %. Si P×V est constant, la loi de Boyle-Mariotte est vérifiée.`;
        res.hidden = false;
      } else res.hidden = true;
    } else {
      remplirTableau('pres-thead', 'pres-tbody', ['t (s)', `P (${unite})`], tps.map(q => [fmt(q.t, 1), fu(q.p)]), i => { tps.splice(i, 1); dessiner(); });
      tracer($('pres-graphe'), { xlabel: 't (s)', ylabel: `P (${unite})`, series: [{ couleur: '#1f4e8c', ligne: true, pts: tps.map(q => [q.t, enU(q.p)]) }] });
      res.hidden = true;
    }
  }
  return { ligne, redessiner: dessiner };
})();

/* =================== INTENSITÉ SONORE =================== */
// Sketch du 01/12/2026 : le module donne l'enveloppe du son ; ligne "S;moyenne;max;min" toutes les 0,1 s.
// L = 20·log10(enveloppe − silence) + constante d'étalonnage (sonomètre). Le silence est à mesurer à chaque séance.
// Compatibilité avec l'ancien sketch ("S;rms;crête_à_crête;moyenne") : L = 20·log10(rms) + constante.
const son = (() => {
  let K = store.get('son.K2', null), z0 = null, ancien = false;
  const hist = [], pd = [], tps = [];           // hist : {date, v (enveloppe ou rms), max} ; pd : {d, L} ; tps : {t, L}
  const brut = () => { const r = recent(hist, 1000); return r.length ? moyenne(r.map(h => h.v)) : null; };   // moyenne glissante ~ 1 s
  const SEUIL_FIABLE = 20;                         // signal minimal au-dessus du silence (unités du CAN) pour un point fiable
  const ampl = e => ancien ? e : e - (z0 ?? 0);
  const niveau = e => 20 * Math.log10(Math.max(ampl(e), 0.5)) + (K ?? 0);
  const pret = () => ancien || z0 != null;
  const Lmoy = () => { const e = brut(); return e == null || !pret() ? null : niveau(e); };

  function ligne(p) {
    const a = num(p[1]), b = num(p[2]), c = num(p[3]); if (![a, b, c].every(isFinite)) return;
    ancien = !(c <= a && a <= b);                 // nouveau format : min ≤ moyenne ≤ max
    const v = a, max = ancien ? b : b;           // ancien : rms et crête à crête ; nouveau : enveloppe moyenne et max
    hist.push({ date: Date.now(), v, max }); if (hist.length > 40) hist.shift();
    const e = brut(), A = ampl(e);
    $('son-val').textContent = pret() ? fmt(niveau(e), 1) : '—';
    if (ancien) {
      $('son-detail').innerHTML = `<span class="alerte">ancien sketch : téléverser la version du 01/12 (enveloppe)</span> — valeur efficace ${fmt(a, 1)}, crête à crête ${fmt(b, 0)}`;
      return;
    }
    $('son-detail').innerHTML = (K == null ? '<span class="alerte">non étalonné (niveau relatif)</span> — ' : '') +
      `enveloppe ${fmt(e, 1)}` + (z0 != null ? ` — au-dessus du silence ${fmt(A, 1)}` : ' — <b>mesurer d\'abord le silence</b>') + ` — max ${fmt(max, 0)}` +
      (max >= 1000 ? ' — <span class="alerte">saturation : baisser le gain</span>' : '') +
      (z0 != null && A < SEUIL_FIABLE ? ' — <span class="alerte">son trop faible pour une mesure fiable : augmenter le volume ou le gain (puis refaire le silence)</span>' : '');
  }
  $('son-zero').onclick = () => {
    const e = brut(); if (e == null) { alert("Aucune mesure reçue : connectez le boîtier intensité sonore."); return; }
    z0 = e; $('son-zero-info').textContent = `silence : ${fmt(z0, 1)} (unités du CAN)`;
  };
  function infoEtal() { $('son-etal-info').textContent = K == null ? "Non étalonné : les dB affichés sont relatifs (seules les différences de niveau ont un sens)." : `Constante d'étalonnage : ${fmt(K, 1)} dB (gardée sur cet appareil, valable tant que le gain du module ne change pas).`; }
  infoEtal();
  $('son-etal').onclick = () => {
    const ref = num($('son-ref').value), e = brut();
    if (e == null) { alert("Aucune mesure reçue : connectez le boîtier intensité sonore."); return; }
    if (!pret()) { alert("Mesurez d'abord le niveau du silence (étape 1)."); return; }
    if (!(ref > 20 && ref < 140)) { alert('Saisissez la valeur lue sur le sonomètre (en dB).'); return; }
    K = 0; K = ref - niveau(e); store.set('son.K2', K); infoEtal();
  };
  $('son-etal-raz').onclick = () => { K = null; store.set('son.K2', null); infoEtal(); };
  const manque = () => { alert(!hist.length ? "Aucune mesure reçue : connectez le boîtier intensité sonore." : "Mesurez d'abord le niveau du silence (étape 1)."); };

  const mode = () => $('son-mode').value;
  $('son-mode').onchange = () => { $('son-zd').hidden = mode() !== 'd'; $('son-ztps').hidden = mode() !== 'tps'; dessiner(); };
  $('son-pt').onclick = () => {
    const L = Lmoy(), d = num($('son-d').value);
    if (L == null) { manque(); return; }
    if (!(d > 0)) { alert('Saisissez la distance (cm).'); $('son-d').focus(); return; }
    const A = ampl(brut());
    pd.push({ d, L, A }); $('son-d').value = ''; $('son-d').focus(); dessiner();
  };
  function pointTps() {
    const L = Lmoy(); if (L == null) { manque(); return; }
    tps.push({ t: tempsDepuis(tps), L }); dessiner();
  }
  const auto = automate('son-auto', 'son-dt', pointTps);
  $('son-man').onclick = pointTps;
  $('son-raz-d').onclick = () => { if (confirmerRaz(pd)) { pd.length = 0; dessiner(); } };
  $('son-raz-tps').onclick = () => { if (confirmerRaz(tps)) { auto.arreter(); tps.length = 0; dessiner(); } };
  $('son-csv-d').onclick = () => exporterCSV('niveau_sonore_distance', ['d (cm)', 'log10(d)', 'L (dB)'], pd.map(q => [q.d, Math.log10(q.d), q.L]));
  $('son-csv-tps').onclick = () => exporterCSV('niveau_sonore', ['t (s)', 'L (dB)'], tps.map(q => [q.t, q.L]));

  function dessiner() {
    const res = $('son-res');
    if (mode() === 'd') {
      remplirTableau('son-thead', 'son-tbody', ['d (cm)', 'log₁₀(d)', 'L (dB)', 'signal au-dessus du silence'],
        pd.map(q => [fmt(q.d, 1), fmt(Math.log10(q.d), 3), fmt(q.L, 1), q.A == null ? '—' : fmt(q.A, 1) + (q.A < SEUIL_FIABLE ? ' ⚠ trop faible' : '')]), i => { pd.splice(i, 1); dessiner(); });
      const x = pd.map(q => Math.log10(q.d)), y = pd.map(q => q.L), r = regression(x, y);
      tracer($('son-graphe'), { xlabel: 'log₁₀(d)  (d en cm)', ylabel: 'L (dB)', droite: r, series: [{ couleur: '#8c3b1f', pts: x.map((v, i) => [v, y[i]]) }] });
      if (r && pd.length >= 3) {
        res.innerHTML = `Pente : ${fmt(r.a, 1)} dB par décade (théorie : −20 dB par décade, source ponctuelle en champ libre)<br>` +
          `Soit ${fmt(r.a * Math.log10(2), 1)} dB quand la distance double (théorie : −6 dB). R² = ${r.r2.toFixed(3).replace('.', ',')}` +
          (pd.some(q => q.A != null && q.A < SEUIL_FIABLE) ? `<br><span class="alerte">Certains points sont à moins de ${SEUIL_FIABLE} unités au-dessus du silence : ils sont peu fiables et rendent la pente trop forte. Augmenter le volume de la source ou le gain du module (max ≈ 800 à la plus courte distance), refaire la mesure du silence et l'étalonnage.</span>` : '')
          + (pd.some(q => q.d < 10) ? `<br>Les points à moins de 10 cm sont dans le champ proche de la source : préférer 10 à 80 cm.` : '');
        res.hidden = false;
      } else res.hidden = true;
    } else {
      remplirTableau('son-thead', 'son-tbody', ['t (s)', 'L (dB)'], tps.map(q => [fmt(q.t, 1), fmt(q.L, 1)]), i => { tps.splice(i, 1); dessiner(); });
      tracer($('son-graphe'), { xlabel: 't (s)', ylabel: 'L (dB)', series: [{ couleur: '#8c3b1f', ligne: true, pts: tps.map(q => [q.t, q.L]) }] });
      res.hidden = true;
    }
  }
  return { ligne, redessiner: dessiner };
})();

/* =================== VOLTMÈTRE-AMPÈREMÈTRE =================== */
const va = (() => {
  let cur = null, cal = null;
  const hist = [], car = [], tps = [];          // car : {u, i} ; tps : {t, u, i}
  const mode = () => document.querySelector('input[name=va-mode]:checked').value;
  const typ = () => $('va-type').value;

  let energie = 0, dureeE = 0, comptage = false, dernierE = null;
  function ligne(p) {
    if (p[0] === 'CAL') {
      cal = { zU: num(p[1]), zI: num(p[2]), gU: num(p[3]), gI: num(p[4]) };
      $('va-cal').textContent = `Valeurs enregistrées dans la carte : zéro U ${fmt(cal.zU, 1)}, zéro I ${fmt(cal.zI, 1)} (pas du CAN), gain U ${fmt(cal.gU, 4)}, gain I ${fmt(cal.gI, 4)}`;
      return;
    }
    const v = p.slice(1, 7).map(num); if (v.some(isNaN)) return;
    const pa = p.length > 7 ? num(p[7]) : NaN, phi = p.length > 8 ? num(p[8]) : NaN;   // sketch v2 : puissance active et déphasage
    cur = { um: v[0], ue: v[1], im: v[2], ie: v[3], f: v[4], sat: v[5], pa: isFinite(pa) ? pa : null, phi: isFinite(phi) ? phi : null, date: Date.now() };
    hist.push(cur); if (hist.length > 8) hist.shift();
    if (comptage) {                               // énergie : somme de P × Δt entre deux lignes (0,5 s)
      if (dernierE != null) { const dt = Math.min((cur.date - dernierE) / 1000, 2); energie += puissance(cur) * dt; dureeE += dt; }
      dernierE = cur.date; afficherE();
    }
    afficher();
  }
  // puissance active : mesurée par la carte (sketch v2), sinon Umoy × Imoy en continu ou Ueff × Ieff en alternatif
  const puissance = h => h.pa != null ? h.pa : (mode() === 'moy' ? h.um * h.im : h.ue * h.ie);
  function afficherE() {
    $('va-e').textContent = `E = ${fmt(energie, energie < 100 ? 2 : 0)} J = ${fmt(energie / 3600, 4)} Wh — durée ${fmt(dureeE, 0)} s` + (comptage ? ' (comptage en cours)' : '');
  }
  $('va-e-go').onclick = () => {
    if (!comptage && !port) { alert("Connectez d'abord l'Arduino."); return; }
    comptage = !comptage; dernierE = null;
    $('va-e-go').textContent = comptage ? '■ Arrêter le comptage' : "▶ Compter l'énergie";
    $('va-e-go').classList.toggle('primaire', !comptage); afficherE();
  };
  $('va-e-raz').onclick = () => { energie = 0; dureeE = 0; dernierE = null; afficherE(); };
  function afficher() {
    if (!cur) return;
    const m = mode(), fr = cur.f > 0 ? ` — f = ${fmt(cur.f, 1)} Hz` : '';
    $('va-u').textContent = fmt(m === 'moy' ? cur.um : cur.ue, 2);
    $('va-i').textContent = fmt(m === 'moy' ? cur.im : cur.ie, 3);
    $('va-ud').innerHTML = `moyenne ${fmt(cur.um, 2)} V — efficace ${fmt(cur.ue, 2)} V${fr}` + (cur.sat & 1 ? ' <span class="alerte">— DÉPASSEMENT DE CALIBRE</span>' : '');
    $('va-id').innerHTML = `moyenne ${fmt(cur.im, 3)} A — efficace ${fmt(cur.ie, 3)} A${fr}` + ((cur.sat & 2) || cur.ie > 5 ? ' <span class="alerte">— DÉPASSEMENT DE CALIBRE (5 A max)</span>' : '');
    const P = puissance(cur), S = cur.ue * cur.ie;
    $('va-p').textContent = fmt(P, Math.abs(P) < 10 ? 3 : 2);
    if (cur.pa == null) {
      $('va-pd').innerHTML = `P = U × I (valeur approchée). <span class="alerte">Téléverser le sketch voltmetre_amperemetre_v2 pour mesurer la puissance active et le déphasage.</span>`;
    } else if (cur.f > 0) {
      const k = S > 0.01 ? Math.min(Math.abs(P) / S, 1) : null;
      $('va-pd').innerHTML = `S = Ueff × Ieff = ${fmt(S, 2)} VA — facteur de puissance k = P/S = ${fmt(k, 3)}` +
        (cur.phi != null ? `<br>déphasage φ = ${fmt(cur.phi, 0)}° (${Math.abs(cur.phi) < 3 ? 'u et i en phase' : cur.phi > 0 ? 'courant en retard : circuit inductif' : 'courant en avance : circuit capacitif'}) — cos φ = ${fmt(Math.cos(cur.phi * Math.PI / 180), 3)}` : '');
    } else {
      $('va-pd').textContent = 'régime continu : P = moyenne de u × i';
    }
  }
  document.querySelectorAll('input[name=va-mode]').forEach(r => r.onchange = () => { afficher(); dessiner(); });
  function lecture() {                            // moyenne des 2 dernières secondes
    const r = recent(hist, 2000); if (!r.length) return null;
    const m = mode();
    return { u: moyenne(r.map(h => m === 'moy' ? h.um : h.ue)), i: moyenne(r.map(h => m === 'moy' ? h.im : h.ie)), p: moyenne(r.map(puissance)) };
  }
  $('va-vers-osc').onclick = e => { e.preventDefault(); montrer('osc'); };
  $('va-type').onchange = () => {
    $('va-zcar').hidden = typ() !== 'car'; $('va-ztps').hidden = typ() !== 'tps';
    dessiner();
  };

  $('va-pt').onclick = () => {
    const l = lecture(); if (!l) { alert("Aucune mesure reçue : connectez le boîtier voltmètre-ampèremètre."); return; }
    car.push(l); dessiner();
  };
  function pointTps() {
    const l = lecture(); if (!l) { alert("Aucune mesure reçue : connectez le boîtier voltmètre-ampèremètre."); return; }
    tps.push({ t: tempsDepuis(tps), ...l, e: energie }); dessiner();
  }
  const auto = automate('va-auto', 'va-dt', pointTps);
  $('va-man').onclick = pointTps;
  $('va-courbe').onchange = () => dessiner();
  $('va-raz-car').onclick = () => { if (confirmerRaz(car)) { car.length = 0; dessiner(); } };
  $('va-raz-tps').onclick = () => { if (confirmerRaz(tps)) { auto.arreter(); tps.length = 0; dessiner(); } };
  const suffixe = () => mode() === 'moy' ? 'continu' : 'alternatif (eff.)';
  $('va-csv-car').onclick = () => exporterCSV('caracteristique_U_I', ['I (A)', 'U (V)', 'P (W)', 'mode'], car.map(q => [q.i, q.u, q.p, suffixe()]));
  $('va-csv-tps').onclick = () => exporterCSV('suivi_U_I', ['t (s)', 'U (V)', 'I (A)', 'P (W)', 'E (J)'], tps.map(q => [q.t, q.u, q.i, q.p, q.e]));

  function dessiner() {
    const res = $('va-res');
    if (typ() === 'car') {
      remplirTableau('va-thead', 'va-tbody', ['I (A)', 'U (V)', 'P (W)'], car.map(q => [fmt(q.i, 3), fmt(q.u, 2), fmt(q.p, 3)]), i => { car.splice(i, 1); dessiner(); });
      const r = regression(car.map(q => q.i), car.map(q => q.u));
      tracer($('va-graphe'), { xlabel: 'I (A)', ylabel: 'U (V)', x0: true, y0: true, droite: r, series: [{ couleur: '#1f4e8c', pts: car.map(q => [q.i, q.u]) }] });
      if (r && car.length >= 3) {
        res.innerHTML = `Droite de régression : U = ${fmt(r.a, 3)} × I ${r.b < 0 ? '−' : '+'} ${fmt(Math.abs(r.b), 3)} &nbsp; (R² = ${r.r2.toFixed(4).replace('.', ',')})<br>` +
          (r.a >= 0
            ? `Dipôle récepteur : la pente donne la résistance R ≈ ${fmt(r.a, 2)} Ω (loi d'Ohm U = R·I si la droite passe par l'origine).`
            : `Générateur (U = E − r·I) : force électromotrice E ≈ ${fmt(r.b, 2)} V, résistance interne r ≈ ${fmt(-r.a, 2)} Ω.`);
        res.hidden = false;
      } else res.hidden = true;
    } else {
      remplirTableau('va-thead', 'va-tbody', ['t (s)', 'U (V)', 'I (A)', 'P (W)', 'E (J)'], tps.map(q => [fmt(q.t, 1), fmt(q.u, 2), fmt(q.i, 3), fmt(q.p, 3), fmt(q.e, 1)]), i => { tps.splice(i, 1); dessiner(); });
      const c = $('va-courbe').value, lab = { u: 'U (V)', i: 'I (A)', p: 'P (W)', e: 'E (J)' }[c], col = { u: '#1f4e8c', i: '#b8860b', p: '#6a1b9a', e: '#2e7d32' }[c];
      tracer($('va-graphe'), { xlabel: 't (s)', ylabel: lab, series: [{ couleur: col, ligne: true, pts: tps.map(q => [q.t, q[c]]) }] });
      res.hidden = true;
    }
  }

  // ---- étalonnage (professeur) ----
  $('va-zu').onclick = () => envoyer('ZU');
  $('va-zi').onclick = () => envoyer('ZI');
  $('va-rcal').onclick = () => { if (confirm("Revenir aux valeurs d'étalonnage par défaut dans la carte ?")) envoyer('RAZ'); };
  function etalonner(voie) {
    if (!cal || !cur) { alert("Connectez d'abord le boîtier voltmètre-ampèremètre (les valeurs d'étalonnage de la carte doivent s'afficher)."); return; }
    const ref = num($(voie === 'U' ? 'va-refu' : 'va-refi').value), l = lecture(), lu = voie === 'U' ? l.u : l.i;
    if (isNaN(ref) || Math.abs(lu) < (voie === 'U' ? 1 : 0.1)) {
      alert(voie === 'U' ? "Saisissez la tension de référence (au moins 1 V)." : "Saisissez l'intensité de référence (au moins 0,1 A)."); return;
    }
    const g = (voie === 'U' ? cal.gU : cal.gI) * ref / lu;
    if (g < 0.5 || g > 2) { alert('Correction trop importante (' + g.toFixed(3) + ') : vérifiez le branchement et le zéro.'); return; }
    envoyer('G' + voie + g.toFixed(5));
  }
  $('va-cu').onclick = () => etalonner('U');
  $('va-ci').onclick = () => etalonner('I');
  return { ligne, redessiner: dessiner };
})();

/* =================== VITESSE DU SON =================== */
const vit = (() => {
  let live = null;
  const hist = [], pts = [];                     // pts : {d (cm), t (µs)}
  $('vit-theta').value = store.get('vit.theta', 20);
  $('vit-theta').onchange = e => { store.set('vit.theta', num(e.target.value)); dessiner(); };
  const tMoy = () => { const r = recent(hist, 1200).filter(h => h.t > 0); return r.length ? moyenne(r.map(h => h.t)) : null; };

  function ligne(p) {
    const v = p.slice(1, 5).map(num); if (v.some(isNaN)) return;
    live = { t: v[0], min: v[1], max: v[2], n: v[3] };
    hist.push({ date: Date.now(), t: live.n > 0 ? live.t : 0 }); if (hist.length > 30) hist.shift();
    const ok = live.n > 0 && live.t > 0;
    $('vit-t').textContent = ok ? Math.round(live.t) : '—';
    $('vit-detail').innerHTML = ok ? `min ${live.min} – max ${live.max} µs, ${live.n} mesures valides`
      : '<span class="alerte">pas d\'écho : vérifier l\'écran réflecteur (face au boîtier, perpendiculaire, à plus de 3 cm)</span>';
  }
  $('vit-pt').onclick = () => {
    const t = tMoy(), d = num($('vit-d').value);
    if (!live) { alert("Aucune mesure reçue : connectez le boîtier vitesse du son."); return; }
    if (t == null) { alert("Pas d'écho : vérifiez la position de l'écran réflecteur."); return; }
    if (!(d > 0)) { alert('Saisissez la distance boîtier - écran (cm).'); $('vit-d').focus(); return; }
    pts.push({ d, t }); $('vit-d').value = ''; $('vit-d').focus(); dessiner();
  };
  $('vit-raz').onclick = () => { if (confirmerRaz(pts)) { pts.length = 0; dessiner(); } };
  $('vit-csv').onclick = () => exporterCSV('vitesse_son', ['d (cm)', 't aller-retour (µs)', 'v = 2d/t (m/s)'], pts.map(q => [q.d, q.t, 2 * q.d * 1e4 / q.t]));

  function dessiner() {
    remplirTableau('vit-thead', 'vit-tbody', ['d (cm)', 't aller-retour (µs)', 'v = 2d/t (m/s)'],
      pts.map(q => [fmt(q.d, 1), fmt(q.t, 0), fmt(2 * q.d * 1e4 / q.t, 1)]), i => { pts.splice(i, 1); dessiner(); });
    const r = regression(pts.map(q => q.t), pts.map(q => q.d));
    tracer($('vit-graphe'), { xlabel: 't aller-retour (µs)', ylabel: 'd (cm)', x0: true, y0: true, droite: r,
      series: [{ couleur: '#00695c', pts: pts.map(q => [q.t, q.d]) }] });
    const res = $('vit-res'), th = num($('vit-theta').value);
    const vth = isFinite(th) ? 331.3 * Math.sqrt(1 + th / 273.15) : null;
    if (r && pts.length >= 3 && r.a > 0) {
      const v = 2 * r.a * 1e4, t0 = -r.b / r.a;   // d = (v/2)(t - t0) ; a en cm/µs -> ×1e4 pour des m/s
      res.innerHTML = `Droite de régression : d = ${fmt(r.a, 5)} × t ${r.b < 0 ? '−' : '+'} ${fmt(Math.abs(r.b), 2)} &nbsp; (R² = ${r.r2.toFixed(4).replace('.', ',')})<br>` +
        `L'onde parcourt 2d pendant t, donc v = 2 × pente : <b>v = ${fmt(v, 1)} m/s</b>. Retard propre au module : t₀ ≈ ${fmt(t0, 0)} µs (éliminé par la régression).` +
        (vth ? `<br>Valeur théorique à ${fmt(th, 1)} °C : v = 331,3 × √(1 + θ/273,15) = ${fmt(vth, 1)} m/s — écart ${fmt((v - vth) / vth * 100, 1)} %` : '');
      res.hidden = false;
    } else res.hidden = true;
  }
  return { ligne, redessiner: dessiner };
})();

/* =================== MOUVEMENT (télémètre à ultrasons) =================== */
const mvt = (() => {
  let acq = false, tFin = 0, t0 = null, x0 = null, attente = null, nPerdus = 0;
  const pts = [];                                 // {t (s), x (m)}
  let calc = [];                                  // {t, x, v, a}
  $('mvt-theta').value = store.get('vit.theta', 20);
  $('mvt-theta').onchange = e => store.set('vit.theta', num(e.target.value));
  const c = () => 331.3 * Math.sqrt(1 + (num($('mvt-theta').value) || 20) / 273.15);   // vitesse du son (m/s)
  // décalage du zéro (cm) : la lecture brute est un peu courte (transducteurs en retrait, retard du module).
  // Mesuré au labo le 08/12/2026 : lecture ≈ réglet − 1,8 cm de 10 à 50 cm. Réglable / étalonnable.
  $('mvt-decal').value = store.get('mvt.decal', 1.8);
  $('mvt-decal').onchange = e => store.set('mvt.decal', num(e.target.value) || 0);
  const decal = () => (num($('mvt-decal').value) || 0) / 100;
  const brut = us => us * 1e-6 * c() / 2;         // temps aller-retour (µs) -> distance brute (m)
  const versX = us => brut(us) + decal();         // distance corrigée (m)
  let dernierBrut = null;
  $('mvt-etal').onclick = () => {
    if (dernierBrut == null) { alert("Branchez le boîtier ultrasons et placez l'écran devant : la distance doit s'afficher avant d'étalonner."); return; }
    const r = num(prompt("Distance réelle boîtier - écran, mesurée au réglet (cm) :", ''));
    if (!isFinite(r) || r <= 0) return;
    const d = Math.round((r - dernierBrut * 100) * 10) / 10;
    $('mvt-decal').value = d; store.set('mvt.decal', d);
    alert(`Décalage du zéro réglé à ${fmt(d, 1)} cm.`);
  };

  function apercu(p) {                            // lignes T du mode vitesse du son : simple affichage de la position
    if (acq) return;
    const t = num(p[1]), n = num(p[4]);
    dernierBrut = n > 0 && t > 0 ? brut(t) : null;
    $('mvt-x').textContent = n > 0 && t > 0 ? fmt(versX(t) * 100, 1) : '—';
    $('mvt-detail').textContent = n > 0 && t > 0 ? 'distance boîtier - écran (aperçu, 2 mesures par seconde)' : "pas d'écho : vérifier l'écran du mobile";
  }
  function ligne(p) {                             // lignes X : "X;temps_ms;echo_µs"
    if (!acq) return;
    if (attente) { clearTimeout(attente); attente = null; }
    const tms = num(p[1]), e = num(p[2]);
    if (!isFinite(tms)) return;
    if (t0 == null) t0 = tms;
    const t = (tms - t0) / 1000;
    if (e > 0) {
      let x = versX(e);
      if (x0 == null) x0 = x;
      if ($('mvt-origine').checked) x -= x0;
      pts.push({ t, x });
      $('mvt-x').textContent = fmt(x * 100, 1);
    } else nPerdus++;
    $('mvt-detail').textContent = `acquisition : ${fmt(t, 1)} s — ${pts.length} points` + (nPerdus ? `, ${nPerdus} sans écho` : '');
    if (t >= tFin) arreter();
    else if (pts.length % 5 === 0) dessiner();
  }
  // points aberrants isolés (écho parasite sur la main, le bras, un objet voisin) : un point qui s'écarte
  // de plus de 1,5 cm de ses deux voisins alors que ceux-ci sont cohérents entre eux est retiré.
  let nAberrants = 0;
  function retirerAberrants() {
    let n = 0;
    for (let k = 1; k < pts.length - 1; k++) {
      const m = (pts[k - 1].x + pts[k + 1].x) / 2, ecart = Math.abs(pts[k].x - m), local = Math.abs(pts[k + 1].x - pts[k - 1].x);
      if (ecart > 0.015 && ecart > 2 * local) { pts.splice(k, 1); n++; k--; }
    }
    return n;
  }
  function arreter() {
    if (!acq) return;
    acq = false; envoyer('MV0', true);
    nAberrants = $('mvt-filtre').checked ? retirerAberrants() : 0;
    if (attente) { clearTimeout(attente); attente = null; }
    $('mvt-go').textContent = "▶ Lancer l'acquisition"; $('mvt-go').classList.add('primaire');
    dessiner();
  }
  $('mvt-go').onclick = async () => {
    if (acq) { arreter(); return; }
    if (!port) { alert("Connectez d'abord le boîtier ultrasons."); return; }
    if (boitier && boitier !== 'ultra') { alert("Le boîtier branché n'est pas le boîtier ultrasons."); return; }
    if (pts.length && !confirm("Une nouvelle acquisition efface la précédente. Continuer ?")) return;
    pts.length = 0; calc = []; t0 = null; x0 = null; nPerdus = 0; nAberrants = 0; tFin = num($('mvt-duree').value);
    if (!(await envoyer('MV1'))) return;
    acq = true;
    $('mvt-go').textContent = '■ Arrêter'; $('mvt-go').classList.remove('primaire');
    attente = setTimeout(() => {
      if (acq && t0 == null) {
        arreter();
        alert("La carte ne répond pas en mode mouvement : téléversez le sketch « ultrasons_exao » (il remplace vitesse_son et sert aux deux TP).");
      }
    }, 2500);
    dessiner();
  };
  ['mvt-courbe', 'mvt-lissage'].forEach(id => $(id).onchange = () => dessiner());
  $('mvt-origine').onchange = () => {
    if (x0 != null) { const d = $('mvt-origine').checked ? -x0 : x0; pts.forEach(q => q.x += d); dessiner(); }
  };

  function deriver(t, y, w) {                     // pente d'une droite de régression sur w points centrés
    const h = Math.floor(w / 2), out = [];
    for (let k = 0; k < t.length; k++) {
      const a = Math.max(0, k - h), b = Math.min(t.length - 1, k + h);
      const r = b - a >= 2 ? regression(t.slice(a, b + 1), y.slice(a, b + 1)) : null;
      out.push(r ? r.a : NaN);
    }
    return out;
  }
  function calculer() {
    const w = +$('mvt-lissage').value, t = pts.map(q => q.t), x = pts.map(q => q.x);
    const v = deriver(t, x, w), a = deriver(t, v, w);
    calc = pts.map((q, k) => ({ t: q.t, x: q.x, v: v[k], a: a[k] }));
  }
  $('mvt-csv').onclick = () => { calculer(); exporterCSV('mouvement', ['t (s)', 'x (m)', 'v (m/s)', 'a (m/s²)'], calc.map(q => [q.t, q.x, q.v, q.a])); };

  function dessiner() {
    calculer();
    const cb = $('mvt-courbe').value, lab = { x: 'x (m)', v: 'v (m/s)', a: 'a (m/s²)' }[cb];
    tracer($('mvt-graphe'), { xlabel: 't (s)', ylabel: lab, series: [{ couleur: { x: '#00695c', v: '#1f4e8c', a: '#c0392b' }[cb], ligne: true, pts: calc.map(q => [q.t, q[cb]]) }] });
    remplirTableau('mvt-thead', 'mvt-tbody', ['t (s)', 'x (cm)', 'v (m/s)', 'a (m/s²)'],
      calc.map(q => [fmt(q.t, 2), fmt(q.x * 100, 1), fmt(q.v, 3), fmt(q.a, 2)]), k => { pts.splice(k, 1); dessiner(); });
    const res = $('mvt-res');
    if (!acq && calc.length >= 10) {
      const t = calc.map(q => q.t), rx = regression(t, calc.map(q => q.x));
      const ok = calc.filter(q => isFinite(q.v)), rv = regression(ok.map(q => q.t), ok.map(q => q.v));
      const d = calc[calc.length - 1].x - calc[0].x, dur = calc[calc.length - 1].t - calc[0].t;
      res.innerHTML = (nAberrants ? `${nAberrants} point${nAberrants > 1 ? 's' : ''} aberrant${nAberrants > 1 ? 's' : ''} isolé${nAberrants > 1 ? 's' : ''} retiré${nAberrants > 1 ? 's' : ''} (écho parasite).<br>` : '') +
        `Déplacement : ${fmt(d * 100, 1)} cm en ${fmt(dur, 2)} s — vitesse moyenne ${fmt(d / dur, 3)} m/s<br>` +
        `Si le mouvement est <b>uniforme</b>, x(t) est une droite : x = ${fmt(rx.a, 3)} × t ${rx.b < 0 ? '−' : '+'} ${fmt(Math.abs(rx.b), 3)} (R² = ${rx.r2.toFixed(3).replace('.', ',')}) → v ≈ ${fmt(rx.a, 3)} m/s<br>` +
        (rv ? `S'il est <b>uniformément varié</b>, v(t) est une droite : v = ${fmt(rv.a, 3)} × t ${rv.b < 0 ? '−' : '+'} ${fmt(Math.abs(rv.b), 3)} (R² = ${rv.r2.toFixed(3).replace('.', ',')}) → a ≈ ${fmt(rv.a, 3)} m/s²` : '');
      res.hidden = false;
    } else res.hidden = true;
  }
  return { ligne, apercu, arreter, redessiner: dessiner };
})();

/* =================== TACHYMÈTRE =================== */
const tach = (() => {
  let live = null;
  const hist = [], px = [], tps = [];             // px : {x, n} ; tps : {t, n}
  $('tach-marques').value = store.get('tach.marques', 1);
  $('tach-marques').onchange = e => { const m = Math.max(1, Math.round(num(e.target.value) || 1)); e.target.value = m; store.set('tach.marques', m); };
  $('tach-gr').value = store.get('tach.gr', 'U (V)');
  $('tach-gr').onchange = e => { store.set('tach.gr', e.target.value); dessiner(); };
  const marques = () => Math.max(1, Math.round(num($('tach-marques').value) || 1));
  const nMoy = () => { const r = recent(hist, 1100); return r.length ? moyenne(r.map(h => h.f)) * 60 / marques() : null; };

  function ligne(p) {
    const f = num(p[1]); if (!isFinite(f)) return;
    live = f; hist.push({ date: Date.now(), f }); if (hist.length > 10) hist.shift();
    const n = nMoy();
    $('tach-n').textContent = n == null ? '—' : fmt(n, n < 100 ? 1 : 0);
    $('tach-detail').innerHTML = f > 0
      ? `${fmt(n / 60, 2)} tr/s — ω = 2π·n/60 = ${fmt(2 * Math.PI * n / 60, 1)} rad/s — période de rotation ${fmt(60 / n * 1000, 1)} ms`
      : 'moteur arrêté ou aucune impulsion : vérifier la pastille et le réglage du capteur (LED)';
  }
  const mode = () => $('tach-mode').value;
  $('tach-mode').onchange = () => { $('tach-zx').hidden = mode() !== 'x'; $('tach-ztps').hidden = mode() !== 'tps'; dessiner(); };
  $('tach-pt').onclick = () => {
    const n = nMoy(), x = num($('tach-val').value);
    if (n == null) { alert("Aucune mesure reçue : connectez le boîtier tachymètre."); return; }
    if (!isFinite(x)) { alert('Saisissez la valeur de la grandeur réglée.'); $('tach-val').focus(); return; }
    px.push({ x, n }); $('tach-val').value = ''; $('tach-val').focus(); dessiner();
  };
  function pointTps() {
    const n = nMoy(); if (n == null) { alert("Aucune mesure reçue : connectez le boîtier tachymètre."); return; }
    tps.push({ t: tempsDepuis(tps), n }); dessiner();
  }
  const auto = automate('tach-auto', 'tach-dt', pointTps);
  $('tach-man').onclick = pointTps;
  $('tach-raz-x').onclick = () => { if (confirmerRaz(px)) { px.length = 0; dessiner(); } };
  $('tach-raz-tps').onclick = () => { if (confirmerRaz(tps)) { auto.arreter(); tps.length = 0; dessiner(); } };
  $('tach-csv-x').onclick = () => exporterCSV('tachymetre', [$('tach-gr').value, 'n (tr/min)'], px.map(q => [q.x, q.n]));
  $('tach-csv-tps').onclick = () => exporterCSV('tachymetre_temps', ['t (s)', 'n (tr/min)'], tps.map(q => [q.t, q.n]));

  function dessiner() {
    const res = $('tach-res');
    if (mode() === 'x') {
      const g = $('tach-gr').value;
      remplirTableau('tach-thead', 'tach-tbody', [g, 'n (tr/min)'], px.map(q => [fmt(q.x, 3), fmt(q.n, 0)]), k => { px.splice(k, 1); dessiner(); });
      const r = regression(px.map(q => q.x), px.map(q => q.n));
      tracer($('tach-graphe'), { xlabel: g, ylabel: 'n (tr/min)', x0: true, y0: true, droite: r, series: [{ couleur: '#37474f', pts: px.map(q => [q.x, q.n]) }] });
      if (r && px.length >= 3) {
        res.innerHTML = `Droite de régression : n = ${fmt(r.a, 2)} × ${g.split(' ')[0]} ${r.b < 0 ? '−' : '+'} ${fmt(Math.abs(r.b), 1)} &nbsp; (R² = ${r.r2.toFixed(4).replace('.', ',')})` +
          (g === 'f (Hz)' ? `<br>Moteur synchrone : n = 60·f/p ; ici 60/pente ≈ ${fmt(60 / r.a, 2)} paires de pôles. Moteur asynchrone : n un peu inférieur (glissement).` : '');
        res.hidden = false;
      } else res.hidden = true;
    } else {
      remplirTableau('tach-thead', 'tach-tbody', ['t (s)', 'n (tr/min)'], tps.map(q => [fmt(q.t, 1), fmt(q.n, 0)]), k => { tps.splice(k, 1); dessiner(); });
      tracer($('tach-graphe'), { xlabel: 't (s)', ylabel: 'n (tr/min)', series: [{ couleur: '#37474f', ligne: true, pts: tps.map(q => [q.t, q.n]) }] });
      res.hidden = true;
    }
  }
  return { ligne, redessiner: dessiner };
})();

/* =================== POINTAGE VIDÉO =================== */
const vid = (() => {
  const video = $('vid-video'), cv = $('vid-canvas'), g2 = cv.getContext('2d');
  let images = [], k = 0, mode = 'point', echelle = [], origine = null, attache = null, pts = [], calc = [], nomFichier = '', occupe = false, ordre = 0;
  const ralenti = () => num($('vid-ralenti').value) || 1;

  function consigne() {
    const t = { echelle: `Cliquer sur les 2 extrémités de l'étalon (${echelle.length}/2).`, origine: "Cliquer sur le point choisi comme origine.",
      attache: "Cliquer sur le point d'attache du fil (pivot du pendule).", suivi: "Cliquer au centre de la pastille de couleur collée sur l'objet.",
      point: echelle.length < 2 ? "Commencer par l'échelle (📏), puis pointer l'objet sur chaque image." : "Cliquer sur l'objet : le point est enregistré et la vidéo avance." }[mode];
    $('vid-consigne').textContent = t;
    ['echelle', 'origine', 'attache', 'point'].forEach(m => $('vid-m-' + m).classList.toggle('actif', mode === m));
  }
  ['echelle', 'origine', 'attache', 'point'].forEach(m => $('vid-m-' + m).onclick = () => { if (suivi) return; mode = m; if (m === 'echelle') echelle = []; consigne(); dessinerImage(); });

  // ---- chargement et relevé des instants réels de chaque image (cadence souvent variable sur les téléphones)
  $('vid-fichier').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (pts.length && !confirm('Charger une autre vidéo efface les points. Continuer ?')) { e.target.value = ''; return; }
    nomFichier = f.name.replace(/\.[^.]+$/, '');
    pts = []; echelle = []; origine = null; attache = null; images = []; k = 0; trames = null; trameCourante = null;
    if (video.src) URL.revokeObjectURL(video.src);
    $('vid-zone').hidden = false;                   // la vidéo doit être affichée pour que le navigateur la décode
    video.src = URL.createObjectURL(f);
    $('vid-info').textContent = 'Chargement de la vidéo…';
    const ext = (f.name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
    try {
      await new Promise((ok, ko) => {
        const to = setTimeout(() => ko(new Error('format')), 10000);
        video.onloadeddata = () => { clearTimeout(to); ok(); };
        video.onerror = () => { clearTimeout(to); ko(new Error('format')); };
      });
      $('vid-info').textContent = 'Lecture des images de la vidéo…';
      const dec = await decoderMP4(f).catch(() => null);
      if (dec) {
        trames = dec.trames; images = dec.pts;
        const dt = (images[images.length - 1] - images[0]) / (images.length - 1);
        $('vid-info').textContent = `${nomFichier} — ${video.videoWidth} × ${video.videoHeight} px, ${images.length} images, ${fmt(video.duration, 2)} s, ` +
          `${fmt(1 / dt, 1)} images/s en moyenne. Toutes les images ont été décodées, avec leurs instants exacts.`;
      } else await releverImages(f);
    } catch (err) {
      $('vid-zone').hidden = true;
      $('vid-info').innerHTML = msg(err) !== 'format' ? 'Erreur : ' + msg(err) :
        `<span class="alerte">Ce navigateur ne sait pas lire cette vidéo${ext ? ` (fichier .${ext})` : ''}.</span> ` +
        `Chrome et Edge lisent les vidéos <b>MP4</b> (H.264), <b>WebM</b> et la plupart des <b>MOV</b> de téléphone, mais pas les <b>AVI</b>, WMV ou FLV. ` +
        `Convertir d'abord la vidéo en MP4, par exemple avec <b>VLC</b> : menu Média › Convertir / Enregistrer › Ajouter le fichier › Convertir / Enregistrer › profil « Video - H.264 + MP3 (MP4) » › choisir le fichier de destination › Démarrer.`;
      return;
    }
    const fond = $('vid-fond');
    if (trames) { cv.width = fond.width = (await createImageBitmap(trames[0])).width; cv.height = fond.height = Math.round(cv.width * video.videoHeight / video.videoWidth); }
    else { cv.width = video.videoWidth; cv.height = video.videoHeight; }
    video.hidden = !!trames; fond.hidden = !trames;
    $('vid-curseur').max = images.length - 1;
    $('vid-zone').hidden = false;
    mode = 'echelle'; consigne();
    await aller(0); dessiner();
  };

  // ---- lecture du conteneur MP4 / MOV : instants exacts des images (stts, ctts, elst) et position des échantillons
  async function lireMP4(f) {
    const lire = async (pos, n) => new DataView(await f.slice(pos, pos + n).arrayBuffer());
    const type = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
    let pos = 0, moov = null;                        // boîte moov au premier niveau (début ou fin de fichier)
    while (pos + 8 <= f.size) {
      const h = await lire(pos, 16); let taille = h.getUint32(0);
      if (taille === 1) taille = Number(h.getBigUint64(8)); else if (taille === 0) taille = f.size - pos;
      if (taille < 8) return null;
      if (type(h, 4) === 'moov') { moov = await lire(pos, taille); break; }
      pos += taille;
    }
    if (!moov) return null;
    const M = moov, u32 = o => M.getUint32(o);
    const enfants = (o, fin) => { const l = []; while (o + 8 <= fin) { let t = u32(o), e = 8; if (t === 1) { t = Number(M.getBigUint64(o + 8)); e = 16; } if (t < 8 || o + t > fin) break; l.push({ t: type(M, o + 4), d: o + e, f: o + t }); o += t; } return l; };
    const trouver = (b, ...chemin) => { for (const n of chemin) { b = enfants(b.d, b.f).find(x => x.t === n); if (!b) return null; } return b; };
    const mvhd = trouver({ d: 8, f: M.byteLength }, 'mvhd'), echMovie = mvhd ? u32(mvhd.d + (M.getUint8(mvhd.d) === 1 ? 20 : 12)) : 1000;
    for (const trak of enfants(8, M.byteLength).filter(x => x.t === 'trak')) {
      const hdlr = trouver(trak, 'mdia', 'hdlr'); if (!hdlr || type(M, hdlr.d + 8) !== 'vide') continue;
      const mdhd = trouver(trak, 'mdia', 'mdhd'), stbl = trouver(trak, 'mdia', 'minf', 'stbl'); if (!mdhd || !stbl) return null;
      const ech = u32(mdhd.d + (M.getUint8(mdhd.d) === 1 ? 20 : 12));
      const stts = trouver(stbl, 'stts'); if (!stts) return null;
      const dts = [], durees = []; let t = 0;
      for (let i = 0, n = u32(stts.d + 4); i < n; i++) { const c = u32(stts.d + 8 + 8 * i), dl = u32(stts.d + 12 + 8 * i); for (let j = 0; j < c; j++) { dts.push(t); durees.push(dl); t += dl; } }
      const N = dts.length, cts = new Array(N).fill(0), ctts = trouver(stbl, 'ctts');
      if (ctts) { const v1 = M.getUint8(ctts.d) === 1; let k = 0;
        for (let i = 0, n = u32(ctts.d + 4); i < n; i++) { const c = u32(ctts.d + 8 + 8 * i), o = v1 ? M.getInt32(ctts.d + 12 + 8 * i) : u32(ctts.d + 12 + 8 * i); for (let j = 0; j < c && k < N; j++) cts[k++] = o; } }
      let decal = 0, avance = 0;
      const elst = trouver(trak, 'edts', 'elst');
      if (elst) { const v1 = M.getUint8(elst.d) === 1, n = u32(elst.d + 4), w = v1 ? 20 : 12;
        for (let i = 0; i < n; i++) { const o = elst.d + 8 + w * i, du = v1 ? Number(M.getBigUint64(o)) : u32(o), mt = v1 ? Number(M.getBigInt64(o + 8)) : M.getInt32(o + 4);
          if (mt === -1) avance += du / echMovie; else { decal = mt; break; } } }
      const ptsEch = dts.map((d, i) => (d + cts[i] - decal) / ech + avance);
      const piste = { N, ech, pts: ptsEch, durees: durees.map(d => d / ech) };
      // description du codage (stsd) et position des échantillons (stsz, stsc, stco / co64, stss)
      const stsd = trouver(stbl, 'stsd');
      if (stsd) {
        const e = stsd.d + 8, codecType = type(M, e + 4);
        piste.largeur = M.getUint16(e + 8 + 24); piste.hauteur = M.getUint16(e + 8 + 26);
        const cfg = enfants(e + 8 + 78, e + u32(e)).find(x => x.t === 'avcC' || x.t === 'hvcC');
        if (cfg && cfg.t === 'avcC' && /^avc[13]$/.test(codecType)) {
          const h2 = v => v.toString(16).padStart(2, '0');
          piste.codec = 'avc1.' + h2(M.getUint8(cfg.d + 1)) + h2(M.getUint8(cfg.d + 2)) + h2(M.getUint8(cfg.d + 3));
          piste.description = new Uint8Array(M.buffer.slice(M.byteOffset + cfg.d, M.byteOffset + cfg.f));
        }
      }
      const stsz = trouver(stbl, 'stsz'), stsc = trouver(stbl, 'stsc'), stco = trouver(stbl, 'stco') || trouver(stbl, 'co64'), stss = trouver(stbl, 'stss');
      if (piste.codec && stsz && stsc && stco) {
        const taille1 = u32(stsz.d + 4), tailles = []; for (let i = 0; i < N; i++) tailles.push(taille1 || u32(stsz.d + 12 + 4 * i));
        const co64 = type(M, stco.d - 4) === 'co64', nc = u32(stco.d + 4), blocs = [];
        for (let i = 0; i < nc; i++) blocs.push(co64 ? Number(M.getBigUint64(stco.d + 8 + 8 * i)) : u32(stco.d + 8 + 4 * i));
        const ns = u32(stsc.d + 4), pc = [];
        for (let i = 0; i < ns; i++) pc.push([u32(stsc.d + 8 + 12 * i), u32(stsc.d + 12 + 12 * i)]);
        const pos2 = []; let s = 0;
        for (let c = 0; c < nc && s < N; c++) {
          let par = pc[0][1]; for (const [premier, n] of pc) { if (c + 1 >= premier) par = n; else break; }
          let o = blocs[c]; for (let j = 0; j < par && s < N; j++) { pos2.push(o); o += tailles[s++]; }
        }
        const cles = new Set(); if (stss) for (let i = 0, n = u32(stss.d + 4); i < n; i++) cles.add(u32(stss.d + 8 + 4 * i) - 1);
        piste.echantillons = pos2.map((o, i) => ({ o, n: tailles[i], cle: stss ? cles.has(i) : true }));
      }
      return piste;
    }
    return null;
  }
  async function instantsMP4(f) {
    const p = await lireMP4(f); if (!p) return null;
    const pts = p.pts.filter(x => x > -1e-6).map(x => +Math.max(0, x).toFixed(5)).sort((a, b) => a - b);
    return pts.length >= 2 ? pts : null;
  }

  // ---- décodage de toutes les images avec WebCodecs : indépendant du lecteur vidéo du navigateur,
  //      qui n'arrive pas toujours à se positionner sur une image précise (vidéos à une seule image clé, images B…)
  let trames = null, trameCourante = null;          // trames : une image JPEG (Blob) par image de la vidéo
  async function decoderMP4(f) {
    if (!('VideoDecoder' in window) || f.size > 400e6) return null;
    const p = await lireMP4(f); if (!p || !p.echantillons || p.echantillons.length !== p.N) return null;
    const conf = { codec: p.codec, codedWidth: p.largeur, codedHeight: p.hauteur, description: p.description };
    try { if (!(await VideoDecoder.isConfigSupported(conf)).supported) return null; } catch (e) { return null; }
    const pts = p.pts.map(x => +x.toFixed(5)), ordre = pts.map((x, i) => i).sort((a, b) => pts[a] - pts[b]);
    const rang = new Map(ordre.map((i, r) => [Math.round(pts[i] * 1e6), r]));
    const echelleR = Math.min(1, 1280 / p.largeur), W = Math.round(p.largeur * echelleR), H = Math.round(p.hauteur * echelleR);
    const sortie = new Array(p.N), conversions = []; let erreur = null, recues = 0;
    const dec = new VideoDecoder({
      output: vf => {
        const r = rang.get(vf.timestamp);
        const oc = new OffscreenCanvas(W, H); oc.getContext('2d').drawImage(vf, 0, 0, W, H); vf.close();
        if (r != null) conversions.push(oc.convertToBlob({ type: 'image/jpeg', quality: 0.92 }).then(b => { sortie[r] = b; }));
        recues++; if (recues % 10 === 0) $('vid-info').textContent = `Décodage des images : ${recues} / ${p.N}…`;
      },
      error: e => { erreur = e; },
    });
    dec.configure(conf);
    const donnees = await f.arrayBuffer();
    for (let i = 0; i < p.N && !erreur; i++) {
      const e = p.echantillons[i];
      dec.decode(new EncodedVideoChunk({ type: e.cle ? 'key' : 'delta', timestamp: Math.round(pts[i] * 1e6), duration: Math.round(p.durees[i] * 1e6), data: new Uint8Array(donnees, e.o, e.n) }));
      if (dec.decodeQueueSize > 30) await new Promise(r => setTimeout(r, 5));
    }
    try { await dec.flush(); } catch (e) { erreur = erreur || e; }
    dec.close();
    await Promise.all(conversions);
    if (erreur || sortie.some(b => !b)) return null;
    return { pts: ordre.map(i => Math.max(0, pts[i])), trames: sortie, W, H };
  }

  async function releverImages(f) {
    const d = video.duration;
    try {
      const tps = await instantsMP4(f);
      if (tps) {
        images = tps;
        const dt = (images[images.length - 1] - images[0]) / (images.length - 1);
        $('vid-info').textContent = `${nomFichier} — ${video.videoWidth} × ${video.videoHeight} px, ${images.length} images, ${fmt(d, 2)} s, ` +
          `${fmt(1 / dt, 1)} images/s en moyenne. Instants exacts de chaque image lus dans le fichier.`;
        return;
      }
    } catch (e) { /* conteneur non reconnu : relevé par lecture ci-dessous */ }
    if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) {
      for (let t = 0; t < d; t += 1 / 30) images.push(+t.toFixed(5));
      $('vid-info').textContent = `${images.length} images (cadence supposée 30 images/s : navigateur sans relevé des instants, utiliser Chrome ou Edge)`;
      return;
    }
    const instants = new Set();
    const lire = async (vitesse, jusqua) => {
      video.pause(); video.playbackRate = vitesse;
      await new Promise(r => { const to = setTimeout(r, 1500); video.onseeked = () => { clearTimeout(to); r(); }; video.currentTime = 0; });
      let actif = true;
      const cb = (now, md) => { instants.add(+md.mediaTime.toFixed(5)); if (actif) video.requestVideoFrameCallback(cb); };
      video.requestVideoFrameCallback(cb);
      await new Promise(r => {
        let fini = false;
        const fin = () => { if (fini) return; fini = true; actif = false; clearTimeout(garde); video.onended = null; video.pause(); r(); };
        const garde = setTimeout(fin, ((jusqua || d) / vitesse + 5) * 1000);   // sécurité si la lecture ne se termine pas
        video.onended = fin;
        if (jusqua) { const chk = () => video.currentTime >= jusqua ? fin() : (!fini && setTimeout(chk, 50)); chk(); }
        // la promesse de play() peut échouer si la vidéo se termine (ou est mise en pause) avant d'avoir démarré : sans gravité
        video.play().catch(() => { if (video.ended || video.currentTime >= Math.min(jusqua || d, d) - 0.05) fin(); else setTimeout(() => video.play().catch(fin), 200); });
      });
    };
    $('vid-info').textContent = 'Analyse de la cadence de la vidéo…';
    await lire(0.25, Math.min(0.4, d));             // lecture lente : cadence réelle même pour un ralenti à 240 images/s
    const s = [...instants].sort((a, b) => a - b);
    const ips = s.length > 2 ? (s.length - 1) / (s[s.length - 1] - s[0]) : 30;
    const vitesse = Math.min(1, 24 / ips);          // lecture assez lente pour voir passer chaque image
    const suivreAvance = setInterval(() => { $('vid-info').textContent = `Relevé des images (≈ ${Math.round(ips)} images/s) : ${Math.round(video.currentTime / d * 100)} %…`; }, 400);
    $('vid-info').textContent = `Relevé des images (≈ ${Math.round(ips)} images/s, environ ${Math.ceil(d / vitesse)} s)…`;
    instants.clear();
    try { await lire(vitesse); } finally { clearInterval(suivreAvance); }
    images = [...instants].sort((a, b) => a - b);
    if (images.length < 2) {                       // relevé impossible : on suppose une cadence régulière
      images = []; for (let t = 0; t < d; t += 1 / Math.round(ips || 30)) images.push(+t.toFixed(5));
      $('vid-info').textContent = `${images.length} images (instants non relevés : cadence supposée régulière à ${Math.round(ips || 30)} images/s).`;
      return;
    }
    // images manquées pendant la lecture : on comble les trous (instants intercalés à intervalle régulier)
    if (images.length > 3) {
      const ecarts = images.slice(1).map((t, i) => t - images[i]).sort((a, b) => a - b), dm = ecarts[Math.floor(ecarts.length / 2)];
      const comble = [images[0]];
      for (let i = 1; i < images.length; i++) {
        const n = Math.round((images[i] - images[i - 1]) / dm);
        for (let j = 1; j < n; j++) comble.push(+(images[i - 1] + j * (images[i] - images[i - 1]) / n).toFixed(5));
        comble.push(images[i]);
      }
      images = comble;
    }
    const dt = images.length > 1 ? (images[images.length - 1] - images[0]) / (images.length - 1) : 0;
    $('vid-info').textContent = `${nomFichier} — ${video.videoWidth} × ${video.videoHeight} px, ${images.length} images, ${fmt(d, 2)} s, ` +
      `${fmt(dt ? 1 / dt : 0, 1)} images/s en moyenne. Les instants réels de chaque image sont utilisés.`;
  }

  // déplacement vers l'image n : on attend la fin réelle du positionnement (qui peut être long sur une grande vidéo
  // de téléphone) ; une demande faite pendant un déplacement est mémorisée et traitée ensuite (la plus récente gagne)
  let cibleEnAttente = null;
  async function aller(n) {
    if (!images.length) return;
    n = Math.max(0, Math.min(images.length - 1, n));
    if (occupe) { cibleEnAttente = n; return; }
    occupe = true;
    try {
      while (true) {
        k = n; cibleEnAttente = null;
        $('vid-curseur').value = k;
        $('vid-pos').textContent = `image ${k + 1} / ${images.length} — chargement…`;
        const t = images[k], suiv = images[k + 1] ?? t + 0.02;
        if (trames) {                               // image décodée : affichage direct
          const bm = await createImageBitmap(trames[k]);
          if (trameCourante) trameCourante.close();
          trameCourante = bm; $('vid-fond').getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
        } else await new Promise(r => {
          let fini = false; const fin = () => { if (!fini) { fini = true; clearTimeout(to); video.removeEventListener('seeked', vu); r(); } };
          const vu = () => { if ('requestVideoFrameCallback' in video) { video.requestVideoFrameCallback(() => fin()); setTimeout(fin, 250); } else fin(); };
          const to = setTimeout(fin, 8000);
          video.addEventListener('seeked', vu);
          video.currentTime = t + Math.min(0.001, (suiv - t) / 4);
        });
        if (cibleEnAttente == null || cibleEnAttente === k) break;
        n = cibleEnAttente;
      }
    } finally { occupe = false; }
    $('vid-pos').textContent = `image ${k + 1} / ${images.length} — t = ${fmt((images[k] - images[0]) / ralenti(), 3)} s`;
    dessinerImage();
  }
  $('vid-prem').onclick = () => aller(0);
  const visee = () => cibleEnAttente ?? k;           // image visée (en tenant compte d'un déplacement en cours)
  $('vid-prec').onclick = () => aller(visee() - 1);
  $('vid-suiv').onclick = () => aller(visee() + 1);
  $('vid-curseur').oninput = e => aller(+e.target.value);
  document.addEventListener('keydown', e => {
    if (vue !== 'vid' || !images.length || /INPUT|SELECT/.test(document.activeElement.tagName)) return;
    if (e.key === 'ArrowRight') { aller(visee() + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { aller(visee() - 1); e.preventDefault(); }
  });

  function dessinerImage() {
    if (!cv.width) return;
    g2.clearRect(0, 0, cv.width, cv.height);      // la vidéo est affichée dessous : on ne dessine que les repères
    const u = Math.max(1, cv.width / (cv.clientWidth || cv.width));     // taille des repères en pixels de la vidéo
    g2.lineWidth = 2 * u;
    if (echelle.length) {
      g2.strokeStyle = g2.fillStyle = '#f2b705';
      g2.beginPath(); g2.moveTo(echelle[0].x, echelle[0].y); if (echelle[1]) g2.lineTo(echelle[1].x, echelle[1].y); g2.stroke();
      echelle.forEach(p => { g2.beginPath(); g2.arc(p.x, p.y, 5 * u, 0, 7); g2.fill(); });
      if (echelle[1]) { g2.font = `${14 * u}px system-ui`; g2.fillText(`${fmt(num($('vid-l').value), 2)} m`, (echelle[0].x + echelle[1].x) / 2 + 8 * u, (echelle[0].y + echelle[1].y) / 2 - 8 * u); }
    }
    const o = origineEff();
    if (o) {
      g2.strokeStyle = g2.fillStyle = '#00e5ff'; const L = 40 * u;
      g2.beginPath(); g2.moveTo(o.x, o.y); g2.lineTo(o.x + L, o.y); g2.moveTo(o.x, o.y); g2.lineTo(o.x, o.y - L); g2.stroke();
      g2.font = `${13 * u}px system-ui`; g2.fillText('x', o.x + L + 3 * u, o.y + 4 * u); g2.fillText('y', o.x - 4 * u, o.y - L - 4 * u);
    }
    if (attache && typeMvt() === 'pendule') {
      g2.strokeStyle = g2.fillStyle = '#ff9800';
      g2.beginPath(); g2.arc(attache.x, attache.y, 6 * u, 0, 7); g2.fill();
      const pk = pts.find(p => p.k === k); if (pk) { g2.setLineDash([6 * u, 4 * u]); g2.beginPath(); g2.moveTo(attache.x, attache.y); g2.lineTo(pk.x, pk.y); g2.stroke(); g2.setLineDash([]); }
    }
    pts.forEach(p => {
      const ici = p.k === k;
      g2.strokeStyle = ici ? '#ffeb3b' : '#ff3b30'; g2.lineWidth = (ici ? 3 : 2) * u;
      const r = (ici ? 9 : 6) * u;
      g2.beginPath(); g2.moveTo(p.x - r, p.y); g2.lineTo(p.x + r, p.y); g2.moveTo(p.x, p.y - r); g2.lineTo(p.x, p.y + r); g2.stroke();
    });
  }
  const origineEff = () => origine || (pts.length ? { x: pts[0].x, y: pts[0].y } : null);

  cv.addEventListener('click', async e => {
    if (!images.length || suivi) return;
    while (occupe) await pause(30);                 // image en cours de chargement : on attend au lieu d'ignorer le clic
    const r = cv.getBoundingClientRect();
    const p = { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height };
    if (mode === 'echelle') {
      echelle.push(p);
      if (echelle.length === 2) { mode = origine ? 'point' : 'origine'; dessiner(); }
      consigne(); dessinerImage(); return;
    }
    if (mode === 'origine') { origine = p; mode = 'point'; consigne(); dessiner(); dessinerImage(); return; }
    if (mode === 'attache') { attache = p; mode = 'point'; consigne(); dessiner(); dessinerImage(); return; }
    if (mode === 'suivi') { lancerSuivi(p); return; }
    const i = pts.findIndex(q => q.k === k);
    const pt = { k, t: images[k], x: p.x, y: p.y, ordre: ++ordre };
    if (i >= 0) pts[i] = pt; else { pts.push(pt); pts.sort((a, b) => a.t - b.t); }
    dessiner();
    if (k < images.length - 1) await aller(k + +$('vid-pas').value); else dessinerImage();
  });
  $('vid-annuler').onclick = () => { if (!pts.length) return; const der = pts.reduce((a, b) => b.ordre > a.ordre ? b : a); pts.splice(pts.indexOf(der), 1); dessiner(); aller(der.k); };
  $('vid-raz').onclick = () => { if (pts.length && confirm('Effacer tous les points pointés ?')) { pts = []; dessiner(); dessinerImage(); } };
  ['vid-l', 'vid-m', 'vid-g', 'vid-ralenti', 'vid-k'].forEach(id => $(id).onchange = () => { dessiner(); dessinerImage(); if (id === 'vid-ralenti' && images.length) aller(k); });
  $('vid-courbe').onchange = () => dessiner();
  const typeMvt = () => $('vid-type').value;
  $('vid-type').onchange = () => {
    const t = typeMvt();
    $('vid-m-attache').hidden = t !== 'pendule'; $('vid-zk').hidden = t !== 'ressort'; $('vid-opt-th').hidden = t !== 'pendule';
    if (t !== 'pendule' && $('vid-courbe').value === 'th') $('vid-courbe').value = 'x';
    $('vid-aide-type').textContent = {
      libre: '',
      pendule: "Pendule pesant : cliquer sur 📌 Point d'attache (pivot du fil), placer l'origine à la position d'équilibre (point le plus bas). L'appli calcule l'angle θ, la longueur L et la période T, comparée à T = 2π√(L/g).",
      ressort: "Ressort vertical : la position d'équilibre est le milieu des oscillations. Energie potentielle élastique Epe = ½·k·Δl², avec Δl = allongement du ressort (m·g/k à l'équilibre). Si k n'est pas saisi, il est calculé à partir de la période : k = 4π²·m/T².",
    }[t];
    dessiner(); dessinerImage();
  };

  // ---- suivi automatique d'une pastille de couleur
  const travail = document.createElement('canvas'), gt = travail.getContext('2d', { willReadFrequently: true });
  let suivi = null;                                // { coul: [r,g,b], arret: bool }
  // couleur de l'objet : pixel qui se distingue le plus du fond (couronne autour du clic), moyenné avec ses voisins
  // de couleur proche — indispensable pour un petit objet (quelques pixels) que le clic ne touche pas exactement
  function couleurAutour(p) {
    travail.width = cv.width; travail.height = cv.height; gt.drawImage(trames ? trameCourante : video, 0, 0, cv.width, cv.height);
    const R = 9, x0 = Math.max(0, Math.round(p.x) - R), y0 = Math.max(0, Math.round(p.y) - R);
    const w = Math.min(travail.width - x0, 2 * R + 1), h = Math.min(travail.height - y0, 2 * R + 1), d = gt.getImageData(x0, y0, w, h).data;
    const px = (x, y) => { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const fond = [0, 0, 0]; let nf = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { const c = px(x, y); fond[0] += c[0]; fond[1] += c[1]; fond[2] += c[2]; nf++; }
    fond.forEach((v, i) => fond[i] = v / nf);
    let best = null, bd = -1; const cx = Math.round(p.x) - x0, cy = Math.round(p.y) - y0;
    for (let y = Math.max(0, cy - 4); y <= Math.min(h - 1, cy + 4); y++) for (let x = Math.max(0, cx - 4); x <= Math.min(w - 1, cx + 4); x++) { const c = px(x, y), e = dist(c, fond); if (e > bd) { bd = e; best = c; } }
    const m = [0, 0, 0]; let n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = px(x, y); if (dist(c, best) < bd / 2) { m[0] += c[0]; m[1] += c[1]; m[2] += c[2]; n++; } }
    return m.map(v => v / n);
  }
  // recherche de l'objet : parmi les pixels de couleur proche dans un carré autour de la position prévue,
  // on prend le plus proche de cette position, puis le centre des pixels voisins à l'échelle de l'objet
  // (on évite ainsi d'être attiré par d'autres zones de même couleur ailleurs dans l'image)
  function chercher(coul, pres, rayon, rObj) {
    const tol = +$('vid-tol').value, t2 = tol * tol;
    const x0 = Math.max(0, Math.floor(pres.x - rayon)), y0 = Math.max(0, Math.floor(pres.y - rayon));
    const w = Math.min(travail.width, Math.ceil(pres.x + rayon)) - x0, h = Math.min(travail.height, Math.ceil(pres.y + rayon)) - y0;
    if (w <= 0 || h <= 0) return null;
    const d = gt.getImageData(x0, y0, w, h).data, ok = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, dr = d[i] - coul[0], dg = d[i + 1] - coul[1], db = d[i + 2] - coul[2];
      if (dr * dr + dg * dg + db * db < t2) ok.push([x0 + x, y0 + y]);
    }
    if (!ok.length) return null;
    let pp = ok[0], dm = Infinity;
    for (const q of ok) { const e = (q[0] - pres.x) ** 2 + (q[1] - pres.y) ** 2; if (e < dm) { dm = e; pp = q; } }
    const r2 = (2 * rObj + 2) ** 2; let sx = 0, sy = 0, n = 0;
    for (const q of ok) if ((q[0] - pp[0]) ** 2 + (q[1] - pp[1]) ** 2 <= r2) { sx += q[0]; sy += q[1]; n++; }
    return { x: sx / n, y: sy / n, n };
  }

  async function lancerSuivi(p) {
    suivi = { coul: couleurAutour(p), arret: false };
    $('vid-suivi').textContent = '■ Arrêter le suivi'; $('vid-suivi').classList.add('actif');
    const q0 = chercher(suivi.coul, p, 12, 12);      // taille de l'objet (rayon en pixels) d'après sa tache de couleur
    const rObj = Math.max(2, Math.sqrt((q0 ? q0.n : 12) / Math.PI));
    let pres = q0 || p, vit = { x: 0, y: 0 }, perdu = false, n = 0;
    const pas = +$('vid-pas').value;
    while (!suivi.arret) {
      travail.width = cv.width; travail.height = cv.height; gt.drawImage(trames ? trameCourante : video, 0, 0, cv.width, cv.height);
      const prevu = n ? { x: pres.x + vit.x, y: pres.y + vit.y } : pres;   // position prévue d'après la vitesse
      let q = chercher(suivi.coul, prevu, Math.max(6 * rObj, 15, 1.5 * Math.hypot(vit.x, vit.y)), rObj);
      if (!q) q = chercher(suivi.coul, prevu, Math.max(cv.width, cv.height) / 4, rObj);
      if (!q) { perdu = true; break; }
      if (n) vit = { x: q.x - pres.x, y: q.y - pres.y };
      pres = q;
      const i = pts.findIndex(z => z.k === k), pt = { k, t: images[k], x: q.x, y: q.y, ordre: ++ordre };
      if (i >= 0) pts[i] = pt; else { pts.push(pt); pts.sort((a, b) => a.t - b.t); }
      n++;
      $('vid-consigne').textContent = `Suivi automatique : ${n} points…`;
      if (n % 10 === 0) dessiner();
      if (k + pas > images.length - 1) break;
      await aller(k + pas);
    }
    const arrete = suivi.arret; suivi = null;
    $('vid-suivi').textContent = '🎨 Suivi automatique'; $('vid-suivi').classList.remove('actif');
    dessiner(); dessinerImage();
    $('vid-consigne').textContent = perdu ? `Pastille perdue à l'image ${k + 1} : la pointer à la main, ou relancer le suivi (tolérance plus large).`
      : `Suivi terminé${arrete ? ' (arrêté)' : ''} : ${n} points. Vérifier les points et corriger à la main si besoin.`;
    mode = 'point'; ['echelle', 'origine', 'attache', 'point'].forEach(m => $('vid-m-' + m).classList.toggle('actif', mode === m));
  }
  $('vid-suivi').onclick = () => {
    if (suivi) { suivi.arret = true; return; }
    if (!images.length) return;
    mode = 'suivi'; ['echelle', 'origine', 'attache', 'point'].forEach(m => $('vid-m-' + m).classList.remove('actif'));
    $('vid-consigne').textContent = "Cliquer au centre de la pastille de couleur collée sur l'objet : l'appli la suit seule d'image en image.";
  };

  function periode(t, s) {                         // période par les passages par la valeur moyenne (avec hystérésis)
    const m = (Math.max(...s) + Math.min(...s)) / 2, A = (Math.max(...s) - Math.min(...s)) / 2, h = 0.15 * A;
    if (!(A > 0)) return null;
    const c = s.map(v => v - m), passages = [];
    let etat = 0, dernier = 0;
    for (let i = 0; i < c.length; i++) {
      if (etat <= 0 && c[i] > h || etat >= 0 && c[i] < -h) {
        if (etat !== 0) {                          // instant du passage par zéro, interpolé entre les deux mesures qui l'encadrent
          let j = i; while (j > dernier && Math.sign(c[j - 1]) === Math.sign(c[i])) j--;
          if (j > 0) passages.push(t[j - 1] + (t[j] - t[j - 1]) * (0 - c[j - 1]) / (c[j] - c[j - 1]));
        }
        etat = c[i] > 0 ? 1 : -1; dernier = i;
      }
    }
    if (passages.length < 3) return null;
    return { T: 2 * (passages[passages.length - 1] - passages[0]) / (passages.length - 1), n: (passages.length - 1) / 2, A };
  }

  let bilan = {};
  function calculer() {
    calc = []; bilan = {};
    if (echelle.length < 2 || pts.length < 1) return;
    const dpx = Math.hypot(echelle[1].x - echelle[0].x, echelle[1].y - echelle[0].y);
    const L = num($('vid-l').value), m = (num($('vid-m').value) || 0) / 1000, g = num($('vid-g').value) || 9.81;
    if (!(dpx > 0 && L > 0)) return;
    const s = L / dpx, o = origineEff(), t0 = pts[0].t, rl = ralenti(), ty = typeMvt();
    calc = pts.map(p => ({ t: (p.t - t0) / rl, x: (p.x - o.x) * s, y: (o.y - p.y) * s }));
    const n = calc.length;
    for (let i = 0; i < n; i++) {                   // vitesse : dérivée centrée (points voisins)
      const a = calc[i - 1], b = calc[i + 1], q = calc[i];
      if (a && b) { const dt = b.t - a.t; q.vx = (b.x - a.x) / dt; q.vy = (b.y - a.y) / dt; q.v = Math.hypot(q.vx, q.vy); }
      else q.vx = q.vy = q.v = NaN;
    }
    for (let i = 0; i < n; i++) {                   // accélération : dérivée centrée de la vitesse
      const a = calc[i - 1], b = calc[i + 1], q = calc[i];
      if (a && b && isFinite(a.vx) && isFinite(b.vx)) { const dt = b.t - a.t; q.ax = (b.vx - a.vx) / dt; q.ay = (b.vy - a.vy) / dt; q.a = Math.hypot(q.ax, q.ay); }
      else q.ax = q.ay = q.a = NaN;
    }
    const t = calc.map(q => q.t);
    if (ty === 'pendule' && attache) {
      pts.forEach((p, i) => { calc[i].th = Math.atan2(p.x - attache.x, p.y - attache.y) * 180 / Math.PI; });
      bilan.L = moyenne(pts.map(p => Math.hypot(p.x - attache.x, p.y - attache.y))) * s;
      if (n >= 6) bilan.per = periode(t, calc.map(q => q.th));
      bilan.Tth = 2 * Math.PI * Math.sqrt(bilan.L / g);
    } else if (ty === 'pendule' && n >= 6) bilan.per = periode(t, calc.map(q => q.x));
    if (ty === 'ressort' && n >= 6) {
      bilan.per = periode(t, calc.map(q => q.y));
      const ys = calc.map(q => q.y); bilan.yeq = (Math.max(...ys) + Math.min(...ys)) / 2;
      const ks = num($('vid-k').value);
      bilan.kSaisi = ks > 0;
      bilan.k = ks > 0 ? ks : (bilan.per ? 4 * Math.PI ** 2 * m / bilan.per.T ** 2 : NaN);
      bilan.Tth = ks > 0 ? 2 * Math.PI * Math.sqrt(m / ks) : NaN;
    }
    calc.forEach(q => {
      q.ec = 0.5 * m * q.v * q.v; q.epp = m * g * q.y; q.em = q.ec + q.epp;
      if (ty === 'ressort' && isFinite(bilan.k) && bilan.k > 0) {   // allongement : m·g/k à l'équilibre, plus grand quand la masse descend
        const dl = m * g / bilan.k - (q.y - bilan.yeq);
        q.epe = 0.5 * bilan.k * dl * dl; q.em += q.epe;
      }
    });
  }
  const colonnes = () => {
    const ty = typeMvt(), c = [['t (s)', 't', 3], ['x (m)', 'x', 3], ['y (m)', 'y', 3]];
    if (ty === 'pendule' && attache) c.push(['θ (°)', 'th', 1]);
    c.push(['v (m/s)', 'v', 2], ['a (m/s²)', 'a', 2], ['Ec (J)', 'ec', 3], ['Epp (J)', 'epp', 3]);
    if (ty === 'ressort') c.push(['Epe (J)', 'epe', 3]);
    c.push(['Em (J)', 'em', 3]);
    return c;
  };
  $('vid-csv').onclick = () => { calculer();
    const c = colonnes(), ext = [['vx (m/s)', 'vx'], ['vy (m/s)', 'vy'], ['ax (m/s²)', 'ax'], ['ay (m/s²)', 'ay']];
    exporterCSV('pointage_' + (nomFichier || 'video'), [...c.map(z => z[0]), ...ext.map(z => z[0])], calc.map(q => [...c.map(z => q[z[1]]), ...ext.map(z => q[z[1]])])); };

  function dessiner() {
    calculer();
    const res = $('vid-res'), cb = $('vid-courbe').value, ty = typeMvt(), c = colonnes();
    remplirTableau('vid-thead', 'vid-tbody', c.map(z => z[0]), calc.map(q => c.map(z => fmt(q[z[1]], z[2]))), i => { pts.splice(i, 1); dessiner(); dessinerImage(); });
    const lab = { x: 'x (m)', y: 'y (m)', th: 'θ (°)', vx: 'vx (m/s)', vy: 'vy (m/s)', v: 'v (m/s)', a: 'a (m/s²)' };
    const ok = calc.filter(q => isFinite(q.v));
    if (cb === 'traj') tracer($('vid-graphe'), { xlabel: 'x (m)', ylabel: 'y (m)', series: [{ couleur: '#c0392b', ligne: true, pts: calc.map(q => [q.x, q.y]) }] });
    else if (cb === 'e') tracer($('vid-graphe'), { xlabel: 't (s)', ylabel: 'E (J)', series: [
      { nom: 'Ec', couleur: '#c0392b', ligne: true, pts: ok.map(q => [q.t, q.ec]) },
      { nom: 'Epp', couleur: '#1f4e8c', ligne: true, pts: ok.map(q => [q.t, q.epp]) },
      ...(ty === 'ressort' ? [{ nom: 'Epe', couleur: '#e67e22', ligne: true, pts: ok.filter(q => isFinite(q.epe)).map(q => [q.t, q.epe]) }] : []),
      { nom: 'Em', couleur: '#1b7a33', ligne: true, pts: ok.map(q => [q.t, q.em]) }] });
    else tracer($('vid-graphe'), { xlabel: 't (s)', ylabel: lab[cb], series: [{ couleur: '#6a1b9a', ligne: true, pts: calc.filter(q => isFinite(q[cb])).map(q => [q.t, q[cb]]) }] });

    if (echelle.length < 2) { res.innerHTML = "Définir l'échelle (📏) pour obtenir les positions en mètres."; res.hidden = !images.length; return; }
    if (calc.length < 4) { res.hidden = true; return; }
    const t = calc.map(q => q.t), sg = v => v < 0 ? '−' : '+', r2 = r => r.r2.toFixed(3).replace('.', ',');
    const em = ok.map(q => q.em), emm = moyenne(em);
    let txt = `${calc.length} points sur ${fmt(t[t.length - 1], 3)} s (temps réel${ralenti() > 1 ? `, ralenti × ${ralenti()} corrigé` : ''}).<br>`;
    if (ty === 'libre') {
      const rx = regression(t, calc.map(q => q.x));
      const okv = calc.filter(q => isFinite(q.vy)), rvy = regression(okv.map(q => q.t), okv.map(q => q.vy)), rvx = regression(okv.map(q => q.t), okv.map(q => q.vx));
      txt += `x(t) : x = ${fmt(rx.a, 3)} × t ${sg(rx.b)} ${fmt(Math.abs(rx.b), 3)} (R² = ${r2(rx)}) → si c'est une droite, vx constante ≈ ${fmt(rx.a, 3)} m/s<br>` +
        (rvx && rvy ? `vx(t) : pente ${fmt(rvx.a, 2)} m/s² — vy(t) : vy = ${fmt(rvy.a, 2)} × t ${sg(rvy.b)} ${fmt(Math.abs(rvy.b), 2)} (R² = ${r2(rvy)}) → ay ≈ <b>${fmt(rvy.a, 2)} m/s²</b> (chute libre : −g = −${fmt(num($('vid-g').value) || 9.81, 2)} m/s²)<br>` : '');
    } else {
      const p = bilan.per;
      if (ty === 'pendule') {
        if (!attache) txt += "Cliquer sur 📌 Point d'attache pour obtenir l'angle θ, la longueur L et la période théorique.<br>";
        else txt += `Longueur du pendule (attache - objet) : L = ${fmt(bilan.L, 3)} m. Amplitude : θmax ≈ ${p ? fmt(p.A, 1) : '—'}°.<br>`;
      }
      if (p) {
        txt += `Période mesurée : <b>T = ${fmt(p.T, 3)} s</b> (sur ${fmt(p.n, 1)} oscillation${p.n >= 2 ? 's' : ''}).<br>`;
        if (ty === 'pendule' && attache) txt += `Période théorique (petites oscillations) : T = 2π√(L/g) = ${fmt(bilan.Tth, 3)} s — écart ${fmt((p.T - bilan.Tth) / bilan.Tth * 100, 1)} %` +
          (p.A > 20 ? ' (amplitude grande : la formule sous-estime un peu T)' : '') + '.<br>';
        if (ty === 'ressort') txt += bilan.kSaisi
          ? `Période théorique : T = 2π√(m/k) = ${fmt(bilan.Tth, 3)} s — écart ${fmt((p.T - bilan.Tth) / bilan.Tth * 100, 1)} %.<br>`
          : `Raideur déduite de la période : k = 4π²·m/T² = <b>${fmt(bilan.k, 1)} N/m</b> (saisir k pour comparer à la période théorique).<br>`;
      } else txt += 'Période : pointer au moins une oscillation et demie pour la mesurer.<br>';
    }
    if (em.length >= 2) {
      const sd = Math.sqrt(moyenne(em.map(e => (e - emm) ** 2))), ec = ok.map(q => q.ec), dec = Math.max(...ec) - Math.min(...ec);
      txt += `Énergie mécanique : Em = ${fmt(emm, 3)} J ± ${fmt(sd, 3)} J (écart-type), pendant que Ec varie de ${fmt(dec, 3)} J. ` +
        (ty === 'ressort' && !isFinite(bilan.k) ? "Em incomplète tant que k n'est pas connu (Epe manquante). " :
        dec > 0 && sd < 0.1 * dec ? 'Em reste pratiquement constante : les frottements sont négligeables (conversion entre énergies potentielle et cinétique).'
          : "Em varie nettement : frottements non négligeables (amortissement), ou imprécision du pointage.");
    }
    res.innerHTML = txt; res.hidden = false;
  }
  consigne();
  return { ligne() {}, redessiner() { dessiner(); if (images.length) dessinerImage(); } };
})();

/* =================== pH-MÈTRE (en cours de développement) =================== */
const ph = (() => {
  let live = null, cal = null;
  const hist = [], titr = [], tps = [];          // titr : {v, ph} ; tps : {t, ph}
  const stable = () => { const r = recent(hist, 5000).filter(h => isFinite(h.ph)); return r.length >= 6 ? Math.max(...r.map(h => h.ph)) - Math.min(...r.map(h => h.ph)) : null; };
  const phMoy = () => { const r = recent(hist, 2000).filter(h => isFinite(h.ph)); return r.length ? moyenne(r.map(h => h.ph)) : null; };

  function ligne(p) {
    if (p[0] === 'CALH') {
      cal = [0, 1, 2].map(i => ({ ph: num(p[1 + 2 * i]), mv: num(p[2 + 2 * i]) })).map((c, i) => ({ ...c, nom: 'ABC'[i], ok: isFinite(c.ph) && isFinite(c.mv) }));
      afficherCal(); return;
    }
    const v = num(p[1]), mv = num(p[2]), n = num(p[3]);
    live = { ph: v, mv, n }; hist.push({ date: Date.now(), ph: v, mv }); if (hist.length > 20) hist.shift();
    const s = stable();
    $('ph-val').textContent = isFinite(v) ? fmt(phMoy() ?? v, 2) : '—';
    $('ph-detail').innerHTML = (isFinite(v) ? '' : '<span class="alerte">sonde non étalonnée : faire au moins les points A (pH 7) et B (pH 4) ci-dessous</span> — ') +
      `tension ${fmt(mv, 1)} mV` + (s == null ? '' : s < 0.03 ? ' — <b style="color:#1b7a33">● stable</b>' : ' — en évolution…');
  }
  function afficherCal() {
    if (!cal) return;
    const ok = cal.filter(c => c.ok);
    let txt = 'Points enregistrés dans la carte : ' + (ok.length ? ok.map(c => `${c.nom} : pH ${fmt(c.ph, 2)} ↔ ${fmt(c.mv, 1)} mV`).join(' ; ') : 'aucun') + '.';
    if (ok.length >= 2) {
      const s = [...ok].sort((a, b) => a.ph - b.ph), pentes = [];
      for (let i = 1; i < s.length; i++) pentes.push((s[i].mv - s[i - 1].mv) / (s[i].ph - s[i - 1].ph));
      txt += ' Pente : ' + pentes.map(q => `${fmt(q, 1)} mV/pH (${fmt(Math.abs(q) / 59.16 * 100, 0)} % de la pente théorique de 59,16 mV/pH à 25 °C)`).join(' et ') +
        '. ' + (pentes.every(q => Math.abs(q) / 59.16 > 0.9) ? 'Électrode en bon état.' : "Pente faible : sonde usée ou mal rincée, tampons douteux, ou gain de la carte d'adaptation différent (vérifier la cohérence des mesures).");
    }
    $('ph-cal').textContent = txt;
  }
  async function etalonner(slot) {
    const pv = num($('ph-t' + slot.toLowerCase()).value);
    if (!live) { alert("Connectez d'abord le boîtier pH-mètre."); return; }
    if (!(pv > 0 && pv < 14)) { alert('Saisissez le pH du tampon (entre 0 et 14).'); return; }
    const s = stable();
    if (s == null || s >= 0.03) { if (!confirm("La mesure n'est pas encore stable. Valider quand même ce point ?")) return; }
    envoyer('C' + slot + pv.toFixed(2));
  }
  ['A', 'B', 'C'].forEach(x => $('ph-c' + x.toLowerCase()).onclick = () => etalonner(x));
  $('ph-raz').onclick = () => { if (confirm("Effacer l'étalonnage enregistré dans la carte ?")) envoyer('RAZ'); };

  const mode = () => $('ph-mode').value;
  $('ph-mode').onchange = () => { $('ph-ztitr').hidden = mode() !== 'titr'; $('ph-ztps').hidden = mode() !== 'tps'; dessiner(); };
  $('ph-courbe').onchange = () => dessiner();
  const lire = () => { const v = phMoy(); if (v == null) { alert(live ? "Sonde non étalonnée : faire l'étalonnage (points A et B)." : "Aucune mesure reçue : connectez le boîtier pH-mètre."); } return v; };
  $('ph-pt').onclick = () => {
    const v = num($('ph-v').value); if (!(v >= 0)) { alert('Saisissez le volume versé (mL).'); $('ph-v').focus(); return; }
    const p = lire(); if (p == null) return;
    const i = titr.findIndex(q => q.v === v); if (i >= 0) titr[i].ph = p; else titr.push({ v, ph: p });
    titr.sort((a, b) => a.v - b.v); $('ph-v').value = ''; $('ph-v').focus(); dessiner();
  };
  function pointTps() { const p = lire(); if (p == null) return; tps.push({ t: tempsDepuis(tps), ph: p }); dessiner(); }
  const auto = automate('ph-auto', 'ph-dt', pointTps);
  $('ph-man').onclick = pointTps;
  $('ph-raz-titr').onclick = () => { if (confirmerRaz(titr)) { titr.length = 0; dessiner(); } };
  $('ph-raz-tps').onclick = () => { if (confirmerRaz(tps)) { auto.arreter(); tps.length = 0; dessiner(); } };
  const derivee = () => titr.slice(1).map((q, i) => ({ v: (q.v + titr[i].v) / 2, d: (q.ph - titr[i].ph) / (q.v - titr[i].v) })).filter(q => isFinite(q.d));
  $('ph-csv-titr').onclick = () => { const d = derivee(); exporterCSV('titrage_ph', ['V (mL)', 'pH', 'V milieu (mL)', 'dpH/dV (mL^-1)'], titr.map((q, i) => [q.v, q.ph, d[i] ? d[i].v : '', d[i] ? d[i].d : ''])); };
  $('ph-csv-tps').onclick = () => exporterCSV('ph_temps', ['t (s)', 'pH'], tps.map(q => [q.t, q.ph]));

  function dessiner() {
    const res = $('ph-res');
    if (mode() === 'titr') {
      remplirTableau('ph-thead', 'ph-tbody', ['V (mL)', 'pH'], titr.map(q => [fmt(q.v, 2), fmt(q.ph, 2)]), i => { titr.splice(i, 1); dessiner(); });
      const d = derivee();
      if ($('ph-courbe').value === 'd') tracer($('ph-graphe'), { xlabel: 'V (mL)', ylabel: 'dpH/dV (mL⁻¹)', series: [{ couleur: '#6a1b9a', ligne: true, pts: d.map(q => [q.v, q.d]) }] });
      else tracer($('ph-graphe'), { xlabel: 'V (mL)', ylabel: 'pH', x0: true, series: [{ couleur: '#2e7d32', ligne: true, pts: titr.map(q => [q.v, q.ph]) }] });
      if (d.length >= 4) {
        const m = d.reduce((a, b) => Math.abs(b.d) > Math.abs(a.d) ? b : a), i = d.indexOf(m);
        const phE = (titr[i].ph + titr[i + 1].ph) / 2;
        res.innerHTML = `Équivalence (maximum de |dpH/dV|) : <b>V<sub>E</sub> ≈ ${fmt(m.v, 2)} mL</b>, pH à l'équivalence ≈ ${fmt(phE, 2)}.<br>` +
          `Saut de pH entre ${fmt(titr[i].v, 2)} et ${fmt(titr[i + 1].v, 2)} mL : ${fmt(titr[i].ph, 2)} → ${fmt(titr[i + 1].ph, 2)}. Pour plus de précision, resserrer les ajouts autour de V<sub>E</sub> ou utiliser la méthode des tangentes.`;
        res.hidden = false;
      } else res.hidden = true;
    } else {
      remplirTableau('ph-thead', 'ph-tbody', ['t (s)', 'pH'], tps.map(q => [fmt(q.t, 1), fmt(q.ph, 2)]), i => { tps.splice(i, 1); dessiner(); });
      tracer($('ph-graphe'), { xlabel: 't (s)', ylabel: 'pH', series: [{ couleur: '#2e7d32', ligne: true, pts: tps.map(q => [q.t, q.ph]) }] });
      res.hidden = true;
    }
  }
  return { ligne, redessiner: dessiner };
})();

/* =================== PHOTOMÈTRE (loi de Malus) =================== */
const pho = (() => {
  const hist = [], pts = { malus: [], dist: [], tps: [] };
  let noir = num(store.get('pho.noir', 0)) || 0, can = null;
  const mode = () => $('pho-mode').value;
  const zones = ['malus', 'dist', 'tps'];
  $('pho-mode').onchange = () => { zones.forEach(z => $('pho-z' + z).hidden = z !== mode()); dessiner(); };
  $('pho-g').onchange = dessiner; $('pho-a0').oninput = dessiner;
  const infoNoir = () => $('pho-noir-info').textContent = `noir = ${fmt(noir, 1)} u. CAN`;
  if (noir) infoNoir();
  const moyCan = () => { const r = recent(hist, 700); return r.length ? moyenne(r.map(h => h.c)) : null; };
  const fmtI = v => v == null ? '—' : fmt(v, 1);
  const rad = d => d * Math.PI / 180;

  function ligne(p) {
    const c = num(p[1]), mv = num(p[2]); if (!isFinite(c)) return;
    hist.push({ date: Date.now(), c }); if (hist.length > 20) hist.shift();
    can = c;
    const m = moyCan();
    $('pho-i').textContent = fmtI(m - noir);
    $('pho-detail').innerHTML = `valeur brute ${fmt(m, 1)} / 1023 — U = ${isFinite(mv) ? fmt(mv / 1000, 3) : '—'} V` +
      (c >= 1000 ? ' — <span class="alerte">capteur saturé : éloigner la source ou réduire son intensité</span>' :
       c - noir < 20 && noir ? ' — <span class="alerte">signal faible : mesure peu précise</span>' : '');
  }
  const lire = () => {
    const m = moyCan(); if (m == null) { alert('Aucune mesure reçue : connectez le boîtier photomètre.'); return null; }
    if (m >= 1000) alert('Attention : le capteur est saturé (valeur proche de 1023). Ce point sera faux : éloignez la source.');
    return m - noir;
  };
  $('pho-noir').onclick = () => {
    const m = moyCan(); if (m == null) { alert('Aucune mesure reçue.'); return; }
    noir = m; store.set('pho.noir', noir); infoNoir(); dessiner();
  };
  $('pho-pt-malus').onclick = () => {
    const a = num($('pho-a').value);
    if (!isFinite(a)) { alert("Saisissez l'angle lu sur l'analyseur (°)."); $('pho-a').focus(); return; }
    const i = lire(); if (i == null) return;
    pts.malus.push({ a, i }); $('pho-a').value = ''; $('pho-a').focus(); dessiner();
  };
  $('pho-pt-dist').onclick = () => {
    const d = num($('pho-d').value);
    if (!(d > 0)) { alert('Saisissez la distance (cm).'); $('pho-d').focus(); return; }
    const i = lire(); if (i == null) return;
    pts.dist.push({ d, i }); $('pho-d').value = ''; $('pho-d').focus(); dessiner();
  };
  function pointTps() { const i = lire(); if (i == null) return; pts.tps.push({ t: tempsDepuis(pts.tps), i }); dessiner(); }
  const auto = automate('pho-auto', 'pho-dt', pointTps);
  $('pho-man').onclick = pointTps;
  $('pho-raz').onclick = () => { const l = pts[mode()]; if (confirmerRaz(l)) { if (mode() === 'tps') auto.arreter(); l.length = 0; dessiner(); } };

  // θ₀ ajusté par moindres carrés : I = c0 + c1·cos 2θ + c2·sin 2θ  (équivalent à I = A·cos²(θ − θ₀) + B)
  function ajusteTheta0(l) {
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], V = [0, 0, 0];
    l.forEach(q => { const f = [1, Math.cos(2 * rad(q.a)), Math.sin(2 * rad(q.a))];
      for (let i = 0; i < 3; i++) { V[i] += f[i] * q.i; for (let j = 0; j < 3; j++) M[i][j] += f[i] * f[j]; } });
    for (let i = 0; i < 3; i++) {                      // élimination de Gauss avec pivot partiel
      let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      [M[i], M[p]] = [M[p], M[i]]; [V[i], V[p]] = [V[p], V[i]];
      if (Math.abs(M[i][i]) < 1e-9) return null;
      for (let k = i + 1; k < 3; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j < 3; j++) M[k][j] -= f * M[i][j]; V[k] -= f * V[i]; }
    }
    const c = [0, 0, 0];
    for (let i = 2; i >= 0; i--) { let t = V[i]; for (let j = i + 1; j < 3; j++) t -= M[i][j] * c[j]; c[i] = t / M[i][i]; }
    let t0 = Math.atan2(c[2], c[1]) / 2 * 180 / Math.PI;
    const ref = l.reduce((b, q) => q.i > b.i ? q : b).a;       // ramener θ₀ près de l'angle du point le plus intense
    while (t0 - ref > 90) t0 -= 180; while (ref - t0 > 90) t0 += 180;
    return t0;
  }
  function theta0() {
    const v = num($('pho-a0').value);
    if (isFinite(v)) return { v, auto: false };
    const l = pts.malus; if (!l.length) return { v: 0, auto: true };
    const t = l.length >= 3 ? ajusteTheta0(l) : null;
    return { v: t ?? l.reduce((b, q) => q.i > b.i ? q : b).a, auto: true };
  }
  function tableau() {
    const m = mode(), l = pts[m];
    if (m === 'malus') { const t0 = theta0().v; return [['θ (°)', 'θ − θ₀ (°)', 'cos²(θ − θ₀)', 'I (u. CAN)'], l.map(q => [q.a, q.a - t0, Math.cos(rad(q.a - t0)) ** 2, q.i])]; }
    if (m === 'dist') return [['d (cm)', 'I (u. CAN)', '1/d² (m⁻²)', 'I·d² (u.·m²)'], l.map(q => [q.d, q.i, 1 / (q.d / 100) ** 2, q.i * (q.d / 100) ** 2])];
    return [['t (s)', 'I (u. CAN)'], l.map(q => [q.t, q.i])];
  }
  $('pho-csv').onclick = () => { const [h, l] = tableau(); exporterCSV('photometre_' + mode(), h, l); };
  const r2 = r => r.r2.toFixed(4).replace('.', ',');
  const sgn = b => (b < 0 ? '− ' : '+ ') + fmt(Math.abs(b), 1);

  function dessiner() {
    const m = mode(), l = pts[m], res = $('pho-res'), cv = $('pho-graphe'), sup = k => { l.splice(k, 1); dessiner(); };
    res.hidden = true;
    if (m === 'malus') {
      const t = theta0(), t0 = t.v;
      const C = l.map(q => Math.cos(rad(q.a - t0)) ** 2);
      remplirTableau('pho-thead', 'pho-tbody', ['θ (°)', 'θ − θ₀ (°)', 'cos²(θ − θ₀)', 'I (u. CAN)'],
        l.map((q, k) => [fmt(q.a, 0), fmt(q.a - t0, 1), fmt(C[k], 3), fmtI(q.i)]), sup);
      const r = l.length >= 3 ? regression(C, l.map(q => q.i)) : null;
      if ($('pho-g').value === 'cos2') {
        tracer(cv, { xlabel: 'cos²(θ − θ₀)', ylabel: 'I (u. CAN)', x0: true, y0: true, droite: r, series: [{ couleur: '#6a1b9a', pts: l.map((q, k) => [C[k], q.i]) }] });
      } else {
        const lo = Math.min(...l.map(q => q.a), t0 - 90), hi = Math.max(...l.map(q => q.a), t0 + 90), mod = [];
        if (r) for (let k = 0; k <= 180; k++) { const a = lo + (hi - lo) * k / 180; mod.push([a, r.a * Math.cos(rad(a - t0)) ** 2 + r.b]); }
        tracer(cv, { xlabel: 'θ (°)', ylabel: 'I (u. CAN)', y0: true, traits: r ? [{ couleur: '#b3261e', pts: mod }] : null,
          series: [{ couleur: '#6a1b9a', pts: l.map(q => [q.a, q.i]) }] });
      }
      if (r) {
        const imax = Math.max(...l.map(q => q.i)), imin = Math.min(...l.map(q => q.i));
        res.innerHTML = `θ₀ = ${fmt(t0, 1)}° ${t.auto ? '(ajusté sur les points)' : '(saisi)'} — modèle : I = ${fmt(r.a, 1)} × cos²(θ − θ₀) ${sgn(r.b)} (R² = ${r2(r)}).<br>` +
          `I<sub>max</sub> mesurée = ${fmtI(imax)}, I<sub>min</sub> mesurée = ${fmtI(imin)} (extinction à θ₀ ± 90° ; I<sub>min</sub>/I<sub>max</sub> = ${fmt(imax > 0 ? imin / imax * 100 : NaN, 1)} %). ` +
          `Les points alignés sur la droite I = f(cos²) valident la loi de Malus ; une ordonnée à l'origine non nulle traduit la lumière parasite ou des polariseurs imparfaits.` +
          (r.r2 < 0.98 ? ' <span class="alerte">Accord médiocre : vérifier le noir, la lumière parasite, la saturation, ou la réponse non linéaire du capteur Grove aux fortes intensités.</span>' : '');
        res.hidden = false;
      }
    } else if (m === 'dist') {
      const X = l.map(q => 1 / (q.d / 100) ** 2);
      remplirTableau('pho-thead', 'pho-tbody', ['d (cm)', 'I (u. CAN)', '1/d² (m⁻²)', 'I·d² (u.·m²)'], l.map((q, k) => [fmt(q.d, 1), fmtI(q.i), fmt(X[k], 1), fmt(q.i * (q.d / 100) ** 2, 2)]), sup);
      const r = l.length >= 3 ? regression(X, l.map(q => q.i)) : null;
      tracer(cv, { xlabel: '1/d² (m⁻²)', ylabel: 'I (u. CAN)', x0: true, y0: true, droite: r, series: [{ couleur: '#6a1b9a', pts: l.map((q, k) => [X[k], q.i]) }] });
      if (r) {
        const rl = regression(l.map(q => Math.log10(q.d)), l.map(q => Math.log10(Math.max(q.i, 0.1))));
        res.innerHTML = `I = ${fmt(r.a, 2)} × 1/d² ${sgn(r.b)} (R² = ${r2(r)}). En échelles logarithmiques : I ∝ d<sup>${fmt(rl.a, 2)}</sup> (théorie : exposant −2).` +
          (Math.abs(rl.a + 2) > 0.3 ? ' <span class="alerte">Écart à −2 : source trop étendue, lumière parasite, ou réponse non linéaire du capteur.</span>' : '');
        res.hidden = false;
      }
    } else {
      remplirTableau('pho-thead', 'pho-tbody', ['t (s)', 'I (u. CAN)'], l.map(q => [fmt(q.t, 1), fmtI(q.i)]), sup);
      tracer(cv, { xlabel: 't (s)', ylabel: 'I (u. CAN)', y0: true, series: [{ couleur: '#6a1b9a', ligne: true, pts: l.map(q => [q.t, q.i]) }] });
    }
  }
  return { ligne, redessiner: dessiner };
})();

/* =================== LUXMÈTRE =================== */
const lux = (() => {
  const hist = [], pts = { postes: [], dist: [], angle: [], trans: [], capt: [], tps: [] };
  let eMin = null, eMax = null, uA0 = null, E0 = null;
  $('lux-rs').value = store.get('lux.rs', 10000);
  $('lux-rs').onchange = e => { store.set('lux.rs', num(e.target.value) || 10000); dessiner(); };
  const mode = () => $('lux-mode').value;
  const zones = ['postes', 'dist', 'angle', 'trans', 'capt', 'tps'];
  $('lux-mode').onchange = () => { zones.forEach(z => $('lux-z' + z).hidden = z !== mode()); dessiner(); };
  $('lux-capg').onchange = dessiner;
  const fmtE = e => e == null ? '—' : fmt(e, e < 10 ? 2 : e < 100 ? 1 : 0);
  const eMoy = () => { const r = recent(hist, 1100); return r.length ? moyenne(r.map(h => h.e)) : null; };
  const uMoy = () => { const r = recent(hist, 1100).filter(h => isFinite(h.u)); return r.length ? moyenne(r.map(h => h.u)) : null; };
  const rCapt = u => { const rs = num($('lux-rs').value) || 10000; return u > 0 && u < 5000 ? rs * (5000 - u) / u : null; };

  function ligne(p) {
    if (p[0] === 'LXE') { $('lux-detail').innerHTML = `<span class="alerte">${p.slice(1).join(' ')}</span>`; return; }
    const e = num(p[1]), u = num(p[2]); if (!isFinite(e)) return;
    hist.push({ date: Date.now(), e, u }); if (hist.length > 20) hist.shift();
    uA0 = isFinite(u) ? u : null;
    eMin = eMin == null ? e : Math.min(eMin, e); eMax = eMax == null ? e : Math.max(eMax, e);
    const m = eMoy();
    $('lux-e').textContent = fmtE(m);
    $('lux-detail').innerHTML = `min ${fmtE(eMin)} lux — max ${fmtE(eMax)} lux` +
      (mode() === 'capt' && uA0 != null ? ` — entrée A0 : U = ${fmt(uA0 / 1000, 3)} V` + (rCapt(uA0) ? `, R ≈ ${fmtR(rCapt(uA0))}` : '') : '') +
      (e > 110000 ? ' — <span class="alerte">proche de la limite du capteur (≈ 120 000 lux)</span>' : '');
  }
  const fmtR = r => r == null ? '—' : r >= 1e6 ? fmt(r / 1e6, 2) + ' MΩ' : r >= 1e3 ? fmt(r / 1e3, 2) + ' kΩ' : fmt(r, 0) + ' Ω';
  $('lux-razmm').onclick = () => { eMin = eMax = null; };
  const lire = () => { const e = eMoy(); if (e == null) alert("Aucune mesure reçue : connectez le boîtier luxmètre."); return e; };

  $('lux-pt-postes').onclick = () => {
    const e = lire(); if (e == null) return;
    const nom = $('lux-nom').value.trim() || `poste ${pts.postes.length + 1}`, ref = num($('lux-ref').value);
    pts.postes.push({ nom, e, ref: isFinite(ref) ? ref : null }); $('lux-nom').value = ''; dessiner();
  };
  $('lux-pt-dist').onclick = () => {
    const e = lire(); if (e == null) return; const d = num($('lux-d').value);
    if (!(d > 0)) { alert('Saisissez la distance (cm).'); $('lux-d').focus(); return; }
    pts.dist.push({ d, e }); $('lux-d').value = ''; $('lux-d').focus(); dessiner();
  };
  $('lux-pt-angle').onclick = () => {
    const e = lire(); if (e == null) return; const a = num($('lux-a').value);
    if (!isFinite(a) || a < -90 || a > 90) { alert('Saisissez un angle entre −90° et 90°.'); $('lux-a').focus(); return; }
    pts.angle.push({ a, e }); $('lux-a').value = ''; $('lux-a').focus(); dessiner();
  };
  $('lux-e0').onclick = () => { const e = lire(); if (e == null) return; E0 = e; $('lux-e0-info').textContent = `E₀ = ${fmtE(E0)} lux`; dessiner(); };
  $('lux-pt-trans').onclick = () => {
    if (E0 == null) { alert("Mesurez d'abord la référence E₀ sans échantillon."); return; }
    const e = lire(); if (e == null) return;
    pts.trans.push({ nom: $('lux-ech').value.trim() || `échantillon ${pts.trans.length + 1}`, e, e0: E0 }); $('lux-ech').value = ''; dessiner();
  };
  $('lux-pt-capt').onclick = () => {
    const e = lire(); if (e == null) return; const u = uMoy();
    if (u == null) { alert("Aucune tension reçue sur A0."); return; }
    pts.capt.push({ e, u }); dessiner();
  };
  function pointTps() { const e = lire(); if (e == null) return; pts.tps.push({ t: tempsDepuis(pts.tps), e }); dessiner(); }
  const auto = automate('lux-auto', 'lux-dt', pointTps);
  $('lux-man').onclick = pointTps;
  $('lux-raz').onclick = () => { const l = pts[mode()]; if (confirmerRaz(l)) { if (mode() === 'tps') auto.arreter(); l.length = 0; dessiner(); } };

  function tableauCSV() {
    const m = mode(), l = pts[m];
    if (m === 'postes') return [['Lieu', 'E (lux)', 'Valeur recommandée (lux)', 'Écart (%)'], l.map(q => [q.nom, q.e, q.ref ?? '', q.ref ? (q.e / q.ref - 1) * 100 : ''])];
    if (m === 'dist') return [['d (cm)', 'E (lux)', '1/d² (m⁻²)', 'E·d² (lux·m²)'], l.map(q => [q.d, q.e, 1 / (q.d / 100) ** 2, q.e * (q.d / 100) ** 2])];
    if (m === 'angle') return [['θ (°)', 'cos θ', 'E (lux)'], l.map(q => [q.a, Math.cos(q.a * Math.PI / 180), q.e])];
    if (m === 'trans') return [['Échantillon', 'E (lux)', 'E₀ (lux)', 'T (%)'], l.map(q => [q.nom, q.e, q.e0, q.e / q.e0 * 100])];
    if (m === 'capt') return [['E (lux)', 'U (V)', 'R (Ω)'], l.map(q => [q.e, q.u / 1000, rCapt(q.u) ?? ''])];
    return [['t (s)', 'E (lux)'], l.map(q => [q.t, q.e])];
  }
  $('lux-csv').onclick = () => { const [h, l] = tableauCSV(); exporterCSV('luxmetre_' + mode(), h, l); };

  function dessiner() {
    const m = mode(), l = pts[m], res = $('lux-res'), cv = $('lux-graphe'), sup = k => { l.splice(k, 1); dessiner(); };
    res.hidden = true;
    if (m === 'postes') {
      remplirTableau('lux-thead', 'lux-tbody', ['Lieu', 'E (lux)', 'Recommandé', 'Bilan'], l.map(q => [q.nom, fmtE(q.e), q.ref ? q.ref + ' lux' : '—',
        q.ref ? (q.e >= q.ref ? `✔ conforme (+${fmt((q.e / q.ref - 1) * 100, 0)} %)` : `<span class="alerte">✘ insuffisant (${fmt((q.e / q.ref - 1) * 100, 0)} %)</span>`) : '—']), sup);
      tracer(cv, { xlabel: 'poste n°', ylabel: 'E (lux)', x0: true, y0: true, series: [
        { couleur: '#f9a825', pts: l.map((q, i) => [i + 1, q.e]) },
        { couleur: '#c62828', pts: l.filter(q => q.ref).map(q => [l.indexOf(q) + 1, q.ref]) }] });
      if (l.length) { res.innerHTML = `Points jaunes : éclairement mesuré ; points rouges : valeur recommandée. ${l.filter(q => q.ref && q.e < q.ref).length} poste(s) sous la valeur recommandée.`; res.hidden = false; }
    } else if (m === 'dist') {
      remplirTableau('lux-thead', 'lux-tbody', ['d (cm)', 'E (lux)', '1/d² (m⁻²)', 'E·d² (lux·m²)'], l.map(q => [fmt(q.d, 1), fmtE(q.e), fmt(1 / (q.d / 100) ** 2, 1), fmt(q.e * (q.d / 100) ** 2, 2)]), sup);
      const X = l.map(q => 1 / (q.d / 100) ** 2), r = regression(X, l.map(q => q.e));
      tracer(cv, { xlabel: '1/d² (m⁻²)', ylabel: 'E (lux)', x0: true, y0: true, droite: r, series: [{ couleur: '#f9a825', pts: l.map((q, i) => [X[i], q.e]) }] });
      if (l.length >= 3) {
        const rl = regression(l.map(q => Math.log10(q.d)), l.map(q => Math.log10(Math.max(q.e, 1e-3))));
        res.innerHTML = `E = f(1/d²) : E = ${fmt(r.a, 2)} × 1/d² ${r.b < 0 ? '−' : '+'} ${fmt(Math.abs(r.b), 1)} (R² = ${r.r2.toFixed(4).replace('.', ',')}) — intensité lumineuse de la source I ≈ ${fmt(r.a, 2)} cd.<br>` +
          `En échelles logarithmiques : E ∝ d<sup>${fmt(rl.a, 2)}</sup> (théorie pour une source ponctuelle : exposant −2, l'éclairement est divisé par 4 quand la distance double).`;
        res.hidden = false;
      }
    } else if (m === 'angle') {
      remplirTableau('lux-thead', 'lux-tbody', ['θ (°)', 'cos θ', 'E (lux)'], l.map(q => [fmt(q.a, 0), fmt(Math.cos(q.a * Math.PI / 180), 3), fmtE(q.e)]), sup);
      const X = l.map(q => Math.cos(q.a * Math.PI / 180)), r = regression(X, l.map(q => q.e));
      tracer(cv, { xlabel: 'cos θ', ylabel: 'E (lux)', x0: true, y0: true, droite: r, series: [{ couleur: '#f9a825', pts: l.map((q, i) => [X[i], q.e]) }] });
      if (r && l.length >= 3) {
        res.innerHTML = `E = ${fmt(r.a, 1)} × cos θ ${r.b < 0 ? '−' : '+'} ${fmt(Math.abs(r.b), 1)} (R² = ${r.r2.toFixed(4).replace('.', ',')}). Si les points sont alignés et passent près de l'origine, E = E₀·cos θ : à 60°, l'éclairement est divisé par 2.<br>` +
          `C'est pourquoi la puissance solaire reçue par m² diminue quand le Soleil est bas (hautes latitudes, hiver, matin et soir) et qu'on incline les panneaux solaires.`;
        res.hidden = false;
      }
    } else if (m === 'trans') {
      remplirTableau('lux-thead', 'lux-tbody', ['Échantillon', 'E (lux)', 'E₀ (lux)', 'T (%)'], l.map(q => [q.nom, fmtE(q.e), fmtE(q.e0), fmt(q.e / q.e0 * 100, 1)]), sup);
      tracer(cv, { xlabel: 'échantillon n°', ylabel: 'T (%)', x0: true, y0: true, series: [{ couleur: '#f9a825', pts: l.map((q, i) => [i + 1, q.e / q.e0 * 100]) }] });
      if (l.length) { res.innerHTML = 'T = E / E₀ : part de la lumière visible transmise par l\'échantillon. Exemple : en France, le pare-brise et les vitres avant d\'une voiture doivent laisser passer au moins 70 % de la lumière.'; res.hidden = false; }
    } else if (m === 'capt') {
      const g = $('lux-capg').value;
      remplirTableau('lux-thead', 'lux-tbody', ['E (lux)', 'U (V)', 'R'], l.map(q => [fmtE(q.e), fmt(q.u / 1000, 3), fmtR(rCapt(q.u))]), sup);
      const P = l.map(q => [q.e, g === 'U' ? q.u / 1000 : (rCapt(q.u) ?? NaN) / 1000]).filter(p => isFinite(p[1]));
      tracer(cv, { xlabel: 'E (lux)', ylabel: g === 'U' ? 'U (V)' : 'R (kΩ)', x0: true, y0: true, series: [{ couleur: '#f9a825', ligne: true, pts: P.sort((a, b) => a[0] - b[0]) }] });
      if (l.length >= 3) {
        res.innerHTML = g === 'R' ? 'Photorésistance : R diminue quand l\'éclairement augmente (forte variation dans l\'obscurité, plus faible en pleine lumière). Cette courbe d\'étalonnage permet de régler un seuil (allumage automatique des phares, éclairage public, stores).'
          : 'U = f(E) : tension de sortie du montage en fonction de l\'éclairement. Le seuil de déclenchement d\'un système automatique se choisit sur cette courbe.';
        res.hidden = false;
      }
    } else {
      remplirTableau('lux-thead', 'lux-tbody', ['t (s)', 'E (lux)'], l.map(q => [fmt(q.t, 0), fmtE(q.e)]), sup);
      tracer(cv, { xlabel: 't (s)', ylabel: 'E (lux)', y0: true, series: [{ couleur: '#f9a825', ligne: true, pts: l.map(q => [q.t, q.e]) }] });
    }
  }
  return { ligne, redessiner: dessiner };
})();

/* =================== SPECTROPHOTOMÈTRE (en cours de développement) =================== */
const spec = (() => {
  const CAPTEURS = { AS7341: [415, 445, 480, 515, 555, 590, 630, 680], AS7262: [450, 500, 550, 570, 600, 650] };
  const PAL = ['#5e35b1', '#1f4e8c', '#c0392b', '#2e7d32', '#b8860b', '#00838f', '#8c3b1f', '#37474f'];
  let capt = 'AS7341', LAM = CAPTEURS.AS7341, NC = 8;
  let live = null, info = null, blanc = null, attente = null;
  const hist = [], mesures = [], spectres = [], etal = [], inconnus = [], cin = [], emis = [];
  const mode = () => $('spec-mode').value;
  const iLam = () => Math.min(+$('spec-lam').value || 0, NC - 1);

  // couleur approximative d'une longueur d'onde (pour les barres et les points du spectre)
  function couleurLambda(l) {
    let r = 0, g = 0, b = 0;
    if (l < 440) { r = (440 - l) / 60; b = 1; } else if (l < 490) { g = (l - 440) / 50; b = 1; } else if (l < 510) { g = 1; b = (510 - l) / 20; }
    else if (l < 580) { r = (l - 510) / 70; g = 1; } else if (l < 645) { r = 1; g = (645 - l) / 65; } else r = 1;
    const f = l < 420 ? 0.3 + 0.7 * (l - 380) / 40 : l > 700 ? 0.3 + 0.7 * (780 - l) / 80 : 1;
    const c = v => Math.round(235 * Math.pow(v * f, 0.8)).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  const teinteLambda = l => {                    // teinte (0-360°) de la couleur d'une longueur d'onde
    const h = couleurLambda(l), r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn || 1;
    let t = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    t *= 60; if (l < 440) t = 270 - (440 - l) * 0.5; return (t + 360) % 360;
  };
  let COUL = LAM.map(couleurLambda);
  function choisirCapteur(nom) {
    if (nom === capt) return;
    const avait = blanc || mesures.length || spectres.length || etal.length || inconnus.length || cin.length || emis.length;
    capt = nom; LAM = CAPTEURS[nom]; NC = LAM.length; COUL = LAM.map(couleurLambda);
    blanc = null; [hist, mesures, spectres, etal, inconnus, cin, emis].forEach(a => a.length = 0);
    remplirLam();
    $('spec-etat-blanc').textContent = `Capteur ${nom} détecté (${NC} longueurs d'onde)` + (avait ? ' : blanc et mesures effacés, refaire le blanc.' : '.');
    dessiner();
  }
  function remplirLam() {
    const k = LAM.reduce((a, l, i) => Math.abs(l - 555) < Math.abs(LAM[a] - 555) ? i : a, 0);
    $('spec-lam').innerHTML = LAM.map((l, i) => `<option value="${i}"${i === k ? ' selected' : ''}>${l} nm</option>`).join('');
  }
  remplirLam();

  const norm = f => f.I.slice(0, NC).map(v => v / f.g);                    // intensités ramenées au gain ×1
  const absorb = I => blanc ? I.map((v, i) => (v > 0 && blanc.N[i] > 0) ? Math.log10(blanc.N[i] / v) : NaN) : null;
  function moyenneTrames(ms, nMax) {
    const r = recent(hist, ms).slice(-nMax);
    if (!r.length) return null;
    return { N: LAM.map((_, i) => moyenne(r.map(f => norm(f)[i]))), sat: r.some(f => f.sat), g: r[r.length - 1].g, n: r.length };
  }
  function lambdaMax(A) {                         // canal le plus absorbant, affiné par une parabole sur les 3 canaux voisins
    let i = 0; A.forEach((a, k) => { if (isFinite(a) && (!isFinite(A[i]) || a > A[i])) i = k; });
    if (!isFinite(A[i])) return null;
    const n = A.length;
    if (i === 0 || i === n - 1 || !isFinite(A[i - 1]) || !isFinite(A[i + 1])) return { l: LAM[i], a: A[i], bord: i === 0 || i === n - 1 };
    const [x0, x1, x2] = [LAM[i - 1], LAM[i], LAM[i + 1]], [y0, y1, y2] = [A[i - 1], A[i], A[i + 1]];
    const d = (x0 - x1) * (x0 - x2) * (x1 - x2);
    const a = (x2 * (y1 - y0) + x1 * (y0 - y2) + x0 * (y2 - y1)) / d, b = (x2 * x2 * (y0 - y1) + x1 * x1 * (y2 - y0) + x0 * x0 * (y1 - y2)) / d;
    let l = a < 0 ? -b / (2 * a) : x1; l = Math.min(x2, Math.max(x0, l));
    return { l, a: A[i], bord: false };
  }
  function teinte(l) {                            // couleur absorbée -> couleur perçue (étoile chromatique simplifiée)
    const t = [[435, 'violet', 'jaune-vert'], [480, 'bleu', 'jaune'], [490, 'bleu-vert', 'orange'], [500, 'vert-bleu', 'rouge'], [560, 'vert', 'pourpre (magenta)'],
               [580, 'jaune-vert', 'violet'], [595, 'jaune', 'bleu'], [605, 'orange', 'bleu-vert'], [800, 'rouge', 'vert-bleu']];
    return t.find(x => l < x[0]);
  }
  function cercle(l) {                            // petit cercle chromatique : couleur absorbée et couleur perçue (opposée)
    const h = teinteLambda(l), pos = a => { const r = 41, t = (a - 90) * Math.PI / 180; return `left:${48 + r * Math.cos(t)}px;top:${48 + r * Math.sin(t)}px`; };
    const t = teinte(l);
    return `<div class="cercle-chr"><div class="roue"><span class="pt" style="${pos(h)}" title="absorbée"></span><span class="pt perc" style="${pos(h + 180)}" title="perçue"></span></div>` +
      `<div>○ lumière absorbée : <b>${t[1]}</b> (≈ ${fmt(l, 0)} nm)<br>● couleur perçue de la solution : <b>${t[2]}</b><br><span class="petit">Couleurs diamétralement opposées sur le cercle chromatique (couleurs complémentaires).</span></div></div>`;
  }

  function ligne(p) {
    if (p[0] === 'SPE') { $('spec-detail').innerHTML = `<span class="alerte">${p.slice(1).join(' ')}</span>`; return; }
    if (p[0] === 'SPI') {
      info = { g: num(p[1]), ms: num(p[2]), led: p[3] === '1', mli: num(p[4]), capt: p[5] };
      if (CAPTEURS[info.capt]) choisirCapteur(info.capt);
      if ((mode() === 'emis') === info.led) envoyer(mode() === 'emis' ? 'L0' : 'L1', true);   // carte redémarrée : remettre la LED dans l'état voulu
      if (attente && attente.etape === 'gain') { attente.etape = 'mesure'; attente.acc = []; $('spec-etat-blanc').textContent = 'LED réglée, mesure du blanc…'; }
      afficherDirect(); return;
    }
    const n = p.length - 3;
    choisirCapteur(n >= 10 ? 'AS7341' : n === 6 ? 'AS7262' : capt);
    const f = { date: Date.now(), g: num(p[1]), sat: p[2] === '1', I: p.slice(3, 3 + NC).map(num) };
    if (!isFinite(f.g) || f.I.length < NC || f.I.some(v => !isFinite(v))) return;
    live = f; hist.push(f); if (hist.length > 12) hist.shift();
    if (attente && attente.etape === 'mesure' && (!info || f.g === info.g)) {
      attente.acc.push(f);
      if (attente.acc.length >= 2) finirBlanc();
    }
    if (attente && Date.now() - attente.t0 > 40000) { attente = null; $('spec-etat-blanc').textContent = 'Blanc non abouti (pas de réponse du boîtier) : réessayer.'; }
    afficherDirect();
  }

  function afficherDirect() {
    if (!live) return;
    const N = norm(live), A = absorb(N), aff = $('spec-aff').value;
    let vals, ymax, fmtv;
    if (aff === 'A' && A) { vals = A; ymax = Math.max(0.5, ...A.filter(isFinite).map(a => Math.ceil(a * 2) / 2)); fmtv = v => fmt(v, 3); }
    else if (aff === 'T' && A) { vals = A.map(a => 100 * 10 ** -a); ymax = Math.max(100, ...vals.filter(isFinite)); fmtv = v => fmt(v, 1); }
    else { vals = live.I.slice(0, NC).map(v => v / 65535 * 100); ymax = 100; fmtv = v => fmt(v, 0); }
    barres($('spec-barres'), vals, ymax, fmtv, aff !== 'I' && !A ? 'faire le blanc pour afficher A ou T' : aff === 'I' || !A ? '% de la pleine échelle' : '');
    $('spec-aval').textContent = A ? fmt(A[iLam()], 3) : '—';
    const gb = blanc && Math.abs(live.g - blanc.g) > 1e-6;
    $('spec-detail').innerHTML = `capteur ${capt} — gain ×${String(live.g).replace('.', ',')}` + (info ? ` — intégration ${fmt(info.ms, 0)} ms — LED ${info.led ? 'réglée à ' + fmt(info.mli / 255 * 100, 0) + ' %' : 'éteinte'}` : '') +
      (live.sat ? ' — <span class="alerte">saturation : ' + (mode() === 'emis' ? 'régler le gain' : 'refaire le blanc (la LED sera baissée)') + '</span>' : '') +
      (gb && mode() !== 'emis' ? ' — <span class="alerte">gain modifié depuis le blanc : refaire le blanc</span>' : '');
  }
  function barres(cv, vals, ymax, fmtv, note) {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const T = 18, B = 20, h = H - T - B, pas = W / NC, l = pas * 0.62, k = iLam();
    g.font = '12px system-ui,sans-serif'; g.textAlign = 'center';
    vals.forEach((v, i) => {
      const x = i * pas + (pas - l) / 2, hv = isFinite(v) ? Math.max(0, Math.min(1, v / ymax)) * h : 0;
      g.fillStyle = COUL[i]; g.fillRect(x, T + h - hv, l, hv);
      if (i === k) { g.strokeStyle = '#1d2330'; g.lineWidth = 2; g.strokeRect(x - 2, T + h - hv - 2, l + 4, hv + 2); }
      g.fillStyle = '#1d2330'; g.fillText(isFinite(v) ? fmtv(v) : '—', x + l / 2, T + h - hv - 5);
      g.fillStyle = i === k ? '#1d2330' : '#5b6475'; g.font = (i === k ? 'bold ' : '') + '12px system-ui,sans-serif'; g.fillText(LAM[i], x + l / 2, H - 5); g.font = '12px system-ui,sans-serif';
    });
    g.strokeStyle = '#8a92a3'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, T + h + 0.5); g.lineTo(W, T + h + 0.5); g.stroke();
    if (note) { g.textAlign = 'left'; g.fillStyle = '#5b6475'; g.fillText(note, 4, 12); }
  }

  /* ---- blanc ---- */
  $('spec-blanc').onclick = async () => {
    if (!live) { alert("Connectez d'abord le boîtier spectro."); return; }
    if (mode() === 'emis') { alert("Le blanc se fait LED allumée : choisir d'abord un autre type de mesure."); return; }
    attente = { etape: 'gain', t0: Date.now() };
    $('spec-etat-blanc').textContent = 'Réglage de la LED puis mesure du blanc… (environ 10 s, ne pas toucher la cuve)';
    if (!await envoyer('AUTO')) attente = null;
  };
  function finirBlanc() {
    const r = attente.acc; attente = null;
    const N = LAM.map((_, i) => moyenne(r.map(f => norm(f)[i])));
    const sat = r.some(f => f.sat), max = Math.max(...r.map(f => Math.max(...f.I.slice(0, NC))));
    blanc = { N, g: r[0].g, date: Date.now() };
    const faibles = LAM.filter((_, i) => r[0].I[i] < (capt === 'AS7262' ? 2 : 300));
    $('spec-etat-blanc').innerHTML = `✔ Blanc fait à ${new Date().toLocaleTimeString('fr-FR')} (gain ×${String(blanc.g).replace('.', ',')}` + (info ? `, LED ${fmt(info.mli / 255 * 100, 0)} %` : '') + ').' +
      (sat ? ' <span class="alerte">Saturation : LED trop lumineuse même au minimum (augmenter la résistance série).</span>' : '') +
      (faibles.length ? ` <span class="alerte">Signal faible à ${faibles.join(', ')} nm : absorbances peu fiables à ces longueurs d'onde.</span>` : '') +
      (capt === 'AS7341' && max < 2000 ? ' <span class="alerte">Très peu de lumière : capuchon, LED et alignement à vérifier.</span>' : '');
    afficherDirect(); dessiner();
  }
  const lireA = (ms, n) => {
    if (!live) { alert("Aucune mesure reçue : connectez le boîtier spectro."); return null; }
    if (!blanc) { alert("Faire d'abord le blanc (cuve remplie du solvant)."); return null; }
    const m = moyenneTrames(ms, n); if (!m) { alert('Mesures interrompues : vérifier la connexion.'); return null; }
    if (m.sat && !confirm('Le capteur sature (absorbance faussée). Enregistrer quand même ?')) return null;
    return absorb(m.N);
  };
  function copier(entetes, lignes) {
    if (!lignes.length) { alert('Aucune mesure à copier.'); return; }
    const c = v => typeof v === 'number' ? (isFinite(v) ? String(+v.toPrecision(8)).replace('.', ',') : '') : String(v ?? '');
    const txt = [entetes, ...lignes].map(l => l.map(c).join('\t')).join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => alert('Tableau copié : le coller dans le tableur (Ctrl+V).'), () => alert("Copie impossible dans ce navigateur : utiliser l'export CSV."));
  }

  /* ---- modes ---- */
  $('spec-mode').onchange = () => {
    const m = mode();
    ['abs', 'spectre', 'etal', 'cin', 'emis'].forEach(k => $('spec-z' + k).hidden = k !== m);
    $('spec-zx').hidden = m !== 'etal';
    envoyer(m === 'emis' ? 'L0' : 'L1', true);
    if (m !== 'cin') cinArreter();
    dessiner();
  };
  $('spec-aff').onchange = afficherDirect;
  $('spec-lam').onchange = () => { afficherDirect(); dessiner(); };
  $('spec-modele').onchange = dessiner; $('spec-tu').onchange = dessiner; $('spec-cmod').onchange = dessiner;
  $('spec-lmax').onclick = () => {
    const s = spectres[spectres.length - 1]; if (!s) { alert("Mesurer d'abord un spectre (type de mesure « Spectre d'absorption »)."); return; }
    const lm = lambdaMax(s.A); if (!lm) return;
    let k = 0; LAM.forEach((l, i) => { if (Math.abs(l - lm.l) < Math.abs(LAM[k] - lm.l)) k = i; });
    $('spec-lam').value = k; afficherDirect(); dessiner();
  };

  // absorbance à une longueur d'onde
  $('spec-ames').onclick = () => {
    const A = lireA(4000, 3); if (!A) return;
    const nom = $('spec-anom').value.trim() || 'Mesure ' + (mesures.length + 1);
    mesures.push({ nom, A }); $('spec-anom').value = ''; $('spec-anom').placeholder = 'Mesure ' + (mesures.length + 1); dessiner();
  };
  $('spec-raz-abs').onclick = () => { if (confirmerRaz(mesures)) { mesures.length = 0; dessiner(); } };
  const tabAbs = () => [['Nom', ...LAM.map(l => `A ${l} nm`)], mesures.map(q => [q.nom, ...q.A])];
  $('spec-csv-abs').onclick = () => exporterCSV('absorbances', ...tabAbs());
  $('spec-cp-abs').onclick = () => copier(...tabAbs());

  // spectre
  $('spec-mes').onclick = () => {
    const A = lireA(4000, 3); if (!A) return;
    const nom = $('spec-nom').value.trim() || 'Échantillon ' + (spectres.length + 1);
    spectres.push({ nom, A }); $('spec-nom').value = ''; $('spec-nom').placeholder = 'Échantillon ' + (spectres.length + 1); dessiner();
  };
  $('spec-raz-spectre').onclick = () => { if (confirmerRaz(spectres)) { spectres.length = 0; dessiner(); } };
  const tabSpectre = () => [['λ (nm)', ...spectres.map(s => 'A ' + s.nom)], LAM.map((l, i) => [l, ...spectres.map(s => s.A[i])])];
  $('spec-csv-spectre').onclick = () => exporterCSV('spectre_absorption', ...tabSpectre());
  $('spec-cp-spectre').onclick = () => copier(...tabSpectre());

  // Beer-Lambert
  const modele = () => {
    const i = iLam(), pts = etal.filter(q => !q.ex && isFinite(q.A[i]));
    if (pts.length < 2) return null;
    if ($('spec-modele').value === 'a') { const r = regression(pts.map(q => q.c), pts.map(q => q.A[i])); return r && { ...r, pts }; }
    const sxy = pts.reduce((s, q) => s + q.c * q.A[i], 0), sxx = pts.reduce((s, q) => s + q.c * q.c, 0);
    if (!sxx) return null;
    const a = sxy / sxx, my = moyenne(pts.map(q => q.A[i]));
    const ssr = pts.reduce((s, q) => s + (q.A[i] - a * q.c) ** 2, 0), sst = pts.reduce((s, q) => s + (q.A[i] - my) ** 2, 0);
    return { a, b: 0, r2: sst ? 1 - ssr / sst : 1, pts };
  };
  $('spec-pt').onclick = () => {
    const c = num($('spec-c').value); if (!(c >= 0)) { alert('Saisissez la concentration de la solution étalon.'); $('spec-c').focus(); return; }
    const A = lireA(4000, 3); if (!A) return;
    const k = etal.findIndex(q => q.c === c); if (k >= 0) { etal[k].A = A; etal[k].ex = false; } else etal.push({ c, A, ex: false });
    etal.sort((a, b) => a.c - b.c); $('spec-c').value = ''; $('spec-c').focus(); dessiner();
  };
  $('spec-xmes').onclick = () => {
    const A = lireA(4000, 3); if (!A) return;
    const nom = $('spec-xnom').value.trim() || 'X' + (inconnus.length + 1);
    inconnus.push({ nom, A }); $('spec-xnom').value = ''; $('spec-xnom').placeholder = 'X' + (inconnus.length + 1); dessiner();
  };
  $('spec-raz-etal').onclick = () => { if ((etal.length || inconnus.length) && confirm('Effacer les solutions étalons et les cuves X ?')) { etal.length = 0; inconnus.length = 0; dessiner(); } };
  const tabEtal = () => {
    const m = modele(), u = $('spec-u').value, i = iLam();
    return [['solution', `c (${u})`, 'utilisé', ...LAM.map(l => `A ${l} nm`)],
      [...etal.map(q => ['étalon', q.c, q.ex ? 'non' : 'oui', ...q.A]), ...inconnus.map(x => [x.nom, m ? (x.A[i] - m.b) / m.a : '', 'cuve X', ...x.A])]];
  };
  $('spec-csv-etal').onclick = () => exporterCSV('loi_beer_lambert', ...tabEtal());
  $('spec-cp-etal').onclick = () => copier(...tabEtal());

  // cinétique : Δt, délai avant départ, durée totale
  let cinTimer = null, cinDecompte = null;
  function pointCin() {
    const A = lireA(2000, 1); if (!A) { cinArreter(); return; }
    const t = tempsDepuis(cin); cin.push({ t, A }); dessiner();
    const d = num($('spec-duree').value);
    if (d > 0 && t >= d - 1e-6) { cinArreter(); $('spec-cin-etat').textContent = 'Acquisition terminée (durée atteinte).'; }
  }
  function cinArreter() {
    clearInterval(cinTimer); clearInterval(cinDecompte); cinTimer = cinDecompte = null;
    $('spec-auto').textContent = '▶ Démarrer'; $('spec-auto').classList.add('primaire');
    if (/cours|départ/.test($('spec-cin-etat').textContent)) $('spec-cin-etat').textContent = '';
  }
  function cinLancer() {
    pointCin();
    cinTimer = setInterval(() => { if (!port) cinArreter(); else pointCin(); }, num($('spec-dt').value) * 1000);
    $('spec-cin-etat').textContent = 'Acquisition en cours…';
  }
  $('spec-auto').onclick = () => {
    if (cinTimer || cinDecompte) { cinArreter(); return; }
    if (!port) { alert("Connectez d'abord l'Arduino."); return; }
    if (!blanc) { alert("Faire d'abord le blanc (cuve remplie du solvant)."); return; }
    $('spec-auto').textContent = '■ Arrêter'; $('spec-auto').classList.remove('primaire');
    let reste = Math.max(0, Math.round(num($('spec-delai').value) || 0));
    if (!reste) { cinLancer(); return; }
    $('spec-cin-etat').textContent = `Départ dans ${reste} s…`;
    cinDecompte = setInterval(() => {
      if (!port) { cinArreter(); return; }
      if (--reste > 0) { $('spec-cin-etat').textContent = `Départ dans ${reste} s…`; return; }
      clearInterval(cinDecompte); cinDecompte = null; cinLancer();
    }, 1000);
  };
  $('spec-man').onclick = pointCin;
  $('spec-raz-cin').onclick = () => { if (confirmerRaz(cin)) { cinArreter(); cin.length = 0; dessiner(); } };
  const tabCin = () => [['t (s)', ...LAM.map(l => `A ${l} nm`)], cin.map(q => [q.t, ...q.A])];
  $('spec-csv-cin').onclick = () => exporterCSV('cinetique_absorbance', ...tabCin());
  $('spec-cp-cin').onclick = () => copier(...tabCin());
  function modeleCin() {
    const i = iLam(), m = $('spec-cmod').value, pts = cin.filter(q => isFinite(q.A[i]));
    if (!m || pts.length < 3) return null;
    if (m === 'lin') { const r = regression(pts.map(q => q.t), pts.map(q => q.A[i])); return r && { m, ...r, f: t => r.a * t + r.b }; }
    const p2 = pts.filter(q => q.A[i] > 0.005); if (p2.length < 3) return null;
    const r = regression(p2.map(q => q.t), p2.map(q => Math.log(q.A[i]))); if (!r) return null;
    const k = -r.a, A0 = Math.exp(r.b);
    return { m, k, A0, r2: r.r2, f: t => A0 * Math.exp(-k * t) };
  }

  // émission
  $('spec-gain').onclick = () => envoyer('AUTO');
  $('spec-smes').onclick = () => {
    if (!live) { alert("Connectez d'abord le boîtier spectro."); return; }
    const m = moyenneTrames(4000, 3); if (!m) return;
    if (m.sat && !confirm('Le capteur sature : cliquer d\'abord sur « Régler le gain ». Capturer quand même ?')) return;
    const mx = Math.max(...m.N); if (!(mx > 0)) { alert('Aucune lumière détectée.'); return; }
    const nom = $('spec-snom').value.trim() || 'Source ' + (emis.length + 1);
    emis.push({ nom, R: m.N.map(v => Math.max(0, v) / mx) }); $('spec-snom').value = ''; $('spec-snom').placeholder = 'Source ' + (emis.length + 1); dessiner();
  };
  $('spec-raz-emis').onclick = () => { if (confirmerRaz(emis)) { emis.length = 0; dessiner(); } };
  $('spec-csv-emis').onclick = () => exporterCSV('spectre_source', ['λ (nm)', ...emis.map(s => s.nom)], LAM.map((l, i) => [l, ...emis.map(s => s.R[i])]));

  /* ---- affichage ---- */
  const pointsCouleur = A => A.map((a, j) => ({ couleur: COUL[j], pts: [[LAM[j], a]] }));
  function dessiner() {
    const res = $('spec-res'), m = mode(), i = iLam(), u = $('spec-u').value || 'u.a.';
    res.hidden = true;
    if (m === 'abs') {
      remplirTableau('spec-thead', 'spec-tbody', ['Nom', `A à ${LAM[i]} nm`, 'T (%)'], mesures.map(q => [q.nom, fmt(q.A[i], 3), fmt(100 * 10 ** -q.A[i], 1)]), k => { mesures.splice(k, 1); dessiner(); });
      tracer($('spec-graphe'), { xlabel: 'n° de mesure', ylabel: `A (${LAM[i]} nm)`, x0: true, y0: true, series: [{ couleur: COUL[i], pts: mesures.map((q, k) => [k + 1, q.A[i]]) }] });
      const q = mesures[mesures.length - 1];
      if (q) { res.innerHTML = `« ${q.nom} » : <b>A = ${fmt(q.A[i], 3)}</b> à ${LAM[i]} nm (transmittance T = ${fmt(100 * 10 ** -q.A[i], 1)} %).` + (q.A[i] > 1.5 ? ' A > 1,5 : diluer la solution.' : ''); res.hidden = false; }
    } else if (m === 'spectre') {
      remplirTableau('spec-thead', 'spec-tbody', ['Nom', 'λ<sub>max</sub> (nm)', 'A<sub>max</sub>', ...LAM.map(l => `A ${l}`)],
        spectres.map(s => { const lm = lambdaMax(s.A); return [s.nom, lm ? fmt(lm.l, 0) : '—', lm ? fmt(lm.a, 3) : '—', ...s.A.map(a => fmt(a, 3))]; }),
        k => { spectres.splice(k, 1); dessiner(); });
      const s = spectres[spectres.length - 1];
      tracer($('spec-graphe'), { xlabel: 'λ (nm)', ylabel: 'A', y0: true,
        series: [...spectres.map((s, k) => ({ nom: s.nom, couleur: PAL[k % PAL.length], ligne: true, pts: LAM.map((l, j) => [l, s.A[j]]) })), ...(s ? pointsCouleur(s.A) : [])] });
      const lm = s && lambdaMax(s.A);
      if (lm) {
        res.innerHTML = `« ${s.nom} » : absorbance maximale vers <b>λ<sub>max</sub> ≈ ${fmt(lm.l, 0)} nm</b> (A = ${fmt(lm.a, 3)})` +
          (lm.bord ? ', au bord du domaine mesuré : le vrai maximum peut être en dehors' : '') + '.' + cercle(lm.l) +
          `<span class="petit">${NC} canaux larges (≈ 20 à 50 nm) : λ<sub>max</sub> est estimé par interpolation, à ± 10 nm environ. ` +
          (lm.a > 1.5 ? 'A > 1,5 : solution trop concentrée pour une mesure fiable, la diluer.' : '') + '</span>';
        res.hidden = false;
      }
    } else if (m === 'etal') {
      const md = modele();
      remplirTableau('spec-thead', 'spec-tbody', ['utilisé', `c (${u})`, `A à ${LAM[i]} nm`],
        etal.map((q, k) => [`<input type="checkbox" class="ex" data-k="${k}"${q.ex ? '' : ' checked'}>`, fmt(q.c, 4).replace(/,?0+$/, '') || '0', fmt(q.A[i], 3)]), k => { etal.splice(k, 1); dessiner(); });
      $('spec-tbody').querySelectorAll('input.ex').forEach(c => c.onchange = () => { etal[+c.dataset.k].ex = !c.checked; dessiner(); });
      const maxc = Math.max(...etal.filter(q => !q.ex).map(q => q.c));
      remplirTableau('spec-xhead', 'spec-xbody', ['Cuve X', `A à ${LAM[i]} nm`, `c calculée (${u})`],
        inconnus.map(x => { const c = md ? (x.A[i] - md.b) / md.a : NaN;
          return [x.nom, fmt(x.A[i], 3), isFinite(c) ? `<b>${fmt(c, 3)}</b>` + (c > maxc * 1.05 ? ' ⚠ hors de la gamme étalon' : '') : '—']; }),
        k => { inconnus.splice(k, 1); dessiner(); });
      const xs = inconnus.filter(x => md && isFinite(x.A[i])).map(x => [(x.A[i] - md.b) / md.a, x.A[i]]);
      tracer($('spec-graphe'), { xlabel: `c (${u})`, ylabel: `A (${LAM[i]} nm)`, x0: true, y0: true, droite: md ? { a: md.a, b: md.b } : null,
        traits: xs.map(p => ({ couleur: '#c0392b', pts: [[0, p[1]], p, [p[0], 0]] })),
        series: [{ nom: 'étalons', couleur: '#5e35b1', pts: etal.filter(q => !q.ex).map(q => [q.c, q.A[i]]) },
                 { nom: 'exclus', couleur: '#b0b6c3', pts: etal.filter(q => q.ex).map(q => [q.c, q.A[i]]) },
                 { nom: 'cuves X', couleur: '#c0392b', pts: xs }] });
      if (md) {
        res.innerHTML = (md.b === 0 ? `Modélisation linéaire : <b>A = ${fmt(md.a, 4)} × c</b>` : `Modélisation affine : <b>A = ${fmt(md.a, 4)} × c ${md.b < 0 ? '−' : '+'} ${fmt(Math.abs(md.b), 4)}</b>`) +
          ` (c en ${u}) — R² = ${fmt(md.r2, 4)} à ${LAM[i]} nm, ${md.pts.length} points.<br>` +
          (md.r2 > 0.99 ? 'Points bien alignés : la loi de Beer-Lambert est vérifiée dans cette gamme.' : 'Alignement médiocre : vérifier les solutions, les cuves (rinçage, traces de doigts), exclure un point aberrant, éviter A > 1,5.') +
          (md.b === 0 ? '' : ' Une ordonnée à l\'origine non nulle signale souvent un blanc mal fait.');
        res.hidden = false;
      }
    } else if (m === 'cin') {
      const mn = $('spec-tu').value === 'min', tt = t => mn ? t / 60 : t, ul = mn ? 'min' : 's';
      remplirTableau('spec-thead', 'spec-tbody', [`t (${ul})`, `A à ${LAM[i]} nm`], cin.map(q => [fmt(tt(q.t), mn ? 2 : 1), fmt(q.A[i], 3)]), k => { cin.splice(k, 1); dessiner(); });
      const md = modeleCin(), tmax = cin.length ? cin[cin.length - 1].t : 0;
      const ser = [{ nom: 'mesures', couleur: '#5e35b1', ligne: !md, pts: cin.map(q => [tt(q.t), q.A[i]]) }];
      if (md) ser.push({ nom: 'modèle', couleur: '#c0392b', ligne: true, pts: Array.from({ length: 151 }, (_, k) => k * tmax / 150).map(t => [tt(t), md.f(t)]) });
      tracer($('spec-graphe'), { xlabel: `t (${ul})`, ylabel: `A (${LAM[i]} nm)`, x0: true, series: ser });
      if (md) {
        res.innerHTML = md.m === 'lin'
          ? `Modélisation : <b>A = ${fmt(md.a, 5)} × t ${md.b < 0 ? '−' : '+'} ${fmt(Math.abs(md.b), 4)}</b> (t en s), R² = ${fmt(md.r2, 4)}.`
          : `Modélisation ordre 1 : <b>A = ${fmt(md.A0, 3)} × e<sup>−${fmt(md.k, 5)} t</sup></b> (t en s) — k = ${fmt(md.k, 5)} s⁻¹ = ${fmt(md.k * 60, 4)} min⁻¹, ` +
            `temps de demi-réaction t<sub>1/2</sub> = ln 2 / k ≈ <b>${fmt(Math.LN2 / md.k, 0)} s</b> — R² (sur ln A) = ${fmt(md.r2, 4)}.<br>` +
            '<span class="petit">Modèle valable si l\'espèce colorée est un réactif qui disparaît totalement (A tend vers 0) ; sinon préférer une étude par tableur.</span>';
        res.hidden = false;
      }
    } else {
      remplirTableau('spec-thead', 'spec-tbody', ['Source', 'Canal le plus intense', ...LAM.map(l => `${l}`)],
        emis.map(s => { const k = s.R.indexOf(1); return [s.nom, k >= 0 ? LAM[k] + ' nm' : '—', ...s.R.map(v => fmt(v, 2))]; }), k => { emis.splice(k, 1); dessiner(); });
      const s = emis[emis.length - 1];
      tracer($('spec-graphe'), { xlabel: 'λ (nm)', ylabel: 'intensité relative', y0: true,
        series: [...emis.map((s, k) => ({ nom: s.nom, couleur: PAL[k % PAL.length], ligne: true, pts: LAM.map((l, j) => [l, s.R[j]]) })), ...(s ? pointsCouleur(s.R) : [])] });
    }
  }
  return { ligne, redessiner: () => { afficherDirect(); dessiner(); } };
})();

/* =================== OSCILLOSCOPE (boîtier V/A, v33) =================== */
// La carte envoie sur demande "W<dt>" une rafale "W;n;dt_us;trig;kU;kI;zU;zI;u,i;u,i;..." (valeurs brutes du CAN).
const osc = (() => {
  let der = null, marche = false, attente = null, tDemande = 0, releves = [];
  const voies = () => $('osc-voies').value;
  function demander() {
    const dt = Math.max(110, Math.round(num($('osc-duree').value) * 1000 / 239));
    tDemande = Date.now(); envoyer('W' + dt, true);
    clearTimeout(attente);
    attente = setTimeout(() => {               // pas de réponse : ancien sketch, autre boîtier ou boîtier débranché
      $('osc-res').innerHTML = '<span class="alerte">Aucune courbe reçue : brancher le boîtier voltmètre-ampèremètre et y téléverser le sketch voltmetre_amperemetre_v2 du 14/12/2026 (mode oscilloscope), puis relancer.</span>';
      $('osc-res').hidden = false; arreter();
    }, 3000);
  }
  function arreter() { marche = false; clearTimeout(attente); $('osc-go').textContent = '▶ Lancer'; $('osc-go').classList.add('primaire'); }
  function passages(t, y) {                   // passages par zéro montants (interpolés), avec hystérésis de 10 %
    const max = Math.max(...y), min = Math.min(...y), h = 0.1 * (max - min);
    if (!(max - min > 1e-9)) return [];
    const z = (max + min) / 2, r = []; let arme = false;
    for (let k = 1; k < y.length; k++) {
      if (y[k - 1] < z - h) arme = true;
      if (arme && y[k - 1] < z && y[k] >= z) { r.push(t[k - 1] + (z - y[k - 1]) / (y[k] - y[k - 1]) * (t[k] - t[k - 1])); arme = false; }
    }
    return r;
  }
  // valeur efficace sur un nombre entier de périodes (entre le premier et le dernier passage), sinon sur toute la courbe
  function efficace(t, y, pz) {
    let k0 = 0, k1 = y.length;
    if (pz.length >= 2) { k0 = t.findIndex(x => x >= pz[0]); k1 = t.findIndex(x => x >= pz[pz.length - 1]); if (k1 <= k0 + 2) { k0 = 0; k1 = y.length; } }
    const s = y.slice(k0, k1); return Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
  }
  function analyse() {
    const { t, u, i, du } = der, tu = t.map(x => x + du);
    const pu = passages(tu, u), pi = passages(t, i);
    const per = l => l.length >= 2 ? (l[l.length - 1] - l[0]) / (l.length - 1) : null;
    const T = per(pu) || per(pi);
    const ext = a => [Math.max(...a), Math.min(...a)];
    const [uM, um] = ext(u), [iM, im] = ext(i);
    let d = null;
    if (T && pu.length && pi.length && uM - um > 1 && iM - im > 0.1) { d = pi[0] - pu[0]; d = ((d % T) + 1.5 * T) % T - T / 2; }
    return { uM, um, iM, im, T, d, ue: efficace(tu, u, pu), ie: efficace(t, i, pi.length >= 2 ? pi : pu) };
  }
  function ligne(p) {
    if (p[0] !== 'W') return;
    clearTimeout(attente);
    const n = num(p[1]), dt = num(p[2]) / 1000, trig = p[3], kU = num(p[4]), kI = num(p[5]), zU = num(p[6]), zI = num(p[7]);
    const t = [], u = [], i = []; let sat = false;
    for (let k = 0; k < n && 8 + k < p.length; k++) {
      const [bu, bi] = p[8 + k].split(',').map(Number);
      if (bu <= 1 || bu >= 1022 || bi <= 1 || bi >= 1022) sat = true;
      t.push(k * dt); u.push((bu - zU) * kU); i.push((bi - zI) * kI);
    }
    der = { t, u, i, dt, trig, sat, du: 0.055 };      // u est mesurée ≈ 55 µs après i
    if (vue === 'osc') dessiner();
    if (marche) setTimeout(() => { if (marche && vue === 'osc') demander(); else arreter(); }, Math.max(0, 400 - (Date.now() - tDemande)));
  }
  $('osc-go').onclick = () => {
    if (marche) { arreter(); return; }
    if (!port) { alert("Connectez d'abord le boîtier voltmètre-ampèremètre."); return; }
    marche = true; $('osc-go').textContent = '■ Figer'; $('osc-go').classList.remove('primaire'); demander();
  };
  $('osc-une').onclick = () => { if (!port) { alert("Connectez d'abord le boîtier voltmètre-ampèremètre."); return; } arreter(); demander(); };
  $('osc-duree').onchange = () => { if (marche) demander(); };
  $('osc-voies').onchange = () => dessiner();
  $('osc-csv').onclick = () => {
    if (!der) { alert('Aucune courbe : lancez une acquisition.'); return; }
    exporterCSV('oscilloscope_u_i', ['t (ms)', 'u (V)', 'i (A)'], der.t.map((x, k) => [+x.toFixed(3), +der.u[k].toFixed(3), +der.i[k].toFixed(4)]));
  };
  $('osc-rel').onclick = () => {
    if (!der) { alert('Aucune courbe : lancez une acquisition.'); return; }
    const a = analyse();
    releves.push({ ...a, nom: $('osc-nom').value.trim() || 'Relevé ' + (releves.length + 1) }); $('osc-nom').value = ''; dessiner();
  };
  $('osc-raz').onclick = () => { if (releves.length && confirm('Effacer tous les relevés ?')) { releves = []; dessiner(); } };
  $('osc-csv-rel').onclick = () => exporterCSV('oscilloscope_releves', ['Relevé', 'Umax (V)', 'Umin (V)', 'Ueff (V)', 'Imax (A)', 'Ieff (A)', 'T (ms)', 'f (Hz)', 'retard de i (ms)', 'φ (°)'],
    releves.map(r => [r.nom, r.uM, r.um, r.ue, r.iM, r.ie, r.T ?? '', r.T ? 1000 / r.T : '', r.d ?? '', r.T && r.d != null ? r.d / r.T * 360 : '']));
  function dessiner() {
    const v = voies();
    $('osc-graphe').hidden = v === 'i'; $('osc-graphe2').hidden = v === 'u';
    [['osc-graphe', v === 'i'], ['osc-graphe2', v === 'u']].forEach(([id, cache]) => {   // barre d'outils du graphique masquée avec lui
      const e = GRAPHES.get($(id)); if (e && e.barre) e.barre.hidden = cache; });
    remplirTableau('osc-thead', 'osc-tbody', ['Relevé', 'U<sub>max</sub> (V)', 'U<sub>eff</sub> (V)', 'I<sub>max</sub> (A)', 'I<sub>eff</sub> (A)', 'T (ms)', 'f (Hz)', 'φ (°)'],
      releves.map(r => [r.nom, fmt(r.uM, 2), fmt(r.ue, 2), fmt(r.iM, 3), fmt(r.ie, 3), r.T ? fmt(r.T, 2) : '—', r.T ? fmt(1000 / r.T, 1) : '—', r.T && r.d != null ? fmt(r.d / r.T * 360, 0) : '—']),
      k => { releves.splice(k, 1); dessiner(); });
    const res = $('osc-res');
    if (!der) {
      tracer($('osc-graphe'), { xlabel: 't (ms)', ylabel: 'u (V)', series: [{ couleur: '#1f4e8c', ligne: true, pts: [] }] });
      tracer($('osc-graphe2'), { xlabel: 't (ms)', ylabel: 'i (A)', series: [{ couleur: '#b8860b', ligne: true, pts: [] }] });
      return;
    }
    if (v !== 'i') tracer($('osc-graphe'), { xlabel: 't (ms)', ylabel: 'u (V)', y0: true, series: [{ couleur: '#1f4e8c', ligne: true, pts: der.t.map((x, k) => [x, der.u[k]]) }] });   // décalage de 55 µs négligé à l'affichage, pris en compte pour φ
    if (v !== 'u') tracer($('osc-graphe2'), { xlabel: 't (ms)', ylabel: 'i (A)', y0: true, series: [{ couleur: '#b8860b', ligne: true, pts: der.t.map((x, k) => [x, der.i[k]]) }] });
    const a = analyse();
    let txt = `u : U<sub>max</sub> = ${fmt(a.uM, 2)} V, U<sub>min</sub> = ${fmt(a.um, 2)} V, crête à crête ${fmt(a.uM - a.um, 2)} V, U<sub>eff</sub> = ${fmt(a.ue, 2)} V`
      + `<br>i : I<sub>max</sub> = ${fmt(a.iM, 3)} A, I<sub>min</sub> = ${fmt(a.im, 3)} A, I<sub>eff</sub> = ${fmt(a.ie, 3)} A`;
    if (a.T) txt += `<br>Période T ≈ ${fmt(a.T, 2)} ms, soit f ≈ ${fmt(1000 / a.T, 1)} Hz`;
    if (a.d != null) txt += ` — retard de i sur u : ${fmt(a.d, 2)} ms, soit φ ≈ ${fmt(a.d / a.T * 360, 0)}°`;
    txt += `<br><span class="petit">Déclenchement : ${der.trig === 'U' ? 'sur u' : der.trig === 'I' ? 'sur i' : 'libre (aucun passage par zéro)'} ; 240 points, un toutes les ${fmt(der.dt * 1000, 0)} µs.</span>`;
    if (der.sat) txt += ' <span class="alerte">— DÉPASSEMENT DE CALIBRE : courbe écrêtée</span>';
    res.innerHTML = txt; res.hidden = false;
  }
  dessiner();
  return { ligne, redessiner: dessiner };
})();

/* =================== COMPTE RENDU =================== */
// Reprend ce qu'affiche la page source (tableau, graphique, résultats) : aucune donnée n'est recalculée.
const cr = (() => {
  const sources = Object.keys(PAGES).filter(k => PAGES[k].dom && k !== 'cr');
  $('cr-source').innerHTML = sources.map(k => `<option value="${k}">${PAGES[k].ico} ${PAGES[k].nom}</option>`).join('');
  const d = new Date(); $('cr-date').value = d.toLocaleDateString('fr-FR');
  ['cr-eleves', 'cr-classe'].forEach(id => { $(id).value = store.get(id, ''); $(id).oninput = e => store.set(id, e.target.value); });
  const cleNotes = () => 'cr.notes.' + $('cr-source').value;
  $('cr-notes').oninput = e => { store.set(cleNotes(), e.target.value); $('cr-notes-imp').textContent = e.target.value; };
  $('cr-source').onchange = () => { crSource = $('cr-source').value; remplir(true); };
  $('cr-maj').onclick = () => remplir(false);
  $('cr-imp').onclick = () => { $('cr-notes-imp').textContent = $('cr-notes').value; window.print(); };
  $('cr-pdf').onclick = () => enregistrerPDF();

  /* PDF direct (v30) : copie de la feuille mise en page comme à l'impression, rendue en image par html2canvas
     (bibliothèque MIT, lib/, chargée seulement au premier clic), puis écrite dans un PDF A4 (une ou plusieurs pages). */
  function chargerScript(src) {
    return new Promise((ok, ko) => {
      if (window.html2canvas) return ok();
      const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = () => ko(new Error('chargement de ' + src));
      document.head.appendChild(sc);
    });
  }
  function pdfDepuisJPEG(pages, largPx, hautPx) {   // pages : [{octets: Uint8Array JPEG, h: hauteur en px}]
    const W = 595.28, H = 841.89, marge = 28, lw = W - 2 * marge, k = lw / largPx;
    const enc = new TextEncoder(), morceaux = [], offs = []; let taille = 0;
    const ajout = d => { const b = typeof d === 'string' ? enc.encode(d) : d; morceaux.push(b); taille += b.length; };
    const objet = (n, corps, flux) => { offs[n] = taille; ajout(`${n} 0 obj\n${corps}\n`); if (flux) { ajout('stream\n'); ajout(flux); ajout('\nendstream\n'); } ajout('endobj\n'); };
    const n = pages.length, kids = pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ');
    ajout('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    objet(1, '<< /Type /Catalog /Pages 2 0 R >>');
    objet(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
    pages.forEach((p, i) => {
      const o = 3 + 3 * i, h = p.h * k;
      const cs = enc.encode(`q ${lw.toFixed(2)} 0 0 ${h.toFixed(2)} ${marge} ${(H - marge - h).toFixed(2)} cm /Im0 Do Q`);
      objet(o, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${o + 1} 0 R >> >> /Contents ${o + 2} 0 R >>`);
      objet(o + 1, `<< /Type /XObject /Subtype /Image /Width ${largPx} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.octets.length} >>`, p.octets);
      objet(o + 2, `<< /Length ${cs.length} >>`, cs);
    });
    const nb = 3 + 3 * n, xref = taille;
    let t = `xref\n0 ${nb}\n0000000000 65535 f \n`;
    for (let i = 1; i < nb; i++) t += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    ajout(t + `trailer\n<< /Size ${nb} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(morceaux, { type: 'application/pdf' });
  }
  async function enregistrerPDF() {
    const bouton = $('cr-pdf'), texte = bouton.textContent;
    bouton.disabled = true; bouton.textContent = '⏳ Création du PDF…';
    let copie;
    try {
      await chargerScript('lib/html2canvas.min.js');
      $('cr-notes-imp').textContent = $('cr-notes').value;
      copie = $('cr-feuille').cloneNode(true);
      copie.id = 'cr-export'; copie.classList.add('cr-export');
      // les champs deviennent du texte (html2canvas rend mal les champs de formulaire)
      const src = $('cr-feuille').querySelectorAll('input'), dst = copie.querySelectorAll('input');
      dst.forEach((el, i) => { const sp = document.createElement('span'); sp.className = el.className + ' champ-export'; sp.textContent = src[i].value || ' '; el.replaceWith(sp); });
      copie.querySelectorAll('textarea').forEach(el => el.remove());
      copie.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      document.body.appendChild(copie);
      const canvas = await window.html2canvas(copie, { scale: 2, backgroundColor: '#ffffff', logging: false });
      // découpage en pages A4 (rapport hauteur/largeur de la zone utile)
      const hPage = Math.floor(canvas.width * (841.89 - 56) / (595.28 - 56)), pages = [];
      for (let y = 0; y < canvas.height; y += hPage) {
        const h = Math.min(hPage, canvas.height - y), c = document.createElement('canvas');
        c.width = canvas.width; c.height = h;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, h); g.drawImage(canvas, 0, -y);
        const b64 = c.toDataURL('image/jpeg', 0.92).split(',')[1], bin = atob(b64), oct = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) oct[i] = bin.charCodeAt(i);
        pages.push({ octets: oct, h });
      }
      const blob = pdfDepuisJPEG(pages, canvas.width, canvas.height);
      const titre = ($('cr-titre').value || 'compte_rendu').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'compte_rendu';
      const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${titre}_${date}.pdf`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (err) {
      alert("Le PDF n'a pas pu être créé (" + err.message + "). Utilisez « 🖨 Imprimer » puis « Enregistrer au format PDF ».");
    } finally {
      if (copie) copie.remove();
      bouton.disabled = false; bouton.textContent = texte;
    }
  }

  function lireTableau(k) {
    const th = [...document.querySelectorAll(`#${k}-thead th`)].map(e => e.textContent.trim());
    const lignes = [...document.querySelectorAll(`#${k}-tbody tr`)].filter(tr => !tr.querySelector('.vide'))
      .map(tr => [...tr.children].map(td => td.textContent.trim()));
    while (th.length && th[th.length - 1] === '') { th.pop(); lignes.forEach(l => l.pop()); }   // colonne des boutons ✕
    return { th, lignes };
  }
  function choisir(lignes, n = 10) {                 // au plus n lignes, régulièrement réparties (première et dernière gardées)
    if (lignes.length <= n) return lignes;
    return Array.from({ length: n }, (_, i) => lignes[Math.round(i * (lignes.length - 1) / (n - 1))]);
  }
  function remplir(nouvelleSource) {
    const k = $('cr-source').value;
    if (nouvelleSource || !$('cr-titre').value) $('cr-titre').value = 'Compte rendu — ' + PAGES[k].nom;
    const { th, lignes } = lireTableau(k), garde = choisir(lignes);
    $('cr-thead').innerHTML = th.length ? '<tr>' + th.map(t => `<th>${t}</th>`).join('') + '</tr>' : '';
    $('cr-tbody').innerHTML = garde.length ? garde.map(l => '<tr>' + l.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')
      : `<tr><td class="vide">Aucune mesure : faire d'abord l'expérience sur la page ${PAGES[k].nom}.</td></tr>`;
    $('cr-note').textContent = lignes.length > garde.length ? `${garde.length} points sur ${lignes.length}, choisis régulièrement (premier et dernier compris). Le fichier CSV de la page contient toutes les mesures.` : '';
    const cv = document.querySelector(`#vue-${k} canvas.graphe:not([hidden])`) || $(k + '-graphe');
    const vide = !cv || !cv.width || cv.width === 300 && cv.height === 150;
    $('cr-graphe').hidden = vide || !lignes.length;
    if (!$('cr-graphe').hidden) $('cr-graphe').src = cv.toDataURL('image/png');
    const r = $(k + '-res');
    $('cr-res').hidden = !(r && !r.hidden && r.textContent.trim());
    $('cr-res').innerHTML = $('cr-res').hidden ? '' : r.innerHTML;
    $('cr-notes').value = store.get(cleNotes(), ''); $('cr-notes-imp').textContent = $('cr-notes').value;
    $('cr-info').textContent = lignes.length ? `${lignes.length} mesure${lignes.length > 1 ? 's' : ''} reprise${lignes.length > 1 ? 's' : ''} de la page ${PAGES[k].nom}.` : '';
  }
  function redessiner() {
    if (crSource && sources.includes(crSource) && $('cr-source').value !== crSource) { $('cr-source').value = crSource; remplir(true); }
    else remplir(false);
  }
  return { redessiner, ligne() {} };
})();

const modules = { temp, pres, son, va, osc, vit, mvt, tach, vid, ph, spec, lux, pho, cr };
const depart = location.hash.slice(1);
if (modules[depart]) montrer(depart);
window.addEventListener('resize', () => { if (modules[vue]) modules[vue].redessiner(); });

/* =================== PWA : installation et fonctionnement hors ligne =================== */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
let invite = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; $('installer').hidden = false; });
$('installer').onclick = async () => { if (!invite) return; invite.prompt(); await invite.userChoice; invite = null; $('installer').hidden = true; };
window.addEventListener('appinstalled', () => { $('installer').hidden = true; });
if (!navigator.serial && !navigator.usb) etat("Non connecté — ce navigateur n'a pas accès à l'USB : utilisez Chrome ou Edge (PC) ou Chrome (Android).");
