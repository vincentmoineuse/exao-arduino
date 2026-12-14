// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : voltmètre-ampèremètre continu / alternatif — version 2 : puissance active et déphasage
  Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse

  Matériel : Arduino Uno + Grove Base Shield
    - Courant : capteur Grove ±5 A AC/DC (Seeed 101020615, ACS70331, 200 mV/A, isolé) -> connecteur Grove A0
    - Tension : diviseur à point milieu sur plaque à pastilles -> connecteur Grove A1
        V+ --150 kΩ-- point milieu ; 18 kΩ vers +5 V (fil rouge) ; 22 kΩ vers GND = COM (fil noir)
        tension au point milieu = 2,58 V + 0,0619 × U  ->  U mesurable de -41,7 V à +39,1 V
        (24 V efficaces = 34 V crête : marge d'environ 15 % sur chaque alternance)
        NE PAS INVERSER 18 k et 22 k : la limite négative tomberait à -34 V, sans marge.
        Impédance vue par A1 : 150 k // 18 k // 22 k = 9,3 kΩ (< 10 kΩ conseillés pour le CAN) ;
        impédance d'entrée du voltmètre : 150 k + 18 k // 22 k = 160 kΩ.
        (Diviseur modifié le 10/12/2026 : auparavant 20 k / 20 k, décalage réel 2,34 V.)
  Très basse tension uniquement : le COM du voltmètre est relié à la masse du PC par l'USB.

  Principe : pendant 0,5 s, on mesure alternativement i et u (environ 4 800 couples).
    - valeurs moyennes et valeurs efficaces vraies de u et de i ;
    - puissance active P = moyenne de u(t)·i(t). La tension est interpolée à l'instant de la mesure
      du courant (moyenne de la mesure précédente et de la suivante) pour supprimer le décalage
      d'environ 0,1 ms entre les deux conversions (≈ 2° à 50 Hz) ;
    - fréquence par les passages par zéro montants de u (ou de i si u est trop faible) ;
    - déphasage φ = retard du passage par zéro de i sur celui de u, ramené entre -180° et +180°
      (φ > 0 : courant en retard, circuit inductif ; φ < 0 : courant en avance, circuit capacitif).

  Liaison série 115200 bauds :
    Arduino -> PC : "M;Umoy;Ueff;Imoy;Ieff;f;sat;P;phi"
                    V, V, A, A, Hz ; sat : 1 = U saturée, 2 = I saturé (3 = les deux) ;
                    P en W ; phi en degrés ("NA" si non mesurable : continu ou signal trop faible)
                    "CAL;zU;zI;gU;gI"   (zéros en pas du CAN, gains d'étalonnage)
    PC -> Arduino : "ZU" zéro tension (V+ relié à COM ; bornes ouvertes = +2,75 V environ)   "ZI" zéro courant (aucun courant)
                    "GU1.0123" / "GI0.9876" nouveaux gains        "RAZ" valeurs par défaut
                    "CAL" renvoie les valeurs d'étalonnage
                    "W<dt>" mode oscilloscope (14/12/2026) : une rafale de N_OSC couples (u, i) espacés de dt µs
                            (dt >= 110), déclenchée sur le passage par zéro montant de u (sinon de i, sinon libre).
    Arduino -> PC : "W;n;dt_us;déclenchement(U/I/L);kU;kI;zU;zI;u,i;u,i;..."  (valeurs brutes du CAN ;
                    u en V = (brut - zU) × kU, i en A = (brut - zI) × kI ; u mesurée environ 55 µs après i)
  Les 7 premiers champs de la ligne M sont identiques à la version 1 : les anciennes pages restent compatibles.
  L'étalonnage enregistré en EEPROM par la version 1 est conservé (même structure).
*/
#include <EEPROM.h>
#include <math.h>

const uint8_t PIN_I = A0, PIN_U = A1;
const float VREF = 5.0;
const float ATT_U = (1.0 / 150.0) / (1.0 / 150.0 + 1.0 / 18.0 + 1.0 / 22.0);   // atténuation du diviseur = 0,061914
const float K_U = VREF / 1023.0 / ATT_U;     // V par pas du CAN
const float K_I = VREF / 1023.0 / 0.200;    // A par pas du CAN
const unsigned long FENETRE_MS = 500;
const int HYST = 6;                         // hystérésis des passages par zéro (pas du CAN)
const long DECALAGE_IU_US = 55;             // la mesure de u suit celle de i d'environ 55 µs
const uint8_t MAX_DT = 64;
const uint16_t N_OSC = 240;                  // mode oscilloscope : 240 couples (960 octets de RAM)
uint16_t oscU[N_OSC], oscI[N_OSC];

struct Cal { uint16_t magic; float zU, zI, gU, gI; } cal;
const uint16_t MAGIC = 0xA52D;   // changé avec le diviseur 150k/18k/22k : l'ancien étalonnage est ignoré

void calDefaut() { cal.magic = MAGIC; cal.zU = 527.8;   /* 2,58 V */ cal.zI = 1.5 / VREF * 1023.0; cal.gU = 1.0; cal.gI = 1.0; }
void calEnvoyer() {
  Serial.print(F("CAL;")); Serial.print(cal.zU, 2); Serial.print(';'); Serial.print(cal.zI, 2);
  Serial.print(';'); Serial.print(cal.gU, 5); Serial.print(';'); Serial.println(cal.gI, 5);
}

float dernierMoyU = 527.8, dernierMoyI = 306.9;   // moyennes brutes (pas du CAN) de la dernière fenêtre

char buf[20]; uint8_t idx = 0;
void oscillo(long dt);
void lireCommande() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      buf[idx] = 0; idx = 0;
      bool modif = true;
      if (!strcmp(buf, "ZU")) cal.zU = dernierMoyU;
      else if (!strcmp(buf, "ZI")) cal.zI = dernierMoyI;
      else if (buf[0] == 'G' && buf[1] == 'U') { float g = atof(buf + 2); if (g > 0.5 && g < 2) cal.gU = g; }
      else if (buf[0] == 'G' && buf[1] == 'I') { float g = atof(buf + 2); if (g > 0.5 && g < 2) cal.gI = g; }
      else if (!strcmp(buf, "RAZ")) calDefaut();
      else if (!strcmp(buf, "CAL")) modif = false;
      else if (buf[0] == 'W') { oscillo(atol(buf + 1)); continue; }
      else continue;
      if (modif) EEPROM.put(0, cal);
      calEnvoyer();
    } else if (c != '\r' && idx < sizeof(buf) - 1) buf[idx++] = c;
  }
}

// Mode oscilloscope : rafale de N_OSC couples (i puis u) à intervalle régulier, puis envoi en une ligne.
void oscillo(long dt) {
  if (dt < 110) dt = 110;                     // 2 conversions de ~52 µs
  if (dt > 20000) dt = 20000;
  const int zu = (int)(cal.zU + 0.5), zi = (int)(cal.zI + 0.5);
  char trig = 'L';                            // L = libre (pas de passage par zéro trouvé)
  // déclenchement : u passe sous zéro - HYST puis remonte au-dessus de zéro (au plus 120 ms d'attente)
  unsigned long t0 = millis(); bool arme = false;
  while (millis() - t0 < 120) {
    int u = analogRead(PIN_U);
    if (!arme && u < zu - HYST) arme = true;
    if (arme && u >= zu) { trig = 'U'; break; }
  }
  if (trig == 'L') {                          // sinon sur le courant
    t0 = millis(); arme = false;
    while (millis() - t0 < 120) {
      int i = analogRead(PIN_I);
      if (!arme && i < zi - HYST) arme = true;
      if (arme && i >= zi) { trig = 'I'; break; }
    }
  }
  unsigned long debut = micros(), tProchain = debut, tDernier = debut;
  for (uint16_t k = 0; k < N_OSC; k++) {
    while ((long)(micros() - tProchain) < 0) {}
    tDernier = micros();
    oscI[k] = analogRead(PIN_I);
    oscU[k] = analogRead(PIN_U);
    tProchain += dt;
  }
  float dtMoy = (float)(tDernier - debut) / (N_OSC - 1);        // intervalle réel moyen (µs)
  Serial.print(F("W;")); Serial.print(N_OSC); Serial.print(';'); Serial.print(dtMoy, 1); Serial.print(';');
  Serial.print(trig); Serial.print(';');
  Serial.print(K_U * cal.gU, 6); Serial.print(';'); Serial.print(K_I * cal.gI, 6); Serial.print(';');
  Serial.print(cal.zU, 1); Serial.print(';'); Serial.print(cal.zI, 1);
  for (uint16_t k = 0; k < N_OSC; k++) { Serial.print(';'); Serial.print(oscU[k]); Serial.print(','); Serial.print(oscI[k]); }
  Serial.println();
}

void setup() {
  Serial.begin(115200);
  ADCSRA = (ADCSRA & 0xF8) | 0x06;            // horloge du CAN à 250 kHz : ~52 µs par conversion
  EEPROM.get(0, cal);
  if (cal.magic != MAGIC || isnan(cal.gU) || isnan(cal.gI) || isnan(cal.zU) || isnan(cal.zI)) { calDefaut(); EEPROM.put(0, cal); }
  delay(300);
  calEnvoyer();
}

void loop() {
  lireCommande();

  uint32_t n = 0, sU = 0, sI = 0;
  uint64_t sUU = 0, sII = 0, sUI = 0;
  bool satU = false, satI = false;

  const int zu = (int)(cal.zU + 0.5), zi = (int)(cal.zI + 0.5);
  bool armeU = false, armeI = false;
  uint16_t nU = 0, nI = 0;
  unsigned long tU0 = 0, tU1 = 0, tI0 = 0, tI1 = 0, tDernierU = 0;
  long dt[MAX_DT]; uint8_t nDt = 0;

  int prevU = analogRead(PIN_U);
  unsigned long t0 = millis();
  while (millis() - t0 < FENETRE_MS) {
    int i = analogRead(PIN_I);
    unsigned long tm = micros();               // instant (à quelques µs près) de la mesure de i
    int u = analogRead(PIN_U);
    uint16_t u2 = prevU + u;                    // 2 × u interpolée à l'instant de la mesure de i
    prevU = u;

    n++; sU += u; sI += i;
    sUU += (uint32_t)u * u; sII += (uint32_t)i * i; sUI += (uint32_t)u2 * i;
    if (u <= 1 || u >= 1022) satU = true;
    if (i <= 1 || i >= 1022) satI = true;

    // passages par zéro montants (armés quand le signal est passé sous zéro - hystérésis)
    if (!armeU && u < zu - HYST) armeU = true;
    if (armeU && u >= zu) {
      armeU = false;
      unsigned long t = tm + DECALAGE_IU_US;
      if (nU == 0) tU0 = t;
      tU1 = t; nU++; tDernierU = t;
    }
    if (!armeI && i < zi - HYST) armeI = true;
    if (armeI && i >= zi) {
      armeI = false;
      if (nI == 0) tI0 = tm;
      tI1 = tm; nI++;
      if (nU > 0 && nDt < MAX_DT) dt[nDt++] = (long)(tm - tDernierU);
    }
  }

  float mU = sU / (float)n, mI = sI / (float)n;
  dernierMoyU = mU; dernierMoyI = mI;
  float qU = (float)sUU / n - 2.0 * cal.zU * mU + cal.zU * cal.zU;
  float qI = (float)sII / n - 2.0 * cal.zI * mI + cal.zI * cal.zI;
  float pUI = (float)sUI / (2.0 * n) - cal.zU * mI - cal.zI * mU + cal.zU * cal.zI;

  float Umoy = (mU - cal.zU) * K_U * cal.gU;
  float Imoy = (mI - cal.zI) * K_I * cal.gI;
  float Ueff = sqrt(qU > 0 ? qU : 0) * K_U * cal.gU;
  float Ieff = sqrt(qI > 0 ? qI : 0) * K_I * cal.gI;
  float P = pUI * K_U * K_I * cal.gU * cal.gI;

  float f = 0;
  if (nU >= 3 && Ueff > 0.5) f = (nU - 1) * 1e6 / (float)(tU1 - tU0);
  else if (nI >= 3 && Ieff > 0.05) f = (nI - 1) * 1e6 / (float)(tI1 - tI0);

  bool phiOk = false; float phi = 0;
  if (f > 0 && nU >= 3 && nI >= 3 && nDt >= 2 && Ueff > 0.5 && Ieff > 0.05) {
    float T = 1e6 / f, s = 0;
    for (uint8_t k = 0; k < nDt; k++) {
      float d = fmod((float)dt[k], T);
      if (d > T / 2) d -= T;                    // ramené entre -T/2 et +T/2
      s += d;
    }
    phi = s / nDt / T * 360.0;
    phiOk = true;
  }

  Serial.print(F("M;"));
  Serial.print(Umoy, 2); Serial.print(';'); Serial.print(Ueff, 2); Serial.print(';');
  Serial.print(Imoy, 3); Serial.print(';'); Serial.print(Ieff, 3); Serial.print(';');
  Serial.print(f, 1); Serial.print(';');
  Serial.print((satU ? 1 : 0) | (satI ? 2 : 0)); Serial.print(';');
  Serial.print(P, 3); Serial.print(';');
  if (phiOk) Serial.println(phi, 1); else Serial.println(F("NA"));
}
