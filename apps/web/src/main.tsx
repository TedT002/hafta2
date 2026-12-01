import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { HataSiniri } from './components/HataSiniri';
import './styles.css';

const kok = document.getElementById('root');
if (kok === null) {
  throw new Error('Kök HTML öğesi (#root) bulunamadı.');
}

createRoot(kok).render(
  <StrictMode>
    <HataSiniri>
      <App />
    </HataSiniri>
  </StrictMode>,
);
