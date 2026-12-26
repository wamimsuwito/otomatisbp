import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {LicenseGuard} from './components/LicenseGuard.tsx';
import {TicketingAdminApp} from './components/ticketing/TicketingAdminApp.tsx';
import {CommandCenterApp} from './components/command-center/CommandCenterApp.tsx';
import {initHmiTheme} from './lib/hmiTheme.ts';
import {IS_DEMO_MODE} from './lib/demoMode.ts';
import {IS_TICKETING_APP} from './lib/ticketingMode.ts';
import {IS_COMMAND_CENTER_APP} from './lib/commandCenterMode.ts';
import {
  bootstrapDataVaultBeforeRender,
  startDataVaultAutoMirror,
} from './lib/dataVaultService.ts';
import './index.css';

const ACTIVE_VAULT_APP_TYPE = IS_TICKETING_APP ? 'TICKETING' : 'HMI';

async function bootApplication() {
  // Jika %APPDATA% terhapus (localStorage kosong), pulihkan seluruh database otomatis dari Drive D: sebelum UI dirender
  if (!IS_DEMO_MODE && !IS_COMMAND_CENTER_APP) {
    await bootstrapDataVaultBeforeRender(ACTIVE_VAULT_APP_TYPE);
  }

  initHmiTheme();

  if (IS_COMMAND_CENTER_APP) {
    document.title = 'FRP Command Center — Pusat Kendali Multi-Cabang Batching Plant';
  } else if (IS_TICKETING_APP) {
    document.title = 'FRP Admin Ticketing - Dispatch Batching Plant';
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {IS_COMMAND_CENTER_APP ? (
        <CommandCenterApp />
      ) : IS_TICKETING_APP ? (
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

  // Mulai pencerminan otomatis latar belakang ke Brankas Lokal (Drive D:) & Cloud Firestore berkala
  if (!IS_DEMO_MODE && !IS_COMMAND_CENTER_APP) {
    startDataVaultAutoMirror(ACTIVE_VAULT_APP_TYPE);
  }
}

void bootApplication();
