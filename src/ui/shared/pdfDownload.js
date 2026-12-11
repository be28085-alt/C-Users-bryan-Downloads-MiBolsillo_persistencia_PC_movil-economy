/** Entrega PDF: Android confirma el archivo; la web solo confirma la solicitud. */
(function () {
  'use strict';
  function bridge() {
    // La entrada adaptable vive en un marco del mismo origen que Capacitor.
    return window.Capacitor || window.parent?.Capacitor;
  }
  async function save(bytes, filename) {
    if (
      !(bytes instanceof Uint8Array) ||
      bytes.length > 20 * 1024 * 1024 ||
      String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-'
    ) {
      throw new Error('El informe PDF no es válido o supera 20 MB.');
    }
    const name =
      String(filename)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/\.pdf$/i, '') + '.pdf';
    const capacitor = bridge();
    if (capacitor?.isNativePlatform()) {
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      // Las entradas con scripts clásicos reciben Plugins desde el puente Android.
      // registerPlugin existe cuando se usa el cliente empaquetado de Capacitor.
      const plugin = capacitor.Plugins?.PdfFiles || capacitor.registerPlugin?.('PdfFiles');
      if (!plugin?.savePDF) {
        throw new Error(
          'Esta instalación no dispone del guardado PDF. Actualiza la app y reintenta.',
        );
      }
      const result = await plugin.savePDF({
        name,
        base64: btoa(binary),
      });
      if (result?.saved !== true || result.bytes !== bytes.length) {
        throw new Error('Android no confirmó el archivo. Puedes reintentar la descarga.');
      }
      return { ...result, message: `PDF guardado: ${result.location} / ${result.name}` };
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return {
      saved: false,
      name,
      message: 'Descarga PDF solicitada. Revisa las descargas del navegador.',
    };
  }
  window.PdfDownload = { save };
})();
