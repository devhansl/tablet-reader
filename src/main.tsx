import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './index.css';
import { requestPersistentStorage } from './storage/storage';
import { takeOverLibrary, takeOverPreferences } from './storage/takeOver';

const root = document.getElementById('root');
if (!root) throw new Error('Root element missing');

async function start(container: HTMLElement) {
  // An existing library from the app's previous storage name is moved over once, before anything reads it.
  try {
    takeOverPreferences();
    await takeOverLibrary((done, total) => {
      container.textContent = `Bibliothek wird übernommen … ${done} von ${total}`;
    });
  } catch (error) {
    console.error('Übernahme der Bibliothek fehlgeschlagen', error);
  }
  container.textContent = '';
  // Downloadable voices were removed: free the storage they took on the device.
  if (typeof caches !== 'undefined') void caches.delete('liesl-voice');

  // Silent request: granted by Chrome for installed apps and engaged sites.
  void requestPersistentStorage();

  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start(root);
