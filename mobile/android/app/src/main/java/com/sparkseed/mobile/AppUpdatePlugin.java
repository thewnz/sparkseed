package com.sparkseed.mobile;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicReference<HttpURLConnection> activeConn = new AtomicReference<>(null);

    private File updatesDir() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private static String sanitizeName(String raw) {
        String name = raw == null ? "" : raw.trim().replaceAll("[^A-Za-z0-9._-]", "_");
        if (name.isEmpty() || !name.toLowerCase(Locale.ROOT).endsWith(".apk")) {
            return "sparkseed-update.apk";
        }
        return name;
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(Character.forDigit((b >> 4) & 0xF, 16));
            sb.append(Character.forDigit(b & 0xF, 16));
        }
        return sb.toString();
    }

    @PluginMethod
    public void downloadApk(PluginCall call) {
        String urlStr = call.getString("url", "");
        String expectedSha = call.getString("sha256", "").trim().toLowerCase(Locale.ROOT);
        String fileName = sanitizeName(call.getString("fileName", "sparkseed-update.apk"));
        if (!urlStr.startsWith("https://")) {
            call.reject("仅支持 HTTPS 安全地址下载更新包。");
            return;
        }
        cancelled.set(false);
        executor.execute(() -> {
            File dir = updatesDir();
            File partFile = new File(dir, fileName + ".part");
            File finalFile = new File(dir, fileName);
            HttpURLConnection conn = null;
            try {
                // Clean old cached APKs to avoid wasting storage
                File[] existing = dir.listFiles();
                if (existing != null) {
                    for (File f : existing) {
                        if (!f.getName().equals(finalFile.getName())) f.delete();
                    }
                }
                if (partFile.exists()) partFile.delete();

                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                activeConn.set(conn);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "Sparkseed-Android-Updater");
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    throw new Exception("下载更新失败（HTTP " + code + "）");
                }
                long total = conn.getContentLengthLong();
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long received = 0;
                int lastPct = -1;
                long lastEmit = 0;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(partFile)) {
                    byte[] buf = new byte[32768];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (cancelled.get()) {
                            throw new InterruptedException("CANCELLED");
                        }
                        out.write(buf, 0, n);
                        digest.update(buf, 0, n);
                        received += n;
                        long now = System.currentTimeMillis();
                        int pct = total > 0 ? (int) Math.min(99, (received * 100L) / total) : 0;
                        if (pct != lastPct && (now - lastEmit >= 200 || pct - lastPct >= 2)) {
                            lastPct = pct;
                            lastEmit = now;
                            JSObject ev = new JSObject();
                            ev.put("percent", pct);
                            ev.put("received", received);
                            ev.put("total", total);
                            notifyListeners("downloadProgress", ev);
                        }
                    }
                    out.flush();
                }

                if (cancelled.get()) {
                    throw new InterruptedException("CANCELLED");
                }

                String actualSha = toHex(digest.digest());
                if (!expectedSha.isEmpty() && !expectedSha.equals(actualSha)) {
                    partFile.delete();
                    call.reject("安装包完整性校验失败，已自动清理缓存，请重试。");
                    return;
                }

                if (finalFile.exists()) finalFile.delete();
                if (!partFile.renameTo(finalFile)) {
                    partFile.delete();
                    call.reject("无法保存下载完成的安装包。");
                    return;
                }

                JSObject doneEv = new JSObject();
                doneEv.put("percent", 100);
                doneEv.put("received", received);
                doneEv.put("total", received);
                notifyListeners("downloadProgress", doneEv);

                JSObject ret = new JSObject();
                ret.put("path", finalFile.getAbsolutePath());
                ret.put("size", received);
                ret.put("sha256", actualSha);
                call.resolve(ret);
            } catch (InterruptedException ie) {
                if (partFile.exists()) partFile.delete();
                call.reject("已取消下载。");
            } catch (Exception e) {
                if (partFile.exists()) partFile.delete();
                call.reject(cancelled.get() ? "已取消下载。" : (e.getMessage() != null ? e.getMessage() : "下载更新失败。"));
            } finally {
                activeConn.compareAndSet(conn, null);
                if (conn != null) {
                    try { conn.disconnect(); } catch (Exception ignored) {}
                }
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelled.set(true);
        HttpURLConnection conn = activeConn.getAndSet(null);
        if (conn != null) {
            executor.execute(() -> {
                try { conn.disconnect(); } catch (Exception ignored) {}
            });
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String path = call.getString("path", "");
        if (path.isEmpty()) {
            call.reject("找不到已下载的安装包。");
            return;
        }
        try {
            Context ctx = getContext();
            File updates = updatesDir().getCanonicalFile();
            File apk = new File(path).getCanonicalFile();
            if (!apk.getPath().startsWith(updates.getPath() + File.separator) || !apk.isFile()) {
                call.reject("安装包路径无效或已被清理。");
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);
                JSObject ret = new JSObject();
                ret.put("needsPermission", true);
                call.resolve(ret);
                return;
            }
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("launched", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("无法拉起系统安装器：" + (e.getMessage() != null ? e.getMessage() : "未知错误"));
        }
    }

    @Override
    protected void handleOnDestroy() {
        cancelled.set(true);
        HttpURLConnection conn = activeConn.getAndSet(null);
        if (conn != null) {
            try { conn.disconnect(); } catch (Exception ignored) {}
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
