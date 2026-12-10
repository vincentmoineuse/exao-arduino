# Appli EXAO Arduino — point d'étape (mis à jour le 1er décembre 2026)

Laboratoire de physique-chimie, cité scolaire du Hainaut (Valenciennes) — Vincent Moineuse, technicien de recherche et formation.
Résumé de la conversation du 26 au 30 novembre 2026 : regroupement des TP Arduino dans une appli unique, nouveaux capteurs, pointage vidéo.

---

## 1. L'appli en bref

- **Une seule appli web** pour tous les boîtiers Arduino Uno + shield Grove (liaison série 115 200 bauds). Le boîtier branché est **reconnu automatiquement** d'après les lignes qu'il envoie, et l'appli ouvre la bonne page.
- **En ligne (PWA installable)** : https://vincentmoineuse.github.io/exao-arduino/ (dépôt GitHub public `vincentmoineuse/exao-arduino`, GitHub Pages actif).
  - PC : Chrome ou Edge (Web Serial).
  - Android : Chrome + Arduino Uno **officielle** (pas de clone CH340) + adaptateur OTG (WebUSB via le polyfill Google, version corrigée pour le labo).
  - iPhone / iPad : non pris en charge.
  - Installable sur l'écran d'accueil ; fonctionne hors ligne après une première ouverture avec internet.
- **Clé USB (panne de réseau)** : `EXAO_Arduino_cle_USB.zip` → dossier `app`, lanceur `Lancer EXAO.bat` (Chrome ou Edge en mode application, réglages gardés sur la clé), `LISEZMOI.txt`, dossier `sketchs`, dossier `videos_exemples`.
  - Si les .bat sont bloqués : ouvrir `app\index.html` avec Chrome ou Edge.
  - Mise à jour : remplacer tout le dossier `app`.
- **Navigation** : en-tête compact (logo = accueil, pastille « page actuelle ▾ » qui ouvre une grille d'icônes, bouton Connecter). Accueil en tuiles colorées classées par domaine du programme, avec un repère « ● branché » sur le boîtier détecté.
- **Commun à toutes les pages** : tableaux avec suppression point par point, graphiques, régressions, export CSV (point-virgule, virgule décimale), cadre du labo en bas de page.
- **Mises à jour** : à chaque modification, augmenter `VERSION` dans `sw.js` et le `?v=` dans `index.html` (sinon le navigateur peut mélanger nouvelle page et ancien script — incident du 30/11, corrigé ; en cas de souci : Ctrl + F5).

## 2. Les 10 pages de l'appli

Repères d'état affichés dans l'appli (tuiles, menu et bandeau en haut de page) : 🧪 **en test** = pas encore validée sur le matériel du labo ; 🚧 **en développement** = matériel pas encore disponible. Pour retirer un repère quand une page est validée : supprimer le champ `etat` de la page dans `PAGES` (`app.js`).

| Domaine | Page | Capteur / matériel | Sketch | Ligne série | État |
|---|---|---|---|---|---|
| Électricité | ⚡ Voltmètre-ampèremètre 🧪 | Grove ±5 A AC/DC 101020615 (A0) + diviseur à point milieu 150 k / 18 k (+5 V) / 22 k (GND) (A1) | `voltmetre_amperemetre_v2` | `M;Umoy;Ueff;Imoy;Ieff;f;sat;P;phi` + `CAL;zU;zI;gU;gI` | Calculs validés sur signaux simulés ; **boîtier pas encore monté** |
| Électricité | ⚙️ Tachymètre 🧪 | Capteur IR réfléchissant Grove (sortie numérique) ou capteur Hall + aimant, sur D2 | `tachymetre` | `R;f_impulsions_Hz;n` | **Capteur à acheter**, boîtier à faire |
| Mécanique | 🚗 Mouvement 🧪 | Télémètre ultrasons Grove 101020010 (D7) | `ultrasons_exao` (commande `MV1` / `MV0`) | `X;temps_ms;echo_µs` | Testé en simulation, **à tester en vrai** |
| Mécanique | 🎬 Pointage vidéo | Aucun (vidéo importée depuis un téléphone) | — | — | **Validé** (01/12) : vidéos du labo et vidéo filmée au smartphone |
| Mécanique | 🎈 Pression | Grove MPX5700AP 110020248 (A0) | `pression` | `P;kPa;CAN` | Page OK ; **boîtier validé** (cotes OK, 30/11) |
| Thermique | 🌡️ Température | 1 à 3 sondes étanches Grove DS18B20 101990019 (D2, D3, D4) | `temperature_3sondes` | `T;T1;T2;T3` (`NA` si absente) | Validé en vrai (« parfait », 18/11) |
| Signaux | 🔊 Intensité sonore | Grove Loudness Sensor 101020063 (A0) | `intensite_sonore` (version du 01/12) | `S;moyenne;max;min` (enveloppe) | Sketch et page modifiés le 01/12 dans la discussion « EXAO Arduino » ; appli adaptée |
| Signaux | 📏 Vitesse du son | Télémètre ultrasons Grove (D7) | `ultrasons_exao` (remplace `vitesse_son`) | `T;médiane_µs;min;max;n` | Validé en vrai avec l'ancien sketch ; à revérifier avec `ultrasons_exao` |
| Chimie | 🧪 pH-mètre 🚧 | Kit Grove PH Sensor 110020291 (E-201C-Blue) ou carte pH analogique (A0) | `ph_metre` | `H;pH;mV;n_points` + `CALH;pH1;mV1;pH2;mV2;pH3;mV3` | **Sonde pas encore au labo** ; vérifié en simulation |

(`vitesse_son.html` redirige vers l'onglet Vitesse du son : le QR code imprimé reste valable.)

### Fonctions par page

- **Voltmètre-ampèremètre** : U et I en continu (moyenne) ou alternatif (efficace), fréquence, alerte de dépassement de calibre ; **puissance active** P = moyenne(u·i) (tension recalée à l'instant de la mesure du courant), S = Ueff·Ieff, facteur de puissance k = P/S, **déphasage φ** (inductif / capacitif), **compteur d'énergie** E (J et Wh) ; caractéristique U = f(I) avec R (récepteur) ou E et r (générateur) ; suivi U(t), I(t), P(t), E(t) ; étalonnage professeur (zéros, gains, EEPROM). Avec l'ancien sketch : P = U × I et invitation à téléverser la v2. Test simulé : 12 V, 1 A, 30° → P = 10,39 W, φ = 29,6°.
- **Tachymètre** : n en tr/min, tr/s, ω ; nombre de pastilles par tour ; n = f(grandeur réglée : U, f, I, P, charge) avec régression (lien n = 60·f/p) ; suivi n(t).
- **Mouvement** : acquisition 25 mesures/s (3 à 60 s), origine au départ, correction par la température de l'air ; x(t), v(t), a(t) par dérivation lissée ; modélisation uniforme / uniformément varié. Test simulé : a = 0,40 m/s² → 0,399 m/s².
- **Pointage vidéo** :
  - import d'une vidéo (rien n'est envoyé en ligne), instants réels de chaque image, correction du ralenti (× 2 à × 16) ;
  - échelle (2 points + longueur), origine, axes x → droite, y → haut ;
  - pointage au clic avec avance automatique, ou **suivi automatique d'une pastille de couleur** (tolérance réglable) ;
  - x, y, vx, vy, v, a, Ec, Epp, Em ; trajectoire, courbes, bilan d'énergie, CSV ;
  - type de mouvement : quelconque (vx, ay comparé à −g), **pendule pesant** (point d'attache, θ(t), L, T comparée à 2π√(L/g)), **ressort vertical** (Epe = ½·k·Δl², T comparée à 2π√(m/k) ou k déduit de T).
  - Décodage de toutes les images par l'appli (WebCodecs) à partir du conteneur MP4 / MOV, avec les instants exacts lus dans le fichier : indispensable pour les vidéos à une seule image clé (ex. anciennes vidéos du labo, MP4 renommés en .avi), sur lesquelles le lecteur de Chrome restait figé. Repli sur le lecteur du navigateur pour les autres formats (WebM).
  - Les vrais AVI, WMV, FLV ne sont pas lus par Chrome/Edge : conversion en MP4 avec VLC (message explicatif dans l'appli).
  - Tests : tir parabolique vx = 1,000 m/s, ay = −9,87 m/s² ; pendule L = 0,899 m, T = 1,909 s pour 1,902 s théorique ; ressort T = 0,628 s, k = 20,0 N/m, Em constante.
- **Pression** : unités hPa / kPa / bar, étalonnage à l'air libre, Boyle-Mariotte P = f(1/V) avec volume mort et P×V, suivi P(t).
- **Température** : 3 cartes avec noms modifiables, relevé automatique ou manuel, courbes θ = f(t).
- **Intensité sonore** (depuis le 01/12) : le module donne l'enveloppe du son ; moyenne glissante sur 1 s ; **mesure du silence obligatoire** à chaque séance (et après tout changement de gain) ; L = 20·log10(enveloppe − silence) + constante (étalonnage au sonomètre) ; alertes saturation (max ≥ 1000) et son trop faible (< 5 au-dessus du silence) ; L = f(log d) avec pente comparée à −20 dB par décade (−6 dB quand la distance double), suivi L(t). L'ancien sketch reste reconnu, avec une invitation à téléverser le nouveau. Test simulé : pente −20,0 dB/décade retrouvée.
- **pH-mètre** : pH lissé sur 2 s, tension, indicateur « stable » (variation < 0,03 pH sur 5 s) ; étalonnage 2 ou 3 tampons (A neutre, B acide, C basique) **enregistré dans la carte** (commandes `CA7.00`, `CB4.01`, `CC10.01`, `RAZ`), pente en mV/pH et % de la pente théorique (59,16 mV/pH à 25 °C) ; titrage pH = f(V) avec courbe dérivée et volume équivalent (maximum de |dpH/dV|) ; suivi pH(t) ; CSV. Pas de correction de température. Test simulé : titrage HCl / NaOH 0,1 mol/L → VE ≈ 10,1 mL pour 10 mL attendus (pas de 0,2 mL).
- **Vitesse du son** : t aller-retour en direct, relevé d = f(t), v = 2 × pente, retard du module t₀ éliminé, comparaison à 331,3·√(1 + θ/273,15). Test simulé : 343,0 m/s retrouvé.

## 3. Lien avec les programmes de bac pro du lycée

- **Groupement 1** : Maintenance des véhicules (option A), Réparation des carrosseries, Construction des carrosseries, Technicien en chaudronnerie industrielle, Étude et définition de produits industriels (MP3D).
- **Groupement 2** : MELEC.
- Carrossier peintre automobile : groupement à confirmer avec le professeur.
- Couvert par l'appli : puissance active et déphasage, bilan de puissance d'un moteur, fréquence de rotation, charge / décharge d'accumulateur (groupements 1 et 2) ; vitesses et accélérations en mouvement rectiligne ; pression (Boyle-Mariotte) ; transferts thermiques ; son (vitesse, niveau, atténuation) ; pendules et énergies (pointage vidéo).

## 4. Fichiers

- Dépôt `vincentmoineuse/exao-arduino` (sketchs : `temperature_3sondes`, `pression`, `intensite_sonore`, `voltmetre_amperemetre_v2`, `ultrasons_exao`, `tachymetre`, `ph_metre` — tous aussi sur la clé USB) : `index.html`, `app.js`, `app.css`, `serial-polyfill.js`, `sw.js`, `manifest.webmanifest`, `icones/`, `vitesse_son.html` (redirection), `cle-usb/` (lanceur + LISEZMOI), `sketchs/` (`voltmetre_amperemetre_v2`, `ultrasons_exao`, `tachymetre`), `README.md` (formats série).
- Dossier du PC : `C:\Users\vince\Desktop\Projets Claude\EXAO Arduino LP`. Attention : le sous-dossier « A transmettre aux IEN » contient encore l'**ancienne** version du sketch et de la page d'intensité sonore (antérieure au 01/12).
- Les 3 nouveaux sketchs ont été vérifiés pour la syntaxe, **pas compilés** (compilateur Arduino non téléchargeable dans l'environnement de travail) : signaler tout message d'erreur de l'IDE.

## 5. À tester en vrai

1. `ultrasons_exao` : vitesse du son d'abord (aucune régression), puis mouvement (chariot ou main qui recule).
2. `voltmetre_amperemetre_v2` : quand le boîtier V/A sera monté (souder le diviseur, acheter les douilles bananes et donner leur diamètre, vérifier l'orientation du capteur de courant, étalonner chaque carte).
3. Tachymètre : acheter le capteur IR réfléchissant Grove (ou un capteur Hall) et des pastilles ; envoyer cotes ou photo pour le boîtier.
5. pH-mètre : quand la sonde sera achetée (vérifier le stock du kit Grove 110020291), tester le sketch `ph_metre`, l'étalonnage et un titrage.

(Boîtier pression : cotes vérifiées et validées le 30/11.)

## 6. Mis de côté pour plus tard

| Idée | Intérêt | Remarques |
|---|---|---|
| **Capteur à effet Hall linéaire** | Champ magnétique d'une bobine, B ∝ I (MELEC, groupement 2) | Un modèle linéaire rapide pourrait aussi servir de tachymètre (seuil logiciel). |
| **Capteur Sharp GP2Y0A21YK** (déjà au labo, Grove 101020042) | 2ᵉ source pour Mouvement (10–80 cm, ~25 mesures/s) | Ne convient pas au tachymètre (38 ± 10 ms par mesure). Sortie non linéaire → étalonnage dans l'appli. Le pendule est désormais traité en pointage vidéo. |
| **Loupe / zoom** sur le pointage vidéo | Précision au doigt sur tablette | Pas nécessaire au premier essai sur smartphone ; à faire si les élèves en ont besoin. |
| **Pression différentielle de petite plage** (±2 kPa, 2 embouts) | Venturi, débit, vitesse d'écoulement (groupement 1, terminale) | Le MPX5700AP est trop grossier (≈ 7,6 hPa par pas). |
| **Accéléromètre Grove LIS3DHTR** (114020121, ≈ 3,50 € HT) | Accélérations, oscillations | |
| **Dynamomètre** (cellule de force + HX711) | Archimède, moment d'une force, centre de gravité (1ʳᵉ, groupement 1) | |
| **Boîtier triphasé** (3 voies de tension) | Étoile / triangle, déphasages (MELEC) | Projet lourd : sécurité et isolation. |
| Luxmètre TSL2591, conductimètre (TDS Grove 101020753) | Efficacité lumineuse, conductimétrie | Faible priorité pour les sections du lycée. |
| Notices PDF des TP | Comme la notice vitesse du son (4 pages) | Corriger la page 4 de la notice vitesse du son : BMP280 → MPX5700AP. |
| Connexion de 2 boîtiers à la fois | Ex. tachymètre + V/A pour le bilan de puissance d'un moteur | Possible techniquement (2 ports USB sur PC), non commencé. |
