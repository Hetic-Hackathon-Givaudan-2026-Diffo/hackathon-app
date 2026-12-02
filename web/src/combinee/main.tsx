import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Polices de D13, servies depuis le projet (licence OFL) : aucun appel extérieur à l'ouverture.
import '@fontsource/familjen-grotesk/600.css';
import '@fontsource/familjen-grotesk/700.css';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '../style.css';
import '../commun/commun.css';
import './scene/scene.css';
import AppCombinee from './AppCombinee';

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <AppCombinee />
  </StrictMode>,
);
