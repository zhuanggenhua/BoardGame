package top.easyboardgame.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import android.content.pm.ActivityInfo;
import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class GameOrientationPolicyTest {

    @Test
    public void unconfiguredGameDefaultsToLandscape() {
        assertEquals(
            GameOrientationPolicy.LANDSCAPE,
            GameOrientationPolicy.resolve(new HashMap<>(), "betrayal")
        );
    }

    @Test
    public void explicitPortraitGameRemainsPortrait() {
        Map<String, String> orientations = new HashMap<>();
        orientations.put("tictactoe", GameOrientationPolicy.PORTRAIT);

        assertEquals(
            GameOrientationPolicy.PORTRAIT,
            GameOrientationPolicy.resolve(orientations, "tictactoe")
        );
    }

    @Test
    public void invalidOrientationFallsBackToLandscape() {
        Map<String, String> orientations = new HashMap<>();
        orientations.put("betrayal", "unsupported");

        assertEquals(
            GameOrientationPolicy.LANDSCAPE,
            GameOrientationPolicy.resolve(orientations, "betrayal")
        );
    }

    @Test
    public void externalOrientationNormalizesAndMapsToActivityOrientation() {
        assertEquals("landscape", GameOrientationPolicy.normalizeOptionalOrientation(" LANDSCAPE "));
        assertEquals("portrait", GameOrientationPolicy.normalizeOptionalOrientation("portrait"));
        assertNull(GameOrientationPolicy.normalizeOptionalOrientation("auto"));
        assertNull(GameOrientationPolicy.normalizeOptionalOrientation(null));

        assertEquals(
            ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE,
            GameOrientationPolicy.resolveActivityOrientation("landscape")
        );
        assertEquals(
            ActivityInfo.SCREEN_ORIENTATION_PORTRAIT,
            GameOrientationPolicy.resolveActivityOrientation("portrait")
        );
        assertEquals(
            ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED,
            GameOrientationPolicy.resolveActivityOrientation("auto")
        );
        assertEquals(
            ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED,
            GameOrientationPolicy.resolveActivityOrientation(null)
        );
    }
}
