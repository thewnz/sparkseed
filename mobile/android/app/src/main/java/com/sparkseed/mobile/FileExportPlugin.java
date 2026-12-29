package com.sparkseed.mobile;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "FileExport")
public class FileExportPlugin extends Plugin {

    private final ExecutorService ioPool = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void saveFile(PluginCall call) {
        String rawName = call.getString("filename", "sparkseed-export.txt");
        String base64 = call.getString("base64", "");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (base64 == null || base64.isEmpty()) {
            call.reject("导出内容为空。");
            return;
        }
        String safeName = sanitizeFilename(rawName);
        ioPool.execute(() -> {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String savedPath;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContext().getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType != null && !mimeType.isEmpty() ? mimeType : "application/octet-stream");
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Sparkseed");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        throw new IllegalStateException("无法在系统下载目录创建文件。");
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) throw new IllegalStateException("无法写入导出文件。");
                        out.write(bytes);
                        out.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    savedPath = "Download/Sparkseed/" + safeName;
                } else {
                    File dir = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Sparkseed");
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    savedPath = outFile.getAbsolutePath();
                }
                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("filename", safeName);
                result.put("path", savedPath);
                call.resolve(result);
            } catch (Exception ex) {
                call.reject("保存导出文件失败：" + (ex.getMessage() != null ? ex.getMessage() : "未知错误"));
            }
        });
    }

    private String sanitizeFilename(String input) {
        String name = input == null ? "" : input.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|\\r\\n]+", "_");
        if (name.isEmpty()) name = "sparkseed-export.txt";
        if (name.length() > 140) name = name.substring(name.length() - 140);
        return name;
    }

    @Override
    protected void handleOnDestroy() {
        ioPool.shutdownNow();
        super.handleOnDestroy();
    }
}
