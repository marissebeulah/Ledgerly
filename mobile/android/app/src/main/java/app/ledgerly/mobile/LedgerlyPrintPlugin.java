package app.ledgerly.mobile;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Prints a receipt or ledger report. The app's web view has no window.print(),
 * so app.js hands the page's HTML here (through mobile/native.js) and Android's
 * own print screen opens: a printer, or "Save as PDF".
 */
@CapacitorPlugin(name = "LedgerlyPrint")
public class LedgerlyPrintPlugin extends Plugin {

    // Held until the page has loaded; a web view with no reference can be
    // garbage-collected before onPageFinished runs.
    private WebView printView;

    @PluginMethod
    public void print(PluginCall call) {
        String html = call.getString("html");
        if (html == null || html.isEmpty()) {
            call.reject("Nothing to print.");
            return;
        }
        String jobName = call.getString("jobName", "Ledgerly");
        getActivity().runOnUiThread(() -> {
            WebView view = new WebView(getContext());
            view.getSettings().setJavaScriptEnabled(false);
            view.setWebViewClient(new WebViewClient() {
                private boolean started = false;

                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                    return true;
                }

                @Override
                public void onPageFinished(WebView v, String url) {
                    if (started) return;
                    started = true;
                    PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                    PrintDocumentAdapter adapter = v.createPrintDocumentAdapter(jobName);
                    printManager.print(jobName, adapter, new PrintAttributes.Builder().build());
                    printView = null;
                    call.resolve();
                }
            });
            printView = view;
            view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        });
    }
}
