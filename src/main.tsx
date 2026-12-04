import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import './plugins/material3';
import './styles/tokens.css';
import './styles/app.css';
import './styles/syntax.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
