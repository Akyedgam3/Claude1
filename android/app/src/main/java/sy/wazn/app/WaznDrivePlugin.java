package sy.wazn.app;

import android.accounts.Account;
import android.app.Activity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import java.util.Arrays;

/**
 * ربط Google Drive بالجوال (خدمات غوغل، AuthorizationClient): بيرجّع رمز دخول بصلاحية drive.file بس.
 * أول مرة بتطلع نافذة غوغل (اختيار الحساب والموافقة)، وبعدها الرمز بيتجدد بدون ما يطلع شي.
 * التطبيق لازم يكون مسجّل عند غوغل (OAuth client نوع Android: اسم الحزمة + بصمة SHA-1 تبع مفتاح التوقيع)،
 * وإلا غوغل بترجّع DEVELOPER_ERROR (10).
 */
@CapacitorPlugin(name = "WaznDrive")
public class WaznDrivePlugin extends Plugin {

    private static final String DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private PluginCall pending;

    @Override
    public void load() {
        launcher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall call = pending;
            pending = null;
            if (call == null) return;
            if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
                call.reject("ما كمّلت ربط Google Drive", "cancel");
                return;
            }
            try {
                AuthorizationResult r = Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData());
                done(call, r);
            } catch (ApiException e) {
                fail(call, e);
            }
        });
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        final boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));
        final String account = call.getString("account", "");
        AuthorizationRequest.Builder b = AuthorizationRequest.builder().setRequestedScopes(Arrays.asList(new Scope(DRIVE_FILE), new Scope("email")));
        if (account != null && !account.isEmpty()) b.setAccount(new Account(account, "com.google"));
        try {
            Identity.getAuthorizationClient(getActivity())
                .authorize(b.build())
                .addOnSuccessListener(r -> {
                    if (r.hasResolution()) {
                        if (!interactive || r.getPendingIntent() == null) {
                            call.reject("انتهت صلاحية ربط Google Drive، اربطه من جديد", "consent");
                            return;
                        }
                        if (pending != null) pending.reject("انلغى الطلب القديم", "cancel");
                        pending = call;
                        launcher.launch(new IntentSenderRequest.Builder(r.getPendingIntent().getIntentSender()).build());
                    } else {
                        done(call, r);
                    }
                })
                .addOnFailureListener(e -> fail(call, e));
        } catch (Exception e) {
            fail(call, e);
        }
    }

    private void done(PluginCall call, AuthorizationResult r) {
        String token = r.getAccessToken();
        if (token == null || token.isEmpty()) {
            call.reject("Google ما رجّع رمز دخول، جرّب مرة تانية", "notoken");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("accessToken", token);
        call.resolve(ret);
    }

    private void fail(PluginCall call, Exception e) {
        int code = e instanceof ApiException ? ((ApiException) e).getStatusCode() : -1;
        if (code == CommonStatusCodes.DEVELOPER_ERROR) {
            call.reject("ربط Google Drive مش جاهز بهالنسخة من التطبيق (تواصل مع الدعم)", "developer");
        } else if (code == CommonStatusCodes.NETWORK_ERROR) {
            call.reject("ما في إنترنت، جرّب بعد شوي", "network");
        } else if (code == CommonStatusCodes.CANCELED) {
            call.reject("ما كمّلت ربط Google Drive", "cancel");
        } else {
            String m = e.getMessage();
            call.reject("ما زبط الربط مع Google" + (m != null && !m.isEmpty() ? ": " + m : "") + ". تأكد إنو خدمات Google Play شغالة عالجوال.", String.valueOf(code));
        }
    }
}
