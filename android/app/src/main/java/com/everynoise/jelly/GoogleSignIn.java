package com.everynoise.jelly;

import android.app.Activity;
import android.os.CancellationSignal;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/**
 * Android's own "Sign in with Google" sheet, for keeping the Library and the settings the same on every device. Google
 * doesn't allow its sign-in inside an app's web page. It gives a token that says who you are; lib/sync.js does the rest.
 * Google only gives it to this app: its package name and the key it is signed with are listed in the Firebase project.
 */
final class GoogleSignIn {
    interface Done { void done(String token, String why); } // token, or "" and why not ("" when it was closed)

    static void start(Activity a, String webClientId, Done done) {
        GetSignInWithGoogleOption google = new GetSignInWithGoogleOption.Builder(webClientId).build();
        GetCredentialRequest ask = new GetCredentialRequest.Builder().addCredentialOption(google).build();
        CredentialManager.create(a).getCredentialAsync(a, ask, new CancellationSignal(), a.getMainExecutor(),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse r) {
                    Credential c = r.getCredential();
                    if (c instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                        try { done.done(GoogleIdTokenCredential.createFrom(c.getData()).getIdToken(), ""); return; }
                        catch (RuntimeException e) { /* not a token that can be read */ }
                    }
                    done.done("", "Google's sign-in didn't finish. Try again.");
                }

                @Override
                public void onError(GetCredentialException e) {
                    String m = String.valueOf(e.getMessage());
                    if (e instanceof GetCredentialCancellationException && !m.contains("[16]")) done.done("", ""); // you closed it
                    else if (e instanceof NoCredentialException) done.done("", "No Google account was found on this phone. Add one in Android's settings.");
                    else done.done("", "Google's sign-in didn't work: " + m);
                }
            });
    }

    private GoogleSignIn() { }
}
