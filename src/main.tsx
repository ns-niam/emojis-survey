import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SurveyApp } from './survey/SurveyApp';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SurveyApp />
  </StrictMode>,
);
