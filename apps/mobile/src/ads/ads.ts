// AdMob banners (admin plan phase 6), off unless the `ads_banner` flag is on.
//
// Rules:
// - nothing from Google is loaded, asked or initialized while the flag is off;
// - consent first (Google UMP, required in the EEA), then the SDK starts;
// - only non-personalized ads: in a weight app, ads targeted on interests
//   could end up being about diets or food (a product choice, see the plan);
// - development builds use only Google's test units, never real ads;
// - a build without the native module (older dev build, Expo Go) just shows
//   no banner instead of crashing.
import { Platform, TurboModuleRegistry } from 'react-native';

type AdsModule = typeof import('react-native-google-mobile-ads');

let cached: AdsModule | null | undefined;

/** The library, or null when this binary has no native module for it. */
export function adsModule(): AdsModule | null {
  if (cached !== undefined) return cached;
  // Checked before requiring: the library looks up its native module on import.
  if (!TurboModuleRegistry.get('RNGoogleMobileAdsModule')) {
    console.warn('[ads] native module missing');
    cached = null;
    return cached;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('react-native-google-mobile-ads') as AdsModule;
  } catch {
    console.warn('[ads] native module missing');
    cached = null;
  }
  return cached;
}

/** Banner unit for this platform: Google's test unit in development, the real one only in release. */
export function bannerUnitId(mod: AdsModule): string | null {
  if (__DEV__) return mod.TestIds.BANNER;
  const id =
    Platform.OS === 'ios'
      ? process.env.EXPO_PUBLIC_ADMOB_BANNER_IOS?.trim()
      : process.env.EXPO_PUBLIC_ADMOB_BANNER_ANDROID?.trim();
  return id && /^ca-app-pub-\d+\/\d+$/.test(id) ? id : null;
}

export interface AdsState {
  /** True once consent allows requests and the SDK started. */
  canRequestAds: boolean;
  /** The user must be able to reopen the consent form (Impostazioni). */
  privacyOptionsRequired: boolean;
}

let starting: Promise<AdsState> | null = null;

/** Development builds only: the SDK's error code and message (no user data in them). */
function debugError(step: string, error: unknown): void {
  if (!__DEV__) return;
  const e = error as { code?: unknown; message?: unknown } | null;
  console.warn(`[ads] ${step}: ${String(e?.code ?? '')} ${String(e?.message ?? error)}`);
}

/**
 * Consent, then SDK start, once per app run. Called only when a banner is about
 * to show with the flag on. Never throws: any failure means "no ads".
 */
export function prepareAds(): Promise<AdsState> {
  if (starting) return starting;
  starting = (async (): Promise<AdsState> => {
    const mod = adsModule();
    if (!mod) return { canRequestAds: false, privacyOptionsRequired: false };
    try {
      // Updates the consent status and shows Google's form when the law requires it.
      // A form error is not final: Google's guidance is to check canRequestAds anyway,
      // since consent given in an earlier run still counts.
      let info;
      try {
        info = await mod.AdsConsent.gatherConsent();
      } catch (error) {
        debugError('consent form', error);
        info = await mod.AdsConsent.getConsentInfo();
      }
      const privacyOptionsRequired =
        info.privacyOptionsRequirementStatus === mod.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
      if (!info.canRequestAds) {
        if (__DEV__) console.warn(`[ads] cannot request ads yet (consent status ${String(info.status)})`);
        return { canRequestAds: false, privacyOptionsRequired };
      }
      await mod.default().setRequestConfiguration({
        maxAdContentRating: mod.MaxAdContentRating.PG,
        tagForChildDirectedTreatment: false,
        tagForUnderAgeOfConsent: false,
      });
      await mod.default().initialize();
      return { canRequestAds: true, privacyOptionsRequired };
    } catch (error) {
      // Only the kind of failure; consent may be asked again on the next run.
      console.warn('[ads] consent or start failed');
      debugError('start', error);
      starting = null;
      return { canRequestAds: false, privacyOptionsRequired: false };
    }
  })();
  return starting;
}

/** "Preferenze annunci" in Impostazioni: reopens Google's consent form. */
export async function showAdPrivacyOptions(): Promise<boolean> {
  const mod = adsModule();
  if (!mod) return false;
  try {
    await mod.AdsConsent.showPrivacyOptionsForm();
    return true;
  } catch {
    console.warn('[ads] privacy options failed');
    return false;
  }
}
