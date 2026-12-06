import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Polices de D13, servies depuis le projet (licence OFL) : aucun appel extérieur à l'ouverture.
import '@fontsource/familjen-grotesk/600.css';
import '@fontsource/familjen-grotesk/700.css';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
// Maquette des Products du 03/12 (Figma) : Barlow Semi Condensed et Barlow Condensed pour les titres, Inter pour le texte (licence OFL).
import '@fontsource/barlow-semi-condensed/700.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '../style.css';
import '../commun/commun.css';
import './scene/scene.css';
import AppCombinee from './AppCombinee';

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <AppCombinee />
  </StrictMode>,
);
