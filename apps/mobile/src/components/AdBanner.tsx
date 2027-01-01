import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { adsModule, bannerUnitId, prepareAds } from '../ads/ads';
import { useFlag } from '../state/flagsStore';
import { colors } from '../theme';

/**
 * Admin plan phase 6: one small banner at the bottom of "Oggi" and "Andamento"
 * only. Renders nothing while `ads_banner` is off, without consent, without a
 * unit id for this build, or when no ad arrives.
 */
export function AdBanner() {
  const enabled = useFlag('ads_banner');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void prepareAds().then((state) => {
      if (!cancelled) setReady(state.canRequestAds);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  if (!enabled || !ready || failed) return null;
  const mod = adsModule();
  const unitId = mod ? bannerUnitId(mod) : null;
  if (!mod || !unitId) return null;
  const { BannerAd, BannerAdSize } = mod;

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Pubblicità</Text>
      <BannerAd
        unitId={unitId}
        size={BannerAdSize.BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
        onAdFailedToLoad={() => {
          // No fill or error: the space simply goes away. Nothing else is logged.
          setFailed(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 4, marginTop: 8 },
  label: { color: colors.muted, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase' },
});
