package sy.wazn.app;

import android.app.Activity;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.graphics.Color;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebView;
import android.widget.TextView;
import java.security.MessageDigest;

/**
 * فحص سلامة التطبيق: شهادة التوقيع لازم تكون شهادتنا (BuildConfig.SIGNER لكل flavor).
 * أي نسخة معدّلة لازم ينعاد توقيعها بمفتاح تاني، فهون منمسكها وما منفتح الواجهة.
 */
final class Integrity {
    private Integrity() {}

    static boolean signatureOk(Activity a) {
        String want = BuildConfig.SIGNER;
        if (BuildConfig.DEBUG || want == null || want.isEmpty()) return true;
        try {
            Signature[] sigs;
            PackageManager pm = a.getPackageManager();
            if (Build.VERSION.SDK_INT >= 28) {
                PackageInfo info = pm.getPackageInfo(a.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
                if (info.signingInfo == null) return false;
                sigs = info.signingInfo.hasMultipleSigners() ? info.signingInfo.getApkContentsSigners() : info.signingInfo.getSigningCertificateHistory();
            } else {
                @SuppressWarnings("deprecation")
                PackageInfo info = pm.getPackageInfo(a.getPackageName(), PackageManager.GET_SIGNATURES);
                sigs = info.signatures;
            }
            if (sigs == null || sigs.length == 0) return false;
            for (Signature s : sigs) {
                if (!want.equals(sha256(s.toByteArray()))) return false;
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static void block(Activity a, WebView web) {
        try {
            if (web != null) {
                web.stopLoading();
                web.loadUrl("about:blank");
                web.setVisibility(View.GONE);
            }
        } catch (Exception ignored) {
        }
        TextView t = new TextView(a);
        t.setText("هالنسخة من وزن معدّلة ومش أصلية، وما بتشتغل.\n\nنزّل النسخة الرسمية من waznsy.com");
        t.setTextSize(20);
        t.setTextColor(Color.WHITE);
        t.setBackgroundColor(Color.parseColor("#0f6e5c"));
        t.setGravity(Gravity.CENTER);
        t.setPadding(48, 48, 48, 48);
        t.setTextDirection(View.TEXT_DIRECTION_RTL);
        a.setContentView(t);
    }

    private static String sha256(byte[] b) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : d) sb.append(String.format("%02x", x));
        return sb.toString();
    }
}
