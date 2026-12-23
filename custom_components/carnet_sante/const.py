DOMAIN = "carnet_sante"
PLATFORMS = ["sensor", "calendar"]
PANEL_URL = "/carnet_sante_panel"
PANEL_STATIC_URL = "/carnet_sante_static"

# clé: (nom, périodicité en mois (0 = libre), anticipation en mois)
SUIVIS = {
    "examen": ("Examen de santé", 12, 2),
    "dentiste": ("Dentiste (M'T dents)", 12, 2),
    "ophtalmo": ("Ophtalmo", 0, 3),
    "croissance": ("Croissance", 6, 0),
    "pediatre": ("Pédiatre", 0, 1),
}
