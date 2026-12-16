// El ganado es la otra mitad del patrimonio y vivia en otra app: los animales,
// su alimento y su venta estan en la base de la carniceria, no en esta. Sin este
// endpoint habia que mirar dos pantallas para saber cuanto rinde la plata, y el
// ROI del ganado no entraba nunca al acumulado de north.
//
// Lee las vistas de la app de ganado y devuelve el ciclo de cada lote. No
// escribe nada: la fuente de verdad sigue siendo la base de la carniceria.
//
// Necesita dos variables en Vercel. Si falta alguna NO tira 500: contesta
// origen "sin conexion" y dice que falta, porque la pantalla tiene que poder
// mostrar lo ultimo que guardo en vez de quedarse en blanco. Es la misma regla
// del latido: un estado defendible e invisible es un bug.
const URL_GANADO = process.env.SELECTA_URL;
const CLAVE = process.env.SELECTA_SERVICE_KEY;

async function traer(ruta) {
  const r = await fetch(`${URL_GANADO}/rest/v1/${ruta}`, {
    headers: { apikey: CLAVE, Authorization: `Bearer ${CLAVE}` },
  });
  if (!r.ok) throw new Error(`la base contesto ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (!URL_GANADO || !CLAVE) {
    const faltan = [!URL_GANADO && 'SELECTA_URL', !CLAVE && 'SELECTA_SERVICE_KEY'].filter(Boolean);
    return res.status(200).json({
      origen: 'sin conexion',
      motivo: `falta ${faltan.join(' y ')} en Vercel: la pantalla muestra lo ultimo guardado a mano`,
      lotes: [],
    });
  }

  try {
    const [lotes, config] = await Promise.all([
      traer('v_ganado_lotes?select=codigo,descripcion,fecha_compra,animales,activos,vendidos,kg_compra,kg_venta,total_compra,alimento,gastos,costo_total,ingreso_venta,ganancia_neta,roi,ultima_venta,kg_actual,ultima_pesada&order=fecha_compra'),
      traer('ganado_config?select=clave,valor'),
    ]);

    const cfg = Object.fromEntries(config.map((f) => [f.clave, Number(f.valor)]));
    const num = (x) => (x == null ? null : Number(x));

    return res.status(200).json({
      origen: 'selecta',
      sincronizadoAl: new Date().toISOString(),
      precioKgVivo: cfg.precio_kg_vivo || null,
      lotes: lotes.map((l) => ({
        codigo: l.codigo,
        desc: l.descripcion,
        compra: l.fecha_compra,
        venta: l.ultima_venta,
        animales: l.animales,
        activos: l.activos,
        vendidos: l.vendidos,
        // Un lote esta cerrado cuando no le queda ningun animal vivo, y es
        // "parcial" cuando ya vendio algunos y le quedan otros: el L007 vendio
        // dos a Selecta y sigue con animales en el campo. Se deduce de los
        // animales y no se guarda como estado, porque un estado guardado
        // termina contradiciendo a los hechos que lo generaron.
        estado: l.activos === 0 ? 'cerrado' : (l.vendidos > 0 ? 'parcial' : 'abierto'),
        kgCompra: num(l.kg_compra),
        kgVenta: num(l.kg_venta),
        kgActual: num(l.kg_actual),
        ultimaPesada: l.ultima_pesada,
        capital: num(l.total_compra),
        alimento: num(l.alimento),
        gastos: num(l.gastos),
        costo: num(l.costo_total),
        ingreso: num(l.ingreso_venta),
        ganancia: num(l.ganancia_neta),
        roi: num(l.roi),
      })),
    });
  } catch (e) {
    return res.status(200).json({
      origen: 'no se pudo',
      motivo: String(e.message || e).slice(0, 300),
      lotes: [],
    });
  }
}
