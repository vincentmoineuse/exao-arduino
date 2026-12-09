// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : intensité sonore (Grove Loudness Sensor, Seeed 101020063)
  Matériel : Arduino Uno + Grove Base Shield
    - Grove Loudness Sensor -> connecteur Grove A0
    - (option) écran Grove LCD RGB Backlight 16x2 -> connecteur I2C (AVEC_LCD = 1)

  Principe : le module (micro électret + amplificateur LM2904) délivre déjà l'ENVELOPPE du son :
  une tension positive, d'autant plus grande que le son est fort (0 à 1023 sur A0).
  On en fait la moyenne sur 0,1 s (environ 900 lectures) ; l'interface retire la valeur mesurée
  dans le silence puis calcule  L = 20 log10(amplitude) + constante d'étalonnage (sonomètre).
  Le potentiomètre du module règle le gain : la valeur maximale doit rester sous ~1000.
  Liaison série 115200 bauds, une ligne toutes les 0,1 s environ :
    Arduino -> PC : "S;moyenne;max;min"   (unités du CAN, 0..1023)
*/
#define AVEC_LCD 0

#if AVEC_LCD
#include <Wire.h>
#include "rgb_lcd.h"
rgb_lcd lcd;
#endif

const uint8_t PIN_MIC = A0;
const unsigned long FENETRE_MS = 100;

void setup() {
  Serial.begin(115200);
#if AVEC_LCD
  lcd.begin(16, 2);
  lcd.setRGB(0, 120, 255);
  lcd.print("Intensite sonore");
#endif
  delay(500);
}

void loop() {
  uint32_t somme = 0;
  uint16_t n = 0, mn = 1023, mx = 0;
  unsigned long t0 = millis();
  while (millis() - t0 < FENETRE_MS) {
    uint16_t v = analogRead(PIN_MIC);
    somme += v; n++;
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  float moy = somme / (float)n;

  Serial.print("S;"); Serial.print(moy, 2); Serial.print(';');
  Serial.print(mx); Serial.print(';'); Serial.println(mn);

#if AVEC_LCD
  lcd.clear();
  lcd.print("env="); lcd.print(moy, 1);
  lcd.setCursor(0, 1);
  lcd.print("max="); lcd.print(mx);
#endif
}
