// SPDX-License-Identifier: GPL-3.0-or-later — © 2026 Vincent Moineuse, laboratoire de physique-chimie du lycée du Hainaut (voir LICENCE.md)
/*
  TP : vitesse du son ET étude d'un mouvement rectiligne — télémètre à ultrasons Grove
  Laboratoire de physique chimie du lycée du Hainaut — Vincent Moineuse

  Matériel : Arduino Uno + Grove Base Shield
    - Télémètre à ultrasons Grove (Seeed 101020010) -> connecteur Grove D7
  Aucune bibliothèque à installer. Pas d'écran.

  Un seul sketch pour les deux TP, l'appli EXAO choisit le mode :
  1) Mode « vitesse du son » (par défaut, au démarrage) : 10 mesures du temps aller-retour de l'écho,
     espacées de 40 ms, puis une ligne avec la médiane :
       Arduino -> PC : "T;médiane_µs;min_µs;max_µs;n_valides"     ("T;0;0;0;0" s'il n'y a pas d'écho)
     Format identique à l'ancien sketch vitesse_son.ino.
  2) Mode « mouvement » : une mesure toutes les 40 ms (25 par seconde), envoyée aussitôt :
       Arduino -> PC : "X;temps_ms;echo_µs"                         (echo_µs = 0 s'il n'y a pas d'écho)
     L'appli calcule la position x = c × t / 2, puis la vitesse et l'accélération.
  Commandes PC -> Arduino : "MV1" passe en mode mouvement, "MV0" revient au mode vitesse du son.
  (Les commandes "D..." de l'ancienne interface sont ignorées.)

  40 ms entre deux salves laissent les échos de la salve précédente s'éteindre (portée utile ≈ 3 m).
*/

const uint8_t PIN_US = 7;
const unsigned long TIMEOUT_US = 25000;    // ≈ 4,3 m aller-retour
const unsigned long PERIODE_MS = 40;
const uint8_t N_MESURES = 10;

bool modeMouvement = false;
unsigned long dernierPing = 0;

unsigned long ping() {
  // attend la fin de la période pour ne pas capter l'écho de la salve précédente
  while (millis() - dernierPing < PERIODE_MS) {}
  dernierPing = millis();
  pinMode(PIN_US, OUTPUT);
  digitalWrite(PIN_US, LOW);  delayMicroseconds(2);
  digitalWrite(PIN_US, HIGH); delayMicroseconds(5);
  digitalWrite(PIN_US, LOW);
  pinMode(PIN_US, INPUT);
  return pulseIn(PIN_US, HIGH, TIMEOUT_US);   // durée de l'impulsion = temps aller-retour (µs), 0 si pas d'écho
}

char buf[16]; uint8_t idx = 0;
void lireCommande() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      buf[idx] = 0; idx = 0;
      if (!strcmp(buf, "MV1")) modeMouvement = true;
      else if (!strcmp(buf, "MV0")) modeMouvement = false;
    } else if (c != '\r' && idx < sizeof(buf) - 1) buf[idx++] = c;
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);
}

void loop() {
  lireCommande();

  if (modeMouvement) {
    unsigned long e = ping();
    Serial.print(F("X;")); Serial.print(dernierPing); Serial.print(';'); Serial.println(e);
    return;
  }

  unsigned long v[N_MESURES];
  uint8_t n = 0;
  for (uint8_t k = 0; k < N_MESURES; k++) {
    unsigned long e = ping();
    if (e > 0) v[n++] = e;
    lireCommande();
    if (modeMouvement) return;                  // bascule immédiate en mode mouvement
  }
  if (n >= 3) {
    for (uint8_t a = 1; a < n; a++) {             // tri par insertion
      unsigned long x = v[a]; int8_t b = a - 1;
      while (b >= 0 && v[b] > x) { v[b + 1] = v[b]; b--; }
      v[b + 1] = x;
    }
    Serial.print(F("T;")); Serial.print(v[n / 2]); Serial.print(';');
    Serial.print(v[0]); Serial.print(';'); Serial.print(v[n - 1]); Serial.print(';'); Serial.println(n);
  } else {
    Serial.println(F("T;0;0;0;0"));
  }
}
