package top.easyboardgame.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import androidx.appcompat.app.AppCompatActivity;

/** 独立的外站浏览器，不向外站暴露平台的 Capacitor 桥。 */
public class ExternalBrowserActivity extends AppCompatActivity {
    private final Handler windowHandler = new Handler(Looper.getMainLooper());
    private final Runnable windowModeReapply = this::applyImmersiveWindow;
    private WebView webView;

    private void applyImmersiveWindow() {
        ImmersiveWindowController.applyWindowMode(this, true, false);
    }

    private void scheduleImmersiveReapply() {
        ImmersiveWindowController.scheduleReapply(windowHandler, windowModeReapply, true);
    }

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        String preferredOrientation = getIntent().getStringExtra("orientation");
        setRequestedOrientation(GameOrientationPolicy.resolveActivityOrientation(preferredOrientation));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.setWebViewClient(new WebViewClient());
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        applyImmersiveWindow();
        scheduleImmersiveReapply();
        webView.loadUrl(getIntent().getStringExtra("url"));
    }

    @Override
    public void onResume() {
        super.onResume();
        applyImmersiveWindow();
        scheduleImmersiveReapply();
    }

    @Override
    public void onPause() {
        ImmersiveWindowController.clearReapply(windowHandler, windowModeReapply);
        super.onPause();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyImmersiveWindow();
        scheduleImmersiveReapply();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveWindow();
            scheduleImmersiveReapply();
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
        ImmersiveWindowController.clearReapply(windowHandler, windowModeReapply);
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
