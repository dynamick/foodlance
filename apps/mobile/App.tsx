import { StatusBar } from 'expo-status-bar';
import { CameraHomeScreen } from './src/screens/CameraHomeScreen';

export default function App() {
  return (
    <>
      <CameraHomeScreen />
      <StatusBar style="light" />
    </>
  );
}
