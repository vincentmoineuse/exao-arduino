// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : suivi de 1, 2 ou 3 températures en parallèle
  Laboratoire de sciences du lycée du Hainaut - Développé et créé par Vincent Moineuse TRF
  Matériel : Arduino Uno + Grove Base Shield
    - jusqu'à 3 sondes étanches Grove DS18B20 (Seeed 101990019), résistance de tirage intégrée
        sonde T1 -> connecteur Grove D2
        sonde T2 -> connecteur Grove D3
        sonde T3 -> connecteur Grove D4
    - (option) écran Grove LCD RGB Backlight 16x2 -> connecteur I2C (AVEC_LCD = 1)
  Bibliothèques à installer (gestionnaire de bibliothèques de l'IDE) :
    - "OneWire" (Paul Stoffregen)
    - "DallasTemperature" (Miles Burton)
    - "Grove - LCD RGB Backlight" (Seeed), seulement si AVEC_LCD = 1

  Principe : chaque DS18B20 mesure la température et la transmet en numérique (bus 1-Wire),
  résolution 0,0625 °C, précision ±0,5 °C entre -10 et +85 °C. Une sonde par connecteur :
  on peut brancher ou débrancher une sonde à tout moment, elle est détectée automatiquement.
  Liaison série 115200 bauds, une ligne par seconde environ :
    Arduino -> PC : "T;T1;T2;T3"   en °C, "NA" pour une sonde absente
*/
#define AVEC_LCD 0

#include <OneWire.h>
#include <DallasTemperature.h>
#if AVEC_LCD
#include <Wire.h>
#include "rgb_lcd.h"
rgb_lcd lcd;
#endif

const uint8_t NB = 3;
const uint8_t BROCHES[NB] = {2, 3, 4};

OneWire bus1(BROCHES[0]), bus2(BROCHES[1]), bus3(BROCHES[2]);
DallasTemperature capt[NB] = {DallasTemperature(&bus1), DallasTemperature(&bus2), DallasTemperature(&bus3)};
bool present[NB];

void detecter() {                       // (re)détecte les sondes branchées
  for (uint8_t i = 0; i < NB; i++) {
    if (!present[i]) {
      capt[i].begin();
      present[i] = capt[i].getDeviceCount() > 0;
      if (present[i]) {
        capt[i].setResolution(12);
        capt[i].setWaitForConversion(false);   // les 3 conversions se font en même temps
      }
    }
  }
}

void setup() {
  Serial.begin(115200);
  for (uint8_t i = 0; i < NB; i++) present[i] = false;
#if AVEC_LCD
  lcd.begin(16, 2);
  lcd.setRGB(0, 120, 255);
  lcd.print("Temperatures");
#endif
  detecter();
}

void loop() {
  detecter();
  for (uint8_t i = 0; i < NB; i++) if (present[i]) capt[i].requestTemperatures();
  delay(800);                            // durée d'une conversion 12 bits : 750 ms

  float t[NB];
  Serial.print("T");
  for (uint8_t i = 0; i < NB; i++) {
    t[i] = present[i] ? capt[i].getTempCByIndex(0) : DEVICE_DISCONNECTED_C;
    if (t[i] == DEVICE_DISCONNECTED_C) {   // sonde débranchée : elle sera recherchée au tour suivant
      present[i] = false;
      Serial.print(";NA");
    } else {
      Serial.print(';'); Serial.print(t[i], 2);
    }
  }
  Serial.println();

#if AVEC_LCD
  lcd.clear();
  for (uint8_t i = 0; i < NB; i++) {
    lcd.setCursor((i % 2) * 8, i / 2);
    lcd.print(i + 1); lcd.print(':');
    if (present[i] && t[i] != DEVICE_DISCONNECTED_C) lcd.print(t[i], 1); else lcd.print("--");
  }
#endif
  delay(150);
}
