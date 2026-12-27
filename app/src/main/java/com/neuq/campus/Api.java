package com.neuq.campus;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.Build;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;

public class Api {

    private static final String TAG = "NeuQCampus";
    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
    private static final String EAMS_BASE = "https://jwxt.neuq.edu.cn/eams";
    private static final String KEY_ALIAS = "neuq_campus_credentials";

    private final Context ctx;
    private final SharedPreferences prefs;
    private final Object lock = new Object();

    private static class Cookie {
        String name = "";
        String value = "";
        String domain = "";
        String path = "/";
        boolean secure = false;
        long expires = 0;
    }

    Api(Context context) {
        this.ctx = context;
        this.prefs = context.getSharedPreferences("neuq_campus", Context.MODE_PRIVATE);
    }

    // ---------------------------------------------------------------- cookies

    private List<Cookie> loadCookies(String system) {
        List<Cookie> list = new ArrayList<Cookie>();
        try {
            String raw = prefs.getString("cookies_" + system, "[]");
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                Cookie c = new Cookie();
                c.name = o.optString("name", "");
                c.value = o.optString("value", "");
                c.domain = o.optString("domain", "");
                c.path = o.optString("path", "/");
                c.secure = o.optBoolean("secure", false);
                c.expires = o.optLong("expires", 0);
                if (!c.name.isEmpty()) list.add(c);
            }
        } catch (Exception e) {
            Log.w(TAG, "loadCookies failed", e);
        }
        return list;
    }

    private void saveCookies(String system, List<Cookie> list) {
        try {
            JSONArray arr = new JSONArray();
            for (Cookie c : list) {
                JSONObject o = new JSONObject();
                o.put("name", c.name);
                o.put("value", c.value);
                o.put("domain", c.domain);
                o.put("path", c.path);
                o.put("secure", c.secure);
                o.put("expires", c.expires);
                arr.put(o);
            }
            prefs.edit().putString("cookies_" + system, arr.toString()).apply();
        } catch (Exception e) {
            Log.w(TAG, "saveCookies failed", e);
        }
    }

    private void clearCookiesInternal(String system) {
        prefs.edit().remove("cookies_" + system).apply();
    }

    private boolean domainMatches(String host, String cookieDomain) {
        if (cookieDomain == null || cookieDomain.isEmpty()) return true;
        String d = cookieDomain.startsWith(".") ? cookieDomain.substring(1) : cookieDomain;
        host = host.toLowerCase(Locale.ROOT);
        d = d.toLowerCase(Locale.ROOT);
        return host.equals(d) || host.endsWith("." + d);
    }

    private boolean pathMatches(String path, String cookiePath) {
        if (cookiePath == null || cookiePath.isEmpty() || cookiePath.equals("/")) return true;
        return path != null && path.startsWith(cookiePath);
    }

    private String hostOf(String url) {
        try {
            return new URL(url).getHost();
        } catch (Exception e) {
            return "";
        }
    }

    private String pathOf(String url) {
        try {
            String p = new URL(url).getPath();
            return (p == null || p.isEmpty()) ? "/" : p;
        } catch (Exception e) {
            return "/";
        }
    }

    private String cookieHeader(String system, String url) {
        String host = hostOf(url);
        String path = pathOf(url);
        LinkedHashMap<String, String> values = new LinkedHashMap<String, String>();
        for (Cookie c : loadCookies(system)) {
            if (c.expires > 0 && c.expires < System.currentTimeMillis()) continue;
            if (domainMatches(host, c.domain) && pathMatches(path, c.path)) {
                values.put(c.name, c.value);
            }
        }
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : values.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append("=").append(e.getValue());
        }
        return sb.toString();
    }

    private void handleSetCookie(String system, String header, String requestUrl) {
        if (header == null || header.isEmpty()) return;
        String[] parts = header.split(";");
        String first = parts[0];
        int eq = first.indexOf('=');
        if (eq <= 0) return;
        Cookie c = new Cookie();
        c.name = first.substring(0, eq).trim();
        c.value = first.substring(eq + 1).trim();
        c.domain = hostOf(requestUrl);
        c.path = "/";

        SimpleDateFormat fmt = new SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("GMT"));

        for (int i = 1; i < parts.length; i++) {
            String p = parts[i].trim();
            if (p.isEmpty()) continue;
            int j = p.indexOf('=');
            String k = (j >= 0 ? p.substring(0, j) : p).trim().toLowerCase(Locale.ROOT);
            String v = j >= 0 ? p.substring(j + 1).trim() : "";
            if (k.equals("domain") && !v.isEmpty()) {
                c.domain = v.startsWith(".") ? v.substring(1) : v;
            } else if (k.equals("path") && !v.isEmpty()) {
                c.path = v;
            } else if (k.equals("secure")) {
                c.secure = true;
            } else if (k.equals("max-age")) {
                try {
                    c.expires = System.currentTimeMillis() + Long.parseLong(v) * 1000L;
                } catch (Exception ignored) {
                }
            } else if (k.equals("expires")) {
                try {
                    Date date = fmt.parse(v);
                    if (date != null) c.expires = date.getTime();
                } catch (Exception ignored) {
                }
            }
        }

        List<Cookie> list = loadCookies(system);
        List<Cookie> next = new ArrayList<Cookie>();
        for (Cookie old : list) {
            if (old.name.equals(c.name)
                    && old.domain.equalsIgnoreCase(c.domain)
                    && old.path.equals(c.path)) {
                continue;
            }
            next.add(old);
        }
        boolean expired = (c.expires > 0 && c.expires < System.currentTimeMillis()) || c.value.isEmpty();
        if (!expired) next.add(c);
        saveCookies(system, next);
    }

    // ---------------------------------------------------------------- HTTP

    private String charsetOf(String contentType) {
        if (contentType != null) {
            String lower = contentType.toLowerCase(Locale.ROOT);
            int i = lower.indexOf("charset=");
            if (i >= 0) {
                String cs = contentType.substring(i + 8).trim();
                int semi = cs.indexOf(';');
                if (semi >= 0) cs = cs.substring(0, semi);
                cs = cs.replace("\"", "").replace("'", "").trim();
                if (!cs.isEmpty()) return cs;
            }
        }
        return "UTF-8";
    }

    private String readStream(InputStream in, String charset) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        int total = 0;
        while ((n = in.read(buf)) != -1) {
            total += n;
            if (total > 12 * 1024 * 1024) break;
            bos.write(buf, 0, n);
        }
        in.close();
        try {
            return new String(bos.toByteArray(), charset);
        } catch (Exception e) {
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private boolean isRedirect(int status) {
        return status == 301 || status == 302 || status == 303 || status == 307 || status == 308;
    }

    private JSONObject perform(String system, String method, String url, String headersJson, String body) {
        JSONObject out = new JSONObject();
        HttpURLConnection conn = null;
        try {
            String curUrl = url;
            String curMethod = (method == null || method.isEmpty()) ? "GET" : method.toUpperCase(Locale.ROOT);
            String curBody = body;
            String curReferer = null;
            JSONObject custom = new JSONObject();
            if (headersJson != null && !headersJson.trim().isEmpty() && !headersJson.trim().equals("null")) {
                custom = new JSONObject(headersJson);
            }

            for (int hop = 0; hop < 9; hop++) {
                conn = (HttpURLConnection) new URL(curUrl).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(25000);
                conn.setRequestMethod(curMethod);
                conn.setRequestProperty("User-Agent", UA);
                conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
                conn.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.6");
                conn.setRequestProperty("Accept-Encoding", "gzip");

                Iterator<String> keys = custom.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    if (k.equalsIgnoreCase("Cookie") || k.equalsIgnoreCase("User-Agent")
                            || k.equalsIgnoreCase("Accept-Encoding") || k.equalsIgnoreCase("Content-Length")) {
                        continue;
                    }
                    conn.setRequestProperty(k, custom.optString(k));
                }

                if (curReferer != null) {
                    conn.setRequestProperty("Referer", curReferer);
                } else if (!custom.has("Referer")) {
                    if (system.equals("eams")) {
                        conn.setRequestProperty("Referer", EAMS_BASE + "/");
                    } else if (system.equals("chaoxing")) {
                        conn.setRequestProperty("Referer", "https://i.chaoxing.com/");
                    }
                }

                String cookie = cookieHeader(system, curUrl);
                if (!cookie.isEmpty()) {
                    conn.setRequestProperty("Cookie", cookie);
                }

                if (curBody != null) {
                    if (!custom.has("Content-Type")) {
                        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
                    }
                    conn.setDoOutput(true);
                    byte[] bytes = curBody.getBytes(StandardCharsets.UTF_8);
                    conn.setFixedLengthStreamingMode(bytes.length);
                    OutputStream os = conn.getOutputStream();
                    os.write(bytes);
                    os.flush();
                    os.close();
                }

                int status = conn.getResponseCode();

                Map<String, List<String>> hf = conn.getHeaderFields();
                if (hf != null) {
                    for (Map.Entry<String, List<String>> en : hf.entrySet()) {
                        String key = en.getKey();
                        if (key != null && key.equalsIgnoreCase("Set-Cookie")) {
                            for (String value : en.getValue()) {
                                handleSetCookie(system, value, curUrl);
                            }
                        }
                    }
                }

                String location = conn.getHeaderField("Location");
                if (isRedirect(status) && location != null) {
                    String next = new URL(new URL(curUrl), location).toString();
                    if (status == 303 || ((status == 301 || status == 302)
                            && !curMethod.equals("GET") && !curMethod.equals("HEAD"))) {
                        curMethod = "GET";
                        curBody = null;
                    }
                    curReferer = curUrl;
                    curUrl = next;
                    conn.disconnect();
                    conn = null;
                    continue;
                }

                InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                if (in == null) in = conn.getErrorStream();
                String encoding = conn.getContentEncoding();
                if (in != null && encoding != null && encoding.toLowerCase(Locale.ROOT).contains("gzip")) {
                    in = new java.util.zip.GZIPInputStream(in);
                }
                String text = readStream(in, charsetOf(conn.getContentType()));
                out.put("ok", true);
                out.put("status", status);
                out.put("url", curUrl);
                out.put("body", text);
                conn.disconnect();
                conn = null;
                return out;
            }
            out.put("ok", false);
            out.put("error", "重定向次数过多");
        } catch (Exception e) {
            Log.w(TAG, "HTTP failed", e);
            out = new JSONObject();
            try {
                out.put("ok", false);
                out.put("error", friendlyError(e));
            } catch (Exception ignored) {
            }
        } finally {
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Exception ignored) {
                }
            }
        }
        return out;
    }

    private String friendlyError(Exception e) {
        String name = e.getClass().getSimpleName();
        if (name.contains("Timeout")) return "请求超时，请检查网络后重试";
        if (name.contains("UnknownHost")) return "无法解析服务器域名，请检查网络";
        if (name.contains("SSL")) return "HTTPS 握手失败，请稍后重试";
        String msg = e.getMessage();
        if (msg == null) msg = "";
        if (msg.length() > 120) msg = msg.substring(0, 120);
        return name + (msg.isEmpty() ? "" : "：" + msg);
    }

    // ---------------------------------------------------------------- login / request

    private String urlEnc(String s) {
        try {
            return URLEncoder.encode(s, "UTF-8");
        } catch (Exception e) {
            return s;
        }
    }

    private String sha1Hex(String s) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] d = md.digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) {
                sb.append(String.format(Locale.US, "%02x", b & 0xff));
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private String aesEncrypt(String plain) {
        try {
            byte[] keyBytes = "u2oh6Vu^HWe4_AES".getBytes(StandardCharsets.UTF_8);
            SecretKeySpec key = new SecretKeySpec(keyBytes, "AES");
            Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new IvParameterSpec(keyBytes));
            byte[] enc = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            return Base64.encodeToString(enc, Base64.NO_WRAP);
        } catch (Exception e) {
            Log.w(TAG, "AES encrypt failed", e);
            return "";
        }
    }

    private String match1(String text, String regex) {
        if (text == null) return null;
        try {
            java.util.regex.Pattern p = java.util.regex.Pattern.compile(regex);
            java.util.regex.Matcher m = p.matcher(text);
            if (m.find()) {
                return m.groupCount() >= 1 ? m.group(1) : m.group(0);
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private String inputValue(String html, String name) {
        if (html == null || name == null) return "";
        String safe = java.util.regex.Pattern.quote(name);
        String m = match1(html, "(?is)<input[^>]*name=[\"']" + safe + "[\"'][^>]*value=[\"']([^\"']*)[\"']");
        if (m == null) {
            m = match1(html, "(?is)<input[^>]*value=[\"']([^\"']*)[\"'][^>]*name=[\"']" + safe + "[\"']");
        }
        return m == null ? "" : m;
    }

    private String originOf(String url) {
        try {
            URL u = new URL(url);
            int port = u.getPort();
            return u.getProtocol() + "://" + u.getHost() + (port > -1 ? ":" + port : "");
        } catch (Exception e) {
            return "";
        }
    }

    private String randomFromAlphabet(int length, SecureRandom random) {
        String chars = "ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < length; i++) {
            sb.append(chars.charAt(random.nextInt(chars.length())));
        }
        return sb.toString();
    }

    private String casEncryptPassword(String password, String salt) {
        try {
            SecureRandom random = new SecureRandom();
            String prefix = randomFromAlphabet(64, random);
            String ivText = randomFromAlphabet(16, random);
            String plain = prefix + password;
            byte[] keyBytes = salt.getBytes(StandardCharsets.UTF_8);
            SecretKeySpec key = new SecretKeySpec(keyBytes, "AES");
            Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new IvParameterSpec(ivText.getBytes(StandardCharsets.UTF_8)));
            byte[] enc = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            return Base64.encodeToString(enc, Base64.NO_WRAP);
        } catch (Exception e) {
            Log.w(TAG, "CAS password encrypt failed", e);
            return "";
        }
    }

    private String stripTags(String html) {
        if (html == null) return "";
        return html.replaceAll("(?s)<[^>]+>", " ").replaceAll("\\s+", " ").trim();
    }

    private String extractErrorMessage(String html) {
        if (html == null) return null;
        String[] keys = {"用户名或密码错误", "密码错误", "验证码", "已锁定", "账号不存在",
                "登录失败", "登录已失效", "请不要过快点击", "密码过弱", "账号或密码错误",
                "请输入验证码", "认证失败", "用户不存在"};
        for (String k : keys) {
            if (html.contains(k)) return k;
        }
        String m = match1(html, "(?s)<div[^>]*class=\"[^\"]*(?:error|alert|msg)[^\"]*\"[^>]*>(.*?)</div>");
        if (m != null) {
            String t = stripTags(m);
            if (!t.isEmpty() && t.length() < 120) return t;
        }
        return null;
    }

    private boolean needsLogin(String system, String finalUrl, String body) {
        if ("eams".equals(system)) {
            if (finalUrl != null && (finalUrl.contains("loginExt.action") || finalUrl.contains("authserver"))) {
                return true;
            }
            if (body != null && (body.contains("checkLogin(form)") || body.contains("name=\"loginForm\"")
                    || body.contains("id=\"loginForm\"") || body.contains("casLoginForm")
                    || body.contains("actionError") || body.contains("请登录"))) {
                return true;
            }
        } else if ("chaoxing".equals(system)) {
            if (finalUrl != null) {
                String low = finalUrl.toLowerCase(Locale.ROOT);
                if (low.contains("passport2.chaoxing.com") || low.contains("passport.chaoxing.com")) {
                    if (low.contains("/login") || low.contains("fanyalogin")) return true;
                }
            }
            if (body != null && (body.contains("id=\"formLogin\"") || body.contains("name=\"uname\""))) {
                return true;
            }
        }
        return false;
    }

    private boolean isLoginEndpoint(String url) {
        if (url == null) return false;
        String low = url.toLowerCase(Locale.ROOT);
        return low.contains("loginext.action") || low.contains("fanyalogin")
                || (low.contains("passport2.chaoxing.com/login")) || low.contains("passport.chaoxing.com/login");
    }

    private JSONObject failLogin(String message) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", false);
            o.put("message", message);
        } catch (Exception ignored) {
        }
        return o;
    }

    private JSONObject loginEamsInternal(String username, String password) {
        try {
            clearCookiesInternal("eams");
            JSONObject page = perform("eams", "GET", EAMS_BASE + "/homeExt.action", null, null);
            if (!page.optBoolean("ok")) return failLogin(page.optString("error", "无法连接教务系统"));
            String html = page.optString("body", "");
            String casUrl = page.optString("url", "");

            if (html.indexOf("casLoginForm") < 0) {
                if (!needsLogin("eams", casUrl, html)) {
                    saveCred("eams", username, password);
                    JSONObject ok = new JSONObject();
                    ok.put("ok", true);
                    ok.put("message", "教务系统登录成功");
                    return ok;
                }
                return failLogin("教务系统没有跳转到统一身份认证登录页，请稍后重试。");
            }

            String salt = match1(html, "id=\"pwdDefaultEncryptSalt\"[^>]*value=\"([^\"]+)\"");
            if (salt == null) salt = match1(html, "var\\s+pwdDefaultEncryptSalt\\s*=\\s*\"([^\"]+)\"");
            if (salt == null || salt.isEmpty()) {
                return failLogin("未找到统一身份认证的加密盐值，登录页结构可能变化。");
            }

            String action = match1(html, "(?s)<form[^>]*id=\"casLoginForm\"[^>]*action=\"([^\"]+)\"");
            if (action == null) action = match1(html, "(?s)<form[^>]*action=\"([^\"]+)\"[^>]*id=\"casLoginForm\"");
            if (action == null) action = match1(html, "(?s)<form[^>]*id='casLoginForm'[^>]*action='([^']+)'");
            if (action == null) action = match1(html, "(?s)<form[^>]*action='([^']+)'[^>]*id='casLoginForm'");
            if (action == null) action = casUrl;
            action = action.replace("&amp;", "&");
            try {
                action = new URL(new URL(casUrl), action).toString();
            } catch (Exception ignored) {
            }

            String lt = inputValue(html, "lt");
            String dllt = inputValue(html, "dllt");
            if (dllt.isEmpty()) dllt = "userNamePasswordLogin";
            String execution = inputValue(html, "execution");
            String eventId = inputValue(html, "_eventId");
            if (eventId.isEmpty()) eventId = "submit";
            String rmShown = inputValue(html, "rmShown");
            if (rmShown.isEmpty()) rmShown = "1";

            String encPass = casEncryptPassword(password, salt);
            if (encPass.isEmpty()) return failLogin("统一身份认证密码加密失败。");

            String form = "username=" + urlEnc(username)
                    + "&password=" + urlEnc(encPass)
                    + "&lt=" + urlEnc(lt)
                    + "&dllt=" + urlEnc(dllt)
                    + "&execution=" + urlEnc(execution)
                    + "&_eventId=" + urlEnc(eventId)
                    + "&rmShown=" + urlEnc(rmShown);

            JSONObject headers = new JSONObject();
            headers.put("Referer", casUrl);
            String origin = originOf(casUrl);
            if (!origin.isEmpty()) headers.put("Origin", origin);

            JSONObject post = perform("eams", "POST", action, headers.toString(), form);
            if (!post.optBoolean("ok")) return failLogin(post.optString("error", "登录请求失败"));
            String postUrl = post.optString("url", "");
            String postBody = post.optString("body", "");
            if (postBody.contains("casLoginForm") || postUrl.contains("/authserver/login")
                    || needsLogin("eams", postUrl, postBody)) {
                String em = extractErrorMessage(postBody);
                return failLogin(em != null ? em
                        : "统一身份认证登录失败，请检查学号、密码，或是否要求验证码。");
            }
            saveCred("eams", username, password);
            JSONObject ok = new JSONObject();
            ok.put("ok", true);
            ok.put("message", "教务系统登录成功");
            return ok;
        } catch (Exception e) {
            return failLogin(friendlyError(e));
        }
    }

    @JavascriptInterface
    public String loginEams(String username, String password) {
        synchronized (lock) {
            username = username == null ? "" : username.trim();
            if (username.isEmpty() || password == null || password.isEmpty()) {
                return failLogin("请输入学号和密码").toString();
            }
            return loginEamsInternal(username, password).toString();
        }
    }

    private JSONObject loginChaoxingInternal(String username, String password) {
        try {
            clearCookiesInternal("chaoxing");
            String loginPage = "https://passport2.chaoxing.com/login?fid=&refer=https%3A%2F%2Fi.chaoxing.com";
            JSONObject page = perform("chaoxing", "GET", loginPage, null, null);
            String ph = page.optString("body", "");
            String tFlag = match1(ph, "id=\"t\"[^>]*value=\"([^\"]*)\"");
            if (tFlag == null) tFlag = match1(ph, "name=\"t\"[^>]*value=\"([^\"]*)\"");
            if (tFlag == null || tFlag.isEmpty()) tFlag = "true";

            String form = "fid=-1"
                    + "&uname=" + urlEnc(aesEncrypt(username))
                    + "&password=" + urlEnc(aesEncrypt(password))
                    + "&refer=" + urlEnc("https://i.chaoxing.com")
                    + "&t=" + urlEnc(tFlag)
                    + "&forbidotherlogin=0&validate=&doubleFactorLogin=0&independentId=0";
            JSONObject headers = new JSONObject();
            headers.put("X-Requested-With", "XMLHttpRequest");
            headers.put("Referer", loginPage);
            headers.put("Origin", "https://passport2.chaoxing.com");
            JSONObject post = perform("chaoxing", "POST",
                    "https://passport2.chaoxing.com/fanyalogin", headers.toString(), form);
            if (!post.optBoolean("ok")) return failLogin(post.optString("error", "无法连接学习通"));

            JSONObject j = null;
            try {
                j = new JSONObject(post.optString("body", ""));
            } catch (Exception ignored) {
            }
            if (j == null) {
                if (needsLogin("chaoxing", post.optString("url"), post.optString("body"))
                        || post.optString("body", "").contains("验证码")) {
                    return failLogin("学习通要求验证码或额外验证，暂时无法直接登录");
                }
                return failLogin("学习通登录接口返回异常");
            }
            if (j.optBoolean("containTwoFactorLogin", false)) {
                return failLogin("学习通账号开启了两步验证，暂时无法直接登录");
            }
            if (j.optBoolean("weakpwd", false)) {
                return failLogin("学习通提示密码过弱，请先到网页端修改密码");
            }
            if (!j.optBoolean("status", false)) {
                String msg = j.optString("msg2", "");
                if (msg.isEmpty()) msg = j.optString("msg", "");
                return failLogin(msg.isEmpty() ? "学习通登录失败，请核对手机号和密码" : msg);
            }
            saveCred("chaoxing", username, password);
            JSONObject ok = new JSONObject();
            ok.put("ok", true);
            ok.put("message", "学习通登录成功");
            return ok;
        } catch (Exception e) {
            return failLogin(friendlyError(e));
        }
    }

    @JavascriptInterface
    public String loginChaoxing(String username, String password) {
        synchronized (lock) {
            username = username == null ? "" : username.trim();
            if (username.isEmpty() || password == null || password.isEmpty()) {
                return failLogin("请输入学习通手机号和密码").toString();
            }
            return loginChaoxingInternal(username, password).toString();
        }
    }

    @JavascriptInterface
    public String relogin(String system) {
        synchronized (lock) {
            system = system == null ? "" : system;
            if (!system.equals("eams") && !system.equals("chaoxing")) {
                return failLogin("未知的账号类型").toString();
            }
            String user = prefs.getString(system + "_user", "");
            String pass = getSavedPassword(system);
            if (user.isEmpty() || pass.isEmpty()) {
                return failLogin(system.equals("chaoxing")
                        ? "学习通需要重新登录，请到设置输入手机号和密码"
                        : "教务系统需要重新登录，请到设置输入学号和密码").toString();
            }
            if (system.equals("eams")) return loginEamsInternal(user, pass).toString();
            return loginChaoxingInternal(user, pass).toString();
        }
    }

    private boolean autoLogin(String system) {
        String user = prefs.getString(system + "_user", "");
        String pass = getSavedPassword(system);
        if (user.isEmpty() || pass.isEmpty()) return false;
        if (system.equals("eams")) {
            return loginEamsInternal(user, pass).optBoolean("ok", false);
        } else if (system.equals("chaoxing")) {
            return loginChaoxingInternal(user, pass).optBoolean("ok", false);
        }
        return false;
    }

    @JavascriptInterface
    public String request(String system, String method, String url, String headersJson, String body) {
        if (system == null || system.isEmpty()) system = "public";
        synchronized (lock) {
            JSONObject res = perform(system, method, url, headersJson, body);
            if (res.optBoolean("ok", false)
                    && ("eams".equals(system) || "chaoxing".equals(system))
                    && needsLogin(system, res.optString("url"), res.optString("body"))
                    && !isLoginEndpoint(url)) {
                if (autoLogin(system)) {
                    res = perform(system, method, url, headersJson, body);
                }
                if (needsLogin(system, res.optString("url"), res.optString("body"))) {
                    try {
                        res.put("needLogin", true);
                    } catch (Exception ignored) {
                    }
                }
            }
            return res.toString();
        }
    }

    @JavascriptInterface
    public String getConfig() {
        JSONObject o = new JSONObject();
        try {
            o.put("eamsUser", prefs.getString("eams_user", ""));
            o.put("eamsPassSaved", !prefs.getString("eams_pass", "").isEmpty());
            o.put("eamsSession", !loadCookies("eams").isEmpty());
            o.put("chaoxingUser", prefs.getString("chaoxing_user", ""));
            o.put("chaoxingPassSaved", !prefs.getString("chaoxing_pass", "").isEmpty());
            o.put("chaoxingSession", !loadCookies("chaoxing").isEmpty());
            o.put("version", "0.1.0");
        } catch (Exception ignored) {
        }
        return o.toString();
    }

    @JavascriptInterface
    public String logout(String system) {
        synchronized (lock) {
            if (system != null && !system.isEmpty() && !system.equals("all")) {
                clearCookiesInternal(system);
                prefs.edit().remove(system + "_user").remove(system + "_pass").apply();
            } else {
                for (String s : new String[]{"eams", "chaoxing"}) {
                    clearCookiesInternal(s);
                    prefs.edit().remove(s + "_user").remove(s + "_pass").apply();
                }
            }
        }
        return "{\"ok\":true}";
    }

    // ---------------------------------------------------------------- cache / misc

    @JavascriptInterface
    public String getCache(String key) {
        return prefs.getString("cache_" + key, "");
    }

    @JavascriptInterface
    public void setCache(String key, String value) {
        prefs.edit().putString("cache_" + key, value == null ? "" : value).apply();
    }

    @JavascriptInterface
    public void openUrl(final String url) {
        try {
            final Uri uri = Uri.parse(url);
            String scheme = uri.getScheme();
            if (!"http".equals(scheme) && !"https".equals(scheme)) return;
            new Handler(Looper.getMainLooper()).post(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        ctx.startActivity(intent);
                    } catch (Exception ignored) {
                    }
                }
            });
        } catch (Exception ignored) {
        }
    }

    @JavascriptInterface
    public void toast(final String message) {
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(ctx, message == null ? "" : message, Toast.LENGTH_SHORT).show();
            }
        });
    }

    @SuppressWarnings("deprecation")
    @JavascriptInterface
    public String getNetworkInfo() {
        JSONObject o = new JSONObject();
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkInfo ni = cm == null ? null : cm.getActiveNetworkInfo();
            o.put("connected", ni != null && ni.isConnected());
            String type = "none";
            if (ni != null) {
                if (ni.getType() == ConnectivityManager.TYPE_WIFI) type = "wifi";
                else if (ni.getType() == ConnectivityManager.TYPE_MOBILE) type = "mobile";
                else type = "other";
            }
            o.put("type", type);
            Network active = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities caps = (active == null || cm == null) ? null : cm.getNetworkCapabilities(active);
            boolean captive = caps != null
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL);
            boolean validated = caps != null
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
            o.put("captive", captive);
            o.put("validated", validated);
        } catch (Exception ignored) {
        }
        return o.toString();
    }

    @JavascriptInterface
    public String decodeCardData(String datajson) {
        try {
            if (datajson == null || datajson.length() <= 16) return "";
            String prefix = datajson.substring(0, 16);
            String cipherText = datajson.substring(16);
            String reversed = new StringBuilder(prefix).reverse().toString();
            String key = reversed.substring(6) + reversed.substring(0, 6);
            Cipher cipher = Cipher.getInstance("AES/ECB/PKCS5Padding");
            cipher.init(Cipher.DECRYPT_MODE,
                    new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "AES"));
            byte[] plain = cipher.doFinal(Base64.decode(cipherText, Base64.DEFAULT));
            return new String(plain, StandardCharsets.UTF_8);
        } catch (Exception e) {
            Log.w(TAG, "decode card data failed", e);
            return "";
        }
    }

    @JavascriptInterface
    public String scheduleReminder(String id, String title, long at) {
        JSONObject out = new JSONObject();
        try {
            Reminders.schedule(ctx, id, title, at);
            out.put("ok", true);
            out.put("permission", Reminders.canNotify(ctx));
        } catch (Exception e) {
            try {
                out.put("ok", false);
                out.put("error", e.getMessage() == null ? "设置提醒失败" : e.getMessage());
            } catch (Exception ignored) {
            }
        }
        return out.toString();
    }

    @JavascriptInterface
    public String cancelReminder(String id) {
        JSONObject out = new JSONObject();
        try {
            Reminders.cancel(ctx, id);
            out.put("ok", true);
        } catch (Exception e) {
            try {
                out.put("ok", false);
                out.put("error", e.getMessage() == null ? "取消提醒失败" : e.getMessage());
            } catch (Exception ignored) {
            }
        }
        return out.toString();
    }

    @JavascriptInterface
    public String getNotificationPermission() {
        JSONObject out = new JSONObject();
        try {
            out.put("granted", Reminders.canNotify(ctx));
            out.put("canRequest", Build.VERSION.SDK_INT >= 33
                    && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED);
        } catch (Exception ignored) {
        }
        return out.toString();
    }

    @JavascriptInterface
    public void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33) return;
        if (!(ctx instanceof Activity)) return;
        final Activity activity = (Activity) ctx;
        try {
            if (activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED) {
                return;
            }
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        activity.requestPermissions(
                                new String[]{Manifest.permission.POST_NOTIFICATIONS}, 4312);
                    } catch (Exception ignored) {
                    }
                }
            });
        } catch (Exception ignored) {
        }
    }

    @JavascriptInterface
    public void openNotificationSettings() {
        try {
            final Intent intent;
            if (Build.VERSION.SDK_INT >= 26) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            new Handler(Looper.getMainLooper()).post(new Runnable() {
                @Override
                public void run() {
                    try {
                        ctx.startActivity(intent);
                    } catch (Exception ignored) {
                    }
                }
            });
        } catch (Exception ignored) {
        }
    }

    // ---------------------------------------------------------------- credentials

    private void saveCred(String system, String user, String pass) {
        prefs.edit()
                .putString(system + "_user", user)
                .putString(system + "_pass", encrypt(pass))
                .apply();
    }

    private String getSavedPassword(String system) {
        return decrypt(prefs.getString(system + "_pass", ""));
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(KEY_ALIAS)) {
            KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build();
            kg.init(spec);
            kg.generateKey();
        }
        return (SecretKey) ks.getKey(KEY_ALIAS, null);
    }

    private String encrypt(String plain) {
        if (plain == null) return "";
        try {
            SecretKey key = getOrCreateKey();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);
            byte[] iv = cipher.getIV();
            byte[] ct = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            return "g:" + Base64.encodeToString(iv, Base64.NO_WRAP)
                    + "." + Base64.encodeToString(ct, Base64.NO_WRAP);
        } catch (Exception e) {
            Log.w(TAG, "encrypt failed, fallback", e);
            return "p:" + Base64.encodeToString(plain.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        }
    }

    private String decrypt(String stored) {
        if (stored == null || stored.isEmpty()) return "";
        try {
            if (stored.startsWith("p:")) {
                return new String(Base64.decode(stored.substring(2), Base64.DEFAULT), StandardCharsets.UTF_8);
            }
            if (stored.startsWith("g:")) {
                String data = stored.substring(2);
                int dot = data.indexOf('.');
                if (dot < 0) return "";
                byte[] iv = Base64.decode(data.substring(0, dot), Base64.DEFAULT);
                byte[] ct = Base64.decode(data.substring(dot + 1), Base64.DEFAULT);
                SecretKey key = getOrCreateKey();
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
                return new String(cipher.doFinal(ct), StandardCharsets.UTF_8);
            }
            return stored;
        } catch (Exception e) {
            Log.w(TAG, "decrypt failed", e);
            return "";
        }
    }
}
