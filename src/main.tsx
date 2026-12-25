import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { getPlaybackEngine } from '@/playback/engine';
import { initAndroidShell } from '@/native/android';
import '@fontsource-variable/google-sans-flex/wdth.css';
import '@/styles/global.css';

getPlaybackEngine();
initAndroidShell();

const container = document.getElementById('root');
if (!container) throw new Error('Root element missing');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);
