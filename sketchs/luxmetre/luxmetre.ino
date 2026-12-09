// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : luxmètre (éclairement en lux) + entrée pour un photocapteur à étudier
  EN COURS DE DÉVELOPPEMENT (vérifié seulement en simulation, capteur pas encore au labo)
  Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse

  Matériel : Arduino Uno + Grove Base Shield
    - Capteur de lumière VEML7700 (Adafruit 4162, Gotronic code 36530) sur le port I2C du shield
      avec un câble Grove <-> STEMMA QT (sans shield : VIN -> 5V, GND, SDA -> A4, SCL -> A5).
      Plage : quelques lux à environ 120 000 lux (plein soleil), réponse proche de celle de l'œil.
    - (facultatif) photocapteur étudié par les élèves sur A0, dans un pont diviseur :
      +5 V -> photocapteur (photorésistance…) -> A0 -> résistance fixe Rs (ex. 10 kΩ) -> GND.
      L'appli calcule R du photocapteur à partir de U(A0) et de Rs.
  Bibliothèque à installer : « Adafruit VEML7700 » (accepter Adafruit BusIO).

  Liaison série 115200 bauds, 4 lignes par seconde :
    LX;éclairement_lux;tension_A0_mV
    LXE;message            (capteur non détecté)
*/
#include <Wire.h>
#include <Adafruit_VEML7700.h>

Adafruit_VEML7700 veml;
bool ok = false;
const uint8_t PIN_A = A0;

void setup() {
  Serial.begin(115200);
  ok = veml.begin();
}

long tensionA0() {                                // moyenne de 32 lectures, en mV (référence 5 V)
  long s = 0;
  for (uint8_t i = 0; i < 32; i++) s += analogRead(PIN_A);
  return (s * 5000L) / (32L * 1023L);
}

void loop() {
  if (!ok) {
    Serial.println(F("LXE;capteur VEML7700 non detecte (cablage I2C ?)"));
    delay(2000);
    ok = veml.begin();
    return;
  }
  float lux = veml.readLux(VEML_LUX_AUTO);        // gain et temps d'intégration réglés automatiquement
  Serial.print(F("LX;")); Serial.print(lux, 1); Serial.print(';'); Serial.println(tensionA0());
  delay(250);
}
