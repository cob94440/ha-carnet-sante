# Carnet de santé pour Home Assistant

Intégration personnalisée Home Assistant (avec panneau latéral natif moderne) pour suivre la santé d'un ou plusieurs enfants au quotidien : **médicaments avec garde-fou anti-surdosage par substance active**, **alternance configurable (ex. paracétamol ↔ ibuprofène)**, **recherche dans la base officielle française BDPM/ANSM**, **suivi fièvre & symptômes**, **courbes de croissance avec repères OMS**, **suivis médicaux / calendrier**, **vaccins** et **Fiche Pédiatre imprimable / PDF**.

> **Avertissement médical** : cet outil est un aide-mémoire familial destiné à consigner vos prises, températures et rendez-vous selon les prescriptions de votre médecin. Il ne remplace en aucun cas un avis médical ni un dossier médical officiel.

---

## Fonctionnalités

- **Panneau latéral natif** (*Carnet de santé*, adaptatif clair/sombre, responsive mobile & desktop, multi-enfants).
- **Médicaments & sécurité des prises** :
  - Recherche directe dans la **Base de Données Publique des Médicaments (BDPM / ANSM)** avec remplissage automatique du nom officiel, des substances actives et lien vers la notice officielle.
  - Contrôle strict **par substance active** (si deux spécialités partagent la même molécule, la règle la plus stricte s'applique aux deux).
  - **Règles d'alternance configurables** entre molécules (ex. `paracétamol ↔ ibuprofène`, 3 h).
  - **Alertes de vigilance** : double AINS sur 24 h, fièvre élevée (≥ 39,5 °C), vigilance AINS en cas d'éruption/varicelle ou vomissements.
  - Événement natif Home Assistant `carnet_sante_prise_disponible` déclenché à l'échéance d'un délai.
- **Fièvre & Symptômes** : saisie rapide (°C + tags symptômes), courbe SVG avec seuil 38 °C, chronologie combinée *Fièvre & Prises*.
- **Croissance & OMS** : Poids, Taille, **IMC calculé automatiquement**, courbes SVG avec bande de référence **OMS P3–P50–P97** (garçon / fille).
- **Profil médical & Fiche Pédiatre** : groupe sanguin, allergies affichées en bandeau, coordonnées du médecin, bouton **🖨️ Fiche** imprimable / PDF (résumé complet des 72 dernières heures).
- **Suivis & Vaccins** : 5 suivis médicaux synchronisés avec une entité `calendar` native, calendrier vaccinal repère FR et import CSV.

---

## Installation (HACS / Marketplace)

1. Ouvrez **HACS / Marketplace** dans Home Assistant → **Dépôts personnalisés**.
2. Ajoutez `https://github.com/cob94440/ha-carnet-sante` en catégorie **Intégration**.
3. Téléchargez **Carnet de santé** puis **redémarrez Home Assistant**.
4. Allez dans **Paramètres → Appareils et services → Ajouter une intégration → Carnet de santé** et créez le profil de votre enfant.
5. L'onglet **Carnet de santé** apparaît dans votre barre latérale (videz le cache navigateur `Ctrl+F5` si besoin).

---

## Exemple d'automatisation (notification quand une prise redevient possible)

```yaml
alias: "Carnet de santé : Rappel prochaine prise disponible"
triggers:
  - trigger: event
    event_type: carnet_sante_prise_disponible
actions:
  - action: notify.mobile_app_mon_telephone
    data:
      title: "💊 {{ trigger.event.data.enfant }} — Prise disponible"
      message: >-
        Le délai pour {{ trigger.event.data.medicament }}
        ({{ trigger.event.data.substance }}) est écoulé.
```

---

## Format d'import CSV des vaccins

Séparateur `;`, dates au format `AAAA-MM-JJ`, maladies séparées par `|` :

```csv
date;nom;maladies;dose;lot;praticien;commentaire
2023-05-02;Infanrix Hexa;diphtérie|tétanos|coqueluche;1;;;
```
