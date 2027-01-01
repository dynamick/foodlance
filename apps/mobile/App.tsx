import { useState } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useCameraPermission } from 'react-native-vision-camera';
import { OnboardingScreen } from './src/components/OnboardingScreen';
import { CameraHomeScreen } from './src/screens/CameraHomeScreen';
import { CameraPermissionScreen } from './src/screens/CameraPermissionScreen';
import { MealStoreProvider } from './src/state/mealStore';
import { WeightStoreProvider } from './src/state/weightStore';
import { FlagsProvider } from './src/state/flagsStore';
import { UsageProvider } from './src/state/usageStore';
import { SettingsProvider, useSettings } from './src/state/settingsStore';
import { colors } from './src/theme';

/** Picks the screen: onboarding (01/02), camera permission (03), then the camera. */
function Root() {
  const { settings, ready, setSetting } = useSettings();
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  // Shows "Passo 3 di 3" only when the permission screen follows the onboarding.
  const [justOnboarded, setJustOnboarded] = useState(false);

  // Blank until stored settings are read, so returning users never see a flash of onboarding.
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.white }} />;

  if (!settings.onboardingDone) {
    return (
      <>
        <OnboardingScreen
          onFinish={(accepted) => {
            setSetting('privacyAccepted', accepted);
            setSetting('onboardingDone', true);
            setJustOnboarded(true);
          }}
        />
        <StatusBar style="dark" />
      </>
    );
  }

  if (!hasPermission) {
    return (
      <>
        <CameraPermissionScreen
          canRequest={canRequestPermission}
          onRequest={() => {
            void requestPermission();
          }}
          stepLabel={justOnboarded ? 'Passo 3 di 3' : undefined}
        />
        <StatusBar style="dark" />
      </>
    );
  }

  return (
    <>
      <CameraHomeScreen />
      <StatusBar style="light" />
    </>
  );
}

export default function App() {
  // The stores wrap every screen so data survives permission changes.
  return (
    <SettingsProvider>
      <FlagsProvider>
        <UsageProvider>
          <MealStoreProvider>
            <WeightStoreProvider>
              <Root />
            </WeightStoreProvider>
          </MealStoreProvider>
        </UsageProvider>
      </FlagsProvider>
    </SettingsProvider>
  );
}
