import './older-browsers';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { ErrorBoundary } from './components/error-boundary';
import { LegalPage, legalPageAt } from './components/legal-page';
import { startErrorReports } from './error-reports';
import './fonts.css';
import './styles.css';

startErrorReports();
const legalPage = legalPageAt(location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>{legalPage ? <LegalPage page={legalPage} /> : <App />}</ErrorBoundary>
  </StrictMode>,
);
