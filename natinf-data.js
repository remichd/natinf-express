"use strict";
const NATINF_DATA = [
  {
    "natinf": "7534",
    "libelle": "Inobservation par conducteur de véhicule de l'arrêt imposé par un feu rouge",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.412-30 du Code de la route",
    "points": 4
  },
  {
    "natinf": "26896",
    "libelle": "Usage d'un téléphone tenu en main par le conducteur d'un véhicule en circulation",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.412-6-1 du Code de la route",
    "points": 3
  },
  {
    "natinf": "23836",
    "libelle": "Excès de vitesse inférieur à 20 km/h (vitesse maximale autorisée supérieure à 50 km/h)",
    "categorie": "Circulation routière",
    "nature": "C3",
    "texte": "R.413-14 du Code de la route",
    "points": 1
  },
  {
    "natinf": "23837",
    "libelle": "Excès de vitesse inférieur à 20 km/h (vitesse maximale autorisée inférieure ou égale à 50 km/h)",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.413-14 du Code de la route",
    "points": 1
  },
  {
    "natinf": "21527",
    "libelle": "Excès de vitesse d'au moins 20 km/h et inférieur à 30 km/h",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.413-14 du Code de la route",
    "points": 2
  },
  {
    "natinf": "21528",
    "libelle": "Excès de vitesse d'au moins 30 km/h et inférieur à 40 km/h",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.413-14 du Code de la route",
    "points": 3
  },
  {
    "natinf": "21529",
    "libelle": "Excès de vitesse d'au moins 40 km/h et inférieur à 50 km/h",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.413-14 du Code de la route",
    "points": 4
  },
  {
    "natinf": "21524",
    "libelle": "Excès de vitesse égal ou supérieur à 50 km/h",
    "categorie": "Circulation routière",
    "nature": "C5",
    "texte": "R.413-14-1 du Code de la route",
    "points": 6
  },
  {
    "natinf": "7531",
    "libelle": "Inobservation par conducteur de l'arrêt imposé par un panneau stop",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.415-6 du Code de la route",
    "points": 4
  },
  {
    "natinf": "7540",
    "libelle": "Conduite d'un véhicule sans port de la ceinture de sécurité",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.412-1 du Code de la route",
    "points": 3
  },
  {
    "natinf": "7559",
    "libelle": "Circulation en sens interdit",
    "categorie": "Circulation routière",
    "nature": "C4",
    "texte": "R.412-28 du Code de la route",
    "points": 4
  },
  {
    "natinf": "32639",
    "libelle": "Conduite d'un véhicule sans assurance",
    "categorie": "Circulation routière",
    "nature": "Délit",
    "texte": "L.324-2 du Code de la route",
    "points": 0
  },
  {
    "natinf": "32638",
    "libelle": "Conduite d'un véhicule sans permis de conduire",
    "categorie": "Circulation routière",
    "nature": "Délit",
    "texte": "L.221-2 du Code de la route",
    "points": 0
  },
  {
    "natinf": "7456",
    "libelle": "Refus d'obtempérer à une sommation de s'arrêter",
    "categorie": "Circulation routière",
    "nature": "Délit",
    "texte": "L.233-1 du Code de la route",
    "points": 6
  },
  {
    "natinf": "6066",
    "libelle": "Usage illicite de stupéfiants",
    "categorie": "Stupéfiants",
    "nature": "Délit",
    "texte": "L.3421-1 du Code de la santé publique",
    "points": 0
  },
  {
    "natinf": "11079",
    "libelle": "Conduite d'un véhicule après usage de stupéfiants",
    "categorie": "Stupéfiants",
    "nature": "Délit",
    "texte": "L.235-1 du Code de la route",
    "points": 6
  },
  {
    "natinf": "6068",
    "libelle": "Détention non autorisée de stupéfiants",
    "categorie": "Stupéfiants",
    "nature": "Délit",
    "texte": "222-37 du Code pénal",
    "points": 0
  },
  {
    "natinf": "11367",
    "libelle": "Conduite sous l'empire d'un état alcoolique (taux contraventionnel)",
    "categorie": "Alcoolémie",
    "nature": "C4",
    "texte": "R.234-1 du Code de la route",
    "points": 6
  },
  {
    "natinf": "242",
    "libelle": "Conduite d'un véhicule sous l'empire d'un état alcoolique (taux délictuel)",
    "categorie": "Alcoolémie",
    "nature": "Délit",
    "texte": "L.234-1 du Code de la route",
    "points": 6
  },
  {
    "natinf": "260",
    "libelle": "Ivresse publique et manifeste (IPM)",
    "categorie": "Alcoolémie",
    "nature": "C2",
    "texte": "R.3353-1 du Code de la santé publique",
    "points": 0
  },
  {
    "natinf": "11484",
    "libelle": "Outrage à une personne dépositaire de l'autorité publique",
    "categorie": "Outrage / Rébellion",
    "nature": "Délit",
    "texte": "433-5 du Code pénal",
    "points": 0
  },
  {
    "natinf": "11488",
    "libelle": "Rébellion envers une personne dépositaire de l'autorité publique",
    "categorie": "Outrage / Rébellion",
    "nature": "Délit",
    "texte": "433-6 du Code pénal",
    "points": 0
  },
  {
    "natinf": "11373",
    "libelle": "Violences volontaires sans incapacité totale de travail (ITT inférieure ou égale à 8 jours)",
    "categorie": "Violences",
    "nature": "C4",
    "texte": "R.624-1 du Code pénal",
    "points": 0
  },
  {
    "natinf": "7151",
    "libelle": "Vol simple",
    "categorie": "Vol / Atteinte aux biens",
    "nature": "Délit",
    "texte": "311-1 et 311-3 du Code pénal",
    "points": 0
  },
  {
    "natinf": "11358",
    "libelle": "Dégradation légère d'un bien appartenant à autrui",
    "categorie": "Vol / Atteinte aux biens",
    "nature": "C5",
    "texte": "R.635-1 du Code pénal",
    "points": 0
  },
  {
    "natinf": "12316",
    "libelle": "Bruits ou tapages injurieux ou nocturnes troublant la tranquillité d'autrui",
    "categorie": "Bruit / Nuisances",
    "nature": "C3",
    "texte": "R.623-2 du Code pénal",
    "points": 0
  },
  {
    "natinf": "7588",
    "libelle": "Arrêt ou stationnement très gênant d'un véhicule motorisé",
    "categorie": "Stationnement",
    "nature": "C4",
    "texte": "R.417-11 du Code de la route",
    "points": 0
  },
  {
    "natinf": "29455",
    "libelle": "Port sans motif légitime d'une arme de catégorie D",
    "categorie": "Armes",
    "nature": "Délit",
    "texte": "L.317-8 du Code de la sécurité intérieure",
    "points": 0
  }
];
if (typeof module !== "undefined" && module.exports) module.exports = NATINF_DATA;
if (typeof window !== "undefined") window.NATINF_DATA = NATINF_DATA;
