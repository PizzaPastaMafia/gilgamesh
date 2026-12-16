/* ==========================================================================
   GILGAMESH · guida ai parametri
   Tutti i generatori usano le stesse sei categorie, sempre nello stesso ordine:
     Regola        → cosa calcola il generatore (formula, regola, fisica)
     Avvio         → come si presenta al primo frame
     Inquadratura  → risoluzione, zoom, centro, rotazione, simmetrie
     Movimento     → come cambia nel tempo e nel loop
     Colore        → come i valori diventano colori della palette
     Stile         → come viene disegnato (vista, contorni, spessori, luce)
   I parametri comuni (cells, view, levels, outline…) finiscono sempre nella
   stessa categoria. Ogni parametro ha una descrizione di poche parole.
   ========================================================================== */
(() => {
  'use strict';

  const CATS = [
    ['Regola', 'Cosa calcola il generatore: formula, regola o fisica.'],
    ['Avvio', 'Come si presenta il sistema al primo frame.'],
    ['Inquadratura', 'Risoluzione, zoom, centro e simmetrie.'],
    ['Movimento', 'Come cambia nel tempo e nel loop.'],
    ['Colore', 'Come i valori diventano colori della palette.'],
    ['Stile', 'Come viene disegnato: vista, contorni, spessori, luce.'],
  ];

  // categoria per chiave, valida per tutti i generatori
  const BY_KEY = {
    // stile
    view: 'Stile', gap: 'Stile', outline: 'Stile', smooth: 'Stile', look: 'Stile', spread: 'Stile',
    exposure: 'Stile', gamma: 'Stile', contrast: 'Stile', gain: 'Stile', trail: 'Stile', tail: 'Stile',
    width: 'Stile', alpha: 'Stile', fade: 'Stile', thick: 'Stile', fill: 'Stile', blob: 'Stile',
    plot: 'Stile', points: 'Stile', persist: 'Stile',
    // colore
    levels: 'Colore', colorOffset: 'Colore', cycle: 'Colore', lightInk: 'Colore', colorBy: 'Colore',
    colorMode: 'Colore', shift: 'Colore', ageBand: 'Colore', band: 'Colore', inside: 'Colore', logStep: 'Colore',
    // inquadratura
    cells: 'Inquadratura', zoom: 'Inquadratura', cx: 'Inquadratura', cy: 'Inquadratura', rotate: 'Inquadratura',
    size: 'Inquadratura', panX: 'Inquadratura', panY: 'Inquadratura', origin: 'Inquadratura', wrap: 'Inquadratura',
    symmetry: 'Inquadratura', scale: 'Inquadratura', range: 'Inquadratura',
    // avvio
    init: 'Avvio', seedMode: 'Avvio', density: 'Avvio', blobs: 'Avvio', start: 'Avvio', reseed: 'Avvio',
    restart: 'Avvio', hold: 'Avvio', maxSteps: 'Avvio', initScale: 'Avvio',
    // movimento
    speed: 'Movimento', steps: 'Movimento', drift: 'Movimento', cycles: 'Movimento', orbit: 'Movimento',
    orbitCycles: 'Movimento', pulse: 'Movimento', anim: 'Movimento', motion: 'Movimento', breath: 'Movimento',
    spin: 'Movimento', sweep: 'Movimento', offset: 'Movimento', zoomCycles: 'Movimento', animB: 'Movimento',
    animC: 'Movimento', warp: 'Movimento', warpScale: 'Movimento', warpSpeed: 'Movimento', evolve: 'Movimento',
    iter: 'Movimento', scroll: 'Movimento', pathCycles: 'Movimento', flow: 'Movimento', pingpong: 'Movimento', ppTurn: 'Movimento',
  };
  // eccezioni: stessa chiave, significato diverso in quel generatore
  const BY_GEN = {
    'cyclic-ca.range': 'Regola',
    'epicycloid.scale': 'Regola',
    'fractal.density': 'Colore',
    'fractal.iter': 'Regola',
    'nested-function.density': 'Colore',
    'boids.size': 'Stile',
    'boids.cells': 'Stile',
    'physarum.speed': 'Regola',
    'kuramoto.alpha': 'Regola',
    'kuramoto.spread': 'Regola',
  };

  // descrizioni comuni (poche parole)
  const H = {
    view: 'Come si disegnano le celle: quadrati, punti, retino, bande o sfumato.',
    levels: 'Quanti colori della palette usare.',
    gap: 'Spazio vuoto tra una cella e l’altra.',
    outline: 'Spessore del contorno tra le bande di colore.',
    lightInk: 'Contorni chiari invece che scuri.',
    colorOffset: 'Da che punto della palette partono i colori.',
    cycle: 'Quante volte i colori ruotano in un loop.',
    colorBy: 'Quale grandezza decide il colore.',
    smooth: 'Ammorbidisce i bordi nella vista classica.',
    cells: 'Risoluzione della griglia: più celle, più dettaglio e più calcolo.',
    init: 'Com’è fatto il sistema al primo frame.',
    speed: 'Quanto veloce avanza l’animazione.',
    steps: 'Passi di calcolo per frame: più alto, evolve più in fretta.',
    cycles: 'Quante oscillazioni complete in un loop.',
    cx: 'Sposta l’inquadratura in orizzontale.',
    cy: 'Sposta l’inquadratura in verticale.',
    rotate: 'Ruota l’immagine.',
    size: 'Quanto piano si vede: più alto, più da lontano.',
    zoom: 'Ingrandimento dell’immagine.',
    symmetry: 'Specchia o ripete il disegno.',
    dt: 'Passo di tempo: piccolo è più preciso ma più lento.',
    look: 'Stile di disegno generale.',
    density: 'Quante celle sono accese all’inizio.',
    mod: 'Ogni quanto i valori si ripetono in bande: piccolo, bande fitte.',
    part: 'Quale parte del numero complesso si disegna.',
    power: 'Esponente: più alto, più lobi e simmetrie.',
    func: 'La formula che genera il disegno.',
    rule: 'Numero della regola: ognuno dà un comportamento diverso.',
    drift: 'Quanto i valori oscillano nel tempo.',
    spin: 'Giri di rotazione in un loop.',
    breath: 'Quanto l’immagine si espande e si contrae.',
    orbit: 'Quanto la costante gira lungo un’orbita.',
    exposure: 'Luminosità generale.',
    gain: 'Luminosità generale.',
    gamma: 'Bilancia toni scuri e chiari.',
    contrast: 'Separa di più chiari e scuri.',
    blobs: 'Quante macchie all’inizio.',
    reseed: 'Se tutto si spegne, riparte da solo.',
    pingpong: 'Avanza fino al punto di ritorno, poi ripercorre gli stessi frame all’indietro fino al primo.',
    ppTurn: 'Dopo quanti frame torna indietro. La durata del loop diventa il doppio.',
    restart: 'Ricomincia quando la crescita si ferma.',
    hold: 'Frame di pausa prima di ricominciare.',
    radius: 'Distanza entro cui le celle si influenzano.',
    count: 'Quanti elementi ci sono.',
  };

  // descrizioni specifiche per generatore
  const S = {
    // Enlil · attrattore
    'attractor.type': 'Famiglia di equazioni dell’attrattore.',
    'attractor.a': 'Coefficiente a: piccoli cambi, forme molto diverse.',
    'attractor.b': 'Coefficiente b: piccoli cambi, forme molto diverse.',
    'attractor.c': 'Coefficiente c: piccoli cambi, forme molto diverse.',
    'attractor.d': 'Coefficiente d: piccoli cambi, forme molto diverse.',
    'attractor.drift': 'Quanto i coefficienti oscillano nel tempo.',
    'attractor.speed': 'Velocità dell’oscillazione.',
    'attractor.persist': 'Quanto resta visibile la traccia dei frame precedenti.',
    'attractor.points': 'Migliaia di punti per frame: più punti, forma più piena.',
    'attractor.spread': 'Ingrossa i punti per riempire le forme.',
    'attractor.look': 'Bande di colore piatte o luce morbida.',
    // Enki · reazione-diffusione
    'reaction-diffusion.feed': 'Quanta sostanza A si aggiunge: cambia il tipo di pattern.',
    'reaction-diffusion.kill': 'Quanta sostanza B si toglie: macchie, strisce o labirinti.',
    'reaction-diffusion.dA': 'Quanto si espande la sostanza A.',
    'reaction-diffusion.dB': 'Quanto si espande la sostanza B.',
    'reaction-diffusion.iter': 'Passi chimici per frame: più alto, evolve più in fretta.',
    'reaction-diffusion.warp': 'Quanto il campo viene deformato.',
    'reaction-diffusion.warpScale': 'Grandezza delle deformazioni.',
    'reaction-diffusion.warpSpeed': 'Velocità delle deformazioni.',
    'reaction-diffusion.scale': 'Grandezza di ogni cella in pixel.',
    'reaction-diffusion.seedMode': 'Dove compaiono le prime macchie.',
    // Marduk · automa ciclico
    'cyclic-ca.states': 'Numero di stati: più stati, spirali più larghe.',
    'cyclic-ca.threshold': 'Vicini necessari per passare allo stato successivo.',
    'cyclic-ca.range': 'Distanza dei vicini considerati.',
    'cyclic-ca.neigh': 'Vicinato a croce (4) o a quadrato (8).',
    'cyclic-ca.shift': 'Ruota i colori assegnati agli stati.',
    // Dumuzi · campo di flusso
    'flow-field.count': 'Numero di particelle.',
    'flow-field.life': 'Quanti frame vive ogni particella prima di rinascere.',
    'flow-field.noiseScale': 'Grandezza dei vortici del campo.',
    'flow-field.turn': 'Quanto curvano le particelle.',
    'flow-field.octaves': 'Aggiunge dettaglio fine al campo.',
    'flow-field.evolve': 'Quanto il campo cambia nel tempo.',
    'flow-field.speed': 'Velocità delle particelle.',
    'flow-field.width': 'Spessore dei tratti.',
    'flow-field.alpha': 'Opacità dei tratti.',
    'flow-field.fade': 'Quanto in fretta svaniscono le scie.',
    'flow-field.colorMode': 'Il colore dipende da direzione, posizione o particella.',
    'flow-field.tail': 'Lunghezza dei nastri.',
    // Anu · modulo complesso
    'complex-mod.cRe': 'Parte reale della costante aggiunta.',
    'complex-mod.cIm': 'Parte immaginaria della costante aggiunta.',
    'complex-mod.range': 'Quanto piano complesso si vede.',
    'complex-mod.orbitCycles': 'Giri della costante in un loop.',
    'complex-mod.pulse': 'Zoom che pulsa avanti e indietro.',
    // Shamash · regole alternate
    'rule-flip.ruleA': 'Prima regola elementare (0–255).',
    'rule-flip.ruleB': 'Seconda regola elementare (0–255).',
    'rule-flip.schedule': 'Ordine in cui le due regole si alternano.',
    'rule-flip.blockN': 'Lunghezza dei blocchi nell’alternanza a blocchi.',
    'rule-flip.wrap': 'I bordi si toccano, come su un cilindro.',
    'rule-flip.speed': 'Righe nuove per frame.',
    // Ereshkigal · totalistico
    'totalistic5.code': 'Numero che codifica la regola a 5 vicini.',
    'totalistic5.maxSteps': 'Dopo quanti passi ricomincia (0 = mai).',
    'totalistic5.ageBand': 'Larghezza degli anelli colorati per età.',
    // Nergal · automa continuo
    'continuous-ca.fn': 'Funzione applicata alla media dei vicini.',
    'continuous-ca.c': 'Costante sommata a ogni passo.',
    'continuous-ca.mult': 'Moltiplica la media dei vicini.',
    'continuous-ca.initScale': 'Grandezza della forma iniziale.',
    'continuous-ca.drift': 'Quanto oscilla c nel tempo.',
    'continuous-ca.scroll': 'Fa scorrere l’immagine.',
    // Tiamat · crescita di Ulam
    'ulam-growth.touch': 'Quale contatto blocca la crescita.',
    'ulam-growth.grand': 'Una cella può toccare quella da cui è nata.',
    'ulam-growth.siblings': 'Celle nate insieme possono toccarsi.',
    'ulam-growth.band': 'Generazioni per ogni anello di colore.',
    // Enkidu · cluster
    'cluster-ca.density': 'Probabilità che una cella sia occupata.',
    'cluster-ca.target': 'Quali celle formano i gruppi.',
    'cluster-ca.conn': 'Celle collegate se si toccano su 4 o 8 lati.',
    'cluster-ca.logStep': 'Scala delle classi di grandezza dei gruppi.',
    'cluster-ca.plot': 'Mostra il grafico log-log delle grandezze.',
    'cluster-ca.speed': 'Righe nuove per frame.',
    // Ninurta · onde
    'wave-cells.n': 'Quante onde piane si sommano.',
    'wave-cells.freq': 'Quanto sono fitte le onde.',
    'wave-cells.phase': 'Sfasamento delle onde.',
    'wave-cells.fn': 'Come si combinano le onde.',
    'wave-cells.mod': 'Modulo usato dalla funzione “modulo”.',
    'wave-cells.motion': 'Come si muovono le onde nel loop.',
    // Nanna · simbolico
    'symbolic.rule': 'Regola di riscrittura dell’espressione.',
    'symbolic.init': 'Espressione di partenza.',
    'symbolic.start': 'Da quale passo si comincia.',
    'symbolic.offset': 'Sposta la finestra sull’evoluzione.',
    'symbolic.sweep': 'Quanto scorre la finestra in un loop.',
    // Ishkur · epicicloidi
    'epicycloid.mix': 'Mescola le due curve.',
    'epicycloid.b': 'Frequenza della seconda curva.',
    'epicycloid.c': 'Rapporto di velocità tra le curve.',
    'epicycloid.scale': 'Grandezza della seconda curva.',
    'epicycloid.turn': 'Rotazione della seconda curva.',
    'epicycloid.tmax': 'Quanta parte della curva si disegna.',
    'epicycloid.count': 'Numero di segmenti: più alto, curve più lisce.',
    'epicycloid.fill': 'Come si riempiono le forme.',
    'epicycloid.thick': 'Spessore delle linee.',
    'epicycloid.cycles': 'Giri dello sfasamento in un loop.',
    'epicycloid.breath': 'Quanto pulsa la grandezza.',
    // Eresh · intarsio
    'intarsia.b': 'Parametro b della funzione.',
    'intarsia.c': 'Parametro c della funzione.',
    'intarsia.animB': 'Quanto oscilla b nel tempo.',
    'intarsia.animC': 'Quanto oscilla c nel tempo.',
    // Inanna · Kuramoto
    'kuramoto.radius': 'Distanza degli oscillatori che si influenzano.',
    'kuramoto.alpha': 'Sfasamento: genera onde e spirali.',
    'kuramoto.coupling': 'Forza con cui gli oscillatori si sincronizzano.',
    'kuramoto.spread': 'Quanto variano le frequenze di ognuno.',
    'kuramoto.omega': 'Frequenza media di oscillazione.',
    // Ningal · funzioni annidate
    'nested-function.chain': 'Catena di funzioni annidate.',
    'nested-function.map': 'Bande ripetute o scala compressa.',
    'nested-function.density': 'Quanto sono fitte le bande.',
    // Erra · log-trig
    'log-trig.eq': 'L’equazione che genera il disegno.',
    'log-trig.divisor': 'Divide il risultato: cambia la fittezza delle bande.',
    'log-trig.zoomCycles': 'Zoom infinito: giri in un loop.',
    // Geshtinanna · frattali
    'fractal.set': 'Quale frattale disegnare.',
    'fractal.zoom': 'Ingrandimento in ottave (ognuna ×2).',
    'fractal.jr': 'Parte reale di c per Julia.',
    'fractal.ji': 'Parte immaginaria di c per Julia.',
    'fractal.iter': 'Calcoli massimi per punto: più alto, bordi più dettagliati.',
    'fractal.density': 'Quanto sono fitte le bande di colore.',
    'fractal.inside': 'Colore dei punti dentro l’insieme.',
    'fractal.breath': 'Quanto lo zoom va avanti e indietro.',
    'fractal.orbit': 'Quanto si muove c (solo Julia).',
    'fractal.flow': 'Quante volte i colori scorrono in un loop.',
    // Atrahasis · Lenia
    'lenia.R': 'Raggio del nucleo: grandezza delle creature.',
    'lenia.rings': 'Forma del nucleo ad anelli.',
    'lenia.mu': 'Densità ideale per crescere.',
    'lenia.sigma': 'Tolleranza intorno a μ: stretta, creature fragili.',
    // Etana · physarum
    'physarum.agents': 'Migliaia di agenti.',
    'physarum.sa': 'Apertura dei sensori.',
    'physarum.so': 'Quanto lontano guardano i sensori.',
    'physarum.ra': 'Quanto girano verso la traccia.',
    'physarum.speed': 'Lunghezza del passo di ogni agente.',
    'physarum.jitter': 'Movimento casuale.',
    'physarum.deposit': 'Quanta traccia lasciano.',
    'physarum.decay': 'Quanto in fretta evapora la traccia.',
    'physarum.diffuse': 'Quanto si allarga la traccia.',
    // Pazuzu · stormi
    'boids.count': 'Numero di agenti.',
    'boids.species': 'Gruppi che si evitano a vicenda.',
    'boids.vision': 'Quanto lontano vede ogni agente.',
    'boids.sep': 'Spinta a non scontrarsi.',
    'boids.ali': 'Spinta ad andare nella stessa direzione.',
    'boids.coh': 'Spinta a restare uniti.',
    'boids.speed': 'Velocità massima.',
    'boids.turn': 'Quanto in fretta curvano.',
    'boids.attract': 'Attrazione verso un bersaglio in movimento.',
    'boids.predator': 'Forza del predatore che li insegue.',
    'boids.pathCycles': 'Giri del bersaglio in un loop.',
    'boids.size': 'Grandezza delle frecce.',
    'boids.trail': 'Lunghezza delle scie.',
    'boids.blob': 'Morbidezza della mappa di densità.',
    'boids.cells': 'Risoluzione della mappa di densità.',
  };
  // chiavi che sono sempre "la formula"
  for (const k of ['fn', 'formula', 'eq', 'chain', 'type', 'set']) if (!H[k]) H[k] = H.func;

  const order = Object.fromEntries(CATS.map(([c], i) => [c, i]));
  const catOf = (g, d) => BY_GEN[g.id + '.' + d.key] || BY_KEY[d.key] || 'Regola';
  const helpOf = (g, d) => S[g.id + '.' + d.key] || H[d.key] || '';

  MJ.paramCats = CATS;
  MJ.paramHelp = helpOf;
  /** parametri di un generatore raggruppati nelle categorie comuni, in ordine fisso */
  MJ.paramLayout = (g) => {
    const groups = CATS.map(([cat, help]) => ({ cat, help, defs: [] }));
    for (const d of g.params) groups[order[catOf(g, d)]].defs.push(d);
    return groups.filter((x) => x.defs.length);
  };
  /** tutte le descrizioni in italiano (per controllare le traduzioni) */
  MJ.paramHelpAll = () => [...new Set([...CATS.map((c) => c[1]), ...MJ.generators.flatMap((g) => g.params.map((d) => helpOf(g, d)))].filter(Boolean))];
})();
