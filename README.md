# EXAO Arduino — Lycée du Hainaut

Appli web d'acquisition pour les boîtiers Arduino Uno + shield Grove du laboratoire de physique-chimie :
température (3 sondes DS18B20), pression (MPX5700AP), intensité sonore (Grove Loudness), voltmètre-ampèremètre (±34 V soit 24 V efficaces, 0-5 A ; diviseur 150 k / 18 k / 22 k, continu et alternatif, puissance active, déphasage, énergie) avec sa page oscilloscope (tension u(t)), vitesse du son et mouvement rectiligne (télémètre à ultrasons), tachymètre (fréquence de rotation), et un onglet de pointage vidéo sans Arduino (vidéo importée : x(t), y(t), v, a, énergies).
Le boîtier branché est reconnu automatiquement à partir des lignes série (115 200 bauds).

- **En ligne (PWA installable)** : https://vincentmoineuse.github.io/exao-arduino/
  PC : Chrome ou Edge. Android : Chrome + Arduino Uno officielle + adaptateur OTG (WebUSB). iPhone/iPad : non pris en charge.
- **Clé USB (sans réseau)** : dossier `app` (copie des fichiers de l'appli) + `cle-usb/Lancer EXAO.bat` + `cle-usb/LISEZMOI.txt`.

| Boîtier | Ligne envoyée par l'Arduino |
|---|---|
| Température | `T;T1;T2;T3` (`NA` si sonde absente) |
| Pression | `P;kPa;CAN` |
| Intensité sonore | `S;moyenne;max;min` (enveloppe, sketch du 01/12/2026 ; l'ancien `S;rms;crête;moyenne` reste accepté) |
| Voltmètre-ampèremètre | `M;Umoy;Ueff;Imoy;Ieff;f;sat;P;phi` (v2 ; la v1 s'arrête à `sat`) et `CAL;zU;zI;gU;gI` (commandes `ZU`, `ZI`, `GU…`, `GI…`, `RAZ`, `CAL`) |
| Ultrasons : vitesse du son (`vitesse_son.html` redirige vers l'onglet, pour le QR code) | `T;médiane;min;max;n` |
| Ultrasons : mouvement (après la commande `MV1`, retour par `MV0`) | `X;temps_ms;echo_µs` |
| Tachymètre | `R;f_impulsions_Hz;n` |
| pH-mètre (en développement) | `H;pH;mV;n_points` et `CALH;pH1;mV1;pH2;mV2;pH3;mV3` (commandes `CA<pH>`, `CB<pH>`, `CC<pH>`, `RAZ`, `CAL`) |

Programmes Arduino dans `sketchs/` : `temperature_3sondes`, `pression`, `intensite_sonore` (version du 01/12/2026), `voltmetre_amperemetre_v2`, `ultrasons_exao` (remplace vitesse_son, sert aussi au mouvement), `tachymetre`, `ph_metre` (en développement).

**Bibliothèque à installer** (une seule fois dans l'IDE Arduino) : seul `temperature_3sondes` en a besoin. Outils › Gérer les bibliothèques › « DallasTemperature » (Miles Burton) › « Installer tout », ce qui installe aussi « OneWire » (Paul Stoffregen). Sans elles, la compilation échoue avec `OneWire.h: No such file or directory`. Les autres sketchs compilent tels quels.

**Écran LCD (option)** : `temperature_3sondes`, `pression` et `intensite_sonore` peuvent afficher la mesure sur un écran Grove LCD RGB Backlight 16×2 (connecteur I2C). Il faut alors installer la bibliothèque « Grove - LCD RGB Backlight » (Seeed Studio) et mettre `#define AVEC_LCD 1` dans le sketch. Avec `AVEC_LCD 0` (réglage par défaut), cette bibliothèque est inutile.

État des pages : celles marquées 🚧 « en développement » (pH-mètre, spectrophotomètre, luxmètre, photomètre) ; voltmètre-ampèremètre, intensité sonore et oscilloscope validés le 15/12/2026 le sont dans `PAGES` (`app.js`, champ `etat`) ; supprimer ce champ quand la page est validée sur le matériel.

Après une modification des fichiers, augmenter `VERSION` dans `sw.js` pour que les appareils récupèrent la nouvelle version.

Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse, technicien de recherche et formation.

**Spectrophotomètre (en développement)** : `spectro_as7341` (bibliothèque « Adafruit AS7341 ») ou `spectro_as7262` (bibliothèque « SparkFun AS726X »). Lignes `SP;gain;sat;…`, `SPI;…`, `SPE;…` ; commandes `AUTO`, `G<n>`, `P<mli>`, `L0`, `L1`, `INFO`.

**Luxmètre (en développement)** : `luxmetre` (bibliothèque « Adafruit VEML7700 Library », accepter « Adafruit BusIO »). Capteur VEML7700 (Adafruit 4162, Gotronic 36530) sur un port I2C du shield par le cordon Qwiic ↔ Grove SparkFun PRT15109 (Gotronic 49158) ; photocapteur externe optionnel en pont diviseur sur A0. Lignes `LX;lux;mV` (environ 2 par seconde en lumière normale, jusqu'à une toutes les 5 s dans le noir complet : réglage automatique du gain et du temps d'intégration), `LXE;message` si le capteur n'est pas détecté (le sketch du 22/12/2026 le détecte aussi en cours de mesure et relance le capteur au rebranchement). Boîtier v3 du 22/12/2026 aux cotes officielles de la carte et de la puce.

**Photomètre — loi de Malus (en développement)** : `photometre` (aucune bibliothèque). Grove Light Sensor v1.2 sur A0, mesure relative (0 à 1023) moyennée sur 64 lectures. Lignes `L;valeur_CAN;mV` environ 5 fois par seconde. Page : loi de Malus (θ₀ ajusté par moindres carrés), loi en 1/d², suivi I(t).

## Licence

© 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut.

- **Code** (application web, sketchs Arduino, lanceur, scripts des boîtiers) : **GNU GPL v3 ou version ultérieure**, texte dans [`LICENSE`](LICENSE).
- **Documents et modèles 3D** (notice, fiches, plans, schémas, STL) : **Creative Commons BY-NC-SA 4.0**, texte dans [`LICENSE-CC-BY-NC-SA-4.0.txt`](LICENSE-CC-BY-NC-SA-4.0.txt).
- Spectrophotomètre écrit d'après le « Mini spectro » de Stéphane Laurent et Sylvie Bernard-Villain (lycée Valin, La Rochelle). Détail, bibliothèques tierces et absence de garantie : [`LICENCE.md`](LICENCE.md).
