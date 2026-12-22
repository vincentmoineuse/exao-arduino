// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : pH-mètre et titrage pH-métrique — EN COURS DE DÉVELOPPEMENT (non testé avec une sonde)
  Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse

  Matériel : Arduino Uno + Grove Base Shield
    - Module PH-4502C (prise BNC, 5 V) + sonde pH combinée du labo : V+ -> 5 V, G -> GND, Po -> A0 (Do et To non utilisées)
      (ou toute carte pH à sortie analogique 0-5 V : kit Grove 110020291, DFRobot SEN0161)
    - Réglage unique : BNC en court-circuit (plot central relié à la carcasse), potentiomètre de décalage -> 2,50 V sur Po
  Aucune bibliothèque à installer.

  Principe : l'électrode de verre donne une tension qui varie linéairement avec le pH
  (≈ -59 mV par unité de pH à 25 °C) ; la carte d'adaptation la décale et l'amplifie (PH-4502C : environ 180 mV par unité de pH).
  Toutes les 0,5 s : moyenne de 40 lectures de A0 -> tension (mV), puis pH par étalonnage.
  Étalonnage avec 2 ou 3 solutions tampons (pH 7 obligatoire, puis pH 4 et/ou pH 10),
  enregistré dans l'EEPROM de la carte : il reste attaché au boîtier (une carte = une sonde).
  pH calculé par interpolation linéaire entre les points d'étalonnage (prolongée aux extrémités).
  Pas de correction de température (étalonner et mesurer à la même température, idéalement ~25 °C).

  Liaison série 115200 bauds :
    Arduino -> PC : "H;pH;tension_mV;n_points"          (pH = "NA" tant que moins de 2 points d'étalonnage)
                    "CALH;pH1;mV1;pH2;mV2;pH3;mV3"        (points d'étalonnage, "NA" si vide)
    PC -> Arduino : "CA7.00"  point A (tampon neutre) avec la tension actuelle et le pH du tampon
                    "CB4.01"  point B (tampon acide)    "CC10.01" point C (tampon basique)
                    "RAZ"     efface l'étalonnage        "CAL" renvoie les points d'étalonnage
*/
#include <EEPROM.h>
#include <math.h>

const uint8_t PIN_PH = A0;
const float VREF_MV = 5000.0;
const uint8_t N_ECH = 40;
const unsigned long PERIODE_MS = 500;

struct CalPH { uint16_t magic; float ph[3]; float mv[3]; uint8_t ok[3]; } cal;
const uint16_t MAGIC = 0xB07E;

float mvActuel = 0;

void calDefaut() { cal.magic = MAGIC; for (uint8_t i = 0; i < 3; i++) { cal.ph[i] = 0; cal.mv[i] = 0; cal.ok[i] = 0; } }
void calEnvoyer() {
  Serial.print(F("CALH"));
  for (uint8_t i = 0; i < 3; i++) {
    Serial.print(';');
    if (cal.ok[i]) { Serial.print(cal.ph[i], 2); Serial.print(';'); Serial.print(cal.mv[i], 1); }
    else Serial.print(F("NA;NA"));
  }
  Serial.println();
}

// pH par interpolation linéaire entre les points d'étalonnage triés par tension
bool calculerPH(float mv, float &ph) {
  float m[3], p[3]; uint8_t n = 0;
  for (uint8_t i = 0; i < 3; i++) if (cal.ok[i]) { m[n] = cal.mv[i]; p[n] = cal.ph[i]; n++; }
  if (n < 2) return false;
  for (uint8_t a = 1; a < n; a++)                 // tri par tension croissante
    for (int8_t b = a; b > 0 && m[b - 1] > m[b]; b--) { float t = m[b]; m[b] = m[b - 1]; m[b - 1] = t; t = p[b]; p[b] = p[b - 1]; p[b - 1] = t; }
  uint8_t s = 0;                                  // segment utilisé : celui qui contient mv, sinon celui de l'extrémité
  if (n == 3 && mv > m[1]) s = 1;
  if (m[s + 1] == m[s]) return false;
  ph = p[s] + (p[s + 1] - p[s]) * (mv - m[s]) / (m[s + 1] - m[s]);
  return true;
}

char buf[20]; uint8_t idx = 0;
void lireCommande() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      buf[idx] = 0; idx = 0;
      bool modif = true;
      if (buf[0] == 'C' && (buf[1] == 'A' || buf[1] == 'B' || buf[1] == 'C')) {
        float p = atof(buf + 2);
        if (p > 0 && p < 14) { uint8_t i = buf[1] - 'A'; cal.ph[i] = p; cal.mv[i] = mvActuel; cal.ok[i] = 1; }
        else modif = false;
      }
      else if (!strcmp(buf, "RAZ")) calDefaut();
      else if (!strcmp(buf, "CAL")) modif = false;
      else continue;
      if (modif) EEPROM.put(0, cal);
      calEnvoyer();
    } else if (c != '\r' && idx < sizeof(buf) - 1) buf[idx++] = c;
  }
}

void setup() {
  Serial.begin(115200);
  EEPROM.get(0, cal);
  if (cal.magic != MAGIC) { calDefaut(); EEPROM.put(0, cal); }
  delay(300);
  calEnvoyer();
}

void loop() {
  static unsigned long t0 = 0;
  lireCommande();
  if (millis() - t0 < PERIODE_MS) return;
  t0 = millis();

  uint32_t somme = 0;
  for (uint8_t i = 0; i < N_ECH; i++) { somme += analogRead(PIN_PH); delay(2); }
  mvActuel = somme / (float)N_ECH * VREF_MV / 1023.0;

  uint8_t n = cal.ok[0] + cal.ok[1] + cal.ok[2];
  float ph;
  Serial.print(F("H;"));
  if (calculerPH(mvActuel, ph)) Serial.print(ph, 2); else Serial.print(F("NA"));
  Serial.print(';'); Serial.print(mvActuel, 1); Serial.print(';'); Serial.println(n);
}
