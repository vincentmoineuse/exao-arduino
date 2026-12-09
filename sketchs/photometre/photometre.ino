// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/* photometre.ino — boîtier Photomètre de l'appli EXAO (loi de Malus, loi en 1/d², suivi I(t))
   Laboratoire de physique-chimie du lycée du Hainaut — développé par Vincent Moineuse, TRF

   Matériel : Arduino Uno + Grove Base Shield
     - Grove Light Sensor v1.2 (Seeed, élément photosensible + ampli LM358 en suiveur), sortie analogique
       0 à 5 V croissante avec la lumière, sur le port A0 du shield.
   Aucune bibliothèque à installer.

   Mesure RELATIVE (pas de lux) : l'appli travaille en « unités CAN » (0 à 1023), après soustraction du noir.
   Chaque valeur est la moyenne de 64 lectures (environ 7 ms) : bruit réduit, réponse rapide.

   Liaison série 115200 bauds, environ 5 lignes par seconde :
     Arduino -> PC : "L;valeur_CAN;tension_mV"   (valeur moyenne, 0 à 1023, avec une décimale)
*/
#define AVEC_LCD 0            // pas d'écran sur ce boîtier
const uint8_t PIN_CAPTEUR = A0;
const uint8_t N_MOY = 64;

void setup() {
  Serial.begin(115200);
  analogRead(PIN_CAPTEUR);    // première conversion ignorée
}

void loop() {
  long somme = 0;
  for (uint8_t i = 0; i < N_MOY; i++) somme += analogRead(PIN_CAPTEUR);
  float can = somme / (float)N_MOY;
  long mV = lround(can * 5000.0 / 1023.0);
  Serial.print(F("L;")); Serial.print(can, 1); Serial.print(';'); Serial.println(mV);
  delay(200);
}
