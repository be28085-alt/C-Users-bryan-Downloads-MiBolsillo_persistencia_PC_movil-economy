package com.mibolsillo.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.Arrays;

/** Guarda exclusivamente PDF y confirma sus bytes antes de publicar éxito. */
@CapacitorPlugin(name = "PdfFiles")
public class PdfFilesPlugin extends Plugin {
    private byte[] decode(PluginCall call) throws Exception {
        String encoded = call.getString("base64", "");
        String name = call.getString("name", "");
        if (!name.matches("[a-zA-Z0-9._-]{1,180}\\.pdf") || encoded.length() > 28 * 1024 * 1024) {
            throw new IllegalArgumentException("Nombre o tamaño de PDF no válido.");
        }
        byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
        if (bytes.length < 5 || bytes.length > 20 * 1024 * 1024 ||
            bytes[0] != '%' || bytes[1] != 'P' || bytes[2] != 'D' || bytes[3] != 'F' || bytes[4] != '-') {
            throw new IllegalArgumentException("El archivo no es un PDF válido.");
        }
        return bytes;
    }

    @PluginMethod
    public void savePDF(PluginCall call) {
        Uri uri = null;
        try {
            byte[] bytes = decode(call);
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.setType("application/pdf");
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.putExtra(Intent.EXTRA_TITLE, call.getString("name"));
                startActivityForResult(call, intent, "documentSelected");
                return;
            }
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, call.getString("name"));
            values.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MiBolsillo");
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("No se pudo crear el archivo.");
            writeAndVerify(uri, bytes);
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.Downloads.IS_PENDING, 0);
            if (getContext().getContentResolver().update(uri, ready, null, null) != 1) {
                throw new IllegalStateException("No se pudo publicar el archivo guardado.");
            }
            resolve(call, uri, bytes.length, "Descargas/MiBolsillo");
        } catch (Exception error) {
            // Un fallo no deja un archivo parcial que parezca un informe terminado.
            if (uri != null) {
                try { getContext().getContentResolver().delete(uri, null, null); }
                catch (Exception ignored) { /* Android mantiene el archivo pendiente, sin publicarlo. */ }
            }
            call.reject("No se guardó el PDF. Revisa el espacio disponible y vuelve a intentarlo.", "PDF_SAVE_FAILED");
        }
    }

    @ActivityCallback
    private void documentSelected(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Descarga cancelada. Puedes volver a elegir dónde guardar.", "PDF_CANCELLED");
            return;
        }
        Uri uri = result.getData().getData();
        try {
            byte[] bytes = decode(call);
            writeAndVerify(uri, bytes);
            resolve(call, uri, bytes.length, "Ubicación seleccionada");
        } catch (Exception error) {
            call.reject("No se confirmó el PDF. Revisa la ubicación y vuelve a intentarlo.", "PDF_SAVE_FAILED");
        }
    }

    private void writeAndVerify(Uri uri, byte[] bytes) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        try (OutputStream output = resolver.openOutputStream(uri, "wt")) {
            if (output == null) throw new IllegalStateException("Destino no disponible.");
            output.write(bytes);
            output.flush();
        }
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        int total = 0;
        try (InputStream input = resolver.openInputStream(uri)) {
            if (input == null) throw new IllegalStateException("No se puede verificar el PDF.");
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                total += count;
                if (total > bytes.length) throw new IllegalStateException("Tamaño inesperado.");
                digest.update(buffer, 0, count);
            }
        }
        if (total != bytes.length || !Arrays.equals(digest.digest(), MessageDigest.getInstance("SHA-256").digest(bytes))) {
            throw new IllegalStateException("La verificación del PDF no coincide.");
        }
    }

    private void resolve(PluginCall call, Uri uri, int bytes, String location) {
        String name = call.getString("name");
        // MediaStore puede renombrar un archivo repetido; se comunica el nombre real.
        try (Cursor cursor = getContext().getContentResolver().query(uri,
            new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
        }
        JSObject result = new JSObject();
        result.put("saved", true);
        result.put("bytes", bytes);
        result.put("name", name);
        result.put("uri", uri.toString());
        result.put("location", location);
        call.resolve(result);
    }
}
