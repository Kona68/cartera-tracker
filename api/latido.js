// Mantiene despierto el proyecto de Supabase y deja constancia de haber corrido.
//
// El plan gratuito pausa los proyectos tras una semana sin actividad, y eso ya
// pasó: el 20/11 la app no abría porque la base estaba dormida desde agosto.
// Una consulta diaria alcanza para que no vuelva a pasar.
//
// Pero lo que alcanza para despertar la base no alcanza para SABER si el cron
// corrió. Hasta el 5/12 esto hacía sólo un select, así que no dejaba ninguna
// huella: ese día "latido.ultimo" marcaba el 25/11 y ese dato no significaba
// nada, porque nadie lo escribía. No había forma de distinguir "el cron viene
// corriendo" de "el cron está caído y a la base la despierta el navegador".
// Justo al lado, el cron de alertas llevaba meses fallando en silencio por una
// variable de entorno que faltaba, y nada lo mostraba. Un latido que no deja
// rastro no se puede auditar, y entonces no sirve como garantía de nada.
//
// La tabla "latido" sigue con su única política de SELECT para anon: abrirle un
// UPDATE al rol público para sellar una hora no vale lo que expone. El sello
// usa SUPABASE_SERVICE_KEY, que salta RLS y vive sólo en el servidor. Si esa
// variable no está cargada, el latido despierta la base igual y la respuesta
// DICE que el rastro no se guardó, en vez de devolver un ok que no es cierto.
//
// Variables de entorno: SUPABASE_SERVICE_KEY (opcional, para el sello),
// CRON_SECRET (opcional, lo pone Vercel solo).

const SUPABASE_URL = 'https://ahkdtgjwiphksdacuddq.supabase.co';
const PUBLICA = 'sb_publishable_uRaUHjPrvMZqHcDJ1H3E6g_l1_4oGcy';

// La tabla es de una sola fila por diseño, con id = 1 de default.
async function sellar() {
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!key) {
    return { rastro: 'sin cargar', motivo: 'falta SUPABASE_SERVICE_KEY: el latido corrió pero no queda anotado' };
  }
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/latido?id=eq.1`, {
      method: 'PATCH',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ ultimo: new Date().toISOString() }),
    });
    if (!r.ok) return { rastro: 'no se pudo', estado: r.status, motivo: (await r.text()).slice(0, 200) };
    const filas = await r.json();
    return { rastro: 'guardado', ultimo: filas[0]?.ultimo ?? null };
  } catch (e) {
    return { rastro: 'no se pudo', motivo: String(e).slice(0, 200) };
  }
}

export default async function handler(req, res) {
  const secreto = process.env.CRON_SECRET;
  if (secreto && req.headers.authorization !== `Bearer ${secreto}` && req.query.manual !== '1') {
    return res.status(401).json({ error: 'no autorizado' });
  }

  const t0 = Date.now();
  try {
    // La lectura va primero: es la que despierta la base, y no necesita clave.
    const r = await fetch(`${SUPABASE_URL}/rest/v1/latido?select=ultimo&limit=1`, {
      headers: { apikey: PUBLICA, Authorization: `Bearer ${PUBLICA}` },
    });
    const ms = Date.now() - t0;

    if (!r.ok) {
      return res.status(200).json({
        despierta: false, estado: r.status, ms,
        detalle: await r.text(),
        rastro: 'no se pudo', motivo: 'la base no contestó, así que tampoco se intentó sellar',
        // Un proyecto pausado tarda unos minutos en volver, y lo despierta el
        // propio pedido: por eso se informa y no se reintenta acá.
        nota: 'La base no contestó bien. Si estaba pausada, este mismo pedido la empieza a despertar.',
      });
    }

    const previo = (await r.json())[0]?.ultimo ?? null;
    const sello = await sellar();
    return res.status(200).json({ despierta: true, ms, previo, ...sello });
  } catch (e) {
    return res.status(200).json({
      despierta: false, ms: Date.now() - t0, detalle: String(e),
      rastro: 'no se pudo', motivo: 'falló la lectura',
    });
  }
}
