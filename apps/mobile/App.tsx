import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useCameraPermission } from 'react-native-vision-camera';
import { CameraHomeScreen } from './src/screens/CameraHomeScreen';
import { CameraPermissionScreen } from './src/screens/CameraPermissionScreen';

export default function App() {
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const [voiceOnly, setVoiceOnly] = useState(false);

  if (!hasPermission && !voiceOnly) {
    return (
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
    );
  }

  return (
    <>
      <CameraHomeScreen voiceOnly={!hasPermission} />
      <StatusBar style="light" />
    </>
  );
}
