# Licences du projet EXAO Arduino

© 2026 Vincent Moineuse, technicien de recherche et formation — laboratoire de physique-chimie, cité scolaire du Hainaut (Valenciennes).

Le projet est diffusé sous **deux licences libres**, selon la nature des fichiers.

## 1. Code : GNU GPL v3 (ou version ultérieure)

Fichiers concernés : l'application web (`index.html`, `app.js`, `app.css`, `sw.js`, `serial-polyfill.js`, `vitesse_son.html`, `manifest.webmanifest`), les programmes Arduino (`sketchs/`), le lanceur de la clé USB et les scripts de génération des boîtiers.

Texte complet : fichier [`LICENSE`](LICENSE).

En pratique : chacun peut utiliser, étudier, modifier et redistribuer le code, y compris une version modifiée, **à condition** de la redistribuer sous la même licence GPL, avec son code source et la mention de l'auteur d'origine.

## 2. Documents et modèles 3D : Creative Commons BY-NC-SA 4.0

Fichiers concernés : la notice (`docs/notice_exao_arduino_v2.pdf`), les fiches et documents de `docs/`, les plans, schémas et images, les fichiers STL et 3MF des boîtiers.

Texte complet : fichier [`LICENSE-CC-BY-NC-SA-4.0.txt`](LICENSE-CC-BY-NC-SA-4.0.txt) — résumé : https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr

En pratique :
- **BY (attribution)** : citer l'auteur (« Vincent Moineuse, lycée du Hainaut ») et indiquer les modifications ;
- **NC (pas d'utilisation commerciale)** : ni vente des documents ni vente des boîtiers imprimés ;
- **SA (partage dans les mêmes conditions)** : une version modifiée est diffusée sous la même licence.

L'usage dans les établissements scolaires (impression des boîtiers, photocopie de la notice, adaptation des fiches) est libre.

## 3. Travaux et composants d'autres auteurs

- **Spectrophotomètre** : sketchs `spectro_as7341` et `spectro_as7262` écrits d'après le « Mini spectro » (v1 AS7262, v2 AS7341) de **Stéphane Laurent** (professeur de physique-chimie) et **Sylvie Bernard-Villain** (technicienne de laboratoire), lycée Valin, La Rochelle : même capteur et mêmes réglages de mesure. Le code et le boîtier ont été réécrits pour ce projet. Les auteurs n'indiquent pas de licence pour leurs fichiers : la présente licence ne s'applique pas à leurs travaux d'origine.
- **Bibliothèques Arduino** (installées séparément, non incluses dans le dépôt) : chacune garde sa propre licence — Adafruit AS7341, Adafruit VEML7700 et Adafruit BusIO (BSD), SparkFun AS726X (licence SparkFun, code ouvert), DallasTemperature (LGPL 2.1), OneWire (licence de type MIT), Grove LCD RGB Backlight (MIT).
- **html2canvas 1.4.1** (Niklas von Hertzen, licence MIT, fichier `lib/html2canvas.min.js` et sa licence `lib/html2canvas.LICENSE.txt`) : sert à l'enregistrement direct du compte rendu en PDF. La licence MIT est compatible avec la GPL v3.
- **Marques** : Arduino, Grove, Seeed Studio, Adafruit, Jeulin, Foxy et Sysam sont des marques de leurs propriétaires respectifs ; leur citation n'implique aucun partenariat.

## 4. Absence de garantie

Le matériel et le logiciel sont fournis « tels quels », sans garantie (article 15 de la GPL ; section 5 de la licence CC). Les montages fonctionnent en très basse tension uniquement : ne jamais relier un boîtier au secteur.
