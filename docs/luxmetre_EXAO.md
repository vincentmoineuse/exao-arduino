# Luxmètre EXAO (VEML7700) — dossier de référence

**État au 24/12/2026 : en développement, prêt pour le test au labo.**

- **Capteur** : commandé chez Gotronic le 20/12/2026.
- **Boîtier v4** : il reprend les cotes officielles de la carte (Adafruit) et de la puce (Vishay). Il n'est pas encore imprimé. **Prendre le couvercle v4** : dans la v2 la puce touchait le plastique ; dans la v3 la fenêtre conique sortait très mal à l'impression. La base n'a pas changé.
- **Sketch `luxmetre`** : corrigé, vérifié avec le vrai code de la bibliothèque Adafruit (simulation sur PC) et **compilé pour la Uno**.
- **Page Luxmètre de l'appli (v42)** : corrigée pour la faible lumière et testée.

## 1. Matériel

| Élément | Référence | Code Gotronic | Prix TTC (20/12/2026) |
|---|---|---|---|
| Capteur de lumière VEML7700 (I2C, adresse 0x10, 0 à ~120 000 lux, 16 bits) | Adafruit 4162, version STEMMA QT | 36530 | 6,60 € |
| Cordon Qwiic / STEMMA QT ↔ Grove, 100 mm (noir GND, rouge 5 V, bleu SDA, jaune SCL) | SparkFun PRT15109 | 49158 | 2,50 € |
| Option photocapteur : câble Grove → 4 contacts femelles, 30 cm (lot de 5) | Seeed 110990028 | 31424 | 4,20 € le lot |
| Option photocapteur : photorésistance + résistance 10 kΩ | stock du labo | — | — |
| Arduino Uno + Grove Base Shield, câble USB | déjà au labo | — | — |
| Boîtier 2 pièces + cerclage ≈ 64,3 × 45,3 mm intérieur | PLA, imprimé au labo | — | ≈ 2 € |

Coût du luxmètre seul : environ **9,10 €** de capteur et de cordon. Avec la base Arduino, le boîtier complet revient à environ **42,80 €**.

**Pour comparaison** : le luxmètre Jeulin 482102 coûte 146 €.

### Comparaison Grove / équivalent

| Critère | Grove Digital Light Sensor (TSL2561, Seeed 101020030) | Adafruit VEML7700 (retenu) |
|---|---|---|
| Plage | 0,1 à 40 000 lux | 0 à ~120 000 lux (plein soleil) |
| Réponse | 2 photodiodes (visible + IR), lux calculé | filtre proche de la sensibilité de l'œil, lux direct |
| Connexion | Grove direct (I2C) | cordon Qwiic ↔ Grove PRT15109 (I2C) |
| Prix | ~10 à 12 € | 6,60 € + cordon 2,50 € |
| Usage TP | éclairage des postes, E = f(d) | idem + mesures en extérieur (sous-bois, plein soleil, ombre portée) |

## 2. La carte Adafruit 4162 (cotes officielles)

Les cotes viennent du fichier de fabrication Adafruit `Adafruit VEML7700 STEMMA QT.brd`, du dépôt GitHub adafruit/Adafruit-VEML7700-PCB. C'est la version vendue depuis avril 2022.

| Cote | Valeur |
|---|---|
| Carte | 25,40 × 17,78 × 1,6 mm (1,00 × 0,70 pouce) |
| Trous de fixation | 4 × Ø 2,5 mm aux coins, entraxes 20,32 × 12,70 mm, pastille Ø 3,2, zone libre Ø 4 |
| Puce VEML7700 | 6,8 × 2,35 × 1,0 mm. **Centrée en longueur mais décalée de 4,83 mm en largeur**, vers le bord opposé à la rangée de 5 trous VIN 3Vo GND SCL SDA |
| Connecteurs STEMMA QT | 2 (JST SH 4 broches, 6,1 × 4,25 × 2,9 mm), un à chaque petit côté, centrés en largeur |
| LED verte « on » | à 2,2 mm d'un trou de fixation |

**Pourquoi une version 2 du boîtier** : la v1, dessinée avant la commande, supposait la puce au centre de la carte. Avec la v1, la fenêtre aurait été à côté de la puce. Les collerettes des plots risquaient aussi de toucher la LED « on ».

**Pourquoi une version 3** : la v2 supposait une puce de 2,35 mm de large et 1,0 mm de haut. La fiche technique Vishay (doc. 84286) et la photo officielle de la carte montrent une puce montée « vue de dessus » : **6,8 × 3,0 mm au sol et 2,35 mm de haut**. Avec 1,3 mm d'espace sous le couvercle v2, la puce butait contre le plastique et la carte ne se posait pas à plat. La zone sensible est aussi à 0,45 mm du centre de la puce : la fenêtre est recentrée dessus.

**Pourquoi une version 4** : le couvercle s'imprime face extérieure sur le plateau, et le cône de la v3 était un surplomb à 20° de l'horizontale (204 mm²), donc mal imprimé. La v4 le remplace par un trou droit, sans aucun surplomb. L'ouverture de 70° est conservée parce que la carte est remontée de 0,5 mm.

**Attention aux revendeurs** : certains annoncent 16,6 × 16,5 mm pour cette carte. Ce sont les dimensions de l'ancienne version, sans connecteur STEMMA QT.

## 3. Boîtier v4 (24/12/2026)

- **Dimensions** : 120,8 × 63,8 × 44,8 mm, couvercle compris. Même partie Arduino que les autres boîtiers.
- **Base** (`boitier_luxmetre_base.stl`) : un passe-câble de 13 × 7,6 mm, dans la paroi du bout, laisse sortir le câble Grove du photocapteur externe (port A0).
- **Couvercle** (`boitier_luxmetre_couvercle.stl`) : à imprimer face extérieure sur le plateau.
  - 4 plots portent la carte : ergots Ø 2,1 mm, collerettes Ø 3,8 mm × 0,8 mm de haut.
  - Une goutte de colle chaude sur chaque ergot suffit à tenir la carte.
- **Ouverture unique à bords droits** :
  - un trou Ø 12 mm **centré sur la zone sensible**, à 4,4 mm du centre de la carte. La zone sensible est à 2,2 mm sous la face extérieure : la lumière arrive jusqu'à environ 70° d'incidence, ce qui est nécessaire pour la loi E = E₀·cos θ ;
  - une fente de 7,3 mm de large, réunie au trou, pour les composants et les deux connecteurs STEMMA QT. Elle est prolongée côté Arduino pour la fiche du cordon.
  - Le dessus de la puce est à 0,85 mm sous la face, celui des connecteurs à 0,2 mm.
- **Aucun surplomb** : couvercle imprimable sans support. Rien à noircir.
- **Contrôles faits** :
  - aucune collision entre le boîtier et la carte Uno, le shield, le connecteur USB, la carte VEML7700, sa puce, ses composants (LED, résistances, condensateurs, régulateur, transistor), ses connecteurs et la fiche ;
  - des tirs de rayons depuis la zone sensible, dans 72 directions, passent tous jusqu'à 68° d'incidence. À 75°, ils sont tous bloqués.
- **Fichiers** :
  - `apercu_luxmetre.png` : coupes ;
  - `plan_luxmetre.png` : plan du couvercle ;
  - `fenetre_luxmetre.png` : alignement fenêtre / puce ;
  - `boitier_luxmetre.py` et `boitiers_capteurs.py` : script de génération (Python, trimesh). Les versions précédentes sont gardées (`boitier_luxmetre_v1.py` à `_v3.py`).

### Montage

1. Visser l'Arduino sur les 4 plots de la base, monter le shield et mettre l'interrupteur VCC sur **5 V**.
2. Poser la carte VEML7700 **puce vers le couvercle** sur les 4 ergots. **La puce doit se voir dans la fenêtre.** Si la carte est retournée, la puce est décalée de 9,7 mm et cachée.
   - Repère : la rangée de 5 trous VIN…SDA est du côté opposé à la fenêtre.
3. Fixer la carte par une goutte de colle chaude sur chaque ergot.
4. Brancher le cordon PRT15109 entre le connecteur STEMMA QT côté Arduino et un port **I2C** du shield.
5. **Option photocapteur** : câble Grove → contacts femelles sur **A0**, avec 5 V → photorésistance → A0 → 10 kΩ → GND. Le câble sort par le passe-câble.
6. Fermer avec le cerclage.

Ne pas poser de film ni de vitre sur la fenêtre : cela fausserait la mesure. Un peu de lumière parasite peut entrer par les lumières des connecteurs : si les valeurs dans le noir semblent trop fortes, les couvrir d'un adhésif noir.

## 4. Sketch `luxmetre` (version du 22/12/2026)

**Bibliothèque** : « Adafruit VEML7700 Library » (c'est son nom exact dans le gestionnaire de bibliothèques) version 2.x, en acceptant Adafruit BusIO. L'API a été vérifiée sur la version 2.1.6 : `begin(TwoWire*)` et `readLux(VEML_LUX_AUTO)`.

**Liaison série à 115 200 bauds** :
- `LX;éclairement_lux;tension_A0_mV` : une mesure ;
- `LXE;capteur VEML7700 non detecte (cablage I2C ?)` : capteur absent ou débranché.

**Cadence** : le gain et le temps d'intégration sont réglés automatiquement à chaque mesure.
- Environ **2 lignes par seconde** en lumière normale.
- Jusqu'à **une ligne toutes les 5 s environ dans le noir complet**. La bibliothèque attend deux fois le temps d'intégration, qui peut monter à 800 ms.

**Corrections du 21/12/2026** (trouvées en lisant le code de la bibliothèque, puis confirmées en simulation) :

| Situation | Ancien sketch | Nouveau sketch |
|---|---|---|
| Capteur absent au démarrage | `begin()` rappelé toutes les 2 s, et chaque appel réserve de la mémoire sans la rendre : la Uno (2 Ko de RAM) finit par planter | test de présence sur le bus I2C ; `begin()` appelé **une seule fois**, quand le capteur répond |
| Capteur débranché pendant la mesure | valeurs absurdes (~3·10¹² lux) | message `LXE`, puis reprise automatique au rebranchement |
| Lumière normale, faible ou forte | mesures correctes | identique |

**Correction du 22/12/2026** : après une coupure d'alimentation, le VEML7700 redémarre à l'arrêt (fiche technique : bit « shutdown » à 1). Débranché puis rebranché, il répondait donc, mais le sketch du 21/12 affichait 0 lux sans fin. Le sketch le remet en marche, et n'envoie pas la mesure en cours au moment du débranchement. Vérifié en simulation : 0 lux avant, valeur correcte après.

**Méthode de vérification** :
- le vrai code de la bibliothèque (Adafruit_VEML7700 2.1.6 et Adafruit_BusIO) a été compilé sur PC avec un VEML7700 simulé, pour tester le comportement ;
- **compilation pour la Uno réussie le 22/12/2026** (arduino-cli, cœur arduino:avr 1.8.8) : 10 598 octets de programme (32 %), 525 octets de RAM (25 %). `begin()` réserve en plus une centaine d'octets une seule fois ; il reste environ 1,5 Ko libre.

**Aux forts éclairements**, au-dessus d'environ 1 000 lux, la bibliothèque applique la correction de non-linéarité de Vishay (note d'application 84323). **À comparer avec le luxmètre du labo** lors du premier test.

## 5. Page Luxmètre de l'appli (v42)

**Fonctions** :
- éclairement lissé sur 1 s, min / max ;
- 6 relevés :
  - postes de travail (NF EN 12464-1 : 300 / 500 / 750 lux) ;
  - E = f(d) en 1/d², avec l'intensité I en cd et l'exposant en log-log ;
  - E = f(θ), loi en cos θ ;
  - transmission T % ;
  - étalonnage d'un photocapteur (U ou R en fonction de E) ;
  - suivi E(t) ;
- export CSV et compte rendu.

**Correction v41** : dans le noir, s'il n'y a pas de ligne dans la dernière seconde, la page prend la dernière ligne reçue depuis moins de 7 s (5 s dans la v41). Avant, un relevé en faible lumière affichait « Aucune mesure reçue » à tort. Testé : une ligne toutes les 3,5 s est bien relevée.

## 6. Tests à faire au labo

1. **Mise en service** : téléverser le sketch, ouvrir la page Luxmètre, vérifier « boîtier détecté : Luxmètre ». Débrancher puis rebrancher le cordon : le message d'erreur doit apparaître, puis les mesures reprendre.
2. **Comparaison avec le luxmètre du labo**, à plusieurs niveaux : pénombre, salle, lampe proche, extérieur.
3. **E = f(d)** : petite lampe sans réflecteur, salle sombre, distances de 20 à 80 cm. On attend un exposant proche de −2.
4. **E = f(θ)** : boîtier incliné de 0 à 65° (la fenêtre coupe la lumière vers 70°). On attend une droite E = E₀·cos θ.
5. **Option photocapteur** : relevé R = f(E).
6. **Photos** du boîtier monté, pour la fiche de la notice (page 18).
