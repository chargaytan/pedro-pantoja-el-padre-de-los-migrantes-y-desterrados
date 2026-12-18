/* =====================================================================
   ALTAR DEL PADRE PEDRO PANTOJA · servidor de veladoras (Google Apps Script)
   ---------------------------------------------------------------------
   Guarda cada veladora como una fila de la hoja «velas» de esta hoja de
   cálculo. Desde la página solo se puede LEER y AGREGAR: nadie puede editar
   ni borrar lo que otra persona dejó. Ver LEEME.md para instalarlo.

   Moderación manual: en la columna «estado» escribe  oculta  y esa veladora
   desaparece del altar en la siguiente consulta (máximo un minuto o dos).
   Para volver a mostrarla, borra la palabra.
   ===================================================================== */

const HOJA = 'velas';
const COLS = ['id','t','tipo','texto','nombre','px','py','pz','nivel','sop','visitante','estado'];
const LIMITES = {
  porVisitante: 3,        // veladoras por persona…
  ventanaSeg: 600,        // …cada 10 minutos
  globalPorMinuto: 40,    // tope general contra avalanchas
};
const OCULTA = /^(oculta|oculto|ocultar|no|x|borrar|borrada)$/i;

/* ---------- entradas web ---------- */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.accion === 'velas') {
    const desde = Number(p.desde) || 0;
    const { velas, ocultas } = leer_();
    return json_({ ok: true, velas: desde ? velas.filter(v => v.t >= desde) : velas, ocultas });
  }
  return json_({ ok: true, altar: 'Padre Pedro Pantoja' });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (_) { return json_({ ok: false }); }
  if (!d || d.accion !== 'nueva') return json_({ ok: false });

  // trampa para robots: la página siempre manda «web» vacío
  if (d.web) return json_({ ok: true, t: Date.now() });

  // validación estricta de cada campo
  const id = String(d.id || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return json_({ ok: false });
  const tipo = d.tipo === 'peticion' ? 'peticion' : 'agradecimiento';
  const texto = String(d.texto || '').replace(/\s+$/,'').slice(0, 500).trim();
  const nombre = String(d.nombre || '').slice(0, 60).trim();
  const visitante = String(d.visitante || 'anon').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'anon';
  const sop = d.sop === 'pared' ? 'pared' : d.sop === 'altar' ? 'altar' : 'piso';
  const px = Number(d.px), py = Number(d.py), pz = Number(d.pz), nivel = Number.isFinite(Number(d.nivel)) ? Number(d.nivel) : -1;
  if (!texto) return json_({ ok: false, mensaje: 'Escribe tu intención antes de continuar.' });
  if (![px, py, pz].every(Number.isFinite) || Math.abs(px) > 4.2 || py < -0.1 || py > 3 || pz < -5.5 || pz > 7) return json_({ ok: false });

  // filtro de contenido (el mismo que ve la página)
  const aviso = revisar(texto + ' \n ' + nombre);
  if (aviso) return json_({ ok: false, mensaje: aviso });

  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return json_({ ok: false });
  try {
    // límites: por persona, texto repetido y tope general
    const kV = 'v:' + visitante, kG = 'g:' + Math.floor(Date.now() / 60000);
    const nV = Number(cache.get(kV) || 0), nG = Number(cache.get(kG) || 0);
    if (visitante !== 'anon' && nV >= LIMITES.porVisitante) return json_({ ok: false, mensaje: 'Ya encendiste varias veladoras seguidas. Espera unos minutos para dejar otra, por favor.' });
    if (nG >= LIMITES.globalPorMinuto) return json_({ ok: false, mensaje: 'Hay muchas personas encendiendo veladoras en este momento. Intenta de nuevo en un minuto, por favor.' });
    const kT = 'x:' + huella_(FILTRO.normal(texto));
    if (cache.get(kT)) return json_({ ok: false, mensaje: 'Esa intención ya está en el altar. Si quieres, escribe una distinta.' });

    const h = hoja_();
    // la misma veladora nunca se reescribe: si el id ya existe, no se toca
    if (h.getLastRow() > 1 && h.getRange(2, 1, h.getLastRow() - 1, 1).createTextFinder(id).matchEntireCell(true).findNext())
      return json_({ ok: false });

    const t = Date.now();
    // el apóstrofo obliga a guardar como texto: así nadie puede meter fórmulas en la hoja
    const txt = v => "'" + v;
    h.appendRow([txt(id), t, tipo, txt(texto), txt(nombre), px, py, pz, nivel, sop, txt(visitante), '']);
    cache.put(kV, String(nV + 1), LIMITES.ventanaSeg);
    cache.put(kG, String(nG + 1), 90);
    cache.put(kT, '1', 6 * 3600);
    cache.remove('lista');
    return json_({ ok: true, t });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- lectura ---------- */
function leer_() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get('lista');
  if (guardado) return JSON.parse(guardado);
  const h = hoja_(), n = h.getLastRow() - 1;
  const velas = [], ocultas = [];
  if (n > 0) {
    const filas = h.getRange(2, 1, n, COLS.length).getValues();
    for (const f of filas) {
      const id = String(f[0]); if (!id) continue;
      if (OCULTA.test(String(f[11]).trim())) { ocultas.push(id); continue; }
      velas.push({ id, t: Number(f[1]) || 0, tipo: f[2] === 'peticion' ? 'peticion' : 'agradecimiento', texto: String(f[3]), nombre: String(f[4]),
        px: Number(f[5]), py: Number(f[6]), pz: Number(f[7]), nivel: Number(f[8]), sop: String(f[9]) });
    }
  }
  const r = { velas, ocultas }, s = JSON.stringify(r);
  if (s.length < 95000) cache.put('lista', s, 20);   // la caché aguanta hasta ~100 KB
  return r;
}

/* ---------- utilidades ---------- */
function hoja_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let h = ss.getSheetByName(HOJA);
  if (!h) {
    h = ss.insertSheet(HOJA);
    h.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
    h.setFrozenRows(1);
    h.setColumnWidth(4, 420);
  }
  return h;
}
function huella_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)).slice(0, 32);
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- para el editor ---------- */
// Ejecuta «instalar» una vez desde el editor: crea la hoja y pide los permisos.
function instalar() { hoja_(); Logger.log('Listo. Ahora: Implementar → Nueva implementación → Aplicación web.'); }
// Ejecuta «probarFiltro» para ver qué haría el filtro con un texto.
function probarFiltro() { Logger.log(revisar('Por mi familia, que sigue en camino.') || 'se publicaría'); }
// Si la hoja se editó a mano y no ves el cambio, ejecuta esto para limpiar la caché.
function limpiarCache() { CacheService.getScriptCache().remove('lista'); }

/* =====================================================================
   FILTRO (copia exacta del que usa la página; si cambias uno, cambia el otro)
   ===================================================================== */
/* ---------- filtro de intenciones ----------
   Bloquea groserías, contenido sexual, amenazas y violencia, odio y discriminación,
   acusaciones, datos personales y spam. La misma función corre en el navegador
   (aviso inmediato) y en el servidor (la que de verdad decide).
   Para ajustar: agrega palabras a las listas, sin acentos y en minúsculas. */
const FILTRO=(()=>{
const L=s=>new Set(s.trim().split(/\s+/));
// groserías e insultos
const GROSERIAS=L(`puta putas puto putos putita putito putitas putazo putazos putiza putero puteros putear pinche pinches pinchi
verga vergas vergazo vergazos vergudo verguero culero culera culeros culeras culo culos pendejo pendeja pendejos pendejas pendejada pendejadas
cabron cabrona cabrones cabronas cabronada mamada mamadas mames mamon mamona mamones mamar zorra zorras mierda mierdas mierdero
carajo cono conos joder jodido jodida jodidos jodete ojete ojetes naco nacos idiota idiotas imbecil imbeciles estupido estupida estupidos estupidas
tarado tarada tarados malparido malparidos malnacido malnacidos hdp ptm alv vrg nmms ctm hdtpm pucha huevon huevona huevones bastardo bastardos
prostituta prostitutas mampo babosa baboso babosos cagar cagada cagado pedo pedos lacra lacras escoria madrazo madrazos madrear madreado madreada
chingadazo chingadazos culiado culiao gilipollas capullo pajero pajera mierdoso
fuck fucking fucker motherfucker shit bitch bitches bastard asshole dick dicks cock pussy cunt wtf stfu`);
// contenido sexual
const SEXUAL=L(`porno porn porns xxx nudes nude packs onlyfans follar follando cogerte cogeme cojer cogelona pene penes vagina vaginas tetas tetona tetonas
chichis chichotas nalgas nalgona nalgonas panocha panochas orgasmo orgasmos puneta punetas chaquetero chaqueteros sexy sexting
cachonda cachondo calenturienta encuerada encuerado encueradas boobs tits horny blowjob`);
const RAIZ_SEX=[/^masturb/,/^porn/,/^orgasm/,/^fornic/,/^eyacul/,/^felaci/,/^sodomi/,/^xxx/];
// odio y discriminación
const ODIO=L(`joto jotos maricon maricones marica maricas lencha lenchas tortillera tortilleras travelo travelos mayate mayates sudaca sudacas
veneco venecos simio simios retrasado retrasada retrasados retrasadas mongol mongolo mongola mongolos subnormal subnormales
nigga niggas nigger niggers faggot faggots fag`);
// raíces de groserías (con variantes de escritura)
const RAICES=[/^(ch|x|sh)ing[aeiou]/,/^verg/,/^pendej/,/^cabron/,/^culer/,/^put[aoie]/,/^mierd/,/^jod[ie]/,/^mam[oa]n/,/^encabron/,/^fuck/,/^motherf/];
// acusaciones: se permiten como intención por un grupo ("por los secuestradores, que se arrepientan"), no como señalamiento
const ACUSACIONES=L(`ratero ratera rateros rateras rata ratas corrupto corrupta corruptos corruptas asesino asesina asesinos asesinas violador violadores violadora
pedofilo pedofilos pedofila pederasta pederastas narco narcos narcotraficante narcotraficantes ladron ladrona ladrones ladronas estafador estafadora estafadores
mentiroso mentirosa mentirosos mentirosas delincuente delincuentes secuestrador secuestradores secuestradora extorsionador extorsionadores traidor traidores traidora
encubridor encubridores encubridora fraudulento sinverguenza sinverguenzas abusador abusadores abusadora acosador acosadores`);
// frases (sobre el texto normalizado)
const AMENAZAS=[
 /\b(te|los|las|lo|la|les|le)\s+(voy|vamos|van|vas|va)\s+a\s+(matar|partir|quemar|levantar|desaparecer|golpear|madrear|violar|picar|balacear|torturar|colgar|chingar)/,
 /\b(hay\s+que|deberian|debemos|deben|quiero)\s+(matar|quemar|colgar|desaparecer|exterminar|linchar|fusilar|balacear|torturar)/,
 /\bojala\s+(que\s+)?(te|se|les?|lo|la|los|las)\s+(mueras?|mueran|muera|maten|mate|pudras?|pudran|pudra|quemes?|quemen|queme)\b/,
 /\b(mueranse|muerete|matenl[oa]s?|matalos|matalas|maten\s+a|quemenl[oa]s|pudranse|pudrete|exterminenl[oa]s|linchenl[oa]s)\b/,
 /\bmuerte\s+a\s+(los|las|el|la|todos|todas)\b/,
 /\bque\s+se\s+(mueran|pudran|muera|pudra)\b/,
 /\b(exterminar|exterminio|limpieza\s+social|descuartiz|decapit|degoll)/,
];
const XENOFOBIA=[
 /\b(fuera|largo|afuera)\s+(de\s+aqui\s+)?(los\s+|las\s+|esos\s+)?(migrantes|extranjeros|ilegales|indocumentados|centroamericanos|hondurenos|haitianos|venezolanos|guatemaltecos|salvadorenos|cubanos|negros|indios)\b/,
 /\b(regresen(se)?|largense|vayanse)\s+a\s+(su|sus)\s+pais/,
 /\bque\s+(los\s+|las\s+)?deporten\b/,
 /\b(malditos?|malditas?|sucios?|sucias?|asquerosos?|asquerosas?|esos)\s+(mojados?|indios?|indias?|negros?|negras?|migrantes|hondurenos?|centroamericanos?|haitianos?|venezolanos?|chinos?|extranjeros?)\b/,
 /\b(migrantes|extranjeros|indocumentados|ellos|ellas)\s+(son\s+)?(una\s+|unos\s+|unas\s+)?(plaga|basura|parasitos|invasores|lacras?|escoria|animales|delincuentes)\b/,
];
const AUTOLESION=/\b(me\s+quiero\s+(matar|morir|suicidar)|quiero\s+(morirme|matarme|suicidarme)|me\s+voy\s+a\s+(matar|suicidar|quitar\s+la\s+vida)|voy\s+a\s+suicidarme|suicidarme|quitarme\s+la\s+vida|ya\s+no\s+quiero\s+vivir|no\s+quiero\s+seguir\s+viviendo)\b/;
const EMOJIS=/[\u{1F595}\u{1F346}\u{1F351}\u{1F4A6}\u{1F52B}\u{1F52A}\u{1F4A9}\u{1F51E}\u{1F445}]/u;
const LEET={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','8':'b','@':'a','$':'s','!':'i','|':'i'};
const normal=t=>String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g,'')
  .replace(/[0134578@$!|](?=[a-z])/g,c=>LEET[c])          // número o signo antes de letra: p3ndejo, @lv
  .replace(/([a-z])([0134578@$])(?![0-9])/g,(m,a,b)=>a+LEET[b]); // número al final de palabra: put0
const tokens=t=>normal(t).split(/[^a-z]+/).filter(Boolean);
function palabras(t){
  const tk=tokens(t),out=[];
  for(const w of tk)out.push(w,w.replace(/(.)\1+/g,'$1'));
  // palabras escondidas: letras sueltas ("p u t o") o pedazos unidos por signos ("pu.to", "chin-ga-da")
  let run='';for(const w of tk){if(w.length===1)run+=w;else{if(run.length>2)out.push(run);run=''}}if(run.length>2)out.push(run);
  for(const m of normal(t).match(/[a-z]+(?:[^a-z\s]+[a-z]+)+/g)||[]){const j=m.replace(/[^a-z]/g,'');out.push(j,j.replace(/(.)\1+/g,'$1'))}
  return out;
}
const MSJ={
  enlace:'Por favor no incluyas enlaces, correos ni cuentas de redes sociales.',
  datos:'Por favor no incluyas números de teléfono ni otros datos personales.',
  groseria:'Este es un espacio de oración. Tu intención tiene palabras que no se pueden publicar aquí. Cámbialas, por favor.',
  sexual:'Este es un espacio de oración para todo público. Tu intención tiene contenido que no se puede publicar aquí. Escríbela de otra forma, por favor.',
  violencia:'Este es un espacio de paz. No se pueden publicar amenazas ni deseos de daño contra nadie. Escribe tu intención de otra forma, por favor.',
  odio:'El padre Pantoja dedicó su vida a recibir a todos. Aquí no se pueden publicar mensajes que desprecien a nadie por su origen, su color, su cuerpo o a quién ama.',
  acusa:'Este es un espacio de oración y no se pueden publicar acusaciones ni señalamientos contra nadie. Escribe tu intención de otra forma, por favor.',
  crisis:'Gracias por escribir. Si estás pasando por un momento muy difícil, no tienes que cargarlo solo: en México puedes llamar gratis a la Línea de la Vida, 800 911 2000, a cualquier hora del día. Esta intención no se publicará, pero puedes escribir otra.',
  spam:'Revisa tu intención: tiene letras o signos repetidos de más.',
  vacio:'Escribe tu intención con palabras, por favor.',
};
function revisar(t){
  t=String(t||'');
  if(/https?:|www\.|\.(com|mx|net|org|info|xyz|io|ly|me)\b|@[a-z0-9_.]{2,}|wa\.me|t\.me/i.test(t))return MSJ.enlace;
  const sinAnios=t.replace(/\b(1[89]|20)\d{2}\b/g,' ');
  if(/(\d[\s.()\-]?){8,}/.test(sinAnios))return MSJ.datos;
  if(!/[a-záéíóúñü]/i.test(t))return MSJ.vacio;
  if(/(.)\1{6,}/u.test(t.replace(/\s/g,'')))return MSJ.spam;
  const n=' '+tokens(t).join(' ')+' ';
  if(AUTOLESION.test(n))return MSJ.crisis;
  if(EMOJIS.test(t))return MSJ.groseria;
  const ws=palabras(t);
  if(ws.some(w=>SEXUAL.has(w)||RAIZ_SEX.some(r=>r.test(w))))return MSJ.sexual;
  if(ws.some(w=>ODIO.has(w))||XENOFOBIA.some(r=>r.test(n)))return MSJ.odio;
  if(ws.some(w=>GROSERIAS.has(w)||RAICES.some(r=>r.test(w))))return MSJ.groseria;
  if(AMENAZAS.some(r=>r.test(n)))return MSJ.violencia;
  const tk=tokens(t);
  const acusa=tk.some((w,i)=>{if(!ACUSACIONES.has(w))return false;
    // "por los/las/el/la/todos los ..." es una intención; "por ratero" o "es un ratero" es señalamiento
    const a=tk.slice(Math.max(0,i-3),i).join(' ');
    return !(/\bpor\s+(todos\s+|todas\s+)?(los|las|el|la|esos|esas|aquellos|aquellas)(\s+[a-z]+)?$/.test(a)||/\b(para|que|a|de)\s+(todos\s+|todas\s+)?(los|las|esos|esas|aquellos|aquellas)(\s+[a-z]+)?$/.test(a))});
  if(acusa)return MSJ.acusa;
  return null;
}
return{revisar,normal};
})();
const revisar=FILTRO.revisar;
