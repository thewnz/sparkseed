package com.sparkseed.mobile;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Plain HTTP transport limited to the desktop LAN sync endpoints on private networks,
 * so the rest of the app keeps cleartext traffic disabled.
 */
@CapacitorPlugin(name = "LanSync")
public class LanSyncPlugin extends Plugin {
    private static final int MAX_RESPONSE = 64 * 1024 * 1024;
    private static final int DISCOVERY_PORT = 43211;
    private static final int SYNC_PORT = 43210;
    private static final String DISCOVERY_GROUP = "224.0.0.168";
    private static final String DISCOVERY_PROBE = "sparkseed-discover-v1";
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final ExecutorService finder = Executors.newSingleThreadExecutor();
    private String pendingLink = "";

    @Override
    protected void handleOnNewIntent(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null || !"sparkseed".equalsIgnoreCase(data.getScheme())) return;
        String link = data.toString();
        intent.setData(null);
        if (!link.matches("(?i)^sparkseed://[A-Za-z0-9.-]+:\\d{1,5}/\\d{6}$")) return;
        synchronized (this) { pendingLink = link; }
        notifyListeners("pairLink", new JSObject(), true);
    }

    @PluginMethod
    public void consumeLink(PluginCall call) {
        JSObject result = new JSObject();
        synchronized (this) {
            result.put("link", pendingLink);
            pendingLink = "";
        }
        call.resolve(result);
    }

    @PluginMethod
    public void request(PluginCall call) {
        pool.execute(() -> {
            try {
                call.resolve(perform(call));
            } catch (Exception err) {
                call.reject(err.getMessage() == null ? "LAN request failed" : err.getMessage());
            }
        });
    }

    @PluginMethod
    public void discover(PluginCall call) {
        boolean scan = Boolean.TRUE.equals(call.getBoolean("scan", true));
        int timeout = Math.max(500, Math.min(call.getInt("timeout", 1800), 4000));
        finder.execute(() -> {
            try {
                Map<String, String> found = new LinkedHashMap<>();
                List<InterfaceAddress> locals = localAddresses();
                probeUdp(locals, timeout, found);
                if (found.isEmpty() && scan) scanSubnets(locals, found);
                JSArray devices = new JSArray();
                for (Map.Entry<String, String> entry : found.entrySet()) {
                    JSObject row = new JSObject();
                    row.put("host", entry.getKey());
                    row.put("body", entry.getValue());
                    devices.put(row);
                }
                JSObject result = new JSObject();
                result.put("devices", devices);
                call.resolve(result);
            } catch (Exception err) {
                call.reject(err.getMessage() == null ? "LAN discovery failed" : err.getMessage());
            }
        });
    }

    private static List<InterfaceAddress> localAddresses() throws IOException {
        List<InterfaceAddress> out = new ArrayList<>();
        Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
        if (ifaces == null) return out;
        for (NetworkInterface iface : Collections.list(ifaces)) {
            if (!iface.isUp() || iface.isLoopback()) continue;
            String name = iface.getName().toLowerCase(Locale.ROOT);
            if (name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("tun")) continue;
            for (InterfaceAddress address : iface.getInterfaceAddresses()) {
                if (isPrivate(address.getAddress()) && !address.getAddress().isLoopbackAddress()) out.add(address);
            }
        }
        return out;
    }

    private static void probeUdp(List<InterfaceAddress> locals, int timeout, Map<String, String> found) {
        byte[] probe = DISCOVERY_PROBE.getBytes(StandardCharsets.UTF_8);
        List<InetAddress> targets = new ArrayList<>();
        try {
            targets.add(InetAddress.getByName(DISCOVERY_GROUP));
            targets.add(InetAddress.getByName("255.255.255.255"));
        } catch (IOException ignored) { }
        for (InterfaceAddress local : locals) {
            if (local.getBroadcast() != null) targets.add(local.getBroadcast());
        }
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.setBroadcast(true);
            socket.setSoTimeout(300);
            long deadline = System.currentTimeMillis() + timeout;
            long nextSend = 0;
            byte[] buffer = new byte[1024];
            while (System.currentTimeMillis() < deadline && found.size() < 16) {
                if (System.currentTimeMillis() >= nextSend) {
                    for (InetAddress target : targets) {
                        try { socket.send(new DatagramPacket(probe, probe.length, target, DISCOVERY_PORT)); } catch (IOException ignored) { }
                    }
                    nextSend = System.currentTimeMillis() + 600;
                }
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                try {
                    socket.receive(packet);
                } catch (SocketTimeoutException ignored) {
                    continue;
                }
                InetAddress from = packet.getAddress();
                if (!isPrivate(from) || from.isLoopbackAddress()) continue;
                String body = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                if (body.contains("\"app\":\"sparkseed\"")) found.put(from.getHostAddress(), body);
            }
        } catch (IOException ignored) { }
    }

    private static void scanSubnets(List<InterfaceAddress> locals, Map<String, String> found) throws InterruptedException {
        Map<String, String> hits = new ConcurrentHashMap<>();
        ExecutorService scanners = Executors.newFixedThreadPool(32);
        int subnets = 0;
        for (InterfaceAddress local : locals) {
            if (subnets++ >= 2) break;
            byte[] b = local.getAddress().getAddress();
            String prefix = (b[0] & 0xff) + "." + (b[1] & 0xff) + "." + (b[2] & 0xff) + ".";
            int self = b[3] & 0xff;
            for (int i = 1; i < 255; i++) {
                if (i == self) continue;
                String host = prefix + i;
                scanners.execute(() -> {
                    String body = hello(host);
                    if (body != null) hits.put(host, body);
                });
            }
        }
        scanners.shutdown();
        if (!scanners.awaitTermination(8, TimeUnit.SECONDS)) scanners.shutdownNow();
        found.putAll(hits);
    }

    private static String hello(String host) {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(InetAddress.getByName(host), SYNC_PORT), 400);
            socket.setSoTimeout(1200);
            String head = "GET /api/lan-sync/hello HTTP/1.1\r\nHost: " + host + ":" + SYNC_PORT + "\r\nConnection: close\r\n\r\n";
            socket.getOutputStream().write(head.getBytes(StandardCharsets.US_ASCII));
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            InputStream in = socket.getInputStream();
            byte[] chunk = new byte[1024];
            int n;
            while ((n = in.read(chunk)) > 0 && buffer.size() < 4096) buffer.write(chunk, 0, n);
            String text = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
            int split = text.indexOf("\r\n\r\n");
            if (!text.startsWith("HTTP/1.1 200") || split < 0) return null;
            String body = text.substring(split + 4).trim();
            return body.contains("\"app\":\"sparkseed\"") ? body : null;
        } catch (IOException err) {
            return null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        pool.shutdownNow();
        finder.shutdownNow();
    }

    private static boolean isPrivate(InetAddress address) {
        if (!(address instanceof Inet4Address)) return false;
        byte[] b = address.getAddress();
        int first = b[0] & 0xff;
        int second = b[1] & 0xff;
        return address.isSiteLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
            || (first == 100 && second >= 64 && second <= 127);
    }

    private JSObject perform(PluginCall call) throws Exception {
        URI uri = new URI(call.getString("url", ""));
        String path = uri.getRawPath() == null ? "" : uri.getRawPath();
        if (!"http".equals(uri.getScheme()) || uri.getHost() == null || !path.matches("^/api/lan-sync/[a-z]+$")) {
            throw new IOException("Unsupported LAN address");
        }
        InetAddress address = InetAddress.getByName(uri.getHost());
        if (!isPrivate(address)) throw new IOException("Only private LAN addresses are allowed");
        int port = uri.getPort() > 0 ? uri.getPort() : 43210;
        String method = "POST".equals(call.getString("method", "GET")) ? "POST" : "GET";
        int timeout = Math.max(1000, Math.min(call.getInt("timeout", 25000), 60000));
        byte[] body = call.getString("body", "").getBytes(StandardCharsets.UTF_8);

        StringBuilder head = new StringBuilder();
        head.append(method).append(' ').append(path);
        if (uri.getRawQuery() != null) head.append('?').append(uri.getRawQuery());
        head.append(" HTTP/1.1\r\nHost: ").append(uri.getHost()).append(':').append(port).append("\r\n");
        head.append("Connection: close\r\n");
        JSObject headers = call.getObject("headers", new JSObject());
        for (Iterator<String> it = headers.keys(); it.hasNext(); ) {
            String key = it.next();
            String value = headers.getString(key, "");
            if (!key.matches("[A-Za-z0-9-]+") || value.contains("\r") || value.contains("\n")) continue;
            head.append(key).append(": ").append(value).append("\r\n");
        }
        if ("POST".equals(method)) head.append("Content-Length: ").append(body.length).append("\r\n");
        head.append("\r\n");

        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(address, port), Math.min(timeout, 6000));
            socket.setSoTimeout(timeout);
            OutputStream out = socket.getOutputStream();
            out.write(head.toString().getBytes(StandardCharsets.UTF_8));
            if ("POST".equals(method)) out.write(body);
            out.flush();

            InputStream in = new BufferedInputStream(socket.getInputStream());
            String[] statusLine = readLine(in).split(" ");
            if (statusLine.length < 2) throw new IOException("Invalid LAN response");
            int status = Integer.parseInt(statusLine[1]);
            int length = -1;
            boolean chunked = false;
            for (String line = readLine(in); !line.isEmpty(); line = readLine(in)) {
                int colon = line.indexOf(':');
                if (colon < 0) continue;
                String key = line.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                String value = line.substring(colon + 1).trim();
                if ("content-length".equals(key)) length = Integer.parseInt(value);
                if ("transfer-encoding".equals(key) && value.toLowerCase(Locale.ROOT).contains("chunked")) chunked = true;
            }
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            if (chunked) {
                while (true) {
                    int size = Integer.parseInt(readLine(in).split(";")[0].trim(), 16);
                    if (size == 0) break;
                    copy(in, buffer, size);
                    readLine(in);
                }
            } else {
                copy(in, buffer, length);
            }
            JSObject result = new JSObject();
            result.put("status", status);
            result.put("body", new String(buffer.toByteArray(), StandardCharsets.UTF_8));
            return result;
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1 && c != '\n') {
            if (c != '\r') line.write(c);
            if (line.size() > 8192) throw new IOException("LAN header too long");
        }
        if (c == -1 && line.size() == 0) throw new IOException("LAN connection closed");
        return new String(line.toByteArray(), StandardCharsets.ISO_8859_1);
    }

    private static void copy(InputStream in, ByteArrayOutputStream out, int limit) throws IOException {
        byte[] chunk = new byte[16384];
        int remaining = limit;
        while (limit < 0 || remaining > 0) {
            int n = in.read(chunk, 0, limit < 0 ? chunk.length : Math.min(chunk.length, remaining));
            if (n < 0) {
                if (limit >= 0) throw new IOException("Incomplete LAN response");
                return;
            }
            out.write(chunk, 0, n);
            remaining -= n;
            if (out.size() > MAX_RESPONSE) throw new IOException("LAN response too large");
        }
    }
}
