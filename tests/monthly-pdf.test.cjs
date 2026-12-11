// El informe consulta un mes y la entrega nativa nunca finge una descarga confirmada.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function environment() {
  const context = vm.createContext({ Uint8Array, URL, Blob, setTimeout, btoa });
  context.window = context;
  context.parent = context;
  for (const file of [
    'src/domains/shared/decimalMoney.js',
    'src/invoicing/money.js',
    'src/utils/businessNumbers.js',
    'src/utils/formatters.js',
    'src/utils/dates.js',
    'src/domains/personal/movementsDomain.js',
    'src/invoicing/exports.js',
    'src/ui/shared/pdfDownload.js',
    'src/ui/shared/monthlyPdf.js',
    'src/ui/views/business/businessProductionView.js',
  ]) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  }
  return context;
}
const fixture = () => ({
  movimientos: [
    {
      fecha: '2026-12-01',
      tipo: 'INGRESO',
      valor: 0.1,
      concepto: 'Ingreso diciembre',
      categoria: 'Sueldo',
    },
    {
      fecha: '2026-12-31',
      tipo: 'INGRESO',
      valor: 0.2,
      concepto: 'Segundo diciembre',
      categoria: 'Sueldo',
    },
    {
      fecha: '2026-12-07',
      tipo: 'GASTO',
      valor: 0.1,
      concepto: 'Gasto diciembre',
      categoria: 'Comida',
    },
    {
      fecha: '2026-11-30',
      tipo: 'INGRESO',
      valor: 99999,
      concepto: 'SOLO_NOVIEMBRE',
      categoria: 'Otro',
    },
    {
      fecha: '2027-01-01',
      tipo: 'INGRESO',
      valor: 99999,
      concepto: 'SOLO_ENERO',
      categoria: 'Otro',
    },
  ],
});
test('PDF de una tabla conserva detalle mensual y rentabilidad recalculada para el mes elegido', () => {
  const context = environment();
  const state = {
    productos: [{ id: 'p', negocioId: 'b', nombre: 'Producto ficticio', stock: 5 }],
    ventas: [
      {
        negocioId: 'b',
        fecha: '2026-12-02',
        detalles: [{ productoId: 'p', cantidad: 2, subtotal: 100, costoUnitario: 30 }],
      },
      {
        negocioId: 'b',
        fecha: '2026-11-02',
        detalles: [{ productoId: 'p', cantidad: 1, subtotal: 40, costoUnitario: 30 }],
      },
      {
        negocioId: 'otro',
        fecha: '2026-12-02',
        detalles: [{ productoId: 'p', cantidad: 9, subtotal: 900, costoUnitario: 30 }],
      },
    ],
  };
  const options = {
    scope: 'business',
    businessId: 'b',
    month: '2026-12',
    section: 'table',
    table: {
      title: 'Detalle de producción',
      columns: ['Fecha', 'Detalle'],
      items: [
        { date: '2026-12-01', cells: ['2026-12-01', 'LOTE_DICIEMBRE'] },
        { date: '2026-11-01', cells: ['2026-11-01', 'LOTE_NOVIEMBRE'] },
      ],
    },
  };
  const text = Buffer.from(context.MonthlyPdf.create(state, options)).toString('latin1');
  assert.match(text, /LOTE_DICIEMBRE/);
  assert.doesNotMatch(text, /LOTE_NOVIEMBRE/);
  options.table = {
    title: 'Rentabilidad',
    kind: 'profit',
    ids: ['p'],
    columns: ['Producto', 'Stock', 'Unidades', 'Ventas', 'Costo', 'Ganancia', 'Margen'],
    items: [],
  };
  const december = Buffer.from(context.MonthlyPdf.create(state, options)).toString('latin1');
  assert.match(december, /100 COP \| 60 COP \| 40 COP/);
  assert.doesNotMatch(december, /900 COP/);
  const november = Buffer.from(
    context.MonthlyPdf.create(state, { ...options, month: '2026-11' }),
  ).toString('latin1');
  assert.match(november, /40 COP \| 30 COP \| 10 COP/);
});
test('PDF personal filtra límites, tipo y mes sin modificar datos ni perder decimales', () => {
  const context = environment(),
    state = fixture(),
    before = JSON.stringify(state);
  const pdf = (section, month = '2026-12') =>
    Buffer.from(context.MonthlyPdf.create(state, { scope: 'personal', month, section })).toString(
      'latin1',
    );
  const all = pdf('summary');
  assert.match(all, /diciembre de 2026/);
  assert.match(all, /Ingreso diciembre/);
  assert.match(all, /Segundo diciembre/);
  assert.match(all, /Gasto diciembre/);
  assert.match(all, /Ingresos: 0,3 COP \| Gastos: 0,1 COP \| Balance del mes: 0,2 COP/);
  assert.doesNotMatch(all, /SOLO_NOVIEMBRE|SOLO_ENERO|SIMULACI/);
  assert.doesNotMatch(pdf('income'), /Gasto diciembre/);
  assert.doesNotMatch(pdf('expenses'), /Ingreso diciembre|Segundo diciembre/);
  assert.match(pdf('summary', '2026-10'), /Sin movimientos en este mes/);
  assert.equal(JSON.stringify(state), before);
  assert.equal(context.MonthlyPdf.monthRange('2024-02').to, '2024-02-29');
  assert.equal(context.MonthlyPdf.monthRange('2026-02').to, '2026-02-28');
  for (const month of ['2026-13', '2026-00', '', '../2026-12', '0000-02']) {
    assert.throws(() => pdf('summary', month), /mes válido/);
  }
});
test('PDF multipágina conserva xref y textos escapados en cada página', () => {
  const context = environment();
  const bytes = context.InvoiceExports.pdf(
    {},
    {
      report: {
        title: 'Informe de prueba',
        subtitle: 'diciembre de 2026',
        lines: Array.from({ length: 200 }, (_, i) => ({ text: `Fila ${i} (texto) \\ fin` })),
      },
    },
  );
  const text = Buffer.from(bytes).toString('latin1');
  assert.match(text, /%PDF-1.4/);
  assert.match(text, /Fila 199 \\\(texto\\\) \\\\ fin/);
  assert.ok((text.match(/\/Type \/Page\b/g) || []).length > 1);
  const offset = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(text.slice(offset, offset + 4), 'xref');
  for (const match of text.matchAll(/(\d{10}) 00000 n/g)) {
    assert.match(text.slice(Number(match[1])), /^\d+ 0 obj/);
  }
});
test('Android requiere confirmación exacta, propaga errores y nunca cae al navegador', async () => {
  const context = environment();
  const bytes = new Uint8Array(Buffer.from('%PDF-1.4\ntest'));
  let payload;
  context.document = {
    createElement() {
      throw new Error('No debe descargar en web');
    },
  };
  context.Capacitor = {
    isNativePlatform: () => true,
    registerPlugin: (name) => {
      assert.equal(name, 'PdfFiles');
      return {
        savePDF: async (data) => {
          payload = data;
          return {
            saved: true,
            bytes: bytes.length,
            name: 'prueba.pdf',
            location: 'Descargas/MiBolsillo',
          };
        },
      };
    },
  };
  const result = await context.PdfDownload.save(bytes, '../../prueba.pdf');
  assert.equal(Buffer.from(payload.base64, 'base64').compare(Buffer.from(bytes)), 0);
  assert.doesNotMatch(payload.name, /[\\/]/);
  assert.match(result.message, /PDF guardado: Descargas/);
  const classicPlugin = context.Capacitor.registerPlugin('PdfFiles');
  const registeredClient = context.Capacitor;
  context.Capacitor = { isNativePlatform: () => true, Plugins: { PdfFiles: classicPlugin } };
  assert.equal((await context.PdfDownload.save(bytes, 'clasico.pdf')).saved, true);
  context.Capacitor = registeredClient;
  context.Capacitor.registerPlugin = () => ({
    savePDF: async () => ({ saved: false, bytes: bytes.length }),
  });
  await assert.rejects(context.PdfDownload.save(bytes, 'prueba.pdf'), /no confirmó/);
  context.Capacitor.registerPlugin = () => ({
    savePDF: async () => {
      throw new Error('Sin espacio');
    },
  });
  await assert.rejects(context.PdfDownload.save(bytes, 'prueba.pdf'), /Sin espacio/);
  await assert.rejects(
    context.PdfDownload.save(new Uint8Array([1, 2, 3]), 'prueba.pdf'),
    /no es válido/,
  );
});
