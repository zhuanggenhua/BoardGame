package top.easyboardgame.app;

import android.content.pm.ActivityInfo;
import java.util.Map;

final class GameOrientationPolicy {

    static final String LANDSCAPE = "landscape";
    static final String PORTRAIT = "portrait";
    static final String AUTO = "auto";

    private GameOrientationPolicy() {}

    static String resolve(Map<String, String> gameOrientations, String gameId) {
        String configuredOrientation = gameOrientations.get(gameId);
        return PORTRAIT.equals(configuredOrientation) ? PORTRAIT : LANDSCAPE;
    }

    static String normalizeOptionalOrientation(String rawOrientation) {
        if (rawOrientation == null) {
            return null;
        }
        String normalized = rawOrientation.trim().toLowerCase();
        if (LANDSCAPE.equals(normalized) || PORTRAIT.equals(normalized)) {
            return normalized;
        }
        return null;
    }

    static int resolveActivityOrientation(String rawOrientation) {
        String normalized = normalizeOptionalOrientation(rawOrientation);
        if (LANDSCAPE.equals(normalized)) {
            return ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
        }
        if (PORTRAIT.equals(normalized)) {
            return ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        }
        return ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
    }
}
