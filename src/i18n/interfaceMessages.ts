// SPDX-License-Identifier: AGPL-3.0-only
// Order matches languages in core.ts (excluding English, the lookup key).
const phrases:Record<string,[string,string,string,string,string]>={
  'Save a favourite stop':['Salva una tappa preferita','Guarda una parada favorita','Enregistrez une étape favorite','Lieblingsort speichern','Salve uma parada favorita'],
  'Save a route or import GPX':['Salva un percorso o importa un GPX','Guarda una ruta o importa un GPX','Enregistrez un itinéraire ou importez un GPX','Route speichern oder GPX importieren','Salve uma rota ou importe um GPX'],
  'Record your first ride':['Registra il tuo primo viaggio','Registra tu primer viaje','Enregistrez votre premier trajet','Erste Fahrt aufzeichnen','Registre sua primeira viagem'],
  'Replay rides with your group':['Rivivi i viaggi di gruppo','Revive tus viajes en grupo','Revivez vos trajets en groupe','Gruppenfahrten erneut erleben','Reveja as viagens em grupo'],
  'Offline map options':['Opzioni per le mappe offline','Opciones de mapas sin conexión','Options des cartes hors ligne','Offline-Karten verwalten','Opções de mapas offline'],
  'A shorter ride planner, faster settings search and trips you can open directly from Library previews.':[
    'Un modulo più compatto per pianificare, ricerche più rapide nelle impostazioni e viaggi accessibili dalle anteprime della libreria.',
    'Un planificador más compacto, búsquedas más rápidas y acceso a los viajes desde las vistas previas de la biblioteca.',
    'Un planificateur plus compact, une recherche plus rapide et un accès direct aux trajets depuis les aperçus de la bibliothèque.',
    'Kompaktere Planung, schnellere Suche in den Einstellungen und direkter Zugriff auf Fahrten in der Mediathek.',
    'Planejamento mais compacto, busca mais rápida nos ajustes e acesso às viagens pela prévia na biblioteca.'],
  'Map and arrival time':['Mappa e ora di arrivo','Mapa y hora de llegada','Carte et heure d’arrivée','Karte und Ankunftszeit','Mapa e hora de chegada'],
  'Controls and menus':['Comandi e menu','Controles y menús','Commandes et menus','Bedienelemente und Menüs','Controles e menus'],
  'Choose between planning and recording at a glance. Stops and departure time share a shorter form.':[
    'Scegli subito se pianificare o registrare un viaggio. Tappe e orario di partenza sono in un modulo più compatto.',
    'Elige si quieres planificar o grabar. Las paradas y la hora de salida comparten un formulario más compacto.',
    'Choisissez de planifier ou d’enregistrer un trajet. Les étapes et l’heure de départ sont regroupées dans un formulaire compact.',
    'Wähle direkt zwischen Planung und Aufzeichnung. Zwischenstopps und Abfahrtszeit stehen in einem kompakteren Formular.',
    'Escolha entre planejar e registrar. As paradas e o horário de partida ficam em um formulário mais compacto.'],
  'The map finds your starting area sooner and updates arrival times with less work on long routes.':[
    'La mappa mostra prima la zona di partenza e calcola più velocemente l’ora di arrivo sui percorsi lunghi.',
    'El mapa muestra antes la zona de salida y calcula más rápido la llegada en rutas largas.',
    'La carte affiche plus vite la zone de départ et recalcule plus rapidement l’heure d’arrivée sur les longs trajets.',
    'Die Karte zeigt den Startbereich früher an und aktualisiert auf langen Strecken die Ankunftszeit effizienter.',
    'O mapa mostra a área de partida mais cedo e atualiza o horário de chegada com mais eficiência em rotas longas.'],
  'Search replaces the settings list with matching options and shows where each one lives.':[
    'La ricerca mostra solo le opzioni pertinenti e indica in quale sezione si trovano.',
    'La búsqueda muestra solo los ajustes que coinciden e indica en qué sección están.',
    'La recherche affiche uniquement les réglages pertinents et leur rubrique.',
    'Die Suche zeigt passende Einstellungen und ihre jeweilige Kategorie an.',
    'A busca mostra as opções correspondentes e a seção de cada uma.'],
  'See the selected vehicle, speed limits and last battery reading without opening vehicle settings.':[
    'Vedi il veicolo selezionato, i limiti di velocità e l’ultima lettura della batteria senza aprire le impostazioni del veicolo.',
    'Consulta el vehículo seleccionado, los límites de velocidad y la última lectura de batería sin abrir sus ajustes.',
    'Retrouvez le véhicule sélectionné, ses limites de vitesse et la dernière mesure de batterie sans ouvrir ses réglages.',
    'Sieh das ausgewählte Fahrzeug, die Geschwindigkeitslimits und den letzten Akkustand direkt in der Übersicht.',
    'Veja o veículo selecionado, os limites de velocidade e a última leitura da bateria sem abrir os ajustes do veículo.'],
  'Tap a preview to open it. Short collections stay compact and maps load as they come into view.':[
    'Tocca un’anteprima per aprirla. Le raccolte piccole occupano meno spazio e le mappe si caricano mentre scorri.',
    'Toca una vista previa para abrirla. Las colecciones pequeñas ocupan menos espacio y los mapas se cargan al desplazarte.',
    'Touchez un aperçu pour l’ouvrir. Les petites collections prennent moins de place et les cartes se chargent au fil du défilement.',
    'Tippe zum Öffnen auf eine Vorschau. Kleine Sammlungen bleiben kompakt und Karten laden beim Scrollen.',
    'Toque na prévia para abrir. Coleções pequenas ocupam menos espaço e os mapas carregam à medida que aparecem.'],
  'Buttons fit longer labels, menus scroll on short screens and gestures respect Reduce Motion.':[
    'I pulsanti si adattano ai testi lunghi, i menu scorrono sugli schermi bassi e i gesti rispettano Riduci movimento.',
    'Los botones admiten textos más largos, los menús se desplazan en pantallas bajas y los gestos respetan Reducir movimiento.',
    'Les boutons acceptent des libellés plus longs, les menus défilent sur les petits écrans et les gestes respectent Réduire les animations.',
    'Schaltflächen bieten mehr Platz für Text, Menüs sind bei wenig Platz scrollbar und Gesten beachten „Bewegung reduzieren“.',
    'Os botões aceitam textos maiores, os menus rolam em telas menores e os gestos respeitam Reduzir Movimento.'],
  'Clearing app data also removes the remembered map position and battery readings.':[
    'Quando cancelli i dati dell’app, elimini anche l’ultima posizione sulla mappa e le letture della batteria salvate.',
    'Borrar los datos de la app también elimina la posición guardada del mapa y las lecturas de batería.',
    'L’effacement des données supprime aussi la position mémorisée sur la carte et les mesures de batterie.',
    'Beim Löschen der App-Daten werden auch die letzte Kartenposition und gespeicherte Akkustände entfernt.',
    'Limpar os dados do app também apaga a posição salva no mapa e as leituras de bateria.'],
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
