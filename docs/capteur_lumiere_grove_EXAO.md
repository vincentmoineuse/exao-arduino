# Capteur Grove Light Sensor v1.2 — intérêt pour le projet EXAO Arduino

Laboratoire de physique chimie du lycée du Hainaut — développé par Vincent Moineuse, TRF
Discussion du 09/12/2026

## Le capteur

- Seeed **Grove – Light Sensor v1.2** (carte 20 × 20 mm, 2 trous de fixation sur les petits côtés).
- Élément photosensible (lentille « LIGHT ») + amplificateur **LM358** monté en suiveur.
- Sortie **analogique 0–5 V** sur SIG, croissante avec la lumière. Se branche sur un port **A0 à A3** du Grove Base Shield ; lecture par `analogRead()` (0 à 1023).
- Mesure **relative** :
  - pas de lux, pas d'étalonnage ;
  - réponse non linéaire ;
  - sature vite (plein soleil, lampe proche) ;
  - ne distingue pas les couleurs ;
  - réponse lente (quelques dizaines de ms), insensible au scintillement à 100 Hz.

## Comparaison

| | Capteur Grove | Luxmètre | AS7341 (spectro EXAO) |
|---|---|---|---|
| Valeur absolue (lux) | non | **oui, étalonnée** | non |
| Mesure relative (1/d², Malus, I(t)) | **suffisant** | oui | oui, en mieux (canal « clear », 16 bits) |
| Couleur, spectre, λmax | non | non | **oui, 8 longueurs d'onde** |
| Beer-Lambert | possible avec une LED de couleur, moins précis (10 bits, non linéaire) | non | **oui** |
| Prix | ≈ 5 € (déjà au labo) | — | ≈ 18,50 € (Gotronic 37256) |

## Usages possibles dans le projet

- **Bons**
  - loi de l'inverse du carré de la distance : I = f(d), modélisation en 1/d² ;
  - loi de Malus : I = f(θ) avec deux polariseurs, modélisation en cos²θ ;
  - colorimètre économique à une seule longueur d'onde : LED de couleur choisie selon la solution, A = log(I₀/I), à garder sous A ≈ 1 ; Beer-Lambert et cinétique de décoloration.
- **Moyens** : suivi lent de l'éclairement (photosynthèse en SVT, éclairement d'une salle), détection d'un passage lent (pendule ≈ 1 s).
- **À éviter** : chronométrages rapides (chute libre, vitesses), mesures en lux, spectres. Pour détecter des passages, le capteur IR réflectif du tachymètre est plus adapté.

## Recommandation

- **AS7341** pour le spectro et tout ce qui touche à la couleur et à l'absorbance. Son canal « clear » peut aussi servir de photomètre.
- **Capteur Grove** seulement pour un éventuel petit module « photomètre » d'optique (1/d², Malus) en plusieurs exemplaires, puisqu'il est déjà au labo.
- Sinon, inutile de le développer.

## Si on développe le module « photomètre » (non commencé)

- **Sketch** : lecture analogique moyennée sur A0, ligne série du type `L;valeur;tension`, 115200 bauds, `AVEC_LCD 0`.
- **Page de l'appli EXAO** :
  - suivi I(t) ;
  - I = f(d) avec modélisation en 1/d² ;
  - I = f(θ) avec modélisation en cos² ;
  - option colorimètre (blanc puis absorbance), sur le principe du spectro.
- **Boîtier** : base Arduino commune et fenêtre pour la lentille. Même support que le capteur IR du tachymètre : carte 20 × 20 mm, trous sur les petits côtés.

> **Suite (09/12/2026, discussion Appli EXAO)** : module « photomètre » développé (en développement) — sketch `photometre`, page « Photomètre — loi de Malus » (Malus, 1/d², I(t) ; l'option colorimètre n'est pas faite), boîtier `9_photometre (en developpement)`.
