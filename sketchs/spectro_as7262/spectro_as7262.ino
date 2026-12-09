// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : mini-spectrophotomètre — variante capteur AS7262, 6 longueurs d'onde (450, 500, 550, 570, 600, 650 nm)
  EN COURS DE DÉVELOPPEMENT (vérifié seulement en simulation)
  Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse
  D'après le « Mini spectro » AS7262 de Stéphane Laurent (lycée Valin) : même bibliothèque, temps
  d'intégration 255, valeurs « calibrées » du capteur, LED blanche en MLI sur D3 avec étalonnage automatique.
  Même boîtier, même câblage et même protocole que spectro_as7341 : l'appli EXAO reconnaît le capteur
  au nombre de canaux. Le capteur AS7341 (8 canaux) reste conseillé.

  Matériel : Arduino Uno (+ Grove Base Shield facultatif)
    - Carte AS7262 en I2C (SparkFun SEN-14347 ou équivalent ; Qwiic : câble Grove <-> Qwiic sur le port I2C,
      sinon 3V3/5V selon la carte, GND, SDA -> A4, SCL -> A5). Ne pas utiliser la LED de la carte.
    - LED blanche 5 mm + résistance 150 ohms sur D3, comme le boîtier AS7341.
  Bibliothèque : « SparkFun AS726X » (gestionnaire de bibliothèques).

  Liaison série 115200 bauds :
    Arduino -> PC : "SP;gain;sat;V450;B500;G550;Y570;O600;R650"    (valeurs calibrées nettes, LED - noir)
                    "SPI;gain;temps_integration_ms;led;mli;AS7262"
                    "SPE;message"
    PC -> Arduino : "AUTO", "G0".."G3" (x1 x3,7 x16 x64), "P1".."P255", "L1", "L0", "INFO"
*/
#define AVEC_LCD 0            // pas d'écran sur ce boîtier
#include <Wire.h>
#include "AS726X.h"

const uint8_t PIN_LED = 3;
const uint8_t T_INTEG = 255;  // comme au lycée Valin : 255 x 2,8 ms = 714 ms
const float GAINS[4] = { 1, 3.7, 16, 64 };
const float PLEIN = 65535.0;

AS726X capteur;
bool capteurOK = false, ledOn = true;
uint8_t iGain = 3, mli = 40;
String cmd;
uint16_t brutMax = 0;   // plus forte valeur brute de la dernière lecture

void led(bool on) { analogWrite(PIN_LED, on ? mli : 0); delay(on ? 30 : 5); }

void info() {
  Serial.print(F("SPI;")); Serial.print(GAINS[iGain], 1); Serial.print(';'); Serial.print(T_INTEG * 2.8, 0);
  Serial.print(';'); Serial.print(ledOn ? 1 : 0); Serial.print(';'); Serial.print(mli); Serial.println(F(";AS7262"));
}

// une mesure des 6 canaux : valeurs calibrées, saturation testée sur les valeurs brutes
void lire(float v[6], bool &sat) {
  capteur.takeMeasurements();
  uint16_t brut[6] = { (uint16_t)capteur.getViolet(), (uint16_t)capteur.getBlue(), (uint16_t)capteur.getGreen(),
                       (uint16_t)capteur.getYellow(), (uint16_t)capteur.getOrange(), (uint16_t)capteur.getRed() };
  v[0] = capteur.getCalibratedViolet(); v[1] = capteur.getCalibratedBlue();   v[2] = capteur.getCalibratedGreen();
  v[3] = capteur.getCalibratedYellow(); v[4] = capteur.getCalibratedOrange(); v[5] = capteur.getCalibratedRed();
  for (uint8_t i = 0; i < 6; i++) if (brut[i] >= 0.98 * PLEIN) sat = true;
  brutMax = 0; for (uint8_t i = 0; i < 6; i++) if (brut[i] > brutMax) brutMax = brut[i];
}

float maxBrut(bool &sat) { float v[6]; sat = false; led(true); lire(v, sat); return brutMax; }

void etalonner() {
  for (uint8_t essai = 0; essai < 4; essai++) {
    capteur.setGain(iGain);
    bool sat;
    if (!ledOn) {
      float v[6]; sat = false; lire(v, sat);
      if ((sat || brutMax > 0.8 * PLEIN) && iGain > 0) { iGain--; continue; }
      if (brutMax < 0.3 * PLEIN && iGain < 3) { iGain++; continue; }
      break;
    }
    mli = 255; float m = maxBrut(sat);
    if (m < 0.5 * PLEIN && !sat) { if (iGain < 3) { iGain++; continue; } break; }
    mli = 1; m = maxBrut(sat);
    if (sat || m > 0.8 * PLEIN) { if (iGain > 0) { iGain--; continue; } break; }
    uint8_t lo = 1, hi = 255;
    while (hi - lo > 1) { mli = (lo + hi) / 2; m = maxBrut(sat); if (sat || m > 0.65 * PLEIN) hi = mli; else lo = mli; }
    mli = lo; break;
  }
  if (ledOn) led(false);
  capteur.setGain(iGain);
}

void traiter(String c) {
  c.trim(); c.toUpperCase();
  if (c == "AUTO") etalonner();
  else if (c.startsWith("G") && c.length() > 1) { int g = c.substring(1).toInt(); if (g >= 0 && g <= 3) { iGain = g; capteur.setGain(iGain); } }
  else if (c.startsWith("P") && c.length() > 1) { int p = c.substring(1).toInt(); if (p >= 1 && p <= 255) mli = p; }
  else if (c == "L1") ledOn = true;
  else if (c == "L0") { ledOn = false; led(false); }
  else if (c != "INFO") return;
  info();
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT); led(false);
  Wire.begin();
  capteurOK = capteur.begin(Wire, iGain, 3);
  if (capteurOK) { capteur.setIntegrationTime(T_INTEG); etalonner(); }
  info();
}

void loop() {
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\n' || ch == '\r') { if (cmd.length()) traiter(cmd); cmd = ""; }
    else if (cmd.length() < 20) cmd += ch;
  }
  if (!capteurOK) {
    Serial.println(F("SPE;capteur AS7262 non detecte (cablage I2C ?)"));
    delay(2000); capteurOK = capteur.begin(Wire, iGain, 3);
    if (capteurOK) { capteur.setIntegrationTime(T_INTEG); info(); }
    return;
  }
  float noir[6] = { 0 }, v[6]; bool sat = false, s0 = false;
  if (ledOn) { led(false); lire(noir, s0); led(true); }
  lire(v, sat);
  if (ledOn) led(false);
  Serial.print(F("SP;")); Serial.print(GAINS[iGain], 1); Serial.print(';'); Serial.print(sat ? 1 : 0);
  for (uint8_t i = 0; i < 6; i++) { Serial.print(';'); Serial.print(v[i] - noir[i], 2); }
  Serial.println();
}
