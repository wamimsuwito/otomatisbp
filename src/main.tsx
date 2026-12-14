import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {LicenseGuard} from './components/LicenseGuard.tsx';
import {initHmiTheme} from './lib/hmiTheme.ts';
import {IS_DEMO_MODE} from './lib/demoMode.ts';
import './index.css';

initHmiTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {IS_DEMO_MODE ? (
      <App />
    ) : (
      <LicenseGuard>
        <App />
      </LicenseGuard>
    )}
  </StrictMode>,
);
