import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './index.css';
import { requestPersistentStorage } from './storage/storage';

// Silent request: granted by Chrome for installed apps and engaged sites.
void requestPersistentStorage();

const root = document.getElementById('root');
if (!root) throw new Error('Root element missing');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
