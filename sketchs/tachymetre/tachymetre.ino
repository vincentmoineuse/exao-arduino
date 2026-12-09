// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : fréquence de rotation d'un moteur (tachymètre)
  Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse

  Matériel : Arduino Uno + Grove Base Shield
    - Capteur infrarouge réfléchissant Grove (sortie numérique, réglage par potentiomètre)
      face à l'axe ou au disque du moteur, qui porte une (ou plusieurs) pastille(s) réfléchissante(s)
      sur fond sombre  -> connecteur Grove D2 (interruption INT0)
    - Variante : capteur à effet Hall numérique + petit aimant collé sur l'axe, sur le même connecteur D2.
  Aucune bibliothèque à installer.

  Principe : chaque passage d'une pastille produit un front descendant sur D2, compté par interruption
  avec son instant (micros). Toutes les 0,5 s :
    - au moins 3 impulsions dans la fenêtre : f = (n - 1) / (instant dernière - instant première) ;
    - sinon (rotation lente) : f = 1 / (intervalle entre les 2 dernières impulsions), si elles datent de moins de 3 s ;
    - sinon f = 0 (moteur arrêté).
  Le nombre de pastilles par tour est saisi dans l'appli, qui calcule n (tr/min) = 60 × f / pastilles.
  Un anti-rebond de 300 µs ignore les impulsions parasites (limite : 200 000 impulsions par minute).

  Liaison série 115200 bauds, une ligne toutes les 0,5 s :
    Arduino -> PC : "R;f_impulsions_Hz;n_impulsions_dans_la_fenetre"
*/

const uint8_t PIN_CAPTEUR = 2;
const unsigned long ANTI_REBOND_US = 300;
const unsigned long FENETRE_MS = 500;

volatile uint16_t nFen = 0;
volatile unsigned long tPremFen = 0, tDern = 0, tAvantDern = 0;
volatile bool auMoinsDeux = false;

void impulsion() {
  unsigned long t = micros();
  if (tDern != 0 && t - tDern < ANTI_REBOND_US) return;
  if (tDern != 0) auMoinsDeux = true;
  tAvantDern = tDern; tDern = t;
  if (nFen == 0) tPremFen = t;
  nFen++;
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_CAPTEUR, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_CAPTEUR), impulsion, FALLING);
}

void loop() {
  static unsigned long t0 = millis();
  if (millis() - t0 < FENETRE_MS) return;
  t0 += FENETRE_MS;

  noInterrupts();
  uint16_t n = nFen; unsigned long a = tPremFen, b = tDern, c = tAvantDern; bool deux = auMoinsDeux;
  nFen = 0;
  interrupts();

  float f = 0;
  if (n >= 3 && b != a) f = (n - 1) * 1e6 / (float)(b - a);
  else if (deux && b != c && micros() - b < 3000000UL) f = 1e6 / (float)(b - c);

  Serial.print(F("R;")); Serial.print(f, 3); Serial.print(';'); Serial.println(n);
}
