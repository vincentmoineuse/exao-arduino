// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : luxmètre (éclairement en lux) + entrée pour un photocapteur à étudier
  EN COURS DE DÉVELOPPEMENT — version du 22/12/2026, vérifiée avec le code de la bibliothèque Adafruit
  (capteur commandé, pas encore testé au labo)
  Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse

  Matériel : Arduino Uno + Grove Base Shield (interrupteur VCC sur 5 V)
    - Capteur de lumière VEML7700 (Adafruit 4162, Gotronic code 36530), adresse I2C 0x10,
      sur un port I2C du shield avec le cordon Qwiic/Stemma <-> Grove SparkFun PRT15109 (Gotronic 49158)
      (sans shield : VIN -> 5V, GND, SDA -> A4, SCL -> A5).
      Plage : 0 à environ 120 000 lux (plein soleil), réponse proche de celle de l'œil.
    - (facultatif) photocapteur étudié par les élèves sur A0, dans un pont diviseur :
      +5 V -> photocapteur (photorésistance…) -> A0 -> résistance fixe Rs (ex. 10 kΩ) -> GND.
      L'appli calcule R du photocapteur à partir de U(A0) et de Rs.
  Bibliothèque à installer : « Adafruit VEML7700 Library » (accepter Adafruit BusIO), version 2.x.
  Compilé pour la Uno le 22/12/2026 (arduino-cli, bibliothèque 2.1.6).

  Liaison série 115200 bauds :
    LX;éclairement_lux;tension_A0_mV
    LXE;message            (capteur non détecté)
  Cadence : le gain et le temps d'intégration sont réglés automatiquement à chaque mesure
  (readLux(VEML_LUX_AUTO)) ; environ 2 lignes par seconde en lumière normale, jusqu'à une ligne
  toutes les 5 s environ dans le noir complet (temps d'intégration allongé jusqu'à 800 ms).
*/
#include <Wire.h>
#include <Adafruit_VEML7700.h>

Adafruit_VEML7700 veml;
bool initialise = false;                          // begin() ne doit être appelé qu'une fois (il réserve de la mémoire)
const uint8_t ADRESSE = 0x10;                     // adresse I2C fixe du VEML7700
const uint8_t PIN_A = A0;

bool capteurPresent() {                           // simple appel sur le bus I2C, sans rien réserver
  Wire.beginTransmission(ADRESSE);
  return Wire.endTransmission() == 0;
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
#if defined(WIRE_HAS_TIMEOUT)
  Wire.setWireTimeout(25000, true);               // câble arraché en pleine lecture : le bus I2C ne bloque pas la carte
#endif
}

long tensionA0() {                                // moyenne de 32 lectures, en mV (référence 5 V)
  long s = 0;
  for (uint8_t i = 0; i < 32; i++) s += analogRead(PIN_A);
  return (s * 5000L) / (32L * 1023L);
}

void loop() {
  if (!capteurPresent()) {                        // câble débranché ou mauvais port : on prévient l'appli
    Serial.println(F("LXE;capteur VEML7700 non detecte (cablage I2C ?)"));
    delay(2000);
    return;
  }
  if (!initialise) initialise = veml.begin();     // une seule fois, quand le capteur répond
  if (!initialise) { delay(500); return; }
  if (!veml.enabled()) veml.enable(true);         // capteur débranché puis rebranché : il redémarre à l'arrêt (fiche technique)
  float lux = veml.readLux(VEML_LUX_AUTO);        // gain et temps d'intégration réglés automatiquement
  if (!capteurPresent() || !veml.enabled()) return;   // débranché pendant la mesure : valeur fausse, non envoyée
  Serial.print(F("LX;")); Serial.print(lux, 1); Serial.print(';'); Serial.println(tensionA0());
  delay(250);
}
