package com.sparkseed.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

@CapacitorPlugin(
    name = "VoiceDictation",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class VoiceDictationPlugin extends Plugin {

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private PluginCall pendingCall;
    private String lastPartialText = "";
    private boolean finished = false;

    @PluginMethod
    public void startDictation(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "onMicrophonePermissionResult");
            return;
        }
        beginDictation(call);
    }

    @PermissionCallback
    private void onMicrophonePermissionResult(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("请先授予麦克风权限后再使用语音听写。");
            return;
        }
        beginDictation(call);
    }

    @PluginMethod
    public void stopDictation(PluginCall call) {
        mainHandler.post(() -> {
            if (recognizer != null) {
                try {
                    recognizer.stopListening();
                } catch (Exception ignored) {
                }
            }
            if (pendingCall != null && !finished) {
                String text = lastPartialText != null ? lastPartialText.trim() : "";
                finishCall(true, text, null);
            }
            call.resolve();
        });
    }

    private void beginDictation(PluginCall call) {
        final String lang = call.getString("lang", "zh-CN");
        mainHandler.post(() -> {
            cleanupRecognizerOnly();
            if (pendingCall != null && !finished) {
                finishCall(true, "", null);
            }
            pendingCall = call;
            lastPartialText = "";
            finished = false;

            if (SpeechRecognizer.isRecognitionAvailable(getContext())) {
                startInlineRecognizer(lang);
                return;
            }
            if (!tryLaunchSpeechActivity(call, lang)) {
                finishCall(false, null, "NO_NATIVE_SPEECH_SERVICE");
            }
        });
    }

    private Intent buildSpeechIntent(String lang) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "请开始说话，说完自动识别");
        return intent;
    }

    private void startInlineRecognizer(String lang) {
        try {
            recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}

                @Override
                public void onPartialResults(Bundle partialResults) {
                    if (partialResults == null) return;
                    ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                        lastPartialText = matches.get(0).trim();
                        JSObject ev = new JSObject();
                        ev.put("text", lastPartialText);
                        notifyListeners("dictationPartial", ev);
                    }
                }

                @Override
                public void onResults(Bundle results) {
                    String text = "";
                    if (results != null) {
                        ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                            text = matches.get(0).trim();
                        }
                    }
                    if (text.isEmpty() && lastPartialText != null) {
                        text = lastPartialText.trim();
                    }
                    finishCall(true, text, null);
                }

                @Override
                public void onError(int error) {
                    if (finished) return;
                    if (lastPartialText != null && !lastPartialText.trim().isEmpty()) {
                        finishCall(true, lastPartialText.trim(), null);
                        return;
                    }
                    if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                        finishCall(true, "", null);
                        return;
                    }
                    if ((error == SpeechRecognizer.ERROR_CLIENT
                            || error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
                            || error == SpeechRecognizer.ERROR_SERVER
                            || error == SpeechRecognizer.ERROR_NETWORK
                            || error >= 11)
                        && pendingCall != null) {
                        PluginCall fallbackCall = pendingCall;
                        cleanupRecognizerOnly();
                        if (tryLaunchSpeechActivity(fallbackCall, lang)) {
                            return;
                        }
                    }
                    finishCall(false, null, mapError(error));
                }

                @Override public void onEvent(int eventType, Bundle params) {}
            });
            recognizer.startListening(buildSpeechIntent(lang));
        } catch (Exception ex) {
            cleanupRecognizerOnly();
            if (pendingCall != null && tryLaunchSpeechActivity(pendingCall, lang)) {
                return;
            }
            finishCall(false, null, ex.getMessage() != null ? ex.getMessage() : "启动语音识别失败");
        }
    }

    private boolean tryLaunchSpeechActivity(PluginCall call, String lang) {
        Intent intent = buildSpeechIntent(lang);
        PackageManager pm = getContext().getPackageManager();
        if (intent.resolveActivity(pm) == null) {
            return false;
        }
        try {
            startActivityForResult(call, intent, "onSpeechActivityResult");
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    @ActivityCallback
    private void onSpeechActivityResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        String text = "";
        if (result != null && result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> matches = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                text = matches.get(0).trim();
            }
        }
        pendingCall = call;
        finishCall(true, text, null);
    }

    private void finishCall(boolean ok, String text, String errorMessage) {
        if (finished) return;
        finished = true;
        PluginCall call = pendingCall;
        pendingCall = null;
        cleanupRecognizerOnly();
        if (call == null) return;
        if (ok) {
            JSObject out = new JSObject();
            out.put("text", text != null ? text : "");
            call.resolve(out);
        } else {
            call.reject(errorMessage != null ? errorMessage : "语音识别失败");
        }
    }

    private void cleanupRecognizerOnly() {
        if (recognizer != null) {
            try {
                recognizer.destroy();
            } catch (Exception ignored) {
            }
            recognizer = null;
        }
    }

    private String mapError(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_AUDIO:
                return "麦克风录音异常，请检查录音权限或重试。";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "系统语音服务网络连接失败，请检查网络或开启离线语音包。";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "缺少麦克风权限，请在系统设置中允许 Sparkseed 使用麦克风。";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "系统语音引擎正忙，请稍后再试。";
            case SpeechRecognizer.ERROR_SERVER:
                return "系统语音识别服务暂不可用，请稍后重试。";
            default:
                return "语音识别失败（错误码 " + code + "），请重试或使用输入法语音按键。";
        }
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(this::cleanupRecognizerOnly);
        super.handleOnDestroy();
    }
}
