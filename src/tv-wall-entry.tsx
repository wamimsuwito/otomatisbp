import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TvWallApp } from './components/tv-wall/TvWallApp.tsx';
import './index.css';

document.title = 'FRP TV Wall Monitor — Pantau Live Batching Plant (Read-Only)';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TvWallApp />
  </StrictMode>
);
