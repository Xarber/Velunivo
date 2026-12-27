// SPDX-License-Identifier: AGPL-3.0-only
// Order matches languages in core.ts (excluding English, the lookup key).
const phrases:Record<string,[string,string,string,string,string]>={
  'Top speed':['Velocità massima','Velocidad máxima','Vitesse max.','Höchsttempo','Velocidade máxima'],
  'Ride limit':['Limite di guida','Límite de conducción','Limite de conduite','Fahrlimit','Limite de condução'],
  'Current vehicle':['Veicolo attuale','Vehículo actual','Véhicule actuel','Aktuelles Fahrzeug','Veículo atual'],
  'Change your ride vehicle in Where to.':['Puoi cambiare veicolo in “Dove vuoi andare?”.','Cambia de vehículo en «¿Adónde?».','Changez de véhicule dans « Où aller ? ».','Unter „Wohin?“ kannst du das Fahrzeug wechseln.','Troque de veículo em “Para onde?”.'],
  'Simulated battery':['Batteria simulata','Batería simulada','Batterie simulée','Simulierter Akkustand','Bateria simulada'],
  'Dismiss actions':['Chiudi azioni','Cerrar acciones','Fermer le menu','Aktionsmenü schließen','Fechar ações'],
  'Search settings':['Cerca nelle impostazioni','Buscar en ajustes','Rechercher dans les réglages','Einstellungen durchsuchen','Buscar nas configurações'],
  'Clear search':['Cancella ricerca','Borrar búsqueda','Effacer la recherche','Suche löschen','Limpar busca'],
  'Show welcome tour':['Mostra la guida iniziale','Ver la introducción','Voir la présentation','Einführung anzeigen','Ver apresentação'],
  'Follow your device language.':['Usa la lingua del dispositivo.','Usar el idioma del dispositivo.','Utiliser la langue de l’appareil.','Gerätesprache verwenden.','Usar o idioma do dispositivo.'],
  'Miles · mph':['Miglia · mph','Millas · mph','Miles · mph','Meilen · mph','Milhas · mph'],
  'Kilometres · km/h':['Chilometri · km/h','Kilómetros · km/h','Kilomètres · km/h','Kilometer · km/h','Quilômetros · km/h'],
  'Installed app extensions':['Estensioni installate','Extensiones instaladas','Extensions installées','Installierte Erweiterungen','Extensões instaladas'],
};
export const interfaceMessages=Object.fromEntries(['it','es','fr','de','pt'].map((lang,index)=>
  [lang,Object.fromEntries(Object.entries(phrases).map(([key,row])=>[key,row[index]]))]));
