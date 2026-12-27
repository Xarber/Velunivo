// SPDX-License-Identifier: AGPL-3.0-only
// Order matches languages in core.ts (excluding English, the lookup key).
const phrases:Record<string,[string,string,string,string,string]>={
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
