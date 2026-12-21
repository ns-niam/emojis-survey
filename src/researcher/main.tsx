import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ResearcherApp } from './ResearcherApp';
import '../styles.css';
import './researcher.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ResearcherApp />
  </StrictMode>,
);
