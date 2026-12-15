package com.rudysoobran.nanoscope;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private WebView webView;
    private AndroidHardwareBridge hardwareBridge;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        hardwareBridge = new AndroidHardwareBridge(this, webView);
        webView.addJavascriptInterface(hardwareBridge, "AndroidHardware");
        webView.setWebViewClient(new LocalAssetClient());
        setContentView(webView);
        webView.loadUrl("https://" + APP_HOST + "/index.html");
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        String[] permissions,
        int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (hardwareBridge != null) {
            hardwareBridge.onRequestPermissionsResult(requestCode, permissions, grantResults);
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (hardwareBridge != null) hardwareBridge.close();
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidHardware");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class LocalAssetClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!APP_HOST.equals(uri.getHost())) {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            }
            return false;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!APP_HOST.equals(uri.getHost()) || !"https".equals(uri.getScheme())) {
                return null;
            }
            String path = uri.getPath();
            if (path == null || !path.startsWith("/") || path.contains("..")) {
                return notFound();
            }
            String candidate = path.substring(1);
            if (candidate.isEmpty() || "assets".equals(candidate) || "assets/".equals(candidate)) {
                candidate = "index.html";
            }
            try {
                InputStream stream = getAssets().open(candidate);
                return new WebResourceResponse(mimeType(candidate), "UTF-8", stream);
            } catch (IOException primaryError) {
                if (path.startsWith("/assets/")) {
                    String fallback = path.substring("/assets/".length());
                    if (fallback.isEmpty()) fallback = "index.html";
                    try {
                        InputStream fallbackStream = getAssets().open(fallback);
                        return new WebResourceResponse(mimeType(fallback), "UTF-8", fallbackStream);
                    } catch (IOException ignored) {
                        // Fall through to 404
                    }
                }
                Log.e("NanoScope", "Unable to load bundled asset: " + candidate, primaryError);
                return notFound();
            }
        }
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse(
                "text/plain",
                "UTF-8",
                404,
                "Not Found",
                Collections.emptyMap(),
                new ByteArrayInputStream(new byte[0]));
    }

    private static String mimeType(String path) {
        String extension = MimeTypeMap.getFileExtensionFromUrl(path);
        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
        if (mime != null) {
            return mime;
        }
        if ("js".equals(extension) || "mjs".equals(extension)) {
            return "application/javascript";
        }
        if ("webmanifest".equals(extension)) {
            return "application/manifest+json";
        }
        return "application/octet-stream";
    }
}
