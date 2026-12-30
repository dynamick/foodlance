import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useCameraPermission } from 'react-native-vision-camera';
import { CameraHomeScreen } from './src/screens/CameraHomeScreen';
import { CameraPermissionScreen } from './src/screens/CameraPermissionScreen';
import { MealStoreProvider } from './src/state/mealStore';

export default function App() {
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const [voiceOnly, setVoiceOnly] = useState(false);

  // The store wraps every screen so logged dishes survive permission changes.
  return (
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
  );
}
