import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PresentationYardApp } from './components/presentation/PresentationYardApp';
import './index.css';

document.title = 'Simulasi Presentasi — 3 Batching Plant Otomatis & RFID';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <PresentationYardApp />
    </StrictMode>,
  );
}
