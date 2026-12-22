import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { LegalPage, legalPageAt } from './components/legal-page';
import './fonts.css';
import './styles.css';

const legalPage = legalPageAt(location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {legalPage ? <LegalPage page={legalPage} /> : <App />}
  </StrictMode>,
);
