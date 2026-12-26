import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {LicenseGuard} from './components/LicenseGuard.tsx';
import {TicketingAdminApp} from './components/ticketing/TicketingAdminApp.tsx';
import {initHmiTheme} from './lib/hmiTheme.ts';
import {IS_DEMO_MODE} from './lib/demoMode.ts';
import {IS_TICKETING_APP} from './lib/ticketingMode.ts';
import './index.css';

initHmiTheme();

if (IS_TICKETING_APP) {
  document.title = 'FRP Admin Ticketing - Dispatch Batching Plant';
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {IS_TICKETING_APP ? (
      <TicketingAdminApp />
    ) : IS_DEMO_MODE ? (
      <App />
    ) : (
      <LicenseGuard>
        <App />
      </LicenseGuard>
    )}
  </StrictMode>,
);
