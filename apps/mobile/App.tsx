import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useCameraPermission } from 'react-native-vision-camera';
import { CameraHomeScreen } from './src/screens/CameraHomeScreen';
import { CameraPermissionScreen } from './src/screens/CameraPermissionScreen';
import { MealStoreProvider } from './src/state/mealStore';
import { SettingsProvider } from './src/state/settingsStore';

export default function App() {
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const [voiceOnly, setVoiceOnly] = useState(false);

  // The stores wrap every screen so data survives permission changes.
  return (
    <SettingsProvider>
      <MealStoreProvider>
        {!hasPermission && !voiceOnly ? (
          <>
            <CameraPermissionScreen
              canRequest={canRequestPermission}
              onRequest={() => {
                void requestPermission();
              }}
              onVoiceOnly={() => setVoiceOnly(true)}
            />
            <StatusBar style="dark" />
          </>
        ) : (
          <>
            <CameraHomeScreen voiceOnly={!hasPermission} />
            <StatusBar style="light" />
          </>
        )}
      </MealStoreProvider>
    </SettingsProvider>
  );
}
