// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : mesure de pression (capteur Jeulin réf. 276971, puce MPX5700AP)
  Laboratoire de sciences du lycée du Hainaut - Développé et créé par Vincent Moineuse TRF
  Matériel : Arduino Uno + Grove Base Shield
    - Capteur de pression (sortie analogique) -> connecteur Grove A0
    - (option) écran Grove LCD RGB Backlight 16x2 -> connecteur I2C
  Bibliothèque (seulement si AVEC_LCD = 1) : "Grove - LCD RGB Backlight" (Seeed)

  Principe : la tension de sortie du MPX5700AP est proportionnelle à la pression absolue
  (15 à 700 kPa) :  Vout/Vs = 0,0012858 * P(kPa) + 0,04
  Avec le CAN 10 bits (a = 1023 * Vout/Vs, alimentation 5 V) :
      P(kPa) = (a/1023 - 0,04) / 0,0012858
  Un pas du CAN vaut environ 0,76 kPa (7,6 hPa) : moyenne de 32 lectures.
  La précision absolue du capteur est de l'ordre de +/- 2,5 % de l'étendue de mesure :
  l'interface permet donc un étalonnage à l'air libre (pression atmosphérique connue).
  Liaison série 115200 bauds, une ligne toutes les 300 ms :
    Arduino -> PC : "P;pression_kPa;valeur_CAN"
*/
#define AVEC_LCD 0

#if AVEC_LCD
#include <Wire.h>
#include "rgb_lcd.h"
rgb_lcd lcd;
#endif

const uint8_t PIN_P = A0;
const uint8_t N_ECH = 32;

void setup() {
  Serial.begin(115200);
#if AVEC_LCD
  lcd.begin(16, 2);
  lcd.setRGB(0, 120, 255);
  lcd.print("Pression");
#endif
  delay(500);
}

void loop() {
  uint32_t somme = 0;
  for (uint8_t i = 0; i < N_ECH; i++) {
    somme += analogRead(PIN_P);
    delay(2);
  }
  float a = somme / (float)N_ECH;
  float P = (a / 1023.0 - 0.04) / 0.0012858;    // kPa

  Serial.print("P;"); Serial.print(P, 2); Serial.print(';'); Serial.println(a, 2);

#if AVEC_LCD
  lcd.clear();
  lcd.print("P = "); lcd.print(P * 10.0, 0); lcd.print(" hPa");
#endif
  delay(200);
}
