// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : mini-spectrophotomètre (absorbance, Beer-Lambert, cinétique) — capteur AS7341, 8 longueurs d'onde
  EN COURS DE DÉVELOPPEMENT (vérifié seulement en simulation, capteur commandé le 20/12/2026)
  Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse
  D'après le « Mini spectro v2 » de Stéphane Laurent (lycée Valin, La Rochelle) : même capteur, mêmes réglages
  (ATIME 99, ASTEP 999, gain x256), même LED blanche pilotée en MLI sur D3 avec étalonnage automatique
  de son intensité. Différences : pas d'écran, mesure en continu pour l'appli EXAO, soustraction du noir.

  Matériel : Arduino Uno (avec ou sans Grove Base Shield)
    - Capteur spectral Adafruit AS7341 (ADA4698, Gotronic 37256), I2C :
        avec shield : connecteur Grove « I2C » + câble Grove <-> STEMMA QT/Qwiic
        sans shield : VIN -> 5V, GND -> GND, SDA -> A4, SCL -> A5
    - LED blanche 5 mm (Gotronic L5WCN5) + résistance 150 ohms en série sur D3 (sortie MLI) :
        D3 -> résistance -> anode (patte longue) ; cathode (patte courte, méplat) -> GND
        (connecteur Grove D3 du shield : fil jaune = D3, fil noir = GND)
  Bibliothèque : « Adafruit AS7341 » (gestionnaire de bibliothèques, accepter « Adafruit BusIO »).

  Principe : 8 canaux étroits du visible (415, 445, 480, 515, 555, 590, 630, 680 nm) + « clear » et proche IR.
  À chaque mesure (environ 1,2 s) : lecture LED éteinte (lumière parasite), puis LED allumée ; on envoie la
  différence. L'appli calcule A = log(I0 / I) à partir du blanc qu'elle mémorise.
  Étalonnage (commande AUTO, envoyée par l'appli au moment du blanc, cuve de solvant en place) :
  comme au lycée Valin, l'intensité de la LED (MLI 1 à 255) est ajustée, ici pour que le canal le plus
  éclairé soit entre 50 et 80 % de la pleine échelle ; le gain ne change que si la LED n'y suffit pas.
  Ensuite LED et gain restent fixes : blanc et échantillons sont mesurés dans les mêmes conditions.

  Liaison série 115200 bauds :
    Arduino -> PC : "SP;gain;sat;F415;F445;F480;F515;F555;F590;F630;F680;CLEAR;NIR"   (comptes nets)
                    "SPI;gain;temps_integration_ms;led;mli;AS7341"   (au démarrage et après chaque commande)
                    "SPE;message"                                    (erreur : capteur absent…)
    PC -> Arduino : "AUTO"      étalonnage de la LED (et du gain si besoin)
                    "G0".."G10" gain imposé (x0,5 x1 x2 x4 x8 x16 x32 x64 x128 x256 x512)
                    "P1".."P255" intensité de la LED imposée (MLI)
                    "L1" / "L0" LED utilisée / éteinte (spectre d'une source extérieure)
                    "INFO"      renvoie la ligne SPI
*/
#define AVEC_LCD 0            // pas d'écran sur ce boîtier
#include <Wire.h>
#include <Adafruit_AS7341.h>

const uint8_t PIN_LED = 3;    // sortie MLI
const uint8_t ATIME = 99;     // réglages du lycée Valin : (99+1)(999+1) x 2,78 µs = 278 ms
const uint16_t ASTEP = 999;
const float PLEIN = 65535.0;  // pleine échelle (le compteur sature à 65535)
const float GAINS[11] = { 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512 };
const uint8_t ORDRE[10] = { 0, 1, 2, 3, 6, 7, 8, 9, 10, 11 };   // F1..F8, CLEAR, NIR dans le tampon readAllChannels

Adafruit_AS7341 as7341;
bool capteurOK = false, ledOn = true;
uint8_t iGain = 9;            // x256 comme au lycée Valin
uint8_t mli = 40;             // intensité de la LED (ajustée par AUTO)
String cmd;

void led(bool on) { analogWrite(PIN_LED, on ? mli : 0); delay(on ? 30 : 5); }
void appliquerGain() { as7341.setGain((as7341_gain_t)iGain); }

void info() {
  Serial.print(F("SPI;")); Serial.print(GAINS[iGain], 1); Serial.print(';');
  Serial.print((ATIME + 1.0) * (ASTEP + 1.0) * 0.00278, 0); Serial.print(';');
  Serial.print(ledOn ? 1 : 0); Serial.print(';'); Serial.print(mli); Serial.println(F(";AS7341"));
}

bool lire(float v[10], bool &sat) {
  uint16_t b[12];
  // lecture avec délai maximal : readAllChannels() attendrait sans fin un capteur débranché puis rebranché
  uint32_t t0 = millis();
  as7341.startReading();
  while (!as7341.checkReadingProgress()) { if (millis() - t0 > 2000) return false; delay(1); }
  Wire.beginTransmission(0x39); if (Wire.endTransmission() != 0) return false;   // capteur toujours présent ?
  as7341.getAllChannels(b);
  for (uint8_t i = 0; i < 10; i++) { v[i] = b[ORDRE[i]]; if (b[ORDRE[i]] >= 0.98 * PLEIN) sat = true; }
  return true;
}

// maximum des canaux F1..F8, LED allumée
float maxCanaux(bool &sat) {
  float v[10]; sat = false;
  led(true);
  if (!lire(v, sat)) return -1;
  float m = 0; for (uint8_t i = 0; i < 8; i++) if (v[i] > m) m = v[i];
  return m;
}

// mesure nette = LED allumée - LED éteinte ; la LED n'est allumée que pendant la lecture
bool mesurer(float net[10], bool &sat) {
  float noir[10] = { 0 };
  bool s0 = false; sat = false;
  if (ledOn) { led(false); if (!lire(noir, s0)) return false; led(true); }
  if (!lire(net, sat)) return false;
  if (ledOn) led(false);
  for (uint8_t i = 0; i < 10; i++) net[i] -= noir[i];
  return true;
}

// étalonnage : recherche par dichotomie de l'intensité LED donnant le canal le plus fort entre 50 et 80 %
void etalonner() {
  if (!ledOn) {                                   // source extérieure : seul le gain est réglable
    for (uint8_t k = 0; k < 12; k++) {
      appliquerGain(); bool sat; float v[10]; sat = false; if (!lire(v, sat)) return;
      float m = 0; for (uint8_t i = 0; i < 8; i++) if (v[i] > m) m = v[i];
      if ((sat || m > 0.8 * PLEIN) && iGain > 0) iGain--; else if (m < 0.3 * PLEIN && iGain < 10) iGain++; else break;
    }
    appliquerGain(); return;
  }
  for (uint8_t essai = 0; essai < 6; essai++) {
    appliquerGain();
    uint8_t lo = 1, hi = 255; bool sat;
    mli = 255; float m = maxCanaux(sat);
    if (m >= 0 && m < 0.5 * PLEIN && !sat) {       // même à fond la LED ne suffit pas : gain plus fort
      if (iGain < 10) { iGain++; continue; } break;
    }
    mli = 1; m = maxCanaux(sat);
    if (sat || m > 0.8 * PLEIN) {                  // même au minimum la LED sature : gain plus faible
      if (iGain > 0) { iGain--; continue; } break;
    }
    while (hi - lo > 1) {                          // dichotomie sur l'intensité de la LED
      mli = (lo + hi) / 2; m = maxCanaux(sat);
      if (sat || m > 0.65 * PLEIN) hi = mli; else lo = mli;
    }
    mli = lo; break;
  }
  led(false); appliquerGain();
}

void traiter(String c) {
  c.trim(); c.toUpperCase();
  if (c == "AUTO") etalonner();
  else if (c.startsWith("G") && c.length() > 1) { int g = c.substring(1).toInt(); if (g >= 0 && g <= 10) { iGain = g; appliquerGain(); } }
  else if (c.startsWith("P") && c.length() > 1) { int p = c.substring(1).toInt(); if (p >= 1 && p <= 255) mli = p; }
  else if (c == "L1") ledOn = true;
  else if (c == "L0") { ledOn = false; led(false); }
  else if (c != "INFO") return;
  info();
}

void demarrerCapteur() { as7341.setATIME(ATIME); as7341.setASTEP(ASTEP); appliquerGain(); }

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT); led(false);
  Wire.begin();
#if defined(WIRE_HAS_TIMEOUT)
  Wire.setWireTimeout(25000, true);     // câble arraché en pleine lecture : le bus I2C ne bloque pas la carte
#endif
  capteurOK = as7341.begin();
  if (capteurOK) { demarrerCapteur(); etalonner(); }   // étalonnage de départ (sans cuve, comme au lycée Valin)
  info();
}

void loop() {
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\n' || ch == '\r') { if (cmd.length()) traiter(cmd); cmd = ""; }
    else if (cmd.length() < 20) cmd += ch;
  }
  if (!capteurOK) {
    Serial.println(F("SPE;capteur AS7341 non detecte (cablage I2C ?)"));
    delay(2000); capteurOK = as7341.begin();
    if (capteurOK) { demarrerCapteur(); info(); }
    return;
  }
  float net[10]; bool sat;
  if (!mesurer(net, sat)) { Serial.println(F("SPE;lecture I2C impossible")); capteurOK = false; return; }
  Serial.print(F("SP;")); Serial.print(GAINS[iGain], 1); Serial.print(';'); Serial.print(sat ? 1 : 0);
  for (uint8_t i = 0; i < 10; i++) { Serial.print(';'); Serial.print(net[i], 1); }
  Serial.println();
}
